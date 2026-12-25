import { spokenBy } from '../../shared/languages'
import { levelAt } from '../../shared/level'
import { lookOf } from '../../shared/look'
import { $, PHONE, color, forgetColors, make, sharpen } from './dom'
import type { Bar } from './score'
import { state } from './state'

const passing = $<HTMLCanvasElement>('passing')
const figure = $('figure')
const choice = $<HTMLSelectElement>('voice')

const [STEP, WIDE] = [18, 11]
/** Seconds of speech that one bar stands for. */
const SPAN = 0.075

let loud = 0
let shown = ''

/** The voice that speaks gives the window its colour and stands in it. */
export function dress(): void {
  const { voice } = state
  if (!voice) return
  const { color: tint, head, letter } = lookOf(voice)
  document.documentElement.style.setProperty('--voice', tint)
  forgetColors()
  choice.classList.toggle('long', voice.name.length > 9)
  $('about').textContent = voice.about ? `${voice.about} · ${voice.accent ?? 'over the internet'}` : PHONE ? 'Small and quick' : `Speaks ${spokenBy(voice.kind).length} languages`
  if (shown !== `${voice.id} ${voice.name}`) {
    const first = !shown
    shown = `${voice.id} ${voice.name}`
    if (head) {
      const picture = make('img', '', first ? '' : 'new')
      picture.src = head
      picture.alt = ''
      figure.replaceChildren(picture)
    } else figure.replaceChildren(make('span', letter, 'letter'))
  }
  sound([], 0, 0)
}

/** The sound rises behind the head, as it is being said. */
export function sound(bars: Bar[], now: number, place: number): void {
  const { pen, width, height } = sharpen(passing)
  const top = height - figure.clientHeight * 0.86
  const count = Math.ceil(width / STEP) + 2
  // The bars move along with the time, instead of jumping from one to the next.
  const whole = Math.floor(place / SPAN)
  const shift = place / SPAN - whole
  pen.fillStyle = color('voice-deep')
  for (let i = 0; i < count; i++) {
    const level = Math.sqrt(levelAt(bars, now, (whole + i - Math.floor(count / 2)) * SPAN, SPAN))
    const tall = level * Math.min(230, top * 0.95)
    pen.beginPath()
    pen.roundRect((i - shift - 0.5) * STEP, top - tall, WIDE, height - top + tall, WIDE / 2)
    pen.fill()
  }
  loud += (Math.sqrt(levelAt(bars, now, place, SPAN)) - loud) * 0.25
  figure.style.setProperty('--loud', loud.toFixed(3))
}

export function startStage(): void {
  for (const kind of ['voice', 'voices']) state.addEventListener(kind, dress)
  new ResizeObserver(() => sound([], 0, 0)).observe(passing)
  dress()
}
