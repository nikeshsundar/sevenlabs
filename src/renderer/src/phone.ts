/**
 * The app for Android: the same pages, with android/ in the place of the main
 * process. It gives them a window.calliope that talks to Phone.java, and asks
 * for the models, which would make the app too big to download at once.
 */
import './phone.css'
import { STOPPED, type Bridge, type SoundData, type Wish } from '../../shared/bridge'
import { EAR_RATE } from '../../shared/ear'
import { finish, HOUSE, speedOf } from '../../shared/house'
import { onlyEnglish } from '../../shared/languages'
import { listenToAll } from '../../shared/listen'
import { merge, settingsFrom } from '../../shared/settings'
import { NATURAL, paceOf } from '../../shared/natural'
import { dictionaryFrom, guesserFrom, Pronouncer } from '../../shared/pronounce'
import { answerOf, MODELS, questionFor, simpler, STUDIO, toTakes } from '../../shared/studio'
import { trim } from '../../shared/trim'
import { fromWav, toWav } from '../../shared/wav'
import type { Heard } from '../../shared/words'
import { player, Recorder } from './audio'
import { $, button, clock, make, why } from './dom'
import { bringFiles, bringLink, bringPictures, bringText, startLibrary } from './library'
import { show, state } from './state'
import { transcribe } from './transcribe'

type Models = 'voices' | 'ears' | 'natural'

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
  /** Opens the page where Google gives out keys. */
  keys(): void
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
    fromPhone: { answer(call: number, answer: unknown, problem?: string): void; step(models: Models, part: number): void; back(): boolean; hush(): void; press(what: string): void; sent(): void }
  }
}

const { phone } = window

// ---- Talking to the phone -------------------------------------------------------

const waiting = new Map<number, { done: (answer: never) => void; failed: (error: Error) => void }>()
let last = 0
const onStep = new Map<Models, (part: number) => void>()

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
  step: (models, part) => onStep.get(models)?.(part),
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
settings = { ...settings, ear: 'europe', lang: settings.lang === 'en-GB' ? 'en-GB' : 'en' }
onlyEnglish()

const stopped = new Set<string>()
let step: Parameters<Bridge['onStep']>[0] = () => {}
// ---- The studio voices ------------------------------------------------------------

/** What was made once is kept, because only so much is free. A minute takes 3 MB. */
const SHELF = 'studio'
const MOST_KEPT = 40
/** Models that give nothing more today, and when that was found out. */
const spent = new Map<string, number>()

async function shelfPlace(question: string): Promise<string> {
  const print = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(question)))
  return `/studio/${[...print].map((one) => one.toString(16).padStart(2, '0')).join('')}`
}

async function sayInStudio({ id, text: words, script, lang, voice, speed, seed }: Wish): Promise<SoundData> {
  const question = questionFor(script ?? toTakes(words)[0]?.script ?? [{ text: words }], voice, lang, speed, seed)
  // A phone that is full, or keeps nothing, can still speak.
  const place = await shelfPlace(question)
  const shelf = await caches.open(SHELF).catch(() => null)
  const kept = await shelf?.match(place).catch(() => undefined)
  if (kept) return fromWav(new Uint8Array(await kept.arrayBuffer()))
  const check = (): void => {
    if (stopped.has(id)) throw new Error(STOPPED)
  }
  let waits = 0
  let now = question
  for (const model of MODELS) {
    if (Date.now() - (spent.get(model) ?? 0) < 3600_000) continue
    for (;;) {
      check()
      const { status, reply } = await ask<{ status: number; reply: string }>('studio', { id, model, question: now }).catch((error: unknown) => {
        // Hanging up looks like a broken line.
        check()
        throw error
      })
      check()
      const text = await (await fetch(reply)).text()
      if (status === 400 && now === question && !/API_KEY/.test(text)) {
        now = simpler(question)
        continue
      }
      const answer = answerOf(status, text)
      if ('sound' in answer) {
        const sound = { ...answer.sound, samples: trim(answer.sound.samples, answer.sound.rate) }
        if (shelf) void keep(shelf, place, sound).catch(() => {})
        return sound
      }
      if ('spent' in answer) {
        spent.set(model, Date.now())
        break
      }
      if (++waits > 5) throw new Error('Google is too busy right now. Try again in a few minutes, or choose a voice on the phone.')
      for (let left = Math.ceil(answer.wait); left > 0; left--) {
        state.dispatchEvent(new CustomEvent('delay', { detail: `Google lets me go on in ${left} seconds.` }))
        await new Promise((done) => setTimeout(done, 1000))
        check()
      }
      state.dispatchEvent(new CustomEvent('delay', { detail: '' }))
    }
  }
  throw new Error('That was all that your Google key gives you for now, usually until tomorrow. The voices on the phone have no limit.')
}

async function keep(shelf: Cache, place: string, sound: SoundData): Promise<void> {
  await shelf.put(place, new Response(new Uint8Array(toWav(sound.samples, sound.rate))))
  const all = await shelf.keys()
  for (const old of all.slice(0, Math.max(0, all.length - MOST_KEPT))) await shelf.delete(old)
}

// ---- The natural voices -----------------------------------------------------------

/** Knows how words are said. It takes a moment to load, and nobody needs it before the first line. */
const pronouncers = new Map<boolean, Promise<Pronouncer>>()

async function learnWords(british: boolean): Promise<Pronouncer> {
  // The American words came with the voices, the British ones with the app.
  const path = british ? './british.txt' : (await ask<{ path: string }>('dictionary')).path
  const [words, letters] = await Promise.all([fetch(path).then((one) => one.text()), fetch('./letters.bin').then((one) => one.arrayBuffer())])
  return new Pronouncer(dictionaryFrom(words), guesserFrom(letters), british)
}

/** This model reads the same words always in the same way, except at another pace. */
const AGAIN = [1, 0.94, 1.06, 0.9]

async function soundsOf(text: string, british: boolean): Promise<string[]> {
  const one = pronouncers.get(british) ?? learnWords(british)
  pronouncers.set(british, one)
  // After a failure, the next line tries again.
  one.catch(() => pronouncers.delete(british))
  const sounds = (await one).inPieces(text)
  if (!sounds.length) throw new Error('There is nothing in this line that this voice can read.')
  return sounds
}

const notHere = (): Promise<never> => Promise.reject(new Error('This works only on a computer.'))

const bridge: Bridge = {
  settings: async () => ({ ...settings }),
  async change(change) {
    settings = merge(settings, change)
    localStorage.setItem(KEPT, JSON.stringify(settings))
    return { hotkeyWorks: true }
  },
  voices: async () => [...(phone.has('studio') ? STUDIO : []), ...(phone.has('natural') ? NATURAL : []), ...HOUSE],
  async say(wish) {
    const { id, text, voice, speed, seed } = wish
    if (STUDIO.some((one) => one.id === voice)) return sayInStudio(wish)
    const { sid, kind, accent } = [...HOUSE, ...NATURAL].find((one) => one.id === voice) ?? {}
    if (sid === undefined) throw new Error('This voice is gone')
    const how = kind === 'natural' ? { sounds: await soundsOf(text, accent === 'British'), speed: speed * paceOf(sid) * AGAIN[(seed - 1) % AGAIN.length]! } : { speed: speedOf(sid, speed, text) }
    if (stopped.has(id)) throw new Error(STOPPED)
    const { sound, rate } = await ask<{ sound: string; rate: number }>('say', { id, text, lang: 'en', sid, seed, ...how })
    const answer = await fetch(sound)
    if (!answer.ok) throw new Error('The sound got lost. Please try again.')
    const made = { samples: trim(new Float32Array(await answer.arrayBuffer()), rate), rate }
    return kind === 'natural' ? made : finish(sid, made)
  },
  warm() {
    const models = state.voice?.kind === 'natural' ? 'natural' : 'voices'
    if (phone.has(models) && state.voice?.kind !== 'studio') ask('warm', { models }).catch(() => {})
  },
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

/** A button that fetches models, with what shows how far it is. */
function getter(which: Models, press: string, ready: () => void): HTMLElement[] {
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
    onStep.set(which, (part) => {
      progress.value = part
      status.textContent = part < 1 ? `${Math.floor(part * 100)}%. Please leave the app open.` : which === 'natural' ? 'Unpacking. This can take a few minutes. Please leave the app open.' : 'Unpacking. This takes a moment.'
    })
    try {
      await ask('fetch', { models: which })
      ready()
    } catch (error) {
      status.textContent = why(error)
      get.textContent = 'Try again'
      get.disabled = false
      progress.hidden = true
    }
    onStep.delete(which)
  })
  get.className = 'main'
  return [get, progress, status]
}

/** Covers a page until its models are there. */
function gate(over: HTMLElement, which: Models, title: string, text: string, press: string, ready: () => void): void {
  const cover = make('div', '', 'gate')
  const parts = getter(which, press, () => {
    cover.remove()
    ready()
  })
  cover.append(make('h1', title), make('p', text, 'lead'), ...parts)
  over.append(cover)
}

if (!phone.has('voices')) {
  gate(
    document.body,
    'voices',
    'Twelve voices, once',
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

// ---- Connecting the studio ----------------------------------------------------------------

const studio = make('div', '', 'studio')
const shelfOfVoices = make('ul', '', 'voices')
shelfOfVoices.id = 'studio'
const natural = make('div', '', 'studio')
$('own').before(studio, natural, make('h2', 'House voices'), make('p', 'Small and quick, without the internet.', 'lead'))

function showStudio(): void {
  const news = make('p', '', 'status')
  news.ariaLive = 'polite'
  studio.replaceChildren(make('h2', 'Studio voices'))
  if (phone.has('studio')) {
    const off = button('Disconnect', async () => {
      await ask('forget')
      await caches.delete(SHELF).catch(() => {})
      showStudio()
      await state.voicesChanged()
    })
    studio.append(
      make('p', 'They laugh, whisper and follow any direction, like [as if telling a secret], with an American or a British accent. They need the internet, and Google gets the text that they read.', 'lead'),
      shelfOfVoices,
      off
    )
    return
  }
  const field = make('input')
  field.type = 'password'
  field.placeholder = 'Paste your key here'
  field.ariaLabel = 'Key from Google'
  field.autocomplete = 'off'
  const steps = make('ol', '', 'lead')
  steps.append(make('li', 'Get a key from Google. It is free, and needs a Google account.'), make('li', 'Copy it, come back here and paste it.'))
  const connect = button('Connect', async () => {
    const key = field.value.trim()
    if (!key) return void (news.textContent = 'Paste the key first.')
    connect.disabled = true
    news.textContent = 'Asking Google…'
    try {
      const { status, reply } = await ask<{ status: number; reply: string }>('connect', { key, model: MODELS[0] })
      const text = await (await fetch(reply)).text()
      // Any other trouble is told in the words for it. Being asked too often still means that the key is good.
      if (!phone.has('studio')) {
        answerOf(status, text)
        throw new Error('Google does not answer as it should. Please try again later.')
      }
      spent.clear()
      showStudio()
      await state.voicesChanged(STUDIO[0]!.id)
    } catch (error) {
      news.textContent = why(error).replace(/ Go to Voices.*/, ' Did you copy all of it?')
      connect.disabled = false
    }
  })
  connect.className = 'main'
  const row = make('div', '', 'row')
  row.append(field, connect)
  studio.append(
    make('p', 'Voices as good as the big services have. They laugh, whisper and shout. They speak on Google’s computers, so they need the internet and a key of your own.', 'lead'),
    steps,
    button('Get a key', () => phone.keys()),
    row,
    news,
    make('p', 'Google gets the text that they read, and with a free key it may use it to improve its products. Read nothing private with them. How much is free, Google decides. The key stays on this phone.', 'small')
  )
}
showStudio()

// ---- Fetching the natural voices -------------------------------------------------------------

function showNatural(): void {
  natural.replaceChildren(make('h2', 'Natural voices'))
  if (!phone.has('natural')) {
    const little = phone.memory() < 5.5 ? ' Your phone has little memory for them, so they may be slow or not work.' : ''
    natural.append(
      make('p', `Twelve bigger voices that sound more like a person, seven with an American accent and five with a British one. They speak on the phone itself, without the internet and without a limit. To fetch once: 350 MB, best over Wi-Fi.${little}`, 'lead'),
      ...getter('natural', 'Get them', () => {
        showNatural()
        void state.voicesChanged(NATURAL[0]!.id)
      })
    )
    return
  }
  const lists = ['American', 'British'].flatMap((accent) => [make('h3', `${accent} accent`), Object.assign(make('ul', '', 'voices'), { id: accent })])
  let sure = false
  const drop = button('Delete them', async () => {
    if (!sure) {
      sure = true
      drop.textContent = 'Delete and free 360 MB'
      drop.classList.add('danger')
      return
    }
    drop.disabled = true
    await ask('drop', { models: 'natural' })
    pronouncers.clear()
    showNatural()
    await state.voicesChanged()
  })
  drop.onblur = () => {
    sure = false
    drop.textContent = 'Delete them'
    drop.classList.remove('danger')
  }
  natural.append(make('p', 'They sound more like a person, and speak on the phone itself. They need more time than the house voices.', 'lead'), ...lists, drop)
}
showNatural()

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
