/** Says one line in every built-in voice and guesses how high each one is. */
const path = require('node:path')
const sherpa = require('sherpa-onnx-node')
const m = (name) => path.join(__dirname, '..', 'models', 'supertonic', name)
const tts = new sherpa.OfflineTts({ model: { supertonic: { durationPredictor: m('duration_predictor.int8.onnx'), textEncoder: m('text_encoder.int8.onnx'), vectorEstimator: m('vector_estimator.int8.onnx'), vocoder: m('vocoder.int8.onnx'), ttsJson: m('tts.json'), unicodeIndexer: m('unicode_indexer.bin'), voiceStyle: m('voice.bin') }, numThreads: 4, provider: 'cpu', debug: false }, maxNumSentences: 1 })
console.log('voices', tts.numSpeakers, 'rate', tts.sampleRate)
function pitch(samples, rate) {
  const found = [], width = Math.round(rate * 0.04)
  for (let at = 0; at + width * 2 < samples.length; at += width) {
    let energy = 0
    for (let i = 0; i < width; i++) energy += samples[at + i] ** 2
    if (energy / width < 1e-3) continue
    let best = 0, lag = 0
    for (let l = Math.round(rate / 350); l < rate / 65; l += 2) {
      let sum = 0, other = 0
      for (let i = 0; i < width; i += 2) { sum += samples[at + i] * samples[at + i + l]; other += samples[at + i + l] ** 2 }
      const score = sum / Math.sqrt((energy / 2) * other + 1e-9)
      if (score > best * 1.03) { best = score; lag = l }
    }
    if (best > 0.7) found.push(rate / lag)
  }
  found.sort((a, b) => a - b)
  return found[found.length >> 1] ?? 0
}
for (let sid = 0; sid < tts.numSpeakers; sid++) {
  const audio = tts.generate({ text: 'Good evening. The lamps are lit, and there is a story to tell.', generationConfig: new sherpa.GenerationConfig({ sid, speed: 1.05, numSteps: 8, extra: { lang: 'en' } }) })
  sherpa.writeWave(path.join(__dirname, 'out', `voice-${sid}.wav`), audio)
  console.log(sid, `${pitch(audio.samples, audio.sampleRate).toFixed(0)} Hz`, `${(audio.samples.length / audio.sampleRate).toFixed(1)}s`)
}
