/**
 * Films the app for the README: npm run film
 *
 * The clock of the page is ours. Every frame waits until it is drawn, so the
 * film runs smoothly on any computer, and the sound is put together afterwards
 * from exactly what was played and when. Nothing else is made up.
 */
const fs = require('node:fs')
const path = require('node:path')

const RATE = 25
const TAMIL = 'வணக்கம். இந்தக் குரல் யாருக்கும் சொந்தமில்லை. இது இப்போதுதான் பிறந்தது.'

/** Runs in the page. From then on time passes only when step() is called. */
const CLOCK = `
  let now = 0
  const waiting = [], sounds = window.filmSounds = []
  Object.defineProperty(BaseAudioContext.prototype, 'currentTime', { get: () => now })
  window.requestAnimationFrame = (call) => waiting.push(call)
  AudioBufferSourceNode.prototype.start = function (when = 0, from = 0) {
    sounds.push({ node: this, at: when, from, until: when + this.buffer.duration - from, over: false })
  }
  AudioBufferSourceNode.prototype.stop = function () {
    const sound = sounds.find((one) => one.node === this)
    if (sound && !sound.over) Object.assign(sound, { over: true, until: Math.min(sound.until, now) })
  }
  window.step = (seconds) => {
    now += seconds
    for (const move of document.getAnimations()) {
      move.pause()
      move.currentTime = Number(move.currentTime) + seconds * 1000
      if (move.currentTime >= move.effect.getComputedTiming().endTime) move.finish()
    }
    for (const sound of [...sounds]) if (!sound.over && now >= sound.until) { sound.over = true; sound.node.onended?.() }
    for (const call of waiting.splice(0)) call(now * 1000)
  }
  window.filmTime = () => now
`

module.exports = async ({ run, until, window, log, wait }) => {
  const folder = path.join(__dirname, '../../bench/out/film')
  fs.rmSync(folder, { recursive: true, force: true })
  fs.mkdirSync(folder, { recursive: true })
  const choose = (id, value) => run(`const field = document.getElementById('${id}'); field.value = '${value}'; field.dispatchEvent(new Event('change'))`)
  const page = (name) => run(`document.querySelector('[data-page=${name}]').click()`)
  const press = (id) => run(`document.getElementById('${id}').click()`)
  const write = (text) => run(`const edit = document.getElementById('edit'); if (!edit.hidden) edit.click(); const text = document.getElementById('text'); text.value = ${JSON.stringify(text)}; text.dispatchEvent(new Event('input'))`)
  const ready = () => until(`!document.getElementById('save-sound').disabled`)

  // Before the camera runs: a voice that nobody has, and what the voices will say.
  await run(CLOCK)
  await page('voices')
  await choose('invent-accent', 'indian accent')
  await press('invent')
  await until(`!document.getElementById('keeper').hidden`)
  await run(`document.getElementById('voice-name').value = 'Asha'; document.querySelector('#keeper .main').click()`)
  await until(`!document.getElementById('speak').hidden`)
  const asha = await run(`return document.getElementById('voice').value`)
  await write(TAMIL)
  await press('play')
  await ready()
  log('the invented voice has said its line')
  await run(`if (document.getElementById('play').textContent === 'Pause') document.getElementById('play').click()`)
  await choose('voice', 'house-0')
  await write('')
  await press('example')
  await ready()
  for (const voice of ['house-8', 'house-0']) {
    await choose('voice', voice)
    await ready()
  }
  await run(`if (document.getElementById('play').textContent === 'Pause') document.getElementById('play').click(); document.getElementById('edit').click(); document.getElementById('text').setSelectionRange(0, 0)`)
  await run(`filmSounds.length = 0; window.filmStart = filmTime()`)

  let frame = 0
  const shoot = async (seconds) => {
    for (let i = 0; i < seconds * RATE; i++) {
      await run(`step(${1 / RATE})`)
      // Twice: the first one may still show the frame before.
      await run(`await new Promise((done) => setTimeout(done, 12))`)
      fs.writeFileSync(path.join(folder, `${String(frame++).padStart(4, '0')}.jpg`), (await window.webContents.capturePage()).toJPEG(95))
    }
  }
  const speaking = () => until(`filmSounds.some((one) => !one.over)`, 60)

  await shoot(0.6)
  await press('play')
  await shoot(4.6)
  await choose('voice', 'house-8')
  await wait(300)
  await run(`if (document.getElementById('play').textContent !== 'Pause') document.getElementById('play').click()`)
  await shoot(4.4)
  await page('voices')
  await run(`document.querySelector('#voices').scrollTop = 0`)
  await shoot(0.7)
  for (const voice of ['house-6', 'house-3']) {
    await run(`filmSounds.forEach((one) => { if (!one.over) one.node.stop() }); document.querySelector('[data-voice="${voice}"]').click()`)
    await speaking()
    await shoot(1.7)
  }
  await run(`filmSounds.forEach((one) => { if (!one.over) one.node.stop() })`)
  await page('speak')
  await choose('voice', asha)
  await write(TAMIL)
  await run(`document.getElementById('text').setSelectionRange(0, 0)`)
  await shoot(0.5)
  await press('play')
  await wait(300)
  await shoot(6.2)

  const sounds = await run(`return filmSounds.map(({ node, at, from, until }) => ({ at: at - filmStart, from, until: until - filmStart, rate: node.buffer.sampleRate, samples: Array.from(node.buffer.getChannelData(0), (x) => Math.round(x * 32767)) }))`)
  fs.writeFileSync(path.join(folder, 'sounds.json'), JSON.stringify({ rate: RATE, frames: frame, sounds }))
  log(`${frame} frames, ${sounds.length} sounds`)
}
