/**
 * Runs the real, built app and tries it out. Out of the way: the windows are
 * outside the screen, nothing is heard, and nothing is really typed.
 *
 * scripts/test-app.mjs starts it, gives it an empty folder and clears that away.
 */
const { app, clipboard, dialog, globalShortcut, nativeTheme } = require('electron')
const fs = require('node:fs')
const path = require('node:path')

const root = path.resolve(__dirname, '../..')
const [work, what, microphone] = process.argv.slice(2)
const shots = path.join(root, 'bench', 'out', 'shots')
fs.mkdirSync(shots, { recursive: true })

app.setAppPath(root)
if (process.env.CALLIOPE_THEME) nativeTheme.themeSource = process.env.CALLIOPE_THEME
app.setPath('userData', path.join(work, 'data'))
app.commandLine.appendSwitch('mute-audio')
app.commandLine.appendSwitch('disable-renderer-backgrounding')
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows')
if (microphone) {
  app.commandLine.appendSwitch('use-fake-device-for-media-stream')
  app.commandLine.appendSwitch('use-file-for-fake-audio-capture', path.resolve(microphone))
}

// Keys go into this list instead of into whatever the person has open.
const typed = []
const held = new Set()
const koffi = require('koffi')
const load = koffi.load
koffi.load = (name) => {
  const library = load(name)
  return {
    func(text) {
      if (text.includes('SendInput')) {
        return (count, inputs) => {
          for (let i = 0; i < count; i += 2) typed.push(String.fromCharCode(inputs.readUInt16LE(i * 40 + 10)))
          return count
        }
      }
      if (text.includes('GetAsyncKeyState')) return (key) => (held.has(key) ? -32768 : 0)
      if (text.includes('GetForegroundWindow')) return () => harness.front
      return library.func(text)
    }
  }
}

const harness = {
  work,
  typed,
  held,
  front: 1,
  window: null,
  pill: null,
  press: null,
  copied: null,
  wait: (ms) => new Promise((done) => setTimeout(done, ms)),
  /** Runs in the page. */
  run: (code) => harness.window.webContents.executeJavaScript(`(async () => { ${code} })()`, true),
  async until(code, seconds = 150) {
    const started = performance.now()
    while (!(await harness.run(`return ${code}`))) {
      if (performance.now() - started > seconds * 1000) throw new Error(`Waited ${seconds}s in vain for: ${code}\n${await harness.run('return document.querySelector(".page:not([hidden])").innerText')}`)
      await harness.wait(60)
    }
    return (performance.now() - started) / 1000
  },
  async shot(name, window = harness.window) {
    fs.writeFileSync(path.join(shots, `${name}.png`), (await window.webContents.capturePage()).toPNG())
  },
  /** Puts a file into a file field, as the person would. */
  give: (field, file) =>
    harness.run(`
      const bytes = Uint8Array.from(atob('${fs.readFileSync(file).toString('base64')}'), (c) => c.charCodeAt(0))
      const files = new DataTransfer()
      files.items.add(new File([bytes], '${path.basename(file)}'))
      const field = document.getElementById('${field}')
      field.files = files.files
      field.dispatchEvent(new Event('change'))`),
  /** Has the app itself write down a sound file, and says how many of its letters are wrong. */
  async hears(file, wanted, ear) {
    await harness.run(`document.querySelector('[data-page=transcribe]').click(); const again = document.getElementById('another-file'); if (again.offsetParent) again.click(); const select = document.querySelector('#transcribe .ear'); select.value = '${ear}'; select.dispatchEvent(new Event('change'))`)
    await harness.give('sound-file', file)
    await harness.until(`!document.getElementById('heard').hidden || /did not hear|cannot/.test(document.getElementById('hear-status').textContent)`)
    const heard = await harness.run(`return [...document.querySelectorAll('.captions .script')].map((one) => one.textContent).join(' ')`)
    const [a, b] = [heard, wanted].map((text) => [...text.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '')])
    let row = [0, ...b.map((_, i) => i + 1)]
    a.forEach((x, i) => {
      const next = [i + 1]
      b.forEach((y, j) => next.push(Math.min(row[j + 1] + 1, next[j] + 1, row[j] + (x === y ? 0 : 1))))
      row = next
    })
    const wrong = row.at(-1) / b.length
    harness.log(`heard with ${(100 * wrong).toFixed(0)}% of letters wrong: ${heard}`)
    // In Hindi the listener leaves out some signs.
    if (wrong > (ear === 'devanagari' ? 0.18 : 0.12)) throw new Error(`This is not what it should say: ${wanted}`)
  },
  log: (...values) => console.log('>', ...values)
}

clipboard.writeText = (text) => (harness.copied = text)
globalShortcut.register = (_keys, call) => {
  harness.press = call
  return true
}
dialog.showSaveDialog = async (...values) => ({ canceled: false, filePath: path.join(work, path.basename(values.at(-1).defaultPath)) })

app.on('browser-window-created', (_event, window) => {
  const appear = window.showInactive.bind(window)
  const move = window.setPosition.bind(window)
  window.setPosition = () => move(-4000, 100)
  window.show = window.showInactive = () => {
    move(-4000, 100)
    appear()
  }
  window.focus = () => {}
  window.webContents.on('console-message', ({ level, message, sourceId, lineNumber }) => {
    if (level === 'error' || level === 'warning') console.log('PAGE', level, message, sourceId, lineNumber)
  })
  window.webContents.once('did-finish-load', () => (window.webContents.getURL().includes('pill') ? (harness.pill = window) : (harness.window = window)))
})

const guard = setTimeout(() => {
  console.log('FAILED: took more than 5 minutes')
  app.exit(1)
}, 300_000)

require(path.join(root, 'out/main/index.js'))

void app.whenReady().then(async () => {
  let code = 0
  try {
    while (!harness.window || !harness.pill) await harness.wait(50)
    await harness.until("document.body.classList.contains('loaded')")
    harness.log(`the page was ready after ${process.uptime().toFixed(1)}s`)
    await require(`./${what}.cjs`)(harness)
    console.log('PASSED')
  } catch (error) {
    code = 1
    console.log('FAILED:', error)
    await harness.shot(`${what}-failed`).catch(() => {})
  }
  clearTimeout(guard)
  process.exitCode = code
  app.quit()
})
