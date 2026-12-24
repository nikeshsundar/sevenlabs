import { act, bend } from './act'
import { resample } from './resample'

/** What makes a voice sound big. A radio station does the same to its announcers. */
export interface Body {
  /** Of the whole person: 1.06 has a throat 6% longer, and speaks that much lower. */
  size: number
  /** Half tones up or down, on top of that. */
  pitch: number
  /** How far the melody goes up and down. Deep voices tend to stay on one note, and that sounds sleepy. */
  melody: number
  /** More of the chest, in decibels. */
  chest: number
  /** More of the consonants, in decibels. */
  edge: number
  /** How firmly quiet and loud are held together. 1 not at all, 3 like on the radio. */
  press: number
  /** How loud it is in the end. The other voices are around 0.065. */
  loud: number
}

/** Gives a voice its body. A bigger one takes longer, so the engine has to speak that much faster. */
export function embody(samples: Float32Array, rate: number, body: Body): Float32Array {
  const { size, pitch, melody } = body
  const lively = melody === 1 && !pitch ? samples : act(samples, rate, { name: '', speed: 1, pitch, melody, volume: 1, breath: 0, tremble: 0, edge: 0 })
  // Hundredths of the rate, for which the filter is small.
  const out = size === 1 ? lively.slice() : resample(lively, 100, Math.round(100 * size))
  tilt(out, rate, 190, body.chest, 0)
  tilt(out, rate, 2300, 0, body.edge)
  press(out, rate, body.press)
  let sum = 0
  for (const x of out) sum += x * x
  const gain = body.loud / Math.max(1e-6, Math.sqrt(sum / Math.max(1, out.length)))
  for (let i = 0; i < out.length; i++) out[i] = bend(out[i]! * gain)
  return out
}

/** Raises what is below a pitch, and what is above it. */
function tilt(samples: Float32Array, rate: number, hertz: number, below: number, above: number): void {
  if (!below && !above) return
  const step = 1 - Math.exp((-2 * Math.PI * hertz) / rate)
  const [lows, highs] = [10 ** (below / 20), 10 ** (above / 20)]
  let low = 0
  for (let i = 0; i < samples.length; i++) {
    low += step * (samples[i]! - low)
    samples[i] = low * lows + (samples[i]! - low) * highs
  }
}

/** Turns loud moments down, so that the rest can be louder. Quick to grab and slow to let go. */
function press(samples: Float32Array, rate: number, ratio: number): void {
  if (ratio <= 1) return
  const loudest = samples.reduce((most, x) => Math.max(most, Math.abs(x)), 0)
  const from = loudest * 0.12
  const grab = 1 - Math.exp(-1 / (0.004 * rate))
  const go = 1 - Math.exp(-1 / (0.09 * rate))
  let level = 0
  for (let i = 0; i < samples.length; i++) {
    const size = Math.abs(samples[i]!)
    level += (size > level ? grab : go) * (size - level)
    if (level > from) samples[i]! *= (level / from) ** (1 / ratio - 1)
  }
}
