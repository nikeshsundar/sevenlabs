/** Says four different lines at several step counts, for the judges to compare. */
const { spawn } = require('node:child_process')
const path = require('node:path')
const sherpa = require('sherpa-onnx-node')
const at = (...p) => path.join(__dirname, ...p)
const LINES = {
  question: 'Have you ever wondered why the sea looks darker just before it rains?',
  numbers: 'The train leaves platform four at six forty five, and the ticket costs three hundred and twenty rupees.',
  short: 'Not today, thank you.',
  hard: 'Particularly peculiar architecture characterises the sixth-century crypt beneath the cathedral.'
}
const base = process.argv[2] ?? 'Q4_K_M'
const ref = process.argv[4] ?? 'ref6'
const all = (process.argv[3] ?? '8,12,16').split(',').map(Number)
const said = require('node:fs').readFileSync(at(`out/${ref}.txt`), 'utf8')
const child = spawn(at('build/vulkan/calliope-voice.exe'), ['--model', at(`../models/omnivoice/omnivoice-base-${base}.gguf`), '--codec', at('../models/omnivoice/omnivoice-tokenizer-Q8_0.gguf')], { stdio: ['pipe', 'pipe', 'ignore'] })
const jobs = Object.entries(LINES).flatMap(([name, text]) => all.map((steps) => ({ name, text, steps })))
let held = Buffer.alloc(0), sound = null, started = 0
const next = () => {
  if (!jobs.length) return child.stdin.end()
  started = performance.now()
  child.stdin.write(JSON.stringify({ id: jobs.length, do: 'speak', text: jobs[0].text, lang: 'en', voice: at(`out/${ref}.rvq`), said, steps: jobs[0].steps, seed: 7 }) + '\n')
}
child.stdout.on('data', (piece) => {
  held = Buffer.concat([held, piece])
  for (;;) {
    if (sound) {
      if (held.length < sound.samples * 4) return
      const samples = new Float32Array(sound.samples)
      Buffer.from(samples.buffer).set(held.subarray(0, sound.samples * 4))
      held = held.subarray(sound.samples * 4)
      const { name, steps } = jobs.shift()
      const took = (performance.now() - started) / 1000, long = samples.length / sound.rate
      sherpa.writeWave(at('out', `sweep-${ref}-${name}-${String(steps).padStart(2, '0')}.wav`), { samples, sampleRate: sound.rate })
      console.log(`${name} ${steps} steps: ${long.toFixed(1)}s of speech in ${took.toFixed(1)}s`)
      sound = null
      next()
      continue
    }
    const end = held.indexOf(10)
    if (end < 0) return
    const answer = JSON.parse(held.subarray(0, end))
    held = held.subarray(end + 1)
    if (answer.type === 'ready') next()
    if (answer.type === 'audio') sound = answer
    if (answer.type === 'failed') { console.log(answer); process.exit(1) }
  }
})
