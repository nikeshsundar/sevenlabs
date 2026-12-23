/** Two house voices at the old and the new speed. */
const path = require('node:path'), s = require('sherpa-onnx-node')
const n = (f) => path.join(__dirname, '../models/supertonic', f)
const tts = new s.OfflineTts({ model: { supertonic: { durationPredictor: n('duration_predictor.int8.onnx'), textEncoder: n('text_encoder.int8.onnx'), vectorEstimator: n('vector_estimator.int8.onnx'), vocoder: n('vocoder.int8.onnx'), ttsJson: n('tts.json'), unicodeIndexer: n('unicode_indexer.bin'), voiceStyle: n('voice.bin') }, numThreads: 4, provider: 'cpu', debug: false }, maxNumSentences: 1 })
const LINES = ['My grandfather kept bees behind the house, and he talked to them every single morning.', "It's not that she didn't want to come; she just couldn't find anyone who would look after the shop."]
for (const [name, speed] of [['before', 1], ['after', 74 / 84]]) for (const [who, sid] of [['thalia', 0], ['orpheus', 5]]) LINES.forEach((text, i) => {
  const a = tts.generate({ text, enableExternalBuffer: false, generationConfig: new s.GenerationConfig({ sid, speed, numSteps: 8, extra: { lang: 'en', seed: 1 } }) })
  s.writeWave(path.join(__dirname, `out/ming/house-${name}-${who}-${i}.wav`), { samples: a.samples, sampleRate: a.sampleRate })
})
