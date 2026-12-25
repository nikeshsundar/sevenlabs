package com.calliope.phone;

import android.content.Context;
import com.k2fsa.sherpa.onnx.FeatureConfig;
import com.k2fsa.sherpa.onnx.GeneratedAudio;
import com.k2fsa.sherpa.onnx.GenerationConfig;
import com.k2fsa.sherpa.onnx.OfflineModelConfig;
import com.k2fsa.sherpa.onnx.OfflineRecognizer;
import com.k2fsa.sherpa.onnx.OfflineRecognizerConfig;
import com.k2fsa.sherpa.onnx.OfflineRecognizerResult;
import com.k2fsa.sherpa.onnx.OfflineStream;
import com.k2fsa.sherpa.onnx.OfflineTransducerModelConfig;
import com.k2fsa.sherpa.onnx.OfflineTts;
import com.k2fsa.sherpa.onnx.OfflineTtsConfig;
import com.k2fsa.sherpa.onnx.OfflineTtsKokoroModelConfig;
import com.k2fsa.sherpa.onnx.OfflineTtsModelConfig;
import com.k2fsa.sherpa.onnx.OfflineTtsSupertonicModelConfig;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.ShortBuffer;
import java.nio.file.Files;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import kotlin.jvm.functions.Function1;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * The house voices and the listening model, like src/engine/house.ts on a PC.
 *
 * There is one for the whole app, so that a window that is made anew does not
 * load everything again. All of it runs on `worker`, one thing at a time.
 */
final class Engine {
    static final class Sound {
        final float[] samples;
        final int rate;

        Sound(float[] samples, int rate) {
            this.samples = samples;
            this.rate = rate;
        }
    }

    /** The word that src/shared/bridge.ts looks for. */
    private static final String STOPPED = "stopped";
    private static final int THREADS = 4;
    private static Engine only;

    static synchronized Engine of(Context context) {
        if (only == null) only = new Engine(context.getApplicationContext());
        return only;
    }

    final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final Context context;
    private final Models models;
    private final Set<String> stopped = ConcurrentHashMap.newKeySet();
    private OfflineTts speaker;
    /** Which of the two speaking models that is. */
    private String speaking = "";
    private OfflineRecognizer ear;

    private Engine(Context context) {
        this.context = context;
        models = new Models(context);
    }

    void stop(String id) {
        stopped.add(id);
    }

    /** Gives the memory back when nobody looks. The next question loads it again. */
    void rest() {
        worker.execute(() -> {
            forgetSpeaker();
            forgetEar();
        });
    }

    private void forgetSpeaker() {
        if (speaker != null) speaker.release();
        speaker = null;
    }

    private void forgetEar() {
        if (ear != null) ear.release();
        ear = null;
    }

    private static String at(File folder, String name) {
        return new File(folder, name).getPath();
    }

    /** Adds the voices that are mixed from the others. See src/shared/blend.ts, which explains the file. */
    private File voices(File original) {
        try (InputStream recipe = context.getAssets().open("pages/blends.json")) {
            ByteBuffer from = ByteBuffer.wrap(Files.readAllBytes(original.toPath())).order(ByteOrder.LITTLE_ENDIAN);
            ByteArrayOutputStream text = new ByteArrayOutputStream();
            byte[] buffer = new byte[4096];
            for (int count; (count = recipe.read(buffer)) > 0; ) text.write(buffer, 0, count);
            File file = new File(context.getCacheDir(), "voices.bin");
            Files.write(file.toPath(), withBlends(from, new JSONArray(text.toString("UTF-8"))));
            return file;
        } catch (IOException | JSONException error) {
            throw new IllegalStateException("I cannot read the voices.", error);
        }
    }

    static byte[] withBlends(ByteBuffer from, JSONArray blends) throws JSONException {
        int count = (int) from.getLong(0);
        int[] parts = {(int) (from.getLong(8) * from.getLong(16)), (int) (from.getLong(32) * from.getLong(40))};
        int all = count + blends.length();
        ByteBuffer out = ByteBuffer.allocate(48 + all * (parts[0] + parts[1]) * 4).order(ByteOrder.LITTLE_ENDIAN);
        out.putLong(all).putLong(from.getLong(8)).putLong(from.getLong(16)).putLong(all).putLong(from.getLong(32)).putLong(from.getLong(40));
        int read = 48;
        for (int size : parts) {
            out.put(from.array(), read, count * size * 4);
            for (int b = 0; b < blends.length(); b++) {
                JSONArray blend = blends.getJSONArray(b);
                for (int i = 0; i < size; i++) {
                    double sum = 0;
                    for (int voice = 0; voice < count; voice++) sum += blend.getDouble(voice) * from.getFloat(read + (voice * size + i) * 4);
                    out.putFloat((float) sum);
                }
            }
            read += count * size * 4;
        }
        return out.array();
    }

    /** Two more natural voices, Orion and Nestor, in the places of two that are not used. See src/shared/natural.ts. */
    private File withMixes(File original) {
        try {
            byte[] all = Files.readAllBytes(original.toPath());
            mix(all, 510 * 256, 19, 17, 0.4f, 14, 0.6f);
            mix(all, 510 * 256, 11, 26, 0.6f, 27, 0.4f);
            File file = new File(context.getCacheDir(), "natural.bin");
            Files.write(file.toPath(), all);
            return file;
        } catch (IOException error) {
            throw new IllegalStateException("I cannot read the voices.", error);
        }
    }

    static void mix(byte[] all, int size, int into, int first, float some, int second, float rest) {
        ByteBuffer voices = ByteBuffer.wrap(all).order(ByteOrder.LITTLE_ENDIAN);
        for (int i = 0; i < size; i++) {
            voices.putFloat((into * size + i) * 4, some * voices.getFloat((first * size + i) * 4) + rest * voices.getFloat((second * size + i) * 4));
        }
    }

    private OfflineTts speaker(String which) {
        if (speaker != null && speaking.equals(which)) return speaker;
        if (!models.has(which)) throw new IllegalStateException("The voices are not here yet.");
        // A phone does not have the memory for two.
        forgetSpeaker();
        forgetEar();
        File folder = models.folder(which);
        OfflineTtsModelConfig model = new OfflineTtsModelConfig();
        if (Models.NATURAL.equals(which)) model.setKokoro(natural(folder));
        else model.setSupertonic(house(folder));
        model.setNumThreads(THREADS);
        model.setProvider("cpu");
        model.setDebug(false);
        OfflineTtsConfig config = new OfflineTtsConfig();
        config.setModel(model);
        config.setMaxNumSentences(1);
        speaker = new OfflineTts(null, config);
        speaking = which;
        return speaker;
    }

    private OfflineTtsKokoroModelConfig natural(File folder) {
        OfflineTtsKokoroModelConfig files = new OfflineTtsKokoroModelConfig();
        files.setModel(at(folder, "model.onnx"));
        files.setVoices(withMixes(new File(folder, "voices.bin")).getPath());
        files.setTokens(at(folder, "tokens.txt"));
        files.setLexicon(at(folder, "lexicon-us-en.txt"));
        return files;
    }

    private OfflineTtsSupertonicModelConfig house(File folder) {
        OfflineTtsSupertonicModelConfig files = new OfflineTtsSupertonicModelConfig();
        files.setDurationPredictor(at(folder, "duration_predictor.int8.onnx"));
        files.setTextEncoder(at(folder, "text_encoder.int8.onnx"));
        files.setVectorEstimator(at(folder, "vector_estimator.int8.onnx"));
        files.setVocoder(at(folder, "vocoder.int8.onnx"));
        files.setTtsJson(at(folder, "tts.json"));
        files.setUnicodeIndexer(at(folder, "unicode_indexer.bin"));
        files.setVoiceStyle(voices(new File(folder, "voice.bin")).getPath());
        return files;
    }

    private OfflineRecognizer ear() {
        if (ear != null) return ear;
        if (!models.has(Models.EARS)) throw new IllegalStateException("The model for listening is not here yet.");
        forgetSpeaker();
        File folder = models.folder(Models.EARS);
        OfflineTransducerModelConfig files = new OfflineTransducerModelConfig();
        files.setEncoder(at(folder, "encoder.int8.onnx"));
        files.setDecoder(at(folder, "decoder.int8.onnx"));
        files.setJoiner(at(folder, "joiner.int8.onnx"));
        OfflineModelConfig model = new OfflineModelConfig();
        model.setTransducer(files);
        model.setTokens(at(folder, "tokens.txt"));
        model.setModelType("nemo_transducer");
        model.setNumThreads(THREADS);
        model.setProvider("cpu");
        model.setDebug(false);
        FeatureConfig features = new FeatureConfig();
        features.setSampleRate(16000);
        features.setFeatureDim(80);
        OfflineRecognizerConfig config = new OfflineRecognizerConfig();
        config.setFeatConfig(features);
        config.setModelConfig(model);
        ear = new OfflineRecognizer(null, config);
        return ear;
    }

    /** Only when nothing else is loaded: a transcript that is under way must not lose its model. */
    void warm(String which) {
        if (ear == null) speaker(which);
    }

    void drop(String which) throws IOException {
        if (speaking.equals(which)) forgetSpeaker();
        models.drop(which);
    }

    private static int[][] codes(JSONArray sounds) throws JSONException {
        int[][] codes = new int[sounds.length()][];
        for (int i = 0; i < codes.length; i++) codes[i] = sounds.getString(i).codePoints().toArray();
        return codes;
    }

    /** `sounds`: how the text is said, for the natural voices. Null for the others, which read by themselves. */
    Sound say(String id, String text, JSONArray sounds, String lang, int sid, float speed, int seed) throws JSONException {
        try {
            if (stopped.contains(id)) throw new IllegalStateException(STOPPED);
            GenerationConfig how = new GenerationConfig();
            how.setSid(sid);
            how.setSpeed(speed);
            how.setNumSteps(8);
            how.setExtra(Map.of("lang", lang, "seed", String.valueOf(seed)));
            if (sounds != null) {
                how.setPhonemeCodepoints(codes(sounds));
                // Without this the library cuts every pause to a fifth, and the voice never breathes.
                how.setSilenceScale(1);
            }
            // The library looks for a method with exactly these types.
            Function1<float[], Integer> goOn = new Function1<float[], Integer>() {
                @Override
                public Integer invoke(float[] piece) {
                    return stopped.contains(id) ? 0 : 1;
                }
            };
            GeneratedAudio made = speaker(sounds != null ? Models.NATURAL : Models.VOICES).generateWithConfigAndCallback(text, how, goOn);
            if (stopped.contains(id)) throw new IllegalStateException(STOPPED);
            if (made.getSamples().length == 0) throw new IllegalStateException("The voice made no sound for this line");
            return new Sound(made.getSamples(), made.getSampleRate());
        } finally {
            stopped.remove(id);
        }
    }

    /** One piece of a recording, as 16-bit numbers. Returns the pieces of words, with their times. */
    JSONObject listen(byte[] pcm, int rate) throws JSONException {
        ShortBuffer numbers = ByteBuffer.wrap(pcm).order(ByteOrder.LITTLE_ENDIAN).asShortBuffer();
        float[] samples = new float[numbers.remaining()];
        for (int i = 0; i < samples.length; i++) samples[i] = numbers.get(i) / 32768f;
        OfflineRecognizer model = ear();
        OfflineStream stream = model.createStream();
        try {
            stream.acceptWaveform(samples, rate);
            model.decode(stream);
            OfflineRecognizerResult heard = model.getResult(stream);
            JSONObject answer = new JSONObject().put("tokens", new JSONArray(heard.getTokens())).put("timestamps", new JSONArray(heard.getTimestamps()));
            float[] durations = heard.getDurations();
            if (durations != null && durations.length > 0) answer.put("durations", new JSONArray(durations));
            return answer;
        } finally {
            stream.release();
        }
    }
}
