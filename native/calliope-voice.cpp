// calliope-voice: speaks with cloned voices, for the Calliope app.
//
// Reads one JSON request per line on stdin and answers on stdout with one JSON
// object per line. An "audio" answer is followed by that many float32 samples.
// It ends when stdin closes, so it can never outlive the app.
//
//   {"id":1,"do":"learn","wav":"me.wav","out":"me.rvq"}
//   {"id":2,"do":"speak","text":"...","lang":"en","voice":"me.rvq",
//    "said":"what me.wav says","steps":16,"seed":42,"pace":80,"style":""}
//   "pace" is milliseconds for a letter. Without it the voice sample decides.
//   {"do":"stop","id":2}
//
//   {"type":"ready","device":"Vulkan0"}
//   {"type":"step","id":2,"step":3,"of":16}
//   {"type":"audio","id":2,"samples":48000,"rate":24000}   then the samples
//   {"type":"done","id":2} | {"type":"stopped","id":2}
//   {"type":"failed","id":2,"why":"..."}

#include "audio-io.h"
#include "duration-estimator.h"
#include "omnivoice.h"
#include "rvq-codec.h"
#include "rvq-file.h"
#include "utf8.h"
#include "yyjson.h"

#ifdef _WIN32
#    include <fcntl.h>
#    include <io.h>
#endif

#include <algorithm>
#include <atomic>
#include <cmath>
#include <condition_variable>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <deque>
#include <iostream>
#include <map>
#include <mutex>
#include <random>
#include <set>
#include <string>
#include <thread>
#include <vector>

namespace {

// Each code is one of 1024, or "nothing yet". The same as in omnivoice-codec.
constexpr int RVQ_CODE_BITS = 11;
constexpr float FRAMES_PER_SECOND = 25;  // 24,000 samples in steps of 960
constexpr float SAMPLE_MARGIN_S   = 0.3f;  // the room that shared/sample.ts leaves around the words
constexpr float CALM_SAMPLE_MS    = 80;

struct Request {
    int64_t     id = 0;
    std::string what;
    std::string text;
    std::string lang;
    std::string voice;
    std::string said;
    std::string style;
    std::string wav;
    std::string out;
    int         steps = 16;
    int64_t     seed  = -1;
    double      pace  = 0;
};

struct Codes {
    std::vector<int32_t> codes;
    int                  frames = 0;
};

std::mutex              g_mutex;
std::condition_variable g_wake;
std::deque<Request>     g_waiting;
std::set<int64_t>       g_stopped;
bool                    g_closed = false;

bool is_stopped(int64_t id) {
    std::lock_guard<std::mutex> lock(g_mutex);
    return g_closed || g_stopped.count(id) != 0;
}

// Only the working thread writes, except for complaints about unreadable lines.
std::mutex g_out;

void answer(yyjson_mut_doc * doc, const float * samples = nullptr, size_t n = 0) {
    size_t                      length = 0;
    char *                      text   = yyjson_mut_write(doc, 0, &length);
    std::lock_guard<std::mutex> lock(g_out);
    if (text) {
        fwrite(text, 1, length, stdout);
        fputc('\n', stdout);
        free(text);
    }
    if (samples && n > 0) {
        fwrite(samples, sizeof(float), n, stdout);
    }
    fflush(stdout);
    yyjson_mut_doc_free(doc);
}

yyjson_mut_doc * begin(const char * type, int64_t id) {
    yyjson_mut_doc * doc  = yyjson_mut_doc_new(nullptr);
    yyjson_mut_val * root = yyjson_mut_obj(doc);
    yyjson_mut_doc_set_root(doc, root);
    yyjson_mut_obj_add_str(doc, root, "type", type);
    if (id) {
        yyjson_mut_obj_add_sint(doc, root, "id", id);
    }
    return doc;
}

void failed(int64_t id, const std::string & why) {
    yyjson_mut_doc * doc = begin("failed", id);
    yyjson_mut_obj_add_strcpy(doc, yyjson_mut_doc_get_root(doc), "why", why.c_str());
    answer(doc);
}

std::string text_of(yyjson_val * root, const char * key) {
    const char * value = yyjson_get_str(yyjson_obj_get(root, key));
    return value ? value : "";
}

void read_requests() {
    std::string line;
    while (std::getline(std::cin, line)) {
        if (line.empty()) {
            continue;
        }
        yyjson_doc * doc  = yyjson_read(line.data(), line.size(), 0);
        yyjson_val * root = yyjson_doc_get_root(doc);
        if (!yyjson_is_obj(root)) {
            yyjson_doc_free(doc);
            failed(0, "could not read a request");
            continue;
        }
        Request r;
        r.id    = yyjson_get_sint(yyjson_obj_get(root, "id"));
        r.what  = text_of(root, "do");
        r.text  = text_of(root, "text");
        r.lang  = text_of(root, "lang");
        r.voice = text_of(root, "voice");
        r.said  = text_of(root, "said");
        r.style = text_of(root, "style");
        r.wav   = text_of(root, "wav");
        r.out   = text_of(root, "out");
        if (yyjson_val * v = yyjson_obj_get(root, "steps")) {
            r.steps = (int) yyjson_get_sint(v);
        }
        if (yyjson_val * v = yyjson_obj_get(root, "seed")) {
            r.seed = yyjson_get_sint(v);
        }
        if (yyjson_val * v = yyjson_obj_get(root, "pace")) {
            r.pace = yyjson_get_num(v);
        }
        yyjson_doc_free(doc);

        std::lock_guard<std::mutex> lock(g_mutex);
        if (r.what == "stop") {
            g_stopped.insert(r.id);
        } else {
            g_waiting.push_back(std::move(r));
        }
        g_wake.notify_one();
    }
    std::lock_guard<std::mutex> lock(g_mutex);
    g_closed = true;
    g_wake.notify_one();
}

void learn(ov_context * ov, const Request & r) {
    int     n   = 0;
    float * pcm = audio_read_mono(r.wav.c_str(), 24000, &n);
    if (!pcm) {
        return failed(r.id, "could not read the recording");
    }
    ov_voice_ref         ref = {};
    const enum ov_status rc  = ov_extract_voice_ref(ov, pcm, n, &ref);
    free(pcm);
    if (rc != OV_STATUS_OK) {
        return failed(r.id, ov_last_error());
    }
    std::vector<int32_t> codes(ref.ref_codes, ref.ref_codes + (size_t) ref.ref_T * (size_t) ref.num_codebooks);
    ov_voice_ref_free(&ref);
    if (!rvq_write_file(r.out.c_str(), codes, RVQ_CODE_BITS)) {
        return failed(r.id, "could not save the voice");
    }
    answer(begin("done", r.id));
}

void speak(ov_context * ov, const Request & r, std::map<std::string, Codes> & voices) {
    ov_tts_params p;
    ov_tts_default_params(&p);
    p.text        = r.text.c_str();
    p.lang        = r.lang.c_str();
    p.instruct    = r.style.c_str();
    // The library would fade in the first tenth of a second of every line, and a
    // soft first sound with it: "The lamps" became "lamps". The app trims by itself.
    p.postproc    = false;
    p.mg_num_step = std::max(4, std::min(r.steps, 64));
    p.mg_seed     = r.seed < 0 ? (uint64_t) std::random_device{}() : (uint64_t) r.seed;

    if (!r.voice.empty()) {
        auto found = voices.find(r.voice);
        if (found == voices.end()) {
            Codes fresh;
            if (!rvq_read_file(r.voice.c_str(), ov_num_codebooks(ov), RVQ_CODE_BITS, fresh.codes, &fresh.frames)) {
                return failed(r.id, "could not read the voice");
            }
            found = voices.emplace(r.voice, std::move(fresh)).first;
        }
        p.ref_audio_tokens = found->second.codes.data();
        p.ref_T            = found->second.frames;
        p.ref_text         = r.said.c_str();
    }

    // The model fills whatever time it is given. By itself it takes that from the
    // sample, and a hurried sample then hurries everything. The weights know how
    // long a letter of each script is, compared with one of the Latin script.
    if (r.pace > 20 && r.pace < 400) {
        double pace = r.pace;
        // Somebody whose sample is quick stays quick, and leaves a silence at the
        // end. Asked for 85 ms, a voice with 65 took 72, and with 102 it took 80.
        const float weight = duration_total_weight(r.said);
        if (p.ref_T > 0 && weight > 0) {
            const double own = 1000.0 * (p.ref_T / FRAMES_PER_SECOND - SAMPLE_MARGIN_S) / weight;
            pace *= std::min(1.2, std::max(1.0, CALM_SAMPLE_MS / std::max(own, 1.0)));
        }
        const std::string anchor = "Nice to meet you.";
        const float       frames = duration_total_weight(anchor) * (float) pace / 1000.0f * FRAMES_PER_SECOND;
        p.T_override             = std::max(1, (int) std::lround(duration_estimate(r.text, anchor, frames)));
    }

    p.on_step_user_data = (void *) &r;
    p.on_step           = [](int step, int of, void * user) -> bool {
        const int64_t    id   = static_cast<const Request *>(user)->id;
        yyjson_mut_doc * doc  = begin("step", id);
        yyjson_mut_val * root = yyjson_mut_doc_get_root(doc);
        yyjson_mut_obj_add_int(doc, root, "step", step);
        yyjson_mut_obj_add_int(doc, root, "of", of);
        answer(doc);
        return !is_stopped(id);
    };

    ov_audio             audio = {};
    const enum ov_status rc    = ov_synthesize(ov, &p, &audio);
    if (is_stopped(r.id)) {
        ov_audio_free(&audio);
        return answer(begin("stopped", r.id));
    }
    if (rc != OV_STATUS_OK) {
        ov_audio_free(&audio);
        return failed(r.id, ov_last_error());
    }
    yyjson_mut_doc * doc  = begin("audio", r.id);
    yyjson_mut_val * root = yyjson_mut_doc_get_root(doc);
    yyjson_mut_obj_add_int(doc, root, "samples", audio.n_samples);
    yyjson_mut_obj_add_int(doc, root, "rate", audio.sample_rate);
    answer(doc, audio.samples, (size_t) audio.n_samples);
    ov_audio_free(&audio);
    answer(begin("done", r.id));
}

}  // namespace

int main(int argc, char ** argv) {
    utf8_init(&argc, &argv);
#ifdef _WIN32
    // Otherwise Windows turns every 0x0A inside the sound into two bytes.
    _setmode(_fileno(stdout), _O_BINARY);
#endif
    const char * model  = nullptr;
    const char * codec  = nullptr;
    const char * device = nullptr;
    for (int i = 1; i + 1 < argc; i += 2) {
        if (!std::strcmp(argv[i], "--model")) {
            model = argv[i + 1];
        } else if (!std::strcmp(argv[i], "--codec")) {
            codec = argv[i + 1];
        } else if (!std::strcmp(argv[i], "--device")) {
            device = argv[i + 1];
        }
    }
    if (!model || !codec) {
        failed(0, "needs --model and --codec");
        return 2;
    }

    ov_init_params init;
    ov_init_default_params(&init);
    init.model_path = model;
    init.codec_path = codec;
    init.device     = device;
    ov_context * ov = ov_init(&init);
    if (!ov) {
        failed(0, ov_last_error());
        return 1;
    }

    {
        yyjson_mut_doc * doc  = begin("ready", 0);
        yyjson_mut_val * root = yyjson_mut_doc_get_root(doc);
        yyjson_mut_val * all  = yyjson_mut_obj_add_obj(doc, root, "languages");
        for (int i = 0; i < ov_n_languages(); i++) {
            yyjson_mut_obj_add_str(doc, all, ov_language_id(i), ov_language_name(i));
        }
        answer(doc);
    }

    std::thread(read_requests).detach();
    std::map<std::string, Codes> voices;
    for (;;) {
        Request r;
        {
            std::unique_lock<std::mutex> lock(g_mutex);
            g_wake.wait(lock, [] { return g_closed || !g_waiting.empty(); });
            if (g_closed) {
                break;
            }
            r = std::move(g_waiting.front());
            g_waiting.pop_front();
        }
        if (is_stopped(r.id)) {
            answer(begin("stopped", r.id));
        } else if (r.what == "speak") {
            speak(ov, r, voices);
        } else if (r.what == "learn") {
            voices.erase(r.out);
            learn(ov, r);
        } else {
            failed(r.id, "does not know how to " + r.what);
        }
        std::lock_guard<std::mutex> lock(g_mutex);
        g_stopped.erase(r.id);
    }
    fflush(stdout);
    ov_free(ov);
    // The reading thread may still sit in getline; leave without waiting for it.
    std::_Exit(0);
}
