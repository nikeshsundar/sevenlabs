import { randomInt, randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { BrowserWindow, Menu, Tray, app, clipboard, dialog, globalShortcut, ipcMain, nativeTheme, screen, session } from 'electron'
import { EAR_RATE, earFor, type Ear } from '../shared/ear'
import { STOPPED, type Dictation, type Draft, type SoundData, type Spoken, type Wish } from '../shared/bridge'
import { keyOf } from '../shared/hotkey'
import { chooseSample, complaint, measure } from '../shared/sample'
import { isFine, isLost, mistakes } from '../shared/proof'
import { finish, speedOf } from '../shared/house'
import { paceFor } from '../shared/pace'
import { merge, settingsFrom } from '../shared/settings'
import { resample } from '../shared/resample'
import { trim } from '../shared/trim'
import { textOf } from '../shared/words'
import { Studio } from '../engine/studio'
import { Helper } from './helper'
import { frontWindow, isDown, type } from './keys'
import { Library } from './library'

/**
 * How often the engine goes over a line. 32 is what its makers advise. At the
 * calm pace of shared/pace.ts, 2 of 8 lines had a wrong word with 12 steps and
 * none with 32, which takes twice as long (bench/compare.cjs, 2026-12-23).
 */
const STEPS = { best: 32, quick: 12 }
/** How often a line is said, at most, until all its words are right. */
const TRIES = 3
const TOO_LONG_S = 5 * 60

// exit, not quit: nothing below may run twice on the same files.
if (!app.requestSingleInstanceLock()) app.exit()

const root = app.isPackaged ? process.resourcesPath : app.getAppPath()
const data = app.getPath('userData')
const models = process.env.CALLIOPE_MODELS ?? join(root, 'models')
const settingsFile = join(data, 'settings.json')

let settings = settingsFrom(read(settingsFile))
let window: BrowserWindow | null = null
let pill: BrowserWindow | null = null
let tray: Tray | null = null

const library = new Library(join(data, 'voices'))
const helper = new Helper(join(__dirname, 'worker.js'), models)
const studio = new Studio({
  file: join(root, 'native', 'bin', 'calliope-voice.exe'),
  args: ['--model', join(models, 'omnivoice', 'omnivoice-base-Q4_K_M.gguf'), '--codec', join(models, 'omnivoice', 'omnivoice-tokenizer-Q8_0.gguf')]
})
const running = new Map<string, AbortController>()
const drafts = new Map<string, { sample: SoundData; said: string }>()

function read(file: string): string {
  try {
    return readFileSync(file, 'utf8')
  } catch {
    return ''
  }
}

function saveSettings(): void {
  try {
    mkdirSync(data, { recursive: true })
    writeFileSync(`${settingsFile}.new`, JSON.stringify(settings, null, 2))
    renameSync(`${settingsFile}.new`, settingsFile)
  } catch (error) {
    console.error('Could not save the settings', error)
  }
}

// ---- Speaking -----------------------------------------------------------------

/** Turning a sample into a studio voice takes seconds. Two lines must not both do it. */
const learning = new Map<string, Promise<void>>()

async function learn(id: string): Promise<void> {
  if (library.learned(id)) return
  let made = learning.get(id)
  if (!made) {
    made = studio.learn(library.samplePath(id), library.studioPath(id)).finally(() => learning.delete(id))
    learning.set(id, made)
  }
  return made
}

async function warm(): Promise<void> {
  const voice = library.find(settings.voice)
  if (voice.kind === 'house') {
    await helper.ask('warm', null)
  } else {
    await Promise.all([
      studio.warm().then(() => learn(voice.id)),
      helper.ask('hear', { samples: new Float32Array(0), ear: earFor(settings.lang) })
    ])
  }
}

async function say(wish: Wish, signal: AbortSignal, step: (part: number) => void): Promise<Spoken> {
  const { samples, rate, heard } = await speak(wish, signal, step)
  const sound = { samples: trim(samples, rate), rate }
  const { sid } = library.find(wish.voice)
  return { ...(sid === undefined ? sound : finish(sid, sound)), heard }
}

async function speak(wish: Wish, signal: AbortSignal, step: (part: number) => void): Promise<Spoken> {
  const voice = library.find(wish.voice)
  const { text, lang, seed, speed, quality } = wish
  if (voice.kind === 'house') {
    return helper.ask('say', { text, lang, sid: voice.sid!, speed: speedOf(voice.sid!, speed, text), seed }, signal)
  }
  await learn(voice.id)
  const like = { file: library.studioPath(voice.id), said: voice.said! }
  let best: { sound: SoundData; wrong: number; said: string } | null = null
  const heard = new Set<string>()
  for (let attempt = 0; attempt < TRIES; attempt++) {
    const started = performance.now()
    const sound = await studio.speak({ text, lang, pace: paceFor(lang, speed), steps: STEPS[quality], voice: like, seed: seed * TRIES + attempt }, step, signal)
    const said = await helper.ask('proof', { samples: resample(sound.samples, sound.rate, EAR_RATE), ear: earFor(lang) }, signal)
    const wrong = mistakes(text, said, lang)
    if (process.env.CALLIOPE_TRACE) {
      const took = ((performance.now() - started) / 1000).toFixed(1)
      console.log(`> try ${attempt + 1}: ${(sound.samples.length / sound.rate).toFixed(1)}s in ${took}s, ${(100 * wrong).toFixed(0)}% wrong: ${said}`)
    }
    if (!best || wrong < best.wrong) best = { sound, wrong, said }
    // Twice the same: not a stutter, but a name that the listener cannot spell.
    if (isFine(wrong, lang) || heard.has(said)) break
    heard.add(said)
  }
  const { sound, wrong, said } = best!
  return isLost(wrong) ? { ...sound, heard: said } : sound
}

/** Runs something that can be followed and stopped by its name. */
async function follow<T>(id: string, work: (signal: AbortSignal, step: (part: number) => void) => Promise<T>): Promise<T> {
  const stop = new AbortController()
  running.set(id, stop)
  try {
    return await work(stop.signal, (part) => tell(window, 'step', id, part))
  } catch (error) {
    throw stop.signal.aborted ? new Error(STOPPED) : error
  } finally {
    if (running.get(id) === stop) running.delete(id)
  }
}

// ---- New voices ---------------------------------------------------------------

async function draft(recording: SoundData, clean: boolean, ear: Ear): Promise<Draft> {
  const most = TOO_LONG_S * recording.rate
  let sound: SoundData = recording.samples.length > most ? { ...recording, samples: recording.samples.slice(0, most) } : recording
  // Judged as it was recorded: after cleaning every room is quiet.
  const loudness = measure(sound.samples, sound.rate)
  if (clean) sound = await helper.ask('clean', sound)
  const words = await helper.ask('hear', { samples: resample(sound.samples, sound.rate, EAR_RATE), ear })
  const seconds = sound.samples.length / sound.rate
  const chosen = chooseSample(words, seconds)
  const id = randomUUID()
  const problem = complaint(clean ? { ...loudness, overNoise: Infinity } : loudness, chosen, seconds)
  if (!chosen) return { id, complaint: problem, sample: null }
  const sample = {
    samples: sound.samples.slice(Math.round(chosen.from * sound.rate), Math.round(chosen.to * sound.rate)),
    rate: sound.rate
  }
  drafts.clear()
  drafts.set(id, { sample, said: chosen.said })
  return { id, complaint: problem, sample: { ...sample, said: chosen.said } }
}

/**
 * What an invented voice says first, and what it is then cloned from. One
 * sentence: without a voice to follow, the engine turns to noise in longer ones.
 */
const FIRST_WORDS = 'Long ago, people sat around the fire and told each other where the stars come from.'

async function invent(style: string, signal: AbortSignal, step: (part: number) => void): Promise<Draft> {
  for (let attempt = 0; attempt < TRIES; attempt++) {
    const sound = await studio.speak({ text: FIRST_WORDS, lang: 'en', pace: paceFor('en', 1), steps: STEPS.best, seed: randomInt(1e9), style }, step, signal)
    // Listened to like any recording. A voice that mumbles here would always mumble.
    const made = await draft(sound, false, 'europe')
    if (signal.aborted) throw new Error(STOPPED)
    if (made.sample && isFine(mistakes(FIRST_WORDS, made.sample.said, 'en'), 'en')) return made
  }
  throw new Error('That one did not work out. Please try again.')
}

// ---- Dictation ----------------------------------------------------------------

let dictation: Dictation = 'off'
let front = ''
let hidePill: NodeJS.Timeout | undefined

function setDictation(now: Dictation): void {
  dictation = now
  clearTimeout(hidePill)
  if (now === 'off') {
    hidePill = setTimeout(() => pill?.hide(), 250)
  } else if (pill && !pill.isVisible()) {
    const { workArea } = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
    const [width = 0, height = 0] = pill.getSize()
    pill.setPosition(Math.round(workArea.x + (workArea.width - width) / 2), workArea.y + workArea.height - height - 24)
    pill.showInactive()
  }
  tell(pill, 'dictation', now)
}

/** Shorter than this is a tap: go on listening until the next one. */
const TAP_MS = 400
let holding: NodeJS.Timeout | undefined

function pressed(): void {
  // Windows repeats a key that is held down.
  if (holding) return
  if (dictation === 'listening') setDictation('writing')
  else if (dictation === 'off') {
    front = frontWindow()
    setDictation('listening')
    // Loads while the person speaks.
    helper.ask('hear', { samples: new Float32Array(0), ear: settings.ear }).catch(() => {})
  }
  // Also after the tap that ends it: held for long, it would start again.
  const key = keyOf(settings.hotkey)
  if (key === undefined) return
  const since = performance.now()
  holding = setInterval(() => {
    if (isDown(key)) return
    clearInterval(holding)
    holding = undefined
    if (dictation === 'listening' && performance.now() - since > TAP_MS) setDictation('writing')
  }, 30)
}

async function write(samples: Float32Array | null, problem?: string): Promise<void> {
  try {
    if (problem) return note(problem)
    if (!samples?.length) return
    const text = textOf(await helper.ask('hear', { samples, ear: settings.ear }))
    if (!text) return note('I did not hear any words')
    // Never type into a window that was not meant.
    if (frontWindow() === front && (await type(`${text} `))) return
    clipboard.writeText(text)
    note('Copied. Paste it with Ctrl+V')
  } catch (error) {
    note(error instanceof Error ? error.message : String(error))
  } finally {
    if (noted) noted = false
    else setDictation('off')
  }
}

let noted = false
function note(text: string): void {
  noted = true
  dictation = 'off'
  tell(pill, 'note', text)
  clearTimeout(hidePill)
  hidePill = setTimeout(() => pill?.hide(), 2600)
}

let hotkeyWorks = false
function listenForHotkey(): void {
  globalShortcut.unregisterAll()
  hotkeyWorks = false
  if (!settings.dictation) return
  try {
    hotkeyWorks = globalShortcut.register(settings.hotkey, pressed)
  } catch {
    // Not a key combination that Windows knows.
  }
}

/** Without keys nothing could end it, and the microphone would stay on. */
function endWithoutKeys(): void {
  if (!hotkeyWorks && dictation === 'listening') setDictation('writing')
}

// ---- Windows ------------------------------------------------------------------

function tell(to: BrowserWindow | null, channel: string, ...values: unknown[]): void {
  if (to && !to.isDestroyed()) to.webContents.send(channel, ...values)
}

const page = (name: string): string => join(__dirname, '../renderer', name)
const web = { preload: join(__dirname, '../preload/index.js'), sandbox: true, contextIsolation: true, spellcheck: false }

const bar = (): Electron.TitleBarOverlay =>
  nativeTheme.shouldUseDarkColors
    ? { color: '#161513', symbolColor: '#f4f1ec', height: 48 }
    : { color: '#ffffff', symbolColor: '#161310', height: 48 }

function openWindow(): void {
  if (window) {
    if (window.isMinimized()) window.restore()
    window.show()
    window.focus()
    return
  }
  window = new BrowserWindow({
    width: 1120,
    height: 760,
    minWidth: 900,
    minHeight: 600,
    show: false,
    title: 'Calliope',
    icon: join(root, 'resources', 'icon.png'),
    backgroundColor: bar().color,
    titleBarStyle: 'hidden',
    titleBarOverlay: bar(),
    webPreferences: web
  })
  window.once('ready-to-show', () => window?.show())
  window.on('closed', () => {
    window = null
    for (const stop of running.values()) stop.abort()
    if (!settings.dictation) app.quit()
  })
  void window.loadFile(page('index.html'))
}

function makePill(): void {
  pill = new BrowserWindow({
    width: 340,
    height: 64,
    show: false,
    frame: false,
    transparent: true,
    resizable: false,
    focusable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    hasShadow: false,
    // Hidden windows are slowed down, and this one must start listening at once.
    webPreferences: { ...web, backgroundThrottling: false }
  })
  pill.setAlwaysOnTop(true, 'screen-saver')
  pill.setIgnoreMouseEvents(true)
  void pill.loadFile(page('pill.html'))
}

function makeTray(): void {
  tray = new Tray(join(root, 'resources', 'icon.png'))
  tray.setToolTip('Calliope')
  tray.on('click', openWindow)
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Open Calliope', click: openWindow },
      { type: 'separator' },
      { label: 'Quit', click: () => app.quit() }
    ])
  )
}

// ---- What the pages may ask ---------------------------------------------------

ipcMain.handle('settings', () => settings)
ipcMain.handle('change', (_event, change: Record<string, unknown>) => {
  const before = settings
  settings = merge(settings, change)
  if (before.hotkey !== settings.hotkey || before.dictation !== settings.dictation) {
    listenForHotkey()
    endWithoutKeys()
  }
  saveSettings()
  return { hotkeyWorks }
})
ipcMain.handle('voices', () => library.all())
ipcMain.handle('say', (_event, wish: Wish) => follow(wish.id, (signal, step) => say(wish, signal, step)))
// It is only a head start. What goes wrong here goes wrong again, and is told, when speaking.
ipcMain.on('warm', () => void warm().catch(() => {}))
ipcMain.on('stop', (_event, id: string) => running.get(id)?.abort())
ipcMain.handle('draft', (_event, recording: SoundData, clean: boolean, ear: Ear) => draft(recording, clean, ear))
ipcMain.handle('invent', (_event, id: string, style: string) => follow(id, (signal, step) => invent(style, signal, step)))
ipcMain.handle('keep', (_event, id: string, name: string) => {
  const made = drafts.get(id)
  if (!made) throw new Error('This recording is gone. Please record it again.')
  drafts.delete(id)
  return library.add(name, made.sample, made.said)
})
ipcMain.handle('rename', (_event, id: string, name: string) => library.rename(id, name))
ipcMain.handle('forget', (_event, id: string) => library.forget(id))
ipcMain.handle('sample', (_event, id: string) => library.sample(id))
ipcMain.handle('hear', (_event, id: string, samples: Float32Array) =>
  follow(id, (signal, step) => helper.ask('hear', { samples, ear: settings.ear }, signal, step))
)
ipcMain.handle('save', async (_event, name: string, content: string | Uint8Array) => {
  const kind = name.split('.').at(-1)!
  const options = { defaultPath: join(app.getPath('documents'), name), filters: [{ name: kind.toUpperCase(), extensions: [kind] }] }
  const { filePath } = window ? await dialog.showSaveDialog(window, options) : await dialog.showSaveDialog(options)
  if (!filePath) return false
  writeFileSync(filePath, content)
  return true
})
ipcMain.on('copy', (_event, text: string) => clipboard.writeText(text))
ipcMain.on('dictated', (_event, samples: Float32Array | null, problem?: string) => void write(samples, problem))

app.on('second-instance', openWindow)
app.on('window-all-closed', () => {
  // Dictation goes on without a window.
})
app.on('will-quit', () => {
  globalShortcut.unregisterAll()
  studio.close()
  helper.close()
})
app.on('web-contents-created', (_event, contents) => {
  contents.setWindowOpenHandler(() => ({ action: 'deny' }))
  contents.on('will-navigate', (event) => event.preventDefault())
})

void app.whenReady().then(() => {
  // The microphone, and nothing else a page could ask for.
  session.defaultSession.setPermissionRequestHandler((_contents, permission, answer) => answer(permission === 'media'))
  Menu.setApplicationMenu(null)
  nativeTheme.on('updated', () => window?.setTitleBarOverlay(bar()))
  makeTray()
  makePill()
  listenForHotkey()
  openWindow()
})
