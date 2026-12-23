/**
 * How much recordings sound like the same person as the first one.
 *
 *   node likeness.cjs the-real-voice.wav copy.wav [more.wav ...]
 *
 * 1 is the same recording. Two recordings of one person usually give more than
 * about 0.6, and two different people less than about 0.3.
 */
const path = require('node:path')
const sherpa = require('sherpa-onnx-node')

const extractor = new sherpa.SpeakerEmbeddingExtractor({
  model: path.join(__dirname, '..', 'models', 'judge', 'speaker.onnx'),
  numThreads: 4,
  debug: false
})

function print(file) {
  const wave = sherpa.readWave(file)
  const stream = extractor.createStream()
  stream.acceptWaveform(wave)
  stream.inputFinished?.()
  return extractor.compute(stream)
}

const dot = (a, b) => a.reduce((sum, x, i) => sum + x * b[i], 0)

const [real, ...copies] = process.argv.slice(2)
const voice = print(real)
for (const file of copies) {
  const other = print(file)
  const score = dot(voice, other) / Math.sqrt(dot(voice, voice) * dot(other, other))
  console.log(`${path.basename(file).padEnd(28)} likeness ${score.toFixed(3)}`)
}
