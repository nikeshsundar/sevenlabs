import { bend } from './act'
import { resample } from './resample'

/**
 * What makes a voice sound big. Only what leaves the wave whole: bending the pitch
 * beat by beat, and pressing quiet and loud together, made these voices rough and
 * lifted the sound behind them by 9 dB, which people heard as a robot with an echo.
 */
export interface Body {
  /** Of the whole person: 1.06 has a throat 6% longer, and speaks that much lower. */
  size: number
  /** More of the chest, in decibels. */
  chest: number
  /** More of the consonants, in decibels. */
  edge: number
  /** How loud it is in the end. The other voices are around 0.065. */
  loud: number
}

/** Gives a voice its body. A bigger one takes longer, so the engine has to speak that much faster. */
export function embody(samples: Float32Array, rate: number, body: Body): Float32Array {
  // Hundredths of the rate, for which the filter is small.
  const out = body.size === 1 ? samples.slice() : resample(samples, 100, Math.round(100 * body.size))
  tilt(out, rate, 190, body.chest, 0)
  tilt(out, rate, 2300, 0, body.edge)
  hush(out, rate)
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

/** Between the words, what is quiet anyway becomes quieter still. */
function hush(samples: Float32Array, rate: number): void {
  const loudest = samples.reduce((most, x) => Math.max(most, Math.abs(x)), 0)
  const from = loudest * 0.012
  const go = 1 - Math.exp(-1 / (0.03 * rate))
  // Looks a little ahead, so that the start of a word is never touched.
  const ahead = Math.round(0.015 * rate)
  let level = 0
  let gain = 1
  for (let i = 0; i < samples.length; i++) {
    const size = Math.abs(samples[i + ahead] ?? 0)
    level = size > level ? size : level + go * (size - level)
    const wanted = level < from ? Math.max(0.2, level / from) : 1
    gain += (wanted > gain ? 0.02 : 0.002) * (wanted - gain)
    samples[i]! *= gain
  }
}
