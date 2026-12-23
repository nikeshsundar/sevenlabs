import { textOf, toSentences, type Word } from './words'

/**
 * Chooses the part of a recording that a voice is cloned from.
 *
 * This matters more than any setting of the engine. A sample that stops in
 * the middle of a sentence makes the voice finish that sentence before every
 * line it says ("Uh, have you ever..."), and an "uh" in the sample comes back
 * in the speech. Measured on 2026-12-23: 6 of 12 lines were right with a
 * sample cut at six seconds sharp, 8 of 8 with whole sentences.
 */
export interface Sample {
  from: number
  to: number
  /** Exactly what is said in it. */
  said: string
}

export interface Loudness {
  /** 0 to 1. */
  loudest: number
  /** How much louder the voice is than the room, in decibels. */
  overNoise: number
  /** Part of the samples that hit the ceiling, 0 to 1. */
  clipped: number
}

const BEST_S = 6.5
const SHORTEST_S = 3
const LONGEST_S = 10
/** Room before and after, so that no sound of the first and last word is lost. */
const BEFORE_S = 0.12
const AFTER_S = 0.18

const FILLER = /^(uh+|um+|uhm|er+|erm|hm+|mm+|ah+|eh)[.,?!…]*$/iu

/** Null when there is no whole sentence of a useful length. */
export function chooseSample(words: Word[], length: number): Sample | null {
  const sentences = toSentences(words)
  let best: { cost: number; words: Word[] } | null = null

  for (let first = 0; first < sentences.length; first++) {
    const chosen: Word[] = []
    for (let last = first; last < sentences.length; last++) {
      if (!sentences[last]!.whole) break
      chosen.push(...sentences[last]!.words)
      const seconds = chosen.at(-1)!.to - chosen[0]!.from
      if (seconds > LONGEST_S) break
      if (seconds < SHORTEST_S) continue
      const fillers = chosen.filter((word) => FILLER.test(word.text)).length
      // A small letter: the recording began in the middle of this sentence.
      const torn = /^\p{Ll}/u.test(chosen[0]!.text) ? 5 : 0
      const cost = Math.abs(seconds - BEST_S) + 5 * fillers + torn + longestGap(chosen)
      if (!best || cost < best.cost) best = { cost, words: [...chosen] }
    }
  }
  if (!best) return null

  const start = best.words[0]!
  const end = best.words.at(-1)!
  // The room must not reach into the words next door.
  const before = words[words.indexOf(start) - 1]
  const after = words[words.indexOf(end) + 1]
  return {
    from: Math.max(0, before ? middle(before.to, start.from, start.from - BEFORE_S) : start.from - BEFORE_S),
    to: Math.min(length, after ? Math.min(end.to + AFTER_S, Math.max(end.to, (end.to + after.from) / 2)) : end.to + AFTER_S),
    said: textOf(best.words)
  }
}

const middle = (left: number, right: number, wanted: number): number => Math.min(right, Math.max(wanted, (left + right) / 2))

function longestGap(words: Word[]): number {
  let longest = 0
  for (let i = 1; i < words.length; i++) longest = Math.max(longest, words[i]!.from - words[i - 1]!.to)
  return longest
}

export function measure(samples: Float32Array, rate: number): Loudness {
  let loudest = 0
  let clipped = 0
  const width = Math.max(1, Math.round(rate * 0.03))
  const levels: number[] = []
  for (let at = 0; at + width <= samples.length; at += width) {
    let energy = 0
    for (let i = at; i < at + width; i++) {
      const size = Math.abs(samples[i]!)
      energy += size * size
      if (size > loudest) loudest = size
      if (size >= 0.995) clipped++
    }
    levels.push(energy / width)
  }
  levels.sort((a, b) => a - b)
  const level = (part: number): number => levels[Math.min(levels.length - 1, Math.floor(levels.length * part))] ?? 0
  const overNoise = 10 * Math.log10((level(0.85) + 1e-10) / (level(0.08) + 1e-10))
  return { loudest, overNoise, clipped: samples.length ? clipped / samples.length : 0 }
}

/** What to tell the person, or null when the recording is good. Worst first. */
export function complaint(loudness: Loudness, sample: Sample | null, seconds: number): string | null {
  if (loudness.loudest < 0.02) return 'I hear almost nothing. Is this the right microphone?'
  if (!sample && seconds < SHORTEST_S + 1) return 'That was very short. Say two or three whole sentences.'
  if (!sample) return 'I could not find a whole sentence. Speak a little longer, and stop at the end of a sentence.'
  if (loudness.clipped > 0.001) return 'It is too loud and crackles. Move back a little or turn the microphone down.'
  if (loudness.overNoise < 15) return 'The room is noisy. Somewhere quieter will sound much better.'
  if (loudness.loudest < 0.08) return 'It is rather quiet. Come a little closer to the microphone.'
  return null
}
