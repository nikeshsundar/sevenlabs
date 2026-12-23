/**
 * Starts the packaged app and has it speak, invent a voice, speak with that, and
 * write down what it said itself:
 *
 *   npm run package && npm run test:package
 *
 * Its window shows for a minute. It uses a profile of its own.
 */
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const PORT = 9713
const profile = mkdtempSync(join(tmpdir(), 'calliope-package-'))
const wait = (ms) => new Promise((done) => setTimeout(done, ms))
const app = spawn('dist/win-unpacked/Calliope.exe', [`--user-data-dir=${profile}`, `--remote-debugging-port=${PORT}`, '--mute-audio'], { stdio: 'ignore' })
const started = performance.now()
const since = () => `${((performance.now() - started) / 1000).toFixed(1)}s`

try {
  let page
  for (let i = 0; i < 300 && !page; i++) {
    await wait(200)
    page = await fetch(`http://127.0.0.1:${PORT}/json`).then(async (r) => (await r.json()).find((one) => one.url.includes('index.html')), () => null)
  }
  assert.ok(page, 'The window never came')
  const socket = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((done) => (socket.onopen = done))
  let count = 0
  const asked = new Map()
  socket.onmessage = ({ data }) => {
    const { id, result } = JSON.parse(data)
    asked.get(id)?.(result)
  }
  const send = (method, params = {}) => new Promise((done) => (asked.set(++count, done), socket.send(JSON.stringify({ id: count, method, params }))))
  const run = async (code) => {
    const { result, exceptionDetails } = await send('Runtime.evaluate', { expression: `(async () => { ${code} })()`, awaitPromise: true, returnByValue: true, userGesture: true })
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text)
    return result.value
  }
  const until = async (code) => {
    for (let i = 0; i < 900; i++) {
      if (await run(`return ${code}`)) return
      await wait(100)
    }
    throw new Error(`Waited in vain for ${code}: ${await run('return document.querySelector(".page:not([hidden])").innerText')}`)
  }
  const speak = async (text) => {
    await run(`const text = document.getElementById('text'); text.value = ${JSON.stringify(text)}; text.dispatchEvent(new Event('input')); document.getElementById('play').click()`)
    await until(`document.querySelector('.line.failed') || !document.getElementById('save-sound').disabled`)
    assert.equal(await run(`return document.querySelectorAll('.line.failed').length`), 0, await run(`return document.getElementById('speak-status').textContent`))
  }

  /** Says it once more, as a file, and has the app listen to that. */
  const check = async (text, lang, ear) => {
    await run(`
      const { samples, rate } = await window.calliope.say({ id: crypto.randomUUID(), text: ${JSON.stringify(text)}, lang: '${lang}', voice: document.getElementById('voice').value, speed: 1, quality: 'best', seed: 1 })
      const view = new DataView(new ArrayBuffer(44 + samples.length * 2))
      const word = (at, letters) => [...letters].forEach((one, i) => view.setUint8(at + i, one.charCodeAt(0)))
      word(0, 'RIFF'); view.setUint32(4, 36 + samples.length * 2, true); word(8, 'WAVEfmt '); view.setUint32(16, 16, true)
      view.setUint16(20, 1, true); view.setUint16(22, 1, true); view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true)
      view.setUint16(32, 2, true); view.setUint16(34, 16, true); word(36, 'data'); view.setUint32(40, samples.length * 2, true)
      samples.forEach((one, i) => view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, one)) * 32767, true))
      const again = document.getElementById('another-file')
      document.querySelector('[data-page=transcribe]').click()
      if (again.offsetParent) again.click()
      const select = document.querySelector('#transcribe .ear')
      select.value = '${ear}'
      select.dispatchEvent(new Event('change'))
      const files = new DataTransfer()
      files.items.add(new File([view], 'check.wav'))
      const field = document.getElementById('sound-file')
      field.files = files.files
      field.dispatchEvent(new Event('change'))`)
    await until(`!document.getElementById('heard').hidden || /did not hear|cannot/.test(document.getElementById('hear-status').textContent)`)
    const heard = await run(`return [...document.querySelectorAll('.captions .script')].map((one) => one.textContent).join(' ')`)
    const words = (line) => line.normalize('NFC').toLowerCase().match(/[\p{L}\p{M}]+/gu) ?? []
    const right = words(text).filter((one) => words(heard).includes(one)).length
    console.log(`   heard: ${heard}`)
    // The listener itself may get a word wrong.
    assert.ok(right >= words(text).length - 2, `Only ${right} words are right`)
    await run(`document.querySelector('[data-page=speak]').click()`)
  }

  await until(`document.body.classList.contains('loaded')`)
  console.log(`open after ${since()}`)
  assert.ok(existsSync(join(profile, 'voices')), 'It does not use the profile of this test')
  const ENGLISH = 'The lamps are lit, and there is a story to tell.'
  await speak(ENGLISH)
  console.log(`a house voice has spoken after ${since()}`)
  await check(ENGLISH, 'en', 'europe')
  await run(`document.querySelector('[data-page=voices]').click(); document.getElementById('invent').click()`)
  await until(`!document.getElementById('keeper').hidden`)
  await run(`document.getElementById('voice-name').value = 'Asha'; document.querySelector('#keeper .main').click()`)
  await until(`!document.getElementById('speak').hidden`)
  await run(`document.getElementById('edit').click()`)
  const TAMIL = 'வணக்கம், இன்று வானிலை மிகவும் நன்றாக இருக்கிறது.'
  await speak(TAMIL)
  console.log(`an invented voice has spoken Tamil after ${since()}`)
  const { data } = await send('Page.captureScreenshot', { format: 'png' })
  writeFileSync('bench/out/shots/package.png', Buffer.from(data, 'base64'))
  await check(TAMIL, 'ta', 'tamil')
  console.log('PASSED')
} catch (error) {
  console.log('FAILED:', error)
  process.exitCode = 1
} finally {
  app.kill()
  await wait(1500)
  rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 })
}
