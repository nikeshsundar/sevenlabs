import { wasStopped, type Draft, type SoundData, type Voice } from '../../shared/bridge'
import { earFor, type Ear } from '../../shared/ear'
import { languageFor } from '../../shared/languages'
import { lookOf } from '../../shared/look'
import { Recorder, decode, player, toTake } from './audio'
import { $, PHONE, button, clock, color, make, sharpen, why } from './dom'
import { sound } from './stage'
import { show, state } from './state'

/** Whole sentences of six or seven seconds, with every sound of English somewhere in them. */
const PASSAGES: string[] = [
  'The old harbour wakes up slowly, long before the first boats come home. A woman in a yellow coat unlocks the bakery and hums a tune that nobody else remembers. By seven the whole street smells of bread, and even the gulls seem to be in a good mood.',
  'My grandfather kept bees behind the house, and he talked to them every single morning. He said they could tell when something was wrong before any of us did. I never believed him, but I still catch myself saying hello when I walk past the garden.',
  'We took the wrong train on a rainy Thursday, and it turned out to be the best mistake of the year. The last stop was a small town with one café and a view across the valley. We stayed until dark, played cards, and laughed about the plans we had thrown away.',
  'என் தாத்தா வீட்டுக்குப் பின்னால் ஒரு சிறிய தோட்டம் வைத்திருந்தார். தினமும் காலையில் அவர் செடிகளுக்குத் தண்ணீர் ஊற்றுவார். மழை பெய்த நாட்களில் நாங்கள் எல்லோரும் ஜன்னல் ஓரத்தில் உட்கார்ந்து தேநீர் குடிப்போம்.',
  'मेरे दादाजी के घर के पीछे एक छोटा सा बगीचा था। वे हर सुबह पौधों को पानी देते थे और उनसे बातें करते थे। बारिश के दिनों में हम सब खिड़की के पास बैठकर चाय पीते थे।'
]
const LONGEST_S = 60

const record = $<HTMLButtonElement>('record')
const fromFile = $<HTMLButtonElement>('from-file')
const file = $<HTMLInputElement>('voice-file')
const clean = $<HTMLInputElement>('clean')
const status = $('maker-status')
const level = $<HTMLCanvasElement>('mic-level')
const keeper = $<HTMLFormElement>('keeper')
const name = $<HTMLInputElement>('voice-name')
const consent = $<HTMLInputElement>('consent')
const press = $<HTMLButtonElement>('invent')

let passage = 0
let recorder: Recorder | null = null
let levels: number[] = []
let draft: { id: string; sample: NonNullable<Draft['sample']> } | null = null

/**
 * One new voice at a time. A second one would take the place of the first, and
 * hide the button that stops the microphone.
 */
function occupy(by: 'recording' | 'inventing' | 'something' | null): void {
  record.disabled = by !== null && by !== 'recording'
  fromFile.disabled = by !== null
  press.disabled = by !== null && by !== 'inventing'
}

function drawLevel(): void {
  const { pen, width, height } = sharpen(level)
  const count = Math.floor(width / 4)
  pen.fillStyle = color('ink')
  levels.slice(-count).forEach((loud, i, all) => {
    const tall = Math.max(2, Math.sqrt(loud) * height)
    pen.fillRect(width - (all.length - i) * 4, (height - tall) / 2, 3, tall)
  })
}

async function startRecording(): Promise<void> {
  player.stop()
  occupy('something')
  status.textContent = ''
  levels = []
  try {
    recorder = await Recorder.open((loudest) => {
      levels.push(loudest)
      drawLevel()
      if (!recorder) return
      status.textContent = `Recording, ${clock(recorder.seconds)}`
      if (recorder.seconds > LONGEST_S) void stopRecording()
    })
    record.textContent = 'Stop'
    record.classList.add('on')
    occupy('recording')
    // The person may have left while it was opened.
    if ($('voices').hidden) void stopRecording()
  } catch (error) {
    status.textContent = why(error)
    occupy(null)
  }
}

async function stopRecording(): Promise<void> {
  const done = recorder
  if (!done) return
  recorder = null
  record.textContent = 'Record'
  record.classList.remove('on')
  occupy('something')
  await consider(await done.stop(), '', earFor(languageFor(PASSAGES[passage % PASSAGES.length]!, 'en')))
}

function offer(made: Draft & { sample: NonNullable<Draft['sample']> }, called: string, invented: boolean): void {
  draft = { id: made.id, sample: made.sample }
  $('advice').textContent = made.complaint ? `${made.complaint} You can keep it anyway.` : ''
  $('advice').hidden = !made.complaint
  $('sample-said').textContent = made.sample.said
  name.value = called
  // Nobody has to be asked about a voice that nobody has.
  $('consent-row').hidden = invented
  consent.required = !invented
  consent.checked = false
  $('another').hidden = !invented
  $('discard').textContent = invented ? 'Throw away' : 'Record again'
  $('maker').hidden = $('inventor').hidden = true
  keeper.hidden = false
  keeper.scrollIntoView({ block: 'nearest' })
  name.focus()
}

const inventStatus = $('invent-status')
let inventing: string | null = null

async function invent(): Promise<void> {
  if (inventing) return window.calliope.stop(inventing)
  const id = crypto.randomUUID()
  inventing = id
  occupy('inventing')
  press.textContent = 'Stop'
  inventStatus.textContent = 'Getting ready…'
  try {
    const style = ['who', 'age', 'pitch', 'accent'].map((one) => $<HTMLSelectElement>(`invent-${one}`).value).join(', ')
    const made = await window.calliope.invent(id, style)
    if (!made.sample) throw new Error('That one did not work out. Please try again.')
    inventStatus.textContent = ''
    offer({ ...made, complaint: null, sample: made.sample }, '', true)
    // Not into a reading that was started on another page.
    if (!$('voices').hidden) player.play(made.sample)
  } catch (error) {
    inventStatus.textContent = wasStopped(error) ? '' : why(error)
  }
  inventing = null
  press.textContent = 'Invent a voice'
  occupy(null)
}

/** Finds the best part of a recording and shows it. */
async function consider(recording: SoundData, called: string, ear: Ear): Promise<void> {
  occupy('something')
  status.textContent = 'Listening to it…'
  try {
    const made = await window.calliope.draft(recording, clean.checked, ear)
    if (!made.sample) {
      status.textContent = made.complaint ?? 'I could not use this recording.'
      return
    }
    status.textContent = ''
    offer({ ...made, sample: made.sample }, called, false)
  } catch (error) {
    status.textContent = why(error)
  } finally {
    occupy(null)
  }
}

function discard(): void {
  player.stop()
  draft = null
  keeper.hidden = true
  $('maker').hidden = $('inventor').hidden = false
  levels = []
  drawLevel()
}

async function take(chosen: File | undefined): Promise<void> {
  file.value = ''
  // Dropped, while something else is going on.
  if (!chosen || fromFile.disabled) return
  occupy('something')
  status.textContent = 'Opening it…'
  try {
    await consider(await decode(chosen, 48_000), chosen.name.replace(/\.\w+$/, ''), state.settings.ear)
  } catch (error) {
    status.textContent = why(error)
    occupy(null)
  }
}

// ---- The list -----------------------------------------------------------------

async function sampleOf(voice: Voice): Promise<SoundData> {
  if (voice.kind === 'own') return window.calliope.sampleOf(voice.id)
  const text = voice.kind === 'studio' ? `Hello, I am ${voice.name}. [chuckles] Give me something to read, and I will bring it to life.` : `Hello, I am ${voice.name}. Give me something to read, and I will take my time with it.`
  return window.calliope.say({ id: crypto.randomUUID(), text, lang: 'en', voice: voice.id, speed: 1, quality: 'best', seed: 1 })
}

/** Says hello, while the sound rises behind its head. */
async function greet(voice: Voice, tile: HTMLElement, note: HTMLElement): Promise<void> {
  note.textContent = ''
  tile.classList.add('speaking')
  const over = (): void => {
    tile.classList.remove('speaking')
    sound([], 0, 0)
  }
  // A reading that is still going on would talk over it.
  state.dispatchEvent(new Event('hush'))
  try {
    await state.use(voice.id)
    const hello = await sampleOf(voice)
    // Meanwhile another one may have been pressed.
    if (state.settings.voice !== voice.id || $('voices').hidden) return over()
    const take = toTake(hello)
    const bars = [{ take, seconds: take.seconds, pause: 0, part: 1, failed: false }]
    let playing = true
    const end = (): void => {
      playing = false
      over()
    }
    player.play(hello, { ended: end, stopped: end })
    const follow = (): void => {
      if (!playing) return
      sound(bars, 0, player.place)
      requestAnimationFrame(follow)
    }
    follow()
  } catch (error) {
    over()
    note.textContent = why(error)
  }
}

function item(voice: Voice): HTMLLIElement {
  const row = make('li')
  const { color: tint, head, letter } = lookOf(voice)
  const called = make('strong', voice.name, 'called')
  const note = make('p', '', 'status')
  const tile = button('', () => void greet(voice, tile, note))
  tile.className = 'tile'
  tile.style.setProperty('--voice', tint)
  tile.dataset.voice = voice.id
  tile.ariaPressed = String(state.settings.voice === voice.id)
  tile.ariaLabel = `${voice.name}, listen and use`
  const figure = head ? Object.assign(make('img'), { src: head, alt: '', draggable: false }) : make('span', letter, 'letter')
  figure.ariaHidden = 'true'
  tile.append(called, figure)
  row.append(tile, note)
  if (voice.kind === 'own') {
    const after = make('div', '', 'after')
    after.append(button('Rename', () => rename(voice, after)), forgetButton(voice, note))
    tile.after(after)
  }
  return row
}

function rename(voice: Voice, after: HTMLElement): void {
  const field = make('input')
  field.type = 'text'
  field.value = voice.name
  field.maxLength = 60
  field.ariaLabel = 'New name'
  let over = false
  const finish = async (keep: boolean): Promise<void> => {
    if (over) return
    over = true
    if (keep && field.value.trim() && field.value !== voice.name) await window.calliope.rename(voice.id, field.value)
    await state.voicesChanged()
  }
  field.onkeydown = (event) => {
    if (event.key === 'Enter') void finish(true)
    if (event.key === 'Escape') void finish(false)
  }
  field.onblur = () => void finish(true)
  after.replaceChildren(field)
  field.select()
}

/** Asks once more in the same place, since a voice cannot be brought back. */
function forgetButton(voice: Voice, note: HTMLElement): HTMLButtonElement {
  let sure = false
  const forget = button('Delete', async () => {
    if (!sure) {
      sure = true
      forget.textContent = 'Delete for good'
      forget.classList.add('danger')
      return
    }
    try {
      await window.calliope.forget(voice.id)
      await state.voicesChanged()
    } catch (error) {
      note.textContent = why(error)
    }
  })
  forget.onblur = () => {
    sure = false
    forget.textContent = 'Delete'
    forget.classList.remove('danger')
  }
  return forget
}

function list(): void {
  const own = state.voices.filter((one) => one.kind === 'own')
  $('own').hidden = !own.length
  $('own').replaceChildren(...own.map(item))
  // Only the phone has a place for them.
  const fill = (id: string, wanted: (voice: Voice) => boolean): void => document.getElementById(id)?.replaceChildren(...state.voices.filter(wanted).map(item))
  fill('studio', (one) => one.kind === 'studio')
  for (const accent of ['American', 'British']) fill(accent, (one) => one.accent === accent)
  $('house').replaceChildren(...state.voices.filter((one) => one.kind === 'house').map(item))
}

export function startVoices(): void {
  const showPassage = (): void => {
    $('passage').textContent = PASSAGES[passage % PASSAGES.length]!
  }
  showPassage()
  $('other-passage').onclick = () => {
    passage++
    showPassage()
  }
  $('make').onclick = () => {
    if (keeper.hidden) $('maker').scrollIntoView({ behavior: 'smooth' })
    else keeper.scrollIntoView({ behavior: 'smooth' })
  }
  record.onclick = () => void (recorder ? stopRecording() : startRecording())
  fromFile.onclick = () => file.click()
  file.onchange = () => void take(file.files?.[0])
  $('hear-sample').onclick = () => draft && player.play(draft.sample)
  $('discard').onclick = discard
  press.onclick = () => void invent()
  $('another').onclick = () => {
    discard()
    void invent()
  }
  window.calliope.onStep((id, part) => {
    if (id === inventing) inventStatus.textContent = `Inventing, ${Math.round(part * 100)}%`
  })
  keeper.onsubmit = async (event) => {
    event.preventDefault()
    if (!draft) return
    try {
      const voice = await window.calliope.keep(draft.id, name.value)
      discard()
      await state.voicesChanged(voice.id)
      show('speak')
    } catch (error) {
      $('advice').textContent = why(error)
      $('advice').hidden = false
    }
  }
  const page = $('voices')
  page.ondragover = (event) => event.preventDefault()
  page.ondrop = (event) => {
    event.preventDefault()
    if (keeper.hidden) void take(event.dataTransfer?.files[0])
  }
  // A microphone must not stay open on a page that nobody sees.
  state.addEventListener('page', (event) => {
    const here = (event as CustomEvent).detail === 'voices'
    if (PHONE) return
    if (here) void Recorder.prepare().catch(() => {})
    else if (recorder) void stopRecording()
  })
  state.addEventListener('voices', list)
  state.addEventListener('voice', () => {
    for (const tile of page.querySelectorAll<HTMLElement>('.tile')) tile.ariaPressed = String(tile.dataset.voice === state.settings.voice)
  })
  list()
}
