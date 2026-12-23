/** Zero crossings on each side. More is sharper and slower; 16 is cleaner than anyone can hear. */
const REACH = 16

const common = (a: number, b: number): number => (b ? common(b, a % b) : a)

/**
 * Changes the sample rate, with a windowed sinc filter.
 *
 * Simply leaving samples out would fold high sounds down into the voice, and
 * the listening model would hear an "s" as noise.
 */
export function resample(samples: Float32Array, from: number, to: number): Float32Array {
  if (from === to || samples.length === 0) return samples
  /** Below 1 when going down: everything the new rate cannot hold is removed. */
  const width = Math.min(1, to / from) * 0.97
  const reach = Math.ceil(REACH / width)
  const taps = 2 * reach + 1

  // Output samples fall between input samples in only a few different ways:
  // three for 48,000 to 16,000. The filter is worked out once for each of them.
  const shared = common(from, to)
  const up = to / shared
  const down = from / shared
  const filters = new Float32Array(up * taps)
  for (let phase = 0; phase < up; phase++) {
    let sum = 0
    for (let tap = 0; tap < taps; tap++) {
      const x = (tap - reach - phase / up) * width
      const inside = Math.abs(x) < REACH
      const sinc = x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x)
      const weight = inside ? sinc * (0.5 + 0.5 * Math.cos((Math.PI * x) / REACH)) : 0
      filters[phase * taps + tap] = weight
      sum += weight
    }
    for (let tap = 0; tap < taps; tap++) filters[phase * taps + tap]! /= sum
  }

  const out = new Float32Array(Math.max(1, Math.round((samples.length * to) / from)))
  for (let i = 0; i < out.length; i++) {
    const place = i * down
    const start = Math.floor(place / up) - reach
    const filter = (place % up) * taps
    const first = Math.max(0, -start)
    const last = Math.min(taps, samples.length - start)
    let sum = 0
    for (let tap = first; tap < last; tap++) sum += samples[start + tap]! * filters[filter + tap]!
    out[i] = sum
  }
  return out
}
