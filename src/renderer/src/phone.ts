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
import { player } from './audio'
import { $, button, make, why } from './dom'
import { state } from './state'

type Models = 'voices' | 'ears'

/** What Phone.java offers. Only text and numbers can cross. */
interface Phone {
  ask(call: number, what: string, json: string): void
  stop(id: string): void
  /** Collects a file in pieces, one for each purpose, since both may go on at once. */
  write(purpose: 'listen' | 'save', base64: string, first: boolean): void
  copy(text: string): void
  playing(on: boolean): void
  has(models: string): boolean
  /** In gigabytes, as the phone counts it. */
  memory(): number
}

declare global {
  interface Window {
    phone: Phone
    fromPhone: { answer(call: number, answer: unknown, problem?: string): void; step(part: number): void; back(): boolean; hush(): void }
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
  }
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
    return ask<boolean>('save', { name })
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

/** The next line may still be in the making. Until then the phone must not send the app to sleep. */
const PATIENCE_MS = 30_000
let quiet: ReturnType<typeof setTimeout> | undefined
player.changed = (on) => {
  clearTimeout(quiet)
  if (on) phone.playing(true)
  else quiet = setTimeout(() => phone.playing(false), PATIENCE_MS)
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
if (!phone.has('ears')) {
  const little = phone.memory() < 5.5 ? ' Your phone has little memory for this, so it may not work.' : ''
  gate(
    $('transcribe'),
    'ears',
    'Turn recordings into text',
    `English and 24 other European languages, also on the phone itself. The model for it is big: 488 MB to fetch once, and 670 MB on the phone.${little}`,
    'Get it',
    () => {}
  )
}

await import('./main')
