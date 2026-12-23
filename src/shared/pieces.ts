const WINDOW_S = 0.05
/** A pause between two sentences is about this long. */
const PAUSE = 6

/** How loud every twentieth of a second is. */
function levels(samples: Float32Array, rate: number): Float32Array {
  const width = Math.round(rate * WINDOW_S)
  const all = new Float32Array(Math.ceil(samples.length / width))
  for (let k = 0; k < all.length; k++) {
    let energy = 0
    const end = Math.min(samples.length, (k + 1) * width)
    for (let i = k * width; i < end; i++) energy += samples[i]! ** 2
    all[k] = Math.sqrt(energy / (end - k * width))
  }
  return all
}

/**
 * Cuts a long recording into pieces that a listening model can take, each at
 * the quietest moment there is.
 *
 * Nothing is left out. A speech detector used to choose what to listen to, and
 * it dropped soft beginnings: in one of ten test recordings half a sentence.
 */
export function toPieces(samples: Float32Array, rate: number, least = 12, most = 24): { start: number; end: number }[] {
  const width = Math.round(rate * WINDOW_S)
  const loud = levels(samples, rate)
  const pieces: { start: number; end: number }[] = []
  let start = 0
  while (samples.length - start > most * rate) {
    const first = Math.floor((start + least * rate) / width)
    const last = Math.floor((start + most * rate) / width) - PAUSE
    let quietest = Infinity
    let cut = last
    for (let k = first; k <= last; k++) {
      let sum = 0
      for (let j = 0; j < PAUSE; j++) sum += loud[k + j]!
      if (sum < quietest) {
        quietest = sum
        cut = k
      }
    }
    const end = (cut + PAUSE / 2) * width
    pieces.push({ start, end })
    start = end
  }
  if (samples.length > start) pieces.push({ start, end: samples.length })
  return pieces
}
