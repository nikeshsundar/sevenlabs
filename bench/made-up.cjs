/** Why do invented voices sound bad? node made-up.cjs <name> <steps> <style|-> */
const { spawn } = require('node:child_process')
const path = require('node:path'), sherpa = require('sherpa-onnx-node')
const at = (...p) => path.join(__dirname, ...p)
const [name, steps, style] = [process.argv[2], Number(process.argv[3]), process.argv[4] === '-' ? '' : process.argv[4]]
const base = process.env.BASE ?? 'Q4_K_M'
const child = spawn(at('../native/bin/calliope-voice.exe'), ['--model', at(`../models/omnivoice/omnivoice-base-${base}.gguf`), '--codec', at('../models/omnivoice/omnivoice-tokenizer-Q8_0.gguf')], { stdio: ['pipe', 'pipe', 'ignore'] })
const jobs = (process.env.SEEDS ?? '12,13,14').split(',').map(Number)
let index = 0, held = Buffer.alloc(0), sound = null
const next = () => index === jobs.length ? child.stdin.end() : child.stdin.write(JSON.stringify({ id: index + 1, do: 'speak', text: process.env.TEXT ?? 'Long ago, people sat around the fire and told each other where the stars come from.', lang: 'en', steps, seed: jobs[index], style }) + '\n')
child.stdout.on('data', (piece) => {
  held = Buffer.concat([held, piece])
  for (;;) {
    if (sound) {
      if (held.length < sound.samples * 4) return
      const samples = new Float32Array(sound.samples)
      Buffer.from(samples.buffer).set(held.subarray(0, sound.samples * 4))
      sherpa.writeWave(at(`out/mu-${name}-${jobs[index]}.wav`), { samples, sampleRate: sound.rate })
      held = held.subarray(sound.samples * 4); sound = null; index++; next(); continue
    }
    const end = held.indexOf(10)
    if (end < 0) return
    const said = JSON.parse(held.subarray(0, end)); held = held.subarray(end + 1)
    if (said.type === 'ready') next()
    else if (said.type === 'audio') sound = said
    else if (said.type === 'failed') { console.log('failed', said.why); index++; next() }
  }
})
