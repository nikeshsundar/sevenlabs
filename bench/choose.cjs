/** Accuracy on many people, and silence on cuts of their speech. node choose.cjs <lang> <pad:noise,...> */
const path = require('node:path'), fs = require('node:fs'), s = require('sherpa-onnx-node')
const m = (f) => path.join(__dirname, '../models/parakeet', f)
const ear = new s.OfflineRecognizer({ featConfig: { sampleRate: 16000, featureDim: 80 }, modelConfig: { transducer: { encoder: m('encoder.int8.onnx'), decoder: m('decoder.int8.onnx'), joiner: m('joiner.int8.onnx') }, tokens: m('tokens.txt'), modelType: 'nemo_transducer', numThreads: 3, provider: 'cpu', debug: 0 } })
const [lang, list] = process.argv.slice(2), folder = path.join(__dirname, 'out/fleurs')
const texts = Object.entries(JSON.parse(fs.readFileSync(path.join(folder, `${lang}.json`), 'utf8')))
const waves = texts.map(([name, text]) => ({ text, x: s.readWave(path.join(folder, name)).samples }))
let seed = 11
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
const cuts = waves.map(({ x }) => { const n = Math.min(x.length, (4 + 3 * random()) * 16000), start = Math.floor(random() * (x.length - n)); return x.slice(start, start + n) })
const words = (t) => t.toLowerCase().replace(/['’]/g, '').split(/[^\p{L}\p{N}]+/u).filter(Boolean)
const dist = (a, b) => { let row = [0, ...b.map((_, i) => i + 1)]; a.forEach((x, i) => { const n = [i + 1]; b.forEach((y, j) => n.push(Math.min(row[j + 1] + 1, n[j] + 1, row[j] + (x === y ? 0 : 1)))); row = n }); return row.at(-1) }
for (const [quiet, noise] of list.split(',').map((one) => one.split(':').map(Number))) {
  const hear = (x) => {
    const at = Math.round(quiet * 16000), p = new Float32Array(x.length + 2 * at); p.set(x, at)
    if (noise) for (let i = 0; i < p.length; i++) p[i] += (random() + random() - 1) * noise
    const st = ear.createStream(); st.acceptWaveform({ samples: p, sampleRate: 16000 }); ear.decode(st); return ear.getResult(st).text.trim()
  }
  let wrong = 0, all = 0, silent = 0, silentCuts = 0
  for (const { text, x } of waves) { const said = hear(x); if (!said) silent++; wrong += dist(words(said), words(text)); all += words(text).length }
  for (const x of cuts) if (!hear(x)) silentCuts++
  console.log(`pad ${quiet} noise ${noise}: ${((100 * wrong) / all).toFixed(1)}% of words wrong, nothing in ${silent} of ${waves.length}, nothing in ${silentCuts} of ${cuts.length} cuts`)
}
