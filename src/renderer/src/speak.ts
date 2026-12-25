import { wasStopped, type Accent, type Quality, type Settings, type Spoken, type Voice } from '../../shared/bridge'
import { lookOf } from '../../shared/look'
import { languageFor, languagesOf, nameOf, spokenBy } from '../../shared/languages'
import { act } from '../../shared/act'
import { placesOf, toLines, type Line } from '../../shared/lines'
import { breathAfter, gentle, NATURAL_CUT } from '../../shared/natural'
import { toTakes } from '../../shared/studio'
import { complaintAbout, MENU, withoutTags } from '../../shared/tags'
import { toWav } from '../../shared/wav'
import { player, toSamples, toTake, type Take } from './audio'
import { $, PHONE, clock, make, why } from './dom'
import { reactionOf } from './reactions'
import { drawScore, placeAt, type Bar } from './score'
import { sound } from './stage'
import { state } from './state'

/** One line of the reading. Its key names everything that decides how it sounds. */
interface Part {
  line: Line
  lang: string
  /** Text, voice and the rest, without the seed: another reading replaces this one. */
  base: string
  key: string
  seed: number
  span: HTMLElement
}

const text = $<HTMLTextAreaElement>('text')
const reading = $('reading')
const score = $<HTMLCanvasElement>('score')
const status = $('speak-status')
const playButton = $<HTMLButtonElement>('play')
const again = $<HTMLButtonElement>('again')
const edit = $<HTMLButtonElement>('edit')
const save = $<HTMLButtonElement>('save-sound')
const voiceSelect = $<HTMLSelectElement>('voice')
const langSelect = $<HTMLSelectElement>('lang')
const speedSelect = $<HTMLSelectElement>('speed')
const qualitySelect = $<HTMLSelectElement>('quality')
const example = $<HTMLButtonElement>('example')
const feeling = $<HTMLSelectElement>('feeling')

const EXAMPLE = `The harbour wakes up slowly, long before the first boats come home. A woman in a yellow coat unlocks the bakery and hums a tune.

By seven the whole street smells of bread. Even the gulls seem to be in a good mood, and nobody is in a hurry.`

const SCENE = `[excited] You came! I did not think you would actually come. [laughs]

[whispers] Come in, quickly, before anybody sees us. [normal] Now sit down and tell me everything.

[sad] So it is true. [sighs] He is not coming back. [pause] [angry] And nobody told me!`

/** Finished lines by key. Changing one line, or going back to an old voice, makes nothing twice. */
const takes = new Map<string, Take>()
const MOST_TAKES = PHONE ? 200 : 600
const seeds = new Map<string, number>()
const failures = new Map<string, string>()
/** Lines that were made but do not say what they should. */
const doubts = new Map<string, string>()

/** What is read in the place of the person's own text: a chapter of a book. */
export interface Loaded {
  /** The book. */
  title: string
  /** A name for the sound, when it is saved. */
  name: string
  text: string
  /** Where in the text to begin. */
  place: number
  /** Another line is read, and this is where it starts. */
  moved(place: number): void
  /** The person corrected the text. */
  changed(text: string): void
  /** It was read to the end. True: there is more, and it will be loaded. */
  next(): boolean
}
let loaded: Loaded | null = null

/** Why the reading did not start. It stays until something is changed. */
let problem = ''
/** Directions in the text that no voice understands. */
let strange = ''

let parts: Part[] = []
let listening = false
let now = 0
let phase: 'still' | 'waiting' | 'playing' = 'still'
/** Where in the line to go on after a pause. */
let resumeAt = 0
let busy: { key: string; id: string; part: number } | null = null

/** Seconds of work for a second of speech, on this kind of PC. */
const WORK = { house: 0.4, natural: 0.8, studio: 0.4, best: 4.2, quick: 2.6 }
const way = (): keyof typeof WORK => (state.voice?.kind === 'own' ? state.settings.quality : (state.voice?.kind ?? 'house'))
/** What it really was, here. Phones differ a lot. The first line loads the model as well, and does not count. */
const worked = new Map<string, number>()
const pacing = (): number => worked.get(way()) || WORK[way()]
/** Longer than this nobody wants to wait for a reading without gaps. */
const PATIENCE_MS = 8000
/** Until when the start may wait for more lines. Zero: start with the next one. */
let patience = 0
/** A studio voice has a free amount a day. A whole book must not be made when somebody hears one page. */
const AHEAD = 6
/** Why it takes longer than it should. */
let delay = ''

// ---- Making -------------------------------------------------------------------

function toParts(): Part[] {
  const { voice, speed, quality } = state.settings
  const own = state.voice?.kind === 'own'
  const studio = state.voice?.kind === 'studio'
  const natural = state.voice?.kind === 'natural'
  // My own voices say a line again when a word is wrong. Short lines cost less.
  const all = (studio ? toTakes(text.value) : toLines(text.value, own ? { least: 50, most: 160 } : natural ? NATURAL_CUT : undefined)).map((line) => {
    if (natural) line.pause = breathAfter(line.text, line.pause)
    // "[laughs]" is not a word in any language.
    const lang = line.reaction ? state.settings.lang : languageFor(studio ? withoutTags(line.text) : line.text, state.settings.lang)
    const base = JSON.stringify([line.text, lang, voice, speed, own && quality, line.mood, line.reaction])
    const seed = seeds.get(base) ?? 1
    return { line, lang, base, seed, key: `${seed} ${base}`, span: spanOf(line) }
  })
  if (!loaded || own) return all
  // A few words of Greek must not keep a whole book from being read.
  const able = all.filter((part) => spokenBy(state.voice?.kind).includes(part.lang))
  return able.length > all.length / 2 ? able : all
}

function spanOf(line: Line): HTMLElement {
  const span = make('span', line.reaction ? line.text.slice(1, -1) : line.script ? '' : line.text, 'line')
  // Directions stay where they are, but smaller than the words.
  if (line.script) span.append(...line.text.split(/(\[[^[\]\n]{2,60}\])/).map((one, i) => (i % 2 ? make('i', one.slice(1, -1), 'mood') : one)))
  if (line.reaction) span.classList.add('reaction')
  if (line.mood) span.title = line.mood.name
  return span
}

/** One line as it will be heard. */
async function sayLine(id: string, { line, lang, seed }: Part): Promise<Spoken> {
  const { voice, speed, quality } = state.settings
  if (line.reaction) return reactionOf(state.voice, line.reaction, seed)
  const mood = line.mood && state.voice?.kind === 'natural' ? gentle(line.mood) : line.mood
  const made = await window.calliope.say({ id, text: line.text, script: line.script, lang, voice, speed: speed * (mood?.speed ?? 1), quality, seed })
  return mood ? { ...made, samples: act(made.samples, made.rate, mood) } : made
}

/** The next line worth making: from where the listener is, then the ones before. */
function next(): Part | undefined {
  const open = (part: Part): boolean => !takes.has(part.key) && !failures.has(part.key)
  const last = state.voice?.kind === 'studio' ? now + AHEAD : parts.length
  return parts.slice(now, last).find(open) ?? parts.slice(0, now).find(open)
}

/** Makes one line after another until all are there. */
async function work(): Promise<void> {
  if (busy || !listening) return
  const part = next()
  if (!part) return paint()
  const mine = { key: part.key, id: crypto.randomUUID(), part: 0 }
  busy = mine
  paint()
  const kind = way()
  const began = performance.now()
  try {
    const made = await sayLine(mine.id, part)
    if (!part.line.reaction) worked.set(kind, worked.has(kind) ? (performance.now() - began) / 1000 / Math.max(0.5, made.samples.length / made.rate) : 0)
    takes.set(part.key, toTake(made))
    if (made.heard === undefined) doubts.delete(part.key)
    else doubts.set(part.key, made.heard || 'nothing')
    forgetOldTakes()
  } catch (error) {
    if (!wasStopped(error)) failures.set(part.key, why(error))
  }
  busy = null
  delay = ''
  goOn()
  void work()
}

/** Starts to play when the line that was waited for is there. */
function goOn(): void {
  const wanted = parts[now]
  if (phase !== 'waiting' || !wanted) return
  if (failures.has(wanted.key)) return rest()
  if (!takes.has(wanted.key)) return
  if (patience && !smooth()) {
    if (patience < 0) {
      // The first line is ready. The others get a little time.
      patience = Date.now() + PATIENCE_MS
      setTimeout(goOn, PATIENCE_MS + 50)
    }
    if (Date.now() < patience) return
  }
  patience = 0
  listen(now, resumeAt)
}

/** Will every line be ready when its turn comes, if the reading starts now? */
function smooth(): boolean {
  const pace = pacing()
  let working = 0
  let speaking = 0
  for (const bar of bars().slice(now)) {
    if (!bar.take) working += bar.seconds * pace * (1 - bar.part)
    if (working > speaking) return false
    speaking += bar.seconds + bar.pause
  }
  return true
}

function forgetOldTakes(): void {
  const needed = new Set(parts.map((part) => part.key))
  for (const key of takes.keys()) {
    if (takes.size <= MOST_TAKES) return
    if (!needed.has(key)) takes.delete(key)
  }
}

/** Stops making a line that nobody needs any more. */
function dropUnneeded(): void {
  if (busy && !(listening && parts.some((part) => part.key === busy!.key))) window.calliope.stop(busy.id)
}

// ---- Listening ----------------------------------------------------------------

function rest(): void {
  phase = 'still'
  player.stop()
  paint()
}

function listen(index: number, from = 0, delay = 0): void {
  const part = parts[index]
  if (!part) return
  now = index
  resumeAt = from
  if (loaded) loaded.moved(places()[index] ?? 0)
  failures.delete(part.key)
  const take = takes.get(part.key)
  if (!take) {
    // In the middle of a reading, every second of silence is one too many.
    // Asked first, because stopping the player ends that reading.
    if (phase === 'still') patience = -1
    player.stop()
    phase = 'waiting'
    void work()
    return paint()
  }
  player.play(
    { samples: toSamples(take), rate: take.rate },
    {
      from: Math.min(from, Math.max(0, take.seconds - 0.05)),
      delay,
      ended: () => {
        if (index + 1 < parts.length) return listen(index + 1, 0, part.line.pause)
        if (loaded?.next()) return
        phase = 'still'
        now = 0
        resumeAt = 0
        paint()
      },
      // Something else on another page started to play.
      stopped: () => {
        if (phase === 'playing') phase = 'still'
        paint()
      }
    }
  )
  phase = 'playing'
  patience = 0
  void work()
  paint()
  // The line before may still be followed. Two at once would paint everything twice.
  cancelAnimationFrame(frame)
  frame = requestAnimationFrame(follow)
}

function pause(): void {
  resumeAt = phase === 'playing' ? player.place : resumeAt
  rest()
}

function toggle(): void {
  if (!listening) return begin()
  if (phase === 'still') listen(now, resumeAt)
  else pause()
}

const places = (): number[] => placesOf(text.value, parts.map((part) => part.line))
/** The line that this place in the text belongs to. */
const lineAt = (place: number): number => Math.max(0, places().findLastIndex((start) => start <= place))

/** From writing to listening. */
function begin(cursor = text.selectionStart): void {
  parts = toParts()
  problem = parts.length ? cannot() : 'There is nothing to read yet.'
  if (problem) {
    if (!parts.length && !PHONE) text.focus()
    return paint()
  }
  failures.clear()
  strange = loaded ? '' : complaintAbout(text.value, state.voice?.kind)
  listening = true
  // Start with the line the cursor is in, unless it is at the very end.
  now = cursor < text.value.trimEnd().length ? lineAt(cursor) : 0
  resumeAt = 0
  showReading()
  text.hidden = true
  reading.hidden = false
  listen(now)
}

function write(focus = true): void {
  if (!listening) return
  listening = false
  rest()
  dropUnneeded()
  const at = places()[now]
  reading.hidden = true
  text.hidden = false
  if (focus) text.focus()
  if (at !== undefined) text.setSelectionRange(at, at)
  paint()
}

/** Reads a chapter, or shows the person's own text again. */
export function load(one: Loaded | null, go = false): void {
  // The end of the last chapter is quiet already, but it still counts as reading.
  write(false)
  clearTimeout(saving)
  if (!loaded && one) void state.change({ text: text.value })
  loaded = one
  text.value = one ? one.text : state.settings.text
  problem = ''
  const lang = languageFor(withoutTags(text.value), state.settings.lang)
  if (lang !== state.settings.lang && (!PHONE || spokenBy(state.voice?.kind).includes(lang))) choose({ lang })
  text.scrollTop = 0
  if (one && go) begin(one.place)
  else {
    text.setSelectionRange(one?.place ?? 0, one?.place ?? 0)
    paint()
  }
}

/** What the keys of the phone, its lock screen and earphones do. */
function press(what: string): void {
  if (what === 'next' && listening) {
    if (now + 1 < parts.length) listen(now + 1)
    else loaded?.next()
  } else if (what === 'previous' && listening) listen(Math.max(0, now - 1))
  else if (what === 'pause') phase !== 'still' && pause()
  else if (what === 'play') phase === 'still' && toggle()
  else if (what === 'toggle') toggle()
}

let told = ''
/** Lets the lock screen show what is read. */
function tell(): void {
  const news = { going: phase !== 'still', open: listening, title: loaded?.title ?? 'Calliope', line: parts[now]?.line.text ?? '' }
  const key = JSON.stringify(news)
  if (key === told) return
  told = key
  state.dispatchEvent(new CustomEvent('reading', { detail: news }))
}

function sayAgain(): void {
  const part = parts[now]
  if (!listening || !part) return
  const seed = part.seed + 1
  seeds.set(part.base, seed)
  // The same sentence may be there twice.
  for (const one of parts) if (one.base === part.base) Object.assign(one, { seed, key: `${seed} ${one.base}` })
  dropUnneeded()
  listen(now)
}

/** A voice, a language or a speed was changed. */
function changed(): void {
  problem = listening ? cannot() : ''
  if (listening) {
    const going = phase !== 'still'
    rest()
    if (problem) return write()
    // Your own voices get shorter lines than the house voices, so the same place has another number.
    const place = places()[now] ?? 0
    parts = toParts()
    now = lineAt(place)
    showReading()
    dropUnneeded()
    resumeAt = 0
    if (going) listen(now)
    else void work()
  }
  paint()
}

function cannot(): string {
  const { voice } = state
  if (!voice) return ''
  const able = spokenBy(voice.kind)
  const lang = voice.kind === 'own' ? undefined : toParts().find((part) => !able.includes(part.lang))?.lang
  if (!lang) return ''
  return `${voice.name} does not speak ${nameOf(lang)}.${PHONE ? '' : ' A voice you make yourself does.'}`
}

// ---- Showing ------------------------------------------------------------------

function showReading(): void {
  reading.replaceChildren()
  let paragraph = make('p')
  let mood = ''
  parts.forEach((part, i) => {
    const { name = '' } = part.line.mood ?? {}
    if (name && name !== mood) paragraph.append(make('i', name, 'mood'), ' ')
    mood = part.line.reaction ? mood : name
    part.span.onclick = () => {
      if (!getSelection()?.toString()) listen(i)
    }
    paragraph.append(part.span, ' ')
    if (i === parts.length - 1 || part.line.pause - (part.line.asked ?? 0) > 0.5) {
      reading.append(paragraph)
      mood = ''
      paragraph = make('p')
    }
  })
}

function bars(): Bar[] {
  const known = parts.filter((part) => takes.has(part.key))
  const letters = known.reduce((sum, part) => sum + part.line.text.length, 0)
  const spoken = known.reduce((sum, part) => sum + takes.get(part.key)!.seconds, 0)
  const pace = letters ? spoken / letters : 0.08 / state.settings.speed
  return parts.map((part) => {
    const take = takes.get(part.key)
    return {
      seconds: take?.seconds ?? part.line.text.length * pace,
      pause: part.line.pause,
      take,
      part: busy?.key === part.key ? busy.part : 0,
      failed: failures.has(part.key)
    }
  })
}

let shown = -1
let frame = 0

function paint(): void {
  const place = phase === 'playing' ? player.place : resumeAt
  const all = listening ? bars() : []
  drawScore(score, all, now, place)
  if (!$('speak').hidden) sound(all, now, place)

  parts.forEach((part, i) => {
    part.span.classList.toggle('now', i === now)
    part.span.classList.toggle('ready', takes.has(part.key))
    part.span.classList.toggle('failed', failures.has(part.key) || doubts.has(part.key))
  })
  if (listening && phase !== 'still' && shown !== now) {
    shown = now
    parts[now]?.span.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }

  tell()
  playButton.textContent = !listening ? 'Speak' : phase === 'still' ? 'Play' : 'Pause'
  again.hidden = edit.hidden = !listening
  example.hidden = listening || text.value !== ''
  feeling.hidden = listening
  const ready = parts.filter((part) => takes.has(part.key)).length
  save.disabled = !listening || ready < parts.length

  const total = all.reduce((sum, bar) => sum + bar.seconds + bar.pause, 0)
  const before = all.slice(0, now).reduce((sum, bar) => sum + bar.seconds + bar.pause, 0) + place
  score.ariaValueMax = String(Math.round(total))
  score.ariaValueNow = String(Math.round(before))
  score.ariaValueText = `${clock(before)} of ${clock(total)}`

  const failure = parts[now] && failures.get(parts[now].key)
  const doubt = parts[now] && doubts.get(parts[now].key)
  if (!listening) status.textContent = problem
  else if (failure) status.textContent = failure
  else if (doubt) status.textContent = `This line came out wrong. I heard: ${doubt}`
  else if (phase === 'waiting' && delay) status.textContent = delay
  else if (phase === 'waiting' && ready === 0 && !busy?.part) status.textContent = state.voice?.kind === 'studio' ? 'The studio is recording…' : 'Getting the voice ready…'
  else if (phase === 'waiting' && patience) status.textContent = `Starts in a moment · ${ready} of ${parts.length} lines ready`
  else if (strange) status.textContent = strange
  else if (ready < parts.length) status.textContent = `${clock(before)} · ${ready} of ${parts.length} lines ready`
  else status.textContent = `${clock(before)} of ${clock(total)}`
}

function follow(): void {
  if (phase !== 'playing') return
  paint()
  frame = requestAnimationFrame(follow)
}

// ---- Choices ------------------------------------------------------------------

function choiceOf(voice: Voice): HTMLOptionElement {
  const option = new Option(voice.name, voice.id)
  const { color, head, letter } = lookOf(voice)
  const face = make('i', '', 'face')
  face.ariaHidden = 'true'
  face.style.background = color
  if (head) face.append(Object.assign(make('img'), { src: head, alt: '' }))
  else face.dataset.letter = letter
  option.prepend(face)
  return option
}

function fillVoices(): void {
  const group = (label: string, kind: string, accent?: Accent): HTMLOptGroupElement => {
    const element = make('optgroup')
    element.label = label
    element.append(...state.voices.filter((one) => one.kind === kind && one.accent === accent).map(choiceOf))
    return element
  }
  const own = group('Your voices', 'own')
  const studio = group('Studio voices', 'studio')
  const natural = (['American', 'British'] as const).map((accent) => group(`${accent} accent`, 'natural', accent))
  voiceSelect.replaceChildren(...[studio, ...natural, own].filter((one) => one.childElementCount), group('House voices', 'house'))
  voiceSelect.value = state.settings.voice
  fillLanguages()
}

function fillLanguages(): void {
  const { first, rest } = languagesOf(state.voice?.kind)
  // On the phone there are only two accents, and most voices have one of their own.
  langSelect.hidden = PHONE && state.voice?.kind !== 'studio'
  qualitySelect.hidden = state.voice?.kind !== 'own'
  const option = (code: string): HTMLOptionElement => new Option(nameOf(code), code)
  const { lang } = state.settings
  langSelect.replaceChildren(...first.map(option), ...(rest.length ? [document.createElement('hr')] : []), ...rest.map(option))
  if (![...first, ...rest].includes(lang)) langSelect.prepend(option(lang))
  langSelect.value = lang
}

function choose(change: Partial<Settings>): void {
  void state.change(change).then(() => window.calliope.warm())
  fillLanguages()
  changed()
}

let saving: ReturnType<typeof setTimeout> | undefined
let warmed = 0

text.oninput = () => {
  // It goes to sleep after some minutes without work.
  if (Date.now() - warmed > 60_000) {
    warmed = Date.now()
    window.calliope.warm()
  }
  problem = status.textContent = ''
  example.hidden = text.value !== ''
  const lang = languageFor(withoutTags(text.value), state.settings.lang)
  if (lang !== state.settings.lang && (!PHONE || spokenBy(state.voice?.kind).includes(lang))) choose({ lang })
  clearTimeout(saving)
  const { value } = text
  if (loaded) saving = setTimeout(loaded.changed, 600, value)
  else saving = setTimeout(() => void state.change({ text: value }), 600)
}
voiceSelect.onchange = () => void state.use(voiceSelect.value)
langSelect.onchange = () => choose({ lang: langSelect.value })
speedSelect.onchange = () => choose({ speed: Number(speedSelect.value) })
qualitySelect.onchange = () => choose({ quality: qualitySelect.value as Quality })
playButton.onclick = toggle
example.onclick = () => {
  text.value = EXAMPLE
  text.dispatchEvent(new Event('input'))
  begin()
}
feeling.onchange = () => {
  const { value } = feeling
  feeling.value = ''
  if (value === SCENE) text.value = `${text.value.trimEnd()}\n\n${SCENE}`.trim()
  else {
    // Where the person was writing, with a space on both sides.
    const at = text.selectionStart
    const before = text.value.slice(0, at)
    const after = text.value.slice(at)
    const tag = `${/\S$/.test(before) ? ' ' : ''}[${value}]${/^\s/.test(after) ? '' : ' '}`
    text.setRangeText(tag, at, at, 'end')
  }
  text.dispatchEvent(new Event('input'))
  // On a phone the keyboard would cover half of it.
  if (!PHONE) text.focus()
}
again.onclick = sayAgain
edit.onclick = () => write()
reading.ondblclick = () => write()

score.onclick = (event) => {
  if (!listening) return
  const { line, from } = placeAt(bars(), event.offsetX / score.clientWidth)
  listen(line, from)
}

save.onclick = async () => {
  const rate = Math.max(...parts.map((part) => takes.get(part.key)!.rate))
  const pieces = parts.flatMap((part) => [toSamples(takes.get(part.key)!), new Float32Array(Math.round(part.line.pause * rate))])
  const all = new Float32Array(pieces.reduce((sum, piece) => sum + piece.length, 0))
  let at = 0
  for (const piece of pieces) {
    all.set(piece, at)
    at += piece.length
  }
  const name = loaded?.name.replace(/[\\/:*?"<>|]/g, '').slice(0, 80) || withoutTags(text.value).trim().split(/\s+/).slice(0, 6).join(' ').replace(/[\\/:*?"<>|.]/g, '') || 'Reading'
  try {
    if (await window.calliope.save(`${name}.wav`, toWav(all, rate))) status.textContent = 'Saved.'
  } catch (error) {
    status.textContent = `Could not save it. ${why(error)}`
  }
}

document.addEventListener('keydown', (event) => {
  if ($('speak').hidden) return
  if (event.key === 'Enter' && event.ctrlKey) {
    event.preventDefault()
    return toggle()
  }
  const on = event.target as HTMLElement
  if (!listening || on.closest('select') || event.ctrlKey || event.altKey) return
  if (event.key === ' ' && !on.closest('button')) toggle()
  else if (event.key === 'ArrowRight') listen(Math.min(parts.length - 1, now + 1))
  else if (event.key === 'ArrowLeft') listen(Math.max(0, now - 1))
  else if (event.key.toLowerCase() === 'r') sayAgain()
  else if (event.key === 'Escape') write()
  else return
  event.preventDefault()
})

export function startSpeak(): void {
  text.value = state.settings.text
  speedSelect.value = String(state.settings.speed)
  qualitySelect.value = state.settings.quality
  feeling.replaceChildren(
    Object.assign(new Option('Feelings', ''), { hidden: true }),
    ...MENU.map(([label, tags]) => {
      const group = Object.assign(document.createElement('optgroup'), { label })
      group.append(...tags.map((tag) => new Option(tag[0]!.toUpperCase() + tag.slice(1), tag)))
      return group
    }),
    document.createElement('hr'),
    new Option('Show me a scene', SCENE)
  )
  fillVoices()
  // On a phone, also when the next line is still in the making.
  state.addEventListener('hush', () => phase !== 'still' && pause())
  state.addEventListener('delay', (event) => {
    delay = (event as CustomEvent<string>).detail
    paint()
  })
  state.addEventListener('press', (event) => press((event as CustomEvent<string>).detail))
  state.addEventListener('voices', () => {
    fillVoices()
    changed()
  })
  state.addEventListener('voice', () => {
    voiceSelect.value = state.settings.voice
    fillLanguages()
    changed()
  })
  // Another page may have used the stage meanwhile.
  state.addEventListener('page', paint)
  window.calliope.onStep((id, part) => {
    if (busy?.id !== id) return
    busy.part = part
    if (phase !== 'playing') paint()
  })
  // The studio voice takes a gigabyte, so it waits until somebody writes.
  if (state.voice?.kind === 'house' || state.voice?.kind === 'natural') window.calliope.warm()
  new ResizeObserver(paint).observe(score)
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', paint)
  paint()
}
