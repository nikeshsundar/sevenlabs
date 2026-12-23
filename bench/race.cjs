/**
 * Times one voice engine on this PC and saves what it said.
 *
 *   node race.cjs <engine> [threads] [steps]
 *
 * One engine per run, because two at once would fight over the processor and
 * both would look slow. The first line is a warm-up and is not counted.
 */
const path = require('node:path')
const fs = require('node:fs')
const sherpa = require('sherpa-onnx-node')

const MODELS = path.join(__dirname, '..', 'models')
const OUT = path.join(__dirname, 'out')
fs.mkdirSync(OUT, { recursive: true })

const [engine = 'kokoro', threads = '6', steps] = process.argv.slice(2)
const m = (...p) => path.join(MODELS, ...p)

const LINE =
  'The storm had passed by morning, and the harbour was perfectly still. ' +
  'She counted twenty-three boats, opened her notebook, and wrote down the name of every one.'

const ref = () => {
  const dir = m('pocket', 'test_wavs')
  const wave = sherpa.readWave(path.join(dir, 'bria.wav'))
  return { referenceAudio: wave.samples, referenceSampleRate: wave.sampleRate }
}

const ENGINES = {
  kokoro: {
    model: {
      kokoro: {
        model: m('kokoro', 'model.onnx'),
        voices: m('kokoro', 'voices.bin'),
        tokens: m('kokoro', 'tokens.txt'),
        dataDir: m('kokoro', 'espeak-ng-data'),
        lexicon: m('kokoro', 'lexicon-us-en.txt')
      }
    },
    speak: () => ({ sid: 3, speed: 1 })
  },
  supertonic: {
    model: {
      supertonic: {
        durationPredictor: m('supertonic', 'duration_predictor.int8.onnx'),
        textEncoder: m('supertonic', 'text_encoder.int8.onnx'),
        vectorEstimator: m('supertonic', 'vector_estimator.int8.onnx'),
        vocoder: m('supertonic', 'vocoder.int8.onnx'),
        ttsJson: m('supertonic', 'tts.json'),
        unicodeIndexer: m('supertonic', 'unicode_indexer.bin'),
        voiceStyle: m('supertonic', 'voice.bin')
      }
    },
    speak: () => ({ sid: 6, speed: 1.05, numSteps: Number(steps ?? 8), extra: { lang: 'en' } })
  },
  pocket: {
    model: {
      pocket: {
        lmFlow: m('pocket', 'lm_flow.int8.onnx'),
        lmMain: m('pocket', 'lm_main.int8.onnx'),
        encoder: m('pocket', 'encoder.onnx'),
        decoder: m('pocket', 'decoder.int8.onnx'),
        textConditioner: m('pocket', 'text_conditioner.onnx'),
        vocabJson: m('pocket', 'vocab.json'),
        tokenScoresJson: m('pocket', 'token_scores.json'),
        voiceEmbeddingCacheCapacity: 50
      }
    },
    speak: () => ({
      speed: 1,
      ...ref(),
      numSteps: Number(steps ?? 5),
      extra: { max_reference_audio_len: 12, seed: 42 }
    })
  }
}

const chosen = ENGINES[engine]
if (!chosen) throw new Error(`no such engine: ${engine}`)

const t0 = performance.now()
const tts = new sherpa.OfflineTts({
  model: { ...chosen.model, numThreads: Number(threads), provider: 'cpu', debug: false },
  maxNumSentences: 1
})
const load = (performance.now() - t0) / 1000

const config = () => new sherpa.GenerationConfig(chosen.speak())
tts.generate({ text: 'Warming up.', generationConfig: config() })

const t1 = performance.now()
const audio = tts.generate({ text: LINE, generationConfig: config() })
const took = (performance.now() - t1) / 1000
const seconds = audio.samples.length / audio.sampleRate

const name = `${engine}-t${threads}${steps ? `-s${steps}` : ''}.wav`
sherpa.writeWave(path.join(OUT, name), { samples: audio.samples, sampleRate: audio.sampleRate })
console.log(
  JSON.stringify({
    engine,
    threads: Number(threads),
    steps: steps ? Number(steps) : null,
    loadS: +load.toFixed(2),
    audioS: +seconds.toFixed(2),
    tookS: +took.toFixed(2),
    timesFasterThanSpeech: +(seconds / took).toFixed(2),
    hz: audio.sampleRate,
    ramMB: Math.round(process.memoryUsage().rss / 1048576)
  })
)
