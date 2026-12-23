const WINDOW_S = 0.01
/** Kept before the first sound and after the last, which fades more slowly. */
const BEFORE_S = 0.05
const AFTER_S = 0.12
/** Part of the loudest moment that still counts as speech: 45 decibels below it. */
const QUIET = 0.0056

/**
 * Cuts off the silence at both ends of a line. Voices add up to half a second
 * on each side, and a text read like that drags. The pauses are ours to choose.
 */
export function trim(samples: Float32Array, rate: number): Float32Array {
  const width = Math.max(1, Math.round(rate * WINDOW_S))
  const levels: number[] = []
  for (let at = 0; at < samples.length; at += width) {
    let energy = 0
    const end = Math.min(samples.length, at + width)
    for (let i = at; i < end; i++) energy += samples[i]! ** 2
    levels.push(Math.sqrt(energy / (end - at)))
  }
  const least = levels.reduce((most, level) => Math.max(most, level), 0) * QUIET
  const first = levels.findIndex((level) => level > least)
  if (first < 0) return samples
  const last = levels.findLastIndex((level) => level > least)
  const from = Math.max(0, first * width - Math.round(BEFORE_S * rate))
  const to = Math.min(samples.length, (last + 1) * width + Math.round(AFTER_S * rate))
  const cut = samples.slice(from, to)
  // Room noise that starts all at once is heard as a click.
  const fade = Math.min(Math.round(0.008 * rate), cut.length >> 1)
  for (let i = 0; i < fade; i++) {
    cut[i]! *= i / fade
    cut[cut.length - 1 - i]! *= i / fade
  }
  return cut
}
