/** The same question for the voices that come with it. */
const path = require('node:path'), s = require('sherpa-onnx-node')
const fs = require('node:fs')
const LINES = eval(fs.readFileSync(path.join(__dirname, 'study.cjs'), 'utf8').match(/const LINES = (\[[\s\S]*?\n\])/)[1])
const at = (...p) => path.join(__dirname, '..', 'models', ...p), n = (f) => at('supertonic', f), m = (f) => at('parakeet', f)
const tts = new s.OfflineTts({ model: { supertonic: { durationPredictor: n('duration_predictor.int8.onnx'), textEncoder: n('text_encoder.int8.onnx'), vectorEstimator: n('vector_estimator.int8.onnx'), vocoder: n('vocoder.int8.onnx'), ttsJson: n('tts.json'), unicodeIndexer: n('unicode_indexer.bin'), voiceStyle: n('voice.bin') }, numThreads: 4, provider: 'cpu', debug: false }, maxNumSentences: 1 })
const ear = new s.OfflineRecognizer({ featConfig: { sampleRate: 16000, featureDim: 80 }, modelConfig: { transducer: { encoder: m('encoder.int8.onnx'), decoder: m('decoder.int8.onnx'), joiner: m('joiner.int8.onnx') }, tokens: m('tokens.txt'), modelType: 'nemo_transducer', numThreads: 4, provider: 'cpu', debug: 0 } })
const plain = (t) => t.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
let bad = 0, all = 0
for (const text of LINES) for (const sid of [0, 2, 4, 6, 8]) {
  const a = tts.generate({ text, enableExternalBuffer: false, generationConfig: new s.GenerationConfig({ sid, speed: 1, numSteps: 8, extra: { lang: 'en', seed: 1 } }) })
  const st = ear.createStream(); st.acceptWaveform(a); ear.decode(st)
  const heard = ear.getResult(st).text
  all++
  if (plain(heard) !== plain(text)) { bad++; console.log(`house ${sid}: ${heard}`) }
}
console.log(`house voices: ${bad} of ${all} lines not perfect`)
