/** How often does a line go wrong? node study.cjs <base> <steps> [seeds] */
const { spawn } = require('node:child_process')
const path = require('node:path'), fs = require('node:fs')
const sherpa = require('sherpa-onnx-node')
const at = (...p) => path.join(__dirname, ...p)
const LINES = [
  'The lamps are lit, and there is a story to tell.',
  'Nobody in the village could remember when the bridge was built.',
  'She folded the letter twice and put it back in the drawer.',
  'We should leave before the rain starts, or we will miss the last bus.',
  'Is there anything else you would like me to read to you tonight?',
  'His brother laughed so loudly that the birds flew off the roof.'
]
const [base, steps, seeds, speed] = [process.argv[2], Number(process.argv[3]), Number(process.argv[4] ?? 4), Number(process.argv[5] ?? 1)]
const letters = (t) => [...t.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')]
const wrong = (a, b) => { let row = [0, ...b.map((_, i) => i + 1)]; a.forEach((x, i) => { const up = [i + 1]; b.forEach((y, j) => up.push(Math.min(row[j + 1] + 1, up[j] + 1, row[j] + (x === y ? 0 : 1)))); row = up }); return row.at(-1) }
const child = spawn(at('../native/bin/calliope-voice.exe'), ['--model', at(`../models/omnivoice/omnivoice-base-${base}.gguf`), '--codec', at('../models/omnivoice/omnivoice-tokenizer-Q8_0.gguf')], { stdio: ['pipe', 'pipe', 'ignore'] })
const said = fs.readFileSync(at('out/whole.txt'), 'utf8')
const jobs = LINES.flatMap((text) => Array.from({ length: seeds }, (_, i) => ({ text, seed: i + 1 })))
let index = 0, held = Buffer.alloc(0), sound = null, started = 0, time = 0
const next = () => {
  if (index === jobs.length) return child.stdin.end()
  started = performance.now()
  child.stdin.write(JSON.stringify({ id: index + 1, do: 'speak', ...jobs[index], lang: 'en', voice: at('out/whole.rvq'), said, steps, speed }) + '\n')
}
child.stdout.on('data', (piece) => {
  held = Buffer.concat([held, piece])
  for (;;) {
    if (sound) {
      if (held.length < sound.samples * 4) return
      const samples = new Float32Array(sound.samples)
      Buffer.from(samples.buffer).set(held.subarray(0, sound.samples * 4))
      Object.assign(jobs[index], { samples, rate: sound.rate })
      held = held.subarray(sound.samples * 4); sound = null
      time += performance.now() - started; index++; next()
      continue
    }
    const end = held.indexOf(10)
    if (end < 0) return
    const said = JSON.parse(held.subarray(0, end)); held = held.subarray(end + 1)
    if (said.type === 'ready') next()
    else if (said.type === 'audio') sound = said
    else if (said.type === 'failed') { console.log('failed', said.why); index++; next() }
  }
})
child.on('exit', () => {
  const m = (f) => at('../models/parakeet', f)
  const ear = new sherpa.OfflineRecognizer({ featConfig: { sampleRate: 16000, featureDim: 80 }, modelConfig: { transducer: { encoder: m('encoder.int8.onnx'), decoder: m('decoder.int8.onnx'), joiner: m('joiner.int8.onnx') }, tokens: m('tokens.txt'), modelType: 'nemo_transducer', numThreads: 4, provider: 'cpu', debug: 0 } })
  let bad = 0, errors = 0, all = 0, length = 0
  for (const { text, seed, samples, rate } of jobs) {
    if (!samples) continue
    const padded = new Float32Array(samples.length + rate); padded.set(samples, rate / 2)
    const stream = ear.createStream(); stream.acceptWaveform({ samples: padded, sampleRate: rate }); ear.decode(stream)
    const heard = ear.getResult(stream).text, count = wrong(letters(heard), letters(text))
    errors += count; all += letters(text).length; length += samples.length / rate
    if (count) { bad++; console.log(`   ${base} ${steps} seed ${seed}: ${heard}`) }
  }
  console.log(`${base} ${steps} steps, speed ${speed}: ${bad} of ${jobs.length} lines not perfect, ${((100 * errors) / all).toFixed(1)}% of letters wrong, ${(time / 1000 / length).toFixed(2)}x the length of the speech`)
})
