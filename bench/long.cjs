/** Does a cloned voice get worse in long lines? node long.cjs <steps> <seed> */
const { spawn } = require('node:child_process')
const fs = require('node:fs'), path = require('node:path'), sherpa = require('sherpa-onnx-node')
const at = (...p) => path.join(__dirname, ...p)
const TEXT = 'My grandfather kept bees behind the house, and he talked to them every single morning. He said they could tell when something was wrong before any of us did. I never believed him, but I still catch myself saying hello when I walk past the garden on my way home from work.'
const [steps, seed] = [Number(process.argv[2]), Number(process.argv[3] ?? 5)]
const cuts = { 87: TEXT.slice(0, 86), 156: TEXT.slice(0, 156), 265: TEXT }
const child = spawn(at('../native/bin/calliope-voice.exe'), ['--model', at('../models/omnivoice/omnivoice-base-Q4_K_M.gguf'), '--codec', at('../models/omnivoice/omnivoice-tokenizer-Q8_0.gguf')], { stdio: ['pipe', 'pipe', 'ignore'] })
const jobs = Object.entries(cuts)
let index = 0, held = Buffer.alloc(0), sound = null, t = 0
const next = () => { if (index === jobs.length) return child.stdin.end(); t = performance.now(); child.stdin.write(JSON.stringify({ id: index + 1, do: 'speak', text: jobs[index][1], lang: 'en', steps, seed, speed: 1.1, voice: at('out/whole.rvq'), said: fs.readFileSync(at('out/whole.txt'), 'utf8') }) + '\n') }
child.stdout.on('data', (piece) => {
  held = Buffer.concat([held, piece])
  for (;;) {
    if (sound) {
      if (held.length < sound.samples * 4) return
      const samples = new Float32Array(sound.samples)
      Buffer.from(samples.buffer).set(held.subarray(0, sound.samples * 4))
      const file = `out/long-${jobs[index][0].padStart(3, '0')}-${String(steps).padStart(2, '0')}-${seed}.wav`
      sherpa.writeWave(at(file), { samples, sampleRate: sound.rate })
      console.log(`${file}: ${(samples.length / sound.rate).toFixed(1)}s in ${((performance.now() - t) / 1000).toFixed(1)}s`)
      held = held.subarray(sound.samples * 4); sound = null; index++; next(); continue
    }
    const end = held.indexOf(10)
    if (end < 0) return
    const said = JSON.parse(held.subarray(0, end)); held = held.subarray(end + 1)
    if (said.type === 'ready') next()
    else if (said.type === 'audio') sound = said
  }
})
