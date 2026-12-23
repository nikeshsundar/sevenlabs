import { EAR_RATE } from '../../shared/ear'
import { Recorder } from './audio'
import { lookOf } from '../../shared/look'
import { $, color, forgetColors, sharpen, why } from './dom'

const says = $('says')
const wave = $<HTMLCanvasElement>('wave')

let opening: Promise<Recorder> | null = null
let levels: number[] = []

function draw(): void {
  const { pen, width, height } = sharpen(wave)
  const count = Math.floor(width / 5)
  pen.fillStyle = color('on-voice')
  const last = levels.slice(-count)
  for (let i = 0; i < count; i++) {
    const loud = last[last.length - count + i] ?? 0
    const tall = Math.max(3, Math.sqrt(loud) * height)
    pen.fillRect(i * 5, (height - tall) / 2, 3, tall)
  }
}

/** In the colour of the voice that was chosen last. */
async function dress(): Promise<void> {
  const [{ voice }, voices] = await Promise.all([window.calliope.settings(), window.calliope.voices()])
  const found = voices.find((one) => one.id === voice)
  if (!found) return
  document.documentElement.style.setProperty('--voice', lookOf(found).color)
  forgetColors()
}

function put(state: string, text: string): void {
  document.body.dataset.state = state
  says.textContent = text
}

window.calliope.onDictation(async (now) => {
  if (now === 'listening') {
    levels = []
    put('opening', 'One moment…')
    void dress()
    opening = Recorder.open((loudest) => {
      // Only now is anything heard. Saying so earlier would cost the first word.
      if (document.body.dataset.state === 'opening') put('listening', 'Listening')
      levels.push(loudest)
      draw()
    }, EAR_RATE)
    try {
      await opening
    } catch (error) {
      opening = null
      window.calliope.dictated(null, why(error))
    }
  } else if (now === 'writing' && opening) {
    const recorder = opening
    opening = null
    put('writing', 'Writing it down…')
    try {
      const { samples } = await (await recorder).stop()
      window.calliope.dictated(samples)
    } catch (error) {
      window.calliope.dictated(null, why(error))
    }
  }
})

void Recorder.prepare(EAR_RATE).catch(() => {})
window.calliope.onNote((text) => put('note', text))
