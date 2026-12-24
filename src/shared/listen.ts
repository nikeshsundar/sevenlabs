import { EAR_RATE, type Ear } from './ear'
import { toPieces } from './pieces'
import { toWords, type Heard, type Word } from './words'

/** The listening model itself, wherever it runs. Takes one channel at EAR_RATE. */
export type Decode = (samples: Float32Array) => Promise<Heard>

/**
 * Seconds of silence to put around what is heard. The next one is for when
 * nothing came out.
 *
 * The model for Europe sometimes writes nothing at all for clear speech. In 100
 * cuts of one talk that happened 11 times with 0.4 s of silence and twice with
 * 2 s; 40 people read with 3.8% and 2.6% of the words wrong. Faint noise also
 * helps with that talk, but ruins quiet recordings. See bench/choose.cjs.
 */
const QUIET = { europe: [2, 0.2, 3], world: [0.4, 1] }

export async function listen(decode: Decode, which: Ear, samples: Float32Array, offset: number): Promise<Word[]> {
  for (const quiet of which === 'europe' ? QUIET.europe : QUIET.world) {
    const start = Math.round(quiet * EAR_RATE)
    const padded = new Float32Array(samples.length + 2 * start)
    padded.set(samples, start)
    const words = toWords(await decode(padded), offset - quiet)
    const latest = offset + samples.length / EAR_RATE
    const inside = (time: number): number => Math.min(latest, Math.max(offset, time))
    if (words.length) return words.map(({ text, from, to }) => ({ text, from: inside(from), to: inside(to) }))
  }
  return []
}

/** Writes down a recording of any length, with the time of every word. `check` may throw to stop it. */
export async function listenToAll(decode: Decode, which: Ear, samples: Float32Array, check: () => void, step?: (part: number) => void): Promise<Word[]> {
  const words: Word[] = []
  for (const { start, end } of toPieces(samples, EAR_RATE)) {
    check()
    words.push(...(await listen(decode, which, samples.slice(start, end), start / EAR_RATE)))
    step?.(end / samples.length)
  }
  return words
}
