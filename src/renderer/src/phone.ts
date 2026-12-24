/**
 * The app for Android: the same pages, with android/ in the place of the main
 * process. It gives them a window.calliope that talks to Phone.java, and asks
 * for the models, which would make the app too big to download at once.
 */
import './phone.css'
import { STOPPED, type Bridge, type SoundData } from '../../shared/bridge'
import { EAR_RATE } from '../../shared/ear'
import { HOUSE } from '../../shared/house'
import { listenToAll } from '../../shared/listen'
import { houseSpeed } from '../../shared/pace'
import { merge, settingsFrom } from '../../shared/settings'
import { trim } from '../../shared/trim'
import type { Heard } from '../../shared/words'
import { player, Recorder } from './audio'
import { $, button, clock, make, why } from './dom'
import { bringFiles, bringLink, bringPictures, bringText, startLibrary } from './library'
import { show, state } from './state'
import { transcribe } from './transcribe'

type Models = 'voices' | 'ears'

/** What Phone.java offers. Only text and numbers can cross. */
interface Phone {
  ask(call: number, what: string, json: string): void
  stop(id: string): void
  /** Collects a file in pieces, one for each purpose, since both may go on at once. */
  write(purpose: 'listen' | 'save', base64: string, first: boolean): void
  copy(text: string): void
  /** What the lock screen shows, as JSON. */
  reading(news: string): void
  /** Keeps the screen on. */
  awake(on: boolean): void
  photo(): void
  /** What other apps have sent, as a JSON list of Sent. Every one is given once. */
  sent(): string
  has(models: string): boolean
  /** In gigabytes, as the phone counts it. */
  memory(): number
}

type Sent = { kind: 'text'; text: string; title: string; selected: boolean } | { kind: 'file'; path: string; name: string; type: string }

declare global {
  interface Window {
    phone: Phone
    fromPhone: { answer(call: number, answer: unknown, problem?: string): void; step(part: number): void; back(): boolean; hush(): void; press(what: string): void; sent(): void }
  }
}

const { phone } = window

// ---- Talking to the phone -------------------------------------------------------

const waiting = new Map<number, { done: (answer: never) => void; failed: (error: Error) => void }>()
let last = 0
let onStep: ((part: number) => void) | undefined

function ask<T>(what: string, about: object = {}): Promise<T> {
  const call = ++last
  return new Promise<T>((done, failed) => {
    waiting.set(call, { done, failed })
    phone.ask(call, what, JSON.stringify(about))
  })
}

window.fromPhone = {
  answer(call, answer, problem) {
    const one = waiting.get(call)
    waiting.delete(call)
    if (problem === undefined) one?.done(answer as never)
    else one?.failed(new Error(problem))
  },
  step: (part) => onStep?.(part),
  /** The back button. False: there is nothing to go back to. */
  back() {
    if ($('speak').hidden) document.querySelector<HTMLElement>('nav [data-page=speak]')!.click()
    else if (!$('reading').hidden) $('edit').click()
    else return false
    return true
  },
  /** Somebody calls, another app plays, or the headphones were pulled out. */
  hush() {
    state.dispatchEvent(new Event('hush'))
    player.stop()
  },
  /** A button on the lock screen or the earphones. */
  press: (what) => void state.dispatchEvent(new CustomEvent('press', { detail: what })),
  sent: () => void takeSent()
}

/** A multiple of three bytes, so that the pieces can be joined. */
const PIECE = 3 * 0x4000

/** Takes a breath now and then, or a long recording would freeze the page. */
async function write(purpose: 'listen' | 'save', bytes: Uint8Array): Promise<void> {
  for (let at = 0; at === 0 || at < bytes.length; at += PIECE) {
    phone.write(purpose, btoa(String.fromCharCode(...bytes.subarray(at, at + PIECE))), at === 0)
    if (at % (PIECE * 32) === 0) await new Promise((done) => setTimeout(done))
  }
}

async function decode(samples: Float32Array): Promise<Heard> {
  const pcm = new Int16Array(samples.length)
  for (let i = 0; i < pcm.length; i++) pcm[i] = Math.round(Math.max(-1, Math.min(1, samples[i]!)) * 32767)
  await write('listen', new Uint8Array(pcm.buffer))
  return ask<Heard>('listen', { rate: EAR_RATE })
}

// ---- What the pages may ask -------------------------------------------------------

const KEPT = 'settings'
let settings = settingsFrom(localStorage.getItem(KEPT) ?? '')
// The other listening models need more memory than a phone has.
settings = { ...settings, ear: 'europe' }

const stopped = new Set<string>()
let step: Parameters<Bridge['onStep']>[0] = () => {}
const notHere = (): Promise<never> => Promise.reject(new Error('This works only on a computer.'))

const bridge: Bridge = {
  settings: async () => ({ ...settings }),
  async change(change) {
    settings = merge(settings, change)
    localStorage.setItem(KEPT, JSON.stringify(settings))
    return { hotkeyWorks: true }
  },
  voices: async () => HOUSE,
  async say({ id, text, lang, voice, speed, seed }) {
    const sid = HOUSE.find((one) => one.id === voice)?.sid
    if (sid === undefined) throw new Error('This voice is gone')
    const { sound, rate } = await ask<{ sound: string; rate: number }>('say', { id, text, lang, sid, speed: houseSpeed(speed), seed })
    const answer = await fetch(sound)
    if (!answer.ok) throw new Error('The sound got lost. Please try again.')
    return { samples: trim(new Float32Array(await answer.arrayBuffer()), rate), rate }
  },
  warm: () => void (phone.has('voices') && ask('warm').catch(() => {})),
  stop(id) {
    stopped.add(id)
    phone.stop(id)
  },
  onStep: (call) => (step = call),
  hear: async (id, samples) => {
    const check = (): void => {
      if (stopped.has(id)) throw new Error(STOPPED)
    }
    return listenToAll(decode, 'europe', samples, check, (part) => step(id, part))
  },
  async save(name, content) {
    await write('save', typeof content === 'string' ? new TextEncoder().encode(content) : content)
    // A tenth of the size, and every app can play it. The phone turns one into the other.
    return ask<boolean>('save', { name: name.replace(/\.wav$/, '.m4a') })
  },
  copy: (text) => phone.copy(text),
  draft: notHere,
  invent: notHere,
  keep: notHere,
  rename: notHere,
  forget: notHere,
  sampleOf: (): Promise<SoundData> => notHere(),
  onDictation() {},
  onNote() {},
  dictated() {}
}
window.calliope = bridge

// ---- While it reads -----------------------------------------------------------------

interface News {
  going: boolean
  open: boolean
  title: string
  line: string
}
let news: News = { going: false, open: false, title: 'Calliope', line: '' }
let sounding = false
let told = ''

function tell(): void {
  const now = JSON.stringify({ ...news, going: news.going || sounding })
  if (now !== told) phone.reading((told = now))
}
state.addEventListener('reading', (event) => {
  news = (event as CustomEvent<News>).detail
  tell()
})
player.changed = (on) => {
  sounding = on
  // Between two lines it is quiet for a moment, and that is no pause.
  setTimeout(tell)
}

// ---- Getting the models ---------------------------------------------------------------

/** Covers a page until its models are there. */
function gate(over: HTMLElement, which: Models, title: string, text: string, press: string, ready: () => void): void {
  const cover = make('div', '', 'gate')
  const status = make('p', '', 'status')
  status.ariaLive = 'polite'
  const progress = make('progress')
  progress.max = 1
  progress.hidden = true
  const get = button(press, async () => {
    get.disabled = true
    progress.hidden = false
    progress.value = 0
    status.textContent = 'Starting…'
    onStep = (part) => {
      progress.value = part
      status.textContent = part < 1 ? `${Math.floor(part * 100)}%. Please leave the app open.` : 'Unpacking. This takes a moment.'
    }
    try {
      await ask('fetch', { models: which })
      cover.remove()
      ready()
    } catch (error) {
      status.textContent = why(error)
      get.textContent = 'Try again'
      get.disabled = false
      progress.hidden = true
    }
    onStep = undefined
  })
  get.className = 'main'
  cover.append(make('h1', title), make('p', text, 'lead'), get, progress, status)
  over.append(cover)
}

if (!phone.has('voices')) {
  gate(
    document.body,
    'voices',
    'Ten voices, once',
    'Calliope reads to you on the phone itself, without the internet. For that it has to fetch its voices one time: 129 MB, best over Wi-Fi.',
    'Get the voices',
    () => window.calliope.warm()
  )
}
/** A recording that waits until it can be written down. */
let waitingFor: File | undefined
if (!phone.has('ears')) {
  const little = phone.memory() < 5.5 ? ' Your phone has little memory for this, so it may not work.' : ''
  gate(
    $('transcribe'),
    'ears',
    'Turn recordings into text',
    `English and 24 other European languages, also on the phone itself. The model for it is big: 488 MB to fetch once, and 670 MB on the phone.${little}`,
    'Get it',
    () => {
      void transcribe(waitingFor)
      waitingFor = undefined
    }
  )
}

// ---- Recording --------------------------------------------------------------------------

/** An hour. More does not fit into the memory of every phone. */
const MOST_SECONDS = 3600
let recorder: Recorder | null = null
let opening = false
const record = button('Record', async () => {
  if (recorder) return stopRecording()
  if (opening) return
  opening = true
  player.stop()
  $('hear-status').textContent = ''
  try {
    recorder = await Recorder.open(() => {
      if (!recorder) return
      record.textContent = `Stop · ${clock(recorder.seconds)}`
      if (recorder.seconds > MOST_SECONDS) void stopRecording()
    }, EAR_RATE)
    phone.awake(true)
    record.classList.add('danger')
    $<HTMLButtonElement>('choose-file').disabled = true
  } catch (error) {
    $('hear-status').textContent = why(error)
  }
  opening = false
})

async function stopRecording(): Promise<void> {
  const mine = recorder
  if (!mine) return
  recorder = null
  record.textContent = 'Record'
  record.classList.remove('danger')
  record.disabled = true
  $<HTMLButtonElement>('choose-file').disabled = false
  phone.awake(false)
  try {
    const { samples, rate } = await mine.stop()
    if (samples.length < rate / 2) $('hear-status').textContent = 'That was very short. Press Record, speak, then press Stop.'
    else {
      const when = new Date().toLocaleString([], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
      await transcribe({ samples, rate, name: `Recording ${when.replace(/[\\/:*?"<>|]/g, '-')}` })
    }
  } finally {
    record.disabled = false
  }
}
$('choose-file').after(record)
// Android takes the microphone away from an app that nobody sees.
document.addEventListener('visibilitychange', () => document.hidden && void stopRecording())
state.addEventListener('page', () => void stopRecording())
$('drop').querySelector('h1')!.textContent = 'Turn speech into text'
$('drop').querySelector('.lead')!.textContent = 'Record something, or choose a recording or a video. It never leaves your phone.'

// ---- What other apps send -----------------------------------------------------------------

const getLink = (url: string): Promise<{ path: string; url: string; type: string }> => ask('link', { url })

async function takeSent(): Promise<void> {
  for (const one of JSON.parse(phone.sent()) as Sent[]) {
    if (one.kind === 'file') {
      const answer = await fetch(one.path)
      const file = new File([await answer.blob()], one.name, { type: one.type })
      if (/^(audio|video)\//.test(one.type)) {
        show('transcribe')
        if (phone.has('ears')) void transcribe(file)
        else waitingFor = file
      } else if (one.type.startsWith('image/')) await bringPictures('', [file])
      else await bringFiles([file])
      continue
    }
    // Browsers share the address of a page, sometimes with its title in front.
    const link = one.selected ? null : /^([^\n]{0,200}\s)?(https?:\/\/\S+)$/i.exec(one.text.trim())
    if (link) await bringLink(link[2]!, getLink)
    else await bringText(one.text, one.title)
  }
}

startLibrary(() => phone.photo(), getLink)
await import('./main')
await takeSent()
