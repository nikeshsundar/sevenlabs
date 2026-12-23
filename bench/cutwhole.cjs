/** Cuts a voice sample from whole sentences: node cutwhole.cjs in.wav out.wav */
const path = require('node:path'), fs = require('node:fs'), sherpa = require('sherpa-onnx-node')
const m = (...p) => path.join(__dirname, '..', 'models', 'parakeet', ...p)
const r = new sherpa.OfflineRecognizer({ featConfig: { sampleRate: 16000, featureDim: 80 }, modelConfig: { transducer: { encoder: m('encoder.int8.onnx'), decoder: m('decoder.int8.onnx'), joiner: m('joiner.int8.onnx') }, tokens: m('tokens.txt'), modelType: 'nemo_transducer', numThreads: 6, provider: 'cpu', debug: 0 } })
const wave = sherpa.readWave(process.argv[2]), s = r.createStream()
s.acceptWaveform(wave); r.decode(s)
const { tokens, timestamps, durations } = r.getResult(s)
const sentences = []; let now = null
tokens.forEach((token, i) => {
  now ??= { from: timestamps[i], text: '' }
  now.text += token; now.to = timestamps[i] + (durations?.[i] ?? 0.08)
  if (/[.?!]$/.test(token)) { sentences.push(now); now = null }
})
console.log(sentences.map((x) => `${x.from.toFixed(2)}-${x.to.toFixed(2)} ${x.text.trim()}`).join('\n'))
let best = null
for (let a = 0; a < sentences.length; a++) for (let b = a; b < sentences.length; b++) {
  const long = sentences[b].to - sentences[a].from
  const words = sentences.slice(a, b + 1).map((x) => x.text).join(' ')
  const cost = Math.abs(long - 6.5) + 5 * (words.match(/\b(uh|um|er|hmm|mm)\b/gi) ?? []).length
  if (long >= 3 && long <= 9 && (!best || cost < best.cost)) best = { a, b, long, cost }
}
const from = Math.max(0, sentences[best.a].from - 0.12), to = sentences[best.b].to + 0.15
fs.writeFileSync(process.argv[3].replace(/\.wav$/, '.txt'), sentences.slice(best.a, best.b + 1).map((x) => x.text.trim()).join(' '))
sherpa.writeWave(process.argv[3], { samples: wave.samples.slice(Math.round(from * wave.sampleRate), Math.round(to * wave.sampleRate)), sampleRate: wave.sampleRate })
console.log('chose', (to - from).toFixed(2), 's:', fs.readFileSync(process.argv[3].replace(/\.wav$/, '.txt'), 'utf8'))
