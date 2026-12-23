/**
 * The same lines from both studio voices, for two people.
 *
 *   node compare.cjs ming <threads> [seed]
 *   node compare.cjs omni <steps> [seed]
 *
 * Writes out/ming/<engine><how>-<person>-<line>.wav and says which lines have wrong words.
 */
const { spawn, spawnSync } = require('node:child_process')
const fs = require('node:fs'), path = require('node:path'), sherpa = require('sherpa-onnx-node')

const at = (...p) => path.join(__dirname, ...p)
const [engine, how, seed = '1'] = process.argv.slice(2)
const VOICES = {
  man: { wav: at('out/whole.wav'), said: fs.readFileSync(at('out/whole.txt'), 'utf8').trim() },
  woman: { wav: at('out/fleurs/en_us-13.wav'), said: 'Although three people were inside the house when the car impacted it, none of them were hurt.' }
}
const LINES = [
  "I still catch myself saying hello when I walk past the garden on my way home from work, and I'm not ashamed of it.",
  'Wait, are you serious? You drove all night just to bring me this?',
  "It's not that she didn't want to come; she just couldn't find anyone who would look after the shop.",
  'There was a time when a letter took three weeks to cross the sea, and nobody thought that was slow.'
]
fs.mkdirSync(at('out/ming'), { recursive: true })
const jobs = Object.keys(VOICES).flatMap((voice) => LINES.map((text, i) => ({ voice, text, file: at(`out/ming/${process.env.NAME ?? engine + how}-${voice}-${i}.wav`) })))
// ONLY=man-0,woman-3 repeats just those lines.
const only = process.env.ONLY?.split(',')
if (only) jobs.splice(0, jobs.length, ...jobs.filter(({ file }) => only.some((one) => file.endsWith(`-${one}.wav`))))
const words = (t) => t.toLowerCase().replace(/['’]/g, '').split(/[^\p{L}\p{N}]+/u).filter(Boolean).join(' ')

function report(time) {
  const m = (f) => at('../models/parakeet', f)
  const ear = new sherpa.OfflineRecognizer({
    featConfig: { sampleRate: 16000, featureDim: 80 },
    modelConfig: { transducer: { encoder: m('encoder.int8.onnx'), decoder: m('decoder.int8.onnx'), joiner: m('joiner.int8.onnx') }, tokens: m('tokens.txt'), modelType: 'nemo_transducer', numThreads: 4, provider: 'cpu', debug: 0 }
  })
  let bad = 0, length = 0
  for (const { text, file } of jobs) {
    const w = sherpa.readWave(file), padded = new Float32Array(w.samples.length + 4 * w.sampleRate)
    padded.set(w.samples, 2 * w.sampleRate)
    const stream = ear.createStream()
    stream.acceptWaveform({ samples: padded, sampleRate: w.sampleRate })
    ear.decode(stream)
    const heard = ear.getResult(stream).text
    length += w.samples.length / w.sampleRate
    if (words(heard) === words(text)) continue
    bad++
    console.log(`  ${path.basename(file)}: ${heard}`)
  }
  console.log(`RESULT ${engine} ${how}: ${bad} of ${jobs.length} lines not perfect, ${(time / length).toFixed(2)} s for a second of speech (${length.toFixed(0)} s made)`)
}

function ming() {
  let time = 0
  for (const { voice, text, file } of jobs) {
    const { wav, said } = VOICES[voice]
    const { stdout, stderr, status } = spawnSync(
      at('src/audiocpp-bin/audiocpp_cli.exe'),
      ['--family', 'ming3_tts', '--task', 'clon', '--backend', 'cpu', '--threads', how, '--model', at('../models/ming/ming-q8_0.gguf'), '--voice-ref', wav,
        '--request-option', `reference_text=${said}`, '--request-option', 'language=en', '--request-option', `seed=${seed}`, '--text', text, '--out', file, '--log'],
      { encoding: 'utf8' }
    )
    if (status) throw new Error(stderr.slice(-400))
    // Without loading the model, which the app would do once.
    time += Number(/session\.wall_ms ([\d.]+)/.exec(stdout + stderr)?.[1]) / 1000
  }
  report(time)
}

function omni() {
  const child = spawn(at('../native/bin/calliope-voice.exe'), ['--model', at(`../models/omnivoice/omnivoice-base-${process.env.BASE ?? 'Q4_K_M'}.gguf`), '--codec', at('../models/omnivoice/omnivoice-tokenizer-Q8_0.gguf')], { stdio: ['pipe', 'pipe', 'ignore'] })
  const learn = Object.entries(VOICES).map(([name, { wav }]) => ({ do: 'learn', wav, out: at(`out/ming/${name}.rvq`) }))
  const speak = jobs.map(({ text, voice }) => ({ do: 'speak', text, lang: 'en', steps: Number(how), seed: Number(seed), pace: Number(process.env.PACE ?? 85), voice: at(`out/ming/${voice}.rvq`), said: VOICES[voice].said }))
  const asks = [...learn, ...speak]
  let index = -1, held = Buffer.alloc(0), sound = null, started = 0, time = 0
  const next = () => {
    if (++index === asks.length) return child.stdin.end()
    started = performance.now()
    child.stdin.write(JSON.stringify({ id: index + 1, ...asks[index] }) + '\n')
  }
  child.stdout.on('data', (piece) => {
    held = Buffer.concat([held, piece])
    for (;;) {
      if (sound) {
        if (held.length < sound.samples * 4) return
        const samples = new Float32Array(sound.samples)
        Buffer.from(samples.buffer).set(held.subarray(0, sound.samples * 4))
        sherpa.writeWave(jobs[index - learn.length].file, { samples, sampleRate: sound.rate })
        held = held.subarray(sound.samples * 4)
        sound = null
        time += (performance.now() - started) / 1000
        next()
        continue
      }
      const end = held.indexOf(10)
      if (end < 0) return
      const said = JSON.parse(held.subarray(0, end))
      held = held.subarray(end + 1)
      // A spoken line ends with its sound, a learned voice with "done".
      if (said.type === 'ready' || (said.type === 'done' && index < learn.length)) next()
      else if (said.type === 'audio') sound = said
      else if (said.type === 'failed') { console.log(said); next() }
    }
  })
  child.on('exit', () => report(time))
}

engine === 'ming' ? ming() : omni()
