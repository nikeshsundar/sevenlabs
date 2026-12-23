/**
 * How fast and how clearly do recordings speak?
 *
 *   node clear.cjs list.json      [{ "file": "a.wav", "text": "what it says", "group": "x" }, ...]
 *
 * Words a minute counts the time from the first sound to the last. Clearness is
 * judged by Omnilingual, which writes letter by letter what it hears. Parakeet
 * knows English too well: it guesses the right word behind a slurred one.
 */
const path = require('node:path'), fs = require('node:fs'), s = require('sherpa-onnx-node')
const at = (...p) => path.join(__dirname, ...p)
const list = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')), verbose = process.argv[3] === '-v'
const ear = new s.OfflineRecognizer({ featConfig: { sampleRate: 16000, featureDim: 80 }, modelConfig: { omnilingual: { model: at('../models/omnilingual/any.onnx') }, tokens: at('../models/omnilingual/tokens.txt'), numThreads: 6, provider: 'cpu', debug: 0 } })
const letters = (t) => [...t.toLowerCase().replace(/[^\p{L}]/gu, '')]
const dist = (a, b) => { let row = [0, ...b.map((_, i) => i + 1)]; a.forEach((x, i) => { const n = [i + 1]; b.forEach((y, j) => n.push(Math.min(row[j + 1] + 1, n[j] + 1, row[j] + (x === y ? 0 : 1)))); row = n }); return row.at(-1) }
const groups = {}
for (const { file, text, group } of list) {
  const w = s.readWave(at(file)), width = Math.round(w.sampleRate / 50), levels = []
  for (let i = 0; i + width <= w.samples.length; i += width) { let e = 0; for (let k = 0; k < width; k++) e += w.samples[i + k] ** 2; levels.push(Math.sqrt(e / width)) }
  const limit = Math.max(...levels) * 0.05, first = levels.findIndex((l) => l > limit), last = levels.findLastIndex((l) => l > limit)
  const seconds = (last - first + 1) / 50
  const p = new Float32Array(w.samples.length + w.sampleRate); p.set(w.samples, w.sampleRate / 2)
  const st = ear.createStream(); st.acceptWaveform({ samples: p, sampleRate: w.sampleRate }); ear.decode(st)
  const heard = ear.getResult(st).text, wrong = dist(letters(heard), letters(text)), g = (groups[group] ??= { words: 0, seconds: 0, wrong: 0, letters: 0, lines: 0 })
  g.words += text.split(/\s+/).length; g.seconds += seconds; g.wrong += wrong; g.letters += letters(text).length; g.lines++
  if (verbose) console.log(`  ${path.basename(file)} ${((60 * text.split(/\s+/).length) / seconds).toFixed(0)} wpm, ${((100 * wrong) / letters(text).length).toFixed(0)}% | ${heard}`)
}
for (const [name, g] of Object.entries(groups)) console.log(`== ${name.padEnd(26)} ${((60 * g.words) / g.seconds).toFixed(0)} words a minute, ${((100 * g.wrong) / g.letters).toFixed(1)}% of letters unclear (${g.lines})`)
