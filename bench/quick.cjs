/** Which quick engine sounds like the person? node quick.cjs */
const path = require('node:path'), fs = require('node:fs'), s = require('sherpa-onnx-node')
const at = (...p) => path.join(__dirname, '..', 'models', ...p)
const z = (f) => at('zipvoice', f)
const files = fs.readdirSync(at('zipvoice'))
const pick = (re) => z(files.filter((f) => re.test(f)).sort((a, b) => /int8/.test(b) - /int8/.test(a))[0])
const tts = new s.OfflineTts({ model: { zipvoice: { tokens: z('tokens.txt'), encoder: pick(/encoder.*onnx$/), decoder: pick(/decoder.*onnx$/), dataDir: z('espeak-ng-data'), lexicon: fs.existsSync(z('lexicon.txt')) ? z('lexicon.txt') : '', vocoder: at('vocoder-vocos-24khz.onnx') }, numThreads: 4, provider: 'cpu', debug: false }, maxNumSentences: 1 })
const wave = s.readWave(path.join(__dirname, 'out/whole.wav'))
const said = fs.readFileSync(path.join(__dirname, 'out/whole.txt'), 'utf8')
const lines = ['The lamps are lit, and there is a story to tell.', 'The train leaves platform four at six forty-five, and the ticket costs three hundred and twenty rupees.']
for (const steps of [4, 8]) lines.forEach((text, i) => {
  const t = performance.now()
  const a = tts.generate({ text, enableExternalBuffer: false, generationConfig: new s.GenerationConfig({ speed: 1, referenceAudio: wave.samples, referenceSampleRate: wave.sampleRate, referenceText: said, numSteps: steps, extra: { min_char_in_sentence: 10 } }) })
  s.writeWave(path.join(__dirname, `out/zip-${steps}-${i}.wav`), { samples: a.samples, sampleRate: a.sampleRate })
  console.log(`zipvoice ${steps} steps: ${(a.samples.length / a.sampleRate).toFixed(1)}s of speech in ${((performance.now() - t) / 1000).toFixed(1)}s`)
})
