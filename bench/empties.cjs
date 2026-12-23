/**
 * How often does Parakeet write nothing for clear speech, and what helps?
 *
 *   node empties.cjs <talk at 16 kHz, raw floats> <cuts> <noise,noise,...> [pad seconds]
 */
const path = require('node:path'), fs = require('node:fs'), s = require('sherpa-onnx-node')
const m = (f) => path.join(__dirname, '../models/parakeet', f)
const ear = new s.OfflineRecognizer({ featConfig: { sampleRate: 16000, featureDim: 80 }, modelConfig: { transducer: { encoder: m('encoder.int8.onnx'), decoder: m('decoder.int8.onnx'), joiner: m('joiner.int8.onnx') }, tokens: m('tokens.txt'), modelType: 'nemo_transducer', numThreads: 4, provider: 'cpu', debug: 0 } })
const bytes = fs.readFileSync(process.argv[2])
const all = new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length))
const [cuts, noises, quiet] = [Number(process.argv[3]), process.argv[4].split(',').map(Number), Number(process.argv[5] ?? 0.4)]
let seed = 7
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
const places = Array.from({ length: cuts }, () => { const seconds = 4 + 3 * random(); return [Math.floor(random() * (all.length - seconds * 16000)), seconds] })
for (const noise of noises) {
  let empty = 0, words = 0
  for (const [start, seconds] of places) {
    const x = all.slice(start, start + seconds * 16000)
    const p = new Float32Array(x.length + 2 * Math.round(quiet * 16000)); p.set(x, Math.round(quiet * 16000))
    for (let i = 0; i < p.length; i++) p[i] += (random() + random() - 1) * noise
    const st = ear.createStream(); st.acceptWaveform({ samples: p, sampleRate: 16000 }); ear.decode(st)
    const text = ear.getResult(st).text.trim()
    if (!text) empty++
    words += text.split(/\s+/).filter(Boolean).length
  }
  console.log(`noise ${noise}, pad ${quiet}: nothing in ${empty} of ${cuts}, ${words} words`)
}
