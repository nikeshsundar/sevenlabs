/** Does a second reading differ from the first? */
const path = require('node:path'), s = require('sherpa-onnx-node')
const at = (...p) => path.join(__dirname, '..', 'models', ...p)
const n = (f) => at('supertonic', f)
const tts = new s.OfflineTts({ model: { supertonic: { durationPredictor: n('duration_predictor.int8.onnx'), textEncoder: n('text_encoder.int8.onnx'), vectorEstimator: n('vector_estimator.int8.onnx'), vocoder: n('vocoder.int8.onnx'), ttsJson: n('tts.json'), unicodeIndexer: n('unicode_indexer.bin'), voiceStyle: n('voice.bin') }, numThreads: 4, provider: 'cpu', debug: false }, maxNumSentences: 1 })
const make = (extra) => tts.generate({ text: 'The lamps are lit.', enableExternalBuffer: false, generationConfig: new s.GenerationConfig({ sid: 0, speed: 1, numSteps: 8, extra: { lang: 'en', ...extra } }) }).samples
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i])
const [a, b, c, d, e] = [make({}), make({}), make({ seed: 1 }), make({ seed: 1 }), make({ seed: 2 })]
console.log({ plainTwiceSame: same(a, b), seedTwiceSame: same(c, d), otherSeedSame: same(c, e), lengths: [a, b, c, d, e].map((x) => x.length) })
