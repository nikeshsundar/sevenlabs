import type { Mood } from './tags'

/**
 * Gives a finished line another melody and another sound, without changing whose
 * voice it is. The pitch is changed by moving single beats of the voice closer
 * together or further apart (PSOLA), so that the throat keeps its size: playing
 * it faster would turn everybody into a mouse. A whisper is the same throat with
 * noise in the place of the voice.
 */
export function act(samples: Float32Array, rate: number, mood: Mood): Float32Array {
  const { pitch, melody, tremble, breath, edge, volume } = mood
  let out = samples
  if (breath < 1 && (pitch !== 0 || melody !== 1 || tremble > 0)) out = repitch(out, rate, 2 ** (pitch / 12), melody, tremble)
  if (breath > 0) out = breathe(out, rate, breath)
  if (edge !== 0) out = sharpen(out, rate, edge)
  if (tremble > 0) out = shake(out, rate, tremble)
  return level(out, samples, volume)
}

const HOP_S = 0.005
const LOWEST = 50
const HIGHEST = 420

/** The pitch every 5 ms, 0 where there is no voice: in an s, or in silence. */
export function pitchOf(samples: Float32Array, rate: number): Float32Array {
  // Speech has its pitch far below 1000, and a quarter of the numbers is a sixteenth of the work.
  const thin = Math.max(1, Math.floor(rate / 8000))
  const low = new Float32Array(Math.floor(samples.length / thin))
  for (let i = 0; i < low.length; i++) {
    let sum = 0
    for (let j = 0; j < thin; j++) sum += samples[i * thin + j]!
    low[i] = sum / thin
  }
  const slow = rate / thin
  const shortest = Math.floor(slow / HIGHEST)
  const longest = Math.ceil(slow / LOWEST)
  const width = Math.round(slow * 0.03)
  const count = Math.ceil(samples.length / rate / HOP_S)
  const loudest = low.reduce((most, x) => Math.max(most, Math.abs(x)), 0)
  const found = new Float32Array(count)
  const likeness = new Float32Array(longest + 2)
  for (let frame = 0; frame < count; frame++) {
    const start = Math.round(frame * HOP_S * slow - (width + longest) / 2)
    if (start < 0 || start + width + longest + 1 >= low.length) continue
    let energy = 0
    for (let i = 0; i < width; i++) energy += low[start + i]! ** 2
    if (Math.sqrt(energy / width) < loudest * 0.02) continue
    let other = 0
    for (let i = 0; i < width; i++) other += low[start + shortest - 1 + i]! ** 2
    let best = 0
    for (let lag = shortest - 1; lag <= longest + 1; lag++) {
      let sum = 0
      for (let i = 0; i < width; i++) sum += low[start + i]! * low[start + lag + i]!
      likeness[lag] = sum / Math.sqrt(energy * other + 1e-12)
      if (lag >= shortest && lag <= longest) best = Math.max(best, likeness[lag]!)
      other += low[start + lag + width]! ** 2 - low[start + lag]! ** 2
    }
    if (best < 0.55) continue
    // Two beats look like one beat as well. The first that is nearly as good is the right one.
    for (let lag = shortest; lag <= longest; lag++) {
      const here = likeness[lag]!
      if (here < best * 0.88 || here < likeness[lag - 1]! || here < likeness[lag + 1]!) continue
      const bend = likeness[lag - 1]! - 2 * here + likeness[lag + 1]!
      found[frame] = slow / (lag + (bend < 0 ? (0.5 * (likeness[lag - 1]! - likeness[lag + 1]!)) / bend : 0))
      break
    }
  }
  return steady(found)
}

/** Takes out single jumps by an octave, and holes of one or two steps. */
function steady(pitch: Float32Array): Float32Array {
  const out = new Float32Array(pitch.length)
  for (let i = 0; i < pitch.length; i++) {
    const near = [...pitch.subarray(Math.max(0, i - 3), i + 4)].filter(Boolean).sort((a, b) => a - b)
    const middle = near[near.length >> 1] ?? 0
    if (near.length < 4) out[i] = 0
    else out[i] = pitch[i]! && Math.abs(Math.log2(pitch[i]! / middle)) < 0.25 ? pitch[i]! : middle
  }
  return out
}

const middleOf = (pitch: Float32Array): number => {
  const voiced = [...pitch].filter(Boolean).sort((a, b) => a - b)
  return voiced[voiced.length >> 1] ?? 0
}

function repitch(samples: Float32Array, rate: number, factor: number, melody: number, tremble: number): Float32Array {
  const pitch = pitchOf(samples, rate)
  const middle = middleOf(pitch)
  if (!middle) return samples
  const hop = HOP_S * rate
  const at = (place: number): number => pitch[Math.min(pitch.length - 1, Math.max(0, Math.round(place / hop)))]!

  // One mark on every beat of the voice, always at the same point of the wave. Elsewhere one every 5 ms.
  const marks: number[] = []
  const voiced: boolean[] = []
  let place = 0
  let inVoice = false
  while (place < samples.length) {
    const hertz = at(place)
    if (!hertz) {
      marks.push(Math.round(place))
      voiced.push(false)
      inVoice = false
      place += hop
      continue
    }
    const beat = rate / hertz
    const last = marks.at(-1)
    if (inVoice && last !== undefined) place = last + alike(samples, last, beat)
    else place = loudestNear(samples, place, beat / 2)
    if (last !== undefined && place <= last) place = last + beat
    if (place >= samples.length) break
    marks.push(Math.round(place))
    voiced.push(true)
    inVoice = true
    place += beat * (inVoice ? 1 : 0)
  }
  if (marks.length < 3) return samples

  const out = new Float32Array(samples.length)
  const weight = new Float32Array(samples.length)
  let nearest = 0
  let write = marks[0]!
  while (write < samples.length) {
    while (nearest + 1 < marks.length && Math.abs(marks[nearest + 1]! - write) <= Math.abs(marks[nearest]! - write)) nearest++
    const mark = marks[nearest]!
    const hertz = voiced[nearest] ? at(mark) : 0
    const beat = hertz ? rate / hertz : hop
    const half = Math.max(2, Math.round(beat))
    for (let i = -half; i <= half; i++) {
      const from = mark + i
      const to = Math.round(write) + i
      if (from < 0 || from >= samples.length || to < 0 || to >= out.length) continue
      const window = 0.5 + 0.5 * Math.cos((Math.PI * i) / half)
      out[to]! += samples[from]! * window
      weight[to]! += window
    }
    // From beat to beat as the voice itself went, so that what is not changed stays exactly as it was.
    // Counting the beats anew from the pitch falls beside them, and that sounds like a robot.
    const ahead = nearest + 1 < marks.length ? marks[nearest + 1]! - mark : beat
    if (!hertz) {
      write += ahead
      continue
    }
    const seconds = write / rate
    const wobble = tremble * (0.55 * Math.sin(2 * Math.PI * 5.6 * seconds) + 0.3 * Math.sin(2 * Math.PI * 8.3 * seconds + 1))
    const wanted = middle * factor * (hertz / middle) ** melody * 2 ** (wobble / 12)
    write += (ahead * hertz) / Math.min(HIGHEST * 1.5, Math.max(LOWEST * 0.7, wanted))
  }
  for (let i = 0; i < out.length; i++) out[i]! /= Math.max(0.35, weight[i]!)
  return out
}

/** How far ahead the wave looks most like it does here, close to one beat. */
function alike(samples: Float32Array, here: number, beat: number): number {
  const half = Math.round(beat / 2)
  let best = -Infinity
  let chosen = beat
  for (let ahead = Math.floor(beat * 0.85); ahead <= Math.ceil(beat * 1.15); ahead++) {
    let sum = 0
    let energy = 1e-9
    for (let i = -half; i <= half; i += 2) {
      const other = samples[here + ahead + i] ?? 0
      sum += (samples[here + i] ?? 0) * other
      energy += other * other
    }
    const score = sum / Math.sqrt(energy)
    if (score > best) {
      best = score
      chosen = ahead
    }
  }
  return chosen
}

function loudestNear(samples: Float32Array, place: number, reach: number): number {
  let best = Math.round(place)
  const end = Math.min(samples.length - 1, Math.round(place + 2 * reach))
  for (let i = best; i <= end; i++) if (Math.abs(samples[i]!) > Math.abs(samples[best]!)) best = i
  return best
}

/** The same numbers every time, so that a line sounds the same when it is made again. */
function noise(): () => number {
  let state = 0x9e3779b9
  return () => {
    state ^= state << 13
    state ^= state >>> 17
    state ^= state << 5
    return (state >>> 0) / 0x80000000 - 1
  }
}

/** Finds the shape of the throat every 10 ms (LPC) and blows air through it. */
function breathe(samples: Float32Array, rate: number, amount: number): Float32Array {
  const order = Math.min(50, Math.round(rate / 1000) + 4)
  const hop = Math.round(rate * 0.01)
  const width = hop * 3
  const random = noise()
  const air = new Float32Array(samples.length + width)
  const window = Float32Array.from({ length: width }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / width))
  const frame = new Float32Array(width)
  const like = new Float64Array(order + 1)
  const piece = new Float64Array(width + order)
  for (let start = -hop; start < samples.length; start += hop) {
    for (let i = 0; i < width; i++) {
      const x = samples[start + i] ?? 0
      // The highs are raised first, or the shape would follow the voice and not the throat.
      frame[i] = (x - 0.95 * (samples[start + i - 1] ?? 0)) * window[i]!
    }
    for (let lag = 0; lag <= order; lag++) {
      let sum = 0
      for (let i = lag; i < width; i++) sum += frame[i]! * frame[i - lag]!
      like[lag] = sum
    }
    if (like[0]! < 1e-9) continue
    const { filter, left } = shapeOf(like, order)
    const gain = Math.sqrt(left / width) * 1.7
    // Without the lowering of the highs that a voice has: a whisper is bright.
    for (let i = 0; i < width; i++) {
      let y = gain * random()
      for (let j = 1; j <= order; j++) y -= filter[j]! * piece[i + order - j]!
      piece[i + order] = y
      const to = start + i
      // Three windows lie on every place, and together they make one and a half.
      if (to >= 0 && to < air.length) air[to]! += (y * window[i]!) / 1.5
    }
    piece.copyWithin(0, hop, hop + order)
  }
  const out = new Float32Array(samples.length)
  // Some of the lows come back, but never the hum of the voice.
  let kept = 0
  for (let i = 0; i < out.length; i++) {
    kept = air[i]! + 0.55 * kept
    out[i] = kept
  }
  const match = Math.min(8, loudness(samples) / Math.max(1e-6, loudness(out)))
  const voice = Math.sqrt(1 - amount)
  for (let i = 0; i < out.length; i++) out[i] = out[i]! * match * Math.sqrt(amount) * (amount < 1 ? 0.6 : 1) + samples[i]! * voice
  return out
}

/** Levinson and Durbin's way to a filter that leaves as little as possible. */
function shapeOf(like: Float64Array, order: number): { filter: Float64Array; left: number } {
  const filter = new Float64Array(order + 1)
  const old = new Float64Array(order + 1)
  filter[0] = 1
  let left = like[0]! * 1.0001
  for (let i = 1; i <= order; i++) {
    let sum = like[i]!
    for (let j = 1; j < i; j++) sum += filter[j]! * like[i - j]!
    const turn = -sum / left
    old.set(filter)
    for (let j = 1; j < i; j++) filter[j] = old[j]! + turn * old[i - j]!
    filter[i] = turn
    left *= 1 - turn * turn
  }
  // A little softer than exact, or single tones ring in the whisper.
  let widen = 1
  for (let j = 1; j <= order; j++) filter[j]! *= widen *= 0.995
  return { filter, left: Math.max(left, 0) }
}

/** Raises or lowers everything above 1.8 kHz. */
function sharpen(samples: Float32Array, rate: number, decibels: number): Float32Array {
  const more = 10 ** (decibels / 20) - 1
  const step = 1 - Math.exp((-2 * Math.PI * 1800) / rate)
  const out = new Float32Array(samples.length)
  let low = 0
  for (let i = 0; i < out.length; i++) {
    low += step * (samples[i]! - low)
    out[i] = samples[i]! + more * (samples[i]! - low)
  }
  return out
}

function shake(samples: Float32Array, rate: number, amount: number): Float32Array {
  return samples.map((x, i) => x * (1 - 0.22 * amount * (1 + Math.sin((2 * Math.PI * 5.6 * i) / rate))))
}

function loudness(samples: Float32Array): number {
  let sum = 0
  for (const x of samples) sum += x * x
  return Math.sqrt(sum / Math.max(1, samples.length))
}

/** As loud as the mood wants it beside the plain line. */
function level(samples: Float32Array, before: Float32Array, volume: number): Float32Array {
  const gain = (loudness(before) * volume) / Math.max(1e-6, loudness(samples))
  return samples.map((x) => bend(x * gain))
}

/** What is too loud is bent, not cut off. */
export function bend(x: number): number {
  const size = Math.abs(x)
  return size <= 0.7 ? x : Math.sign(x) * (0.7 + 0.27 * Math.tanh((size - 0.7) / 0.27))
}
