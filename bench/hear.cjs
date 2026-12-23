/**
 * Writes down what a recording says, using Parakeet.
 *
 *   node hear.cjs file.wav [more.wav ...]
 *   node hear.cjs --cut <seconds> in.wav out.wav   also cuts a voice sample
 *
 * --cut ends the sample at the quietest moment near the asked length, so it
 * never stops in the middle of a word, and saves the words beside it.
 */
const path = require('node:path')
const fs = require('node:fs')
const sherpa = require('sherpa-onnx-node')

const m = (...p) => path.join(__dirname, '..', 'models', ...p)

const recognizer = new sherpa.OfflineRecognizer({
  featConfig: { sampleRate: 16000, featureDim: 80 },
  modelConfig: {
    transducer: {
      encoder: m('parakeet', 'encoder.int8.onnx'),
      decoder: m('parakeet', 'decoder.int8.onnx'),
      joiner: m('parakeet', 'joiner.int8.onnx')
    },
    tokens: m('parakeet', 'tokens.txt'),
    modelType: 'nemo_transducer',
    numThreads: 6,
    provider: 'cpu',
    debug: 0
  }
})

function hear(wave) {
  const stream = recognizer.createStream()
  stream.acceptWaveform(wave)
  recognizer.decode(stream)
  return recognizer.getResult(stream).text.trim()
}

/** The index of the quietest 40 ms between two moments. */
function quietest({ samples, sampleRate }, from, to) {
  const width = Math.round(sampleRate * 0.04)
  let best = Math.round(to * sampleRate)
  let least = Infinity
  for (let i = Math.round(from * sampleRate); i < Math.min(to * sampleRate, samples.length - width); i += width) {
    let energy = 0
    for (let j = 0; j < width; j++) energy += samples[i + j] ** 2
    if (energy < least) {
      least = energy
      best = i + width / 2
    }
  }
  return Math.round(best)
}

const args = process.argv.slice(2)
if (args[0] === '--cut') {
  const [, wanted, input, output] = args
  const wave = sherpa.readWave(input)
  const end = quietest(wave, Number(wanted) - 1.2, Number(wanted) + 1.2)
  const cut = { samples: wave.samples.slice(0, end), sampleRate: wave.sampleRate }
  sherpa.writeWave(output, cut)
  const words = hear(cut)
  fs.writeFileSync(output.replace(/\.wav$/, '.txt'), words)
  console.log(`${(end / wave.sampleRate).toFixed(2)}s  ${words}`)
} else {
  for (const file of args) {
    const wave = sherpa.readWave(file)
    const start = performance.now()
    const words = hear(wave)
    const took = (performance.now() - start) / 1000
    const seconds = wave.samples.length / wave.sampleRate
    console.log(`${path.basename(file)}  ${(seconds / took).toFixed(0)}x  ${words}`)
  }
}
