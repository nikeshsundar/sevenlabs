import { color, sharpen } from './dom'
import type { Take } from './audio'
import { PEAKS } from '../../shared/level'

export interface Bar {
  seconds: number
  pause: number
  take?: Take
  /** How much of it is made, 0 to 1. */
  part: number
  failed: boolean
}

const STEP = 4

/** Draws the whole reading as one row of waves, one block for every line. */
export function drawScore(canvas: HTMLCanvasElement, bars: Bar[], now: number, place: number): void {
  const { pen, width, height } = sharpen(canvas)
  const total = bars.reduce((sum, bar) => sum + bar.seconds + bar.pause, 0)
  const middle = height / 2
  if (!total) {
    // Beads on a string, until there is something to hear.
    pen.fillStyle = color('line')
    for (let x = 0; x + 3 <= width; x += STEP * 2) pen.fillRect(x, middle - 1.5, 3, 3)
    return
  }
  const scale = width / total
  let start = 0
  bars.forEach((bar, i) => {
    const left = start * scale
    const long = bar.seconds * scale
    start += bar.seconds + bar.pause
    if (i === now) {
      pen.fillStyle = color('voice')
      pen.beginPath()
      pen.roundRect(left, 0, long, height, 8)
      pen.fill()
    }
    const [done, open] = i === now ? [color('on-voice'), color('voice-dim')] : [color('ink'), color('wave')]
    const edge = i === now ? 8 : 0
    if (!bar.take) {
      pen.fillStyle = bar.failed ? color('danger') : i === now ? open : color('line')
      pen.fillRect(left + edge, middle - 2, Math.max(1, long - 2 * edge), 4)
      pen.fillStyle = done
      pen.fillRect(left + edge, middle - 2, Math.max(0, long - 2 * edge) * bar.part, 4)
      return
    }
    const { peaks } = bar.take
    const count = Math.max(1, Math.floor((long - 2 * edge) / STEP))
    for (let k = 0; k < count; k++) {
      const from = Math.floor((k / count) * peaks.length)
      const to = Math.max(from + 1, Math.floor(((k + 1) / count) * peaks.length))
      let loudest = 0
      for (let j = from; j < to; j++) loudest = Math.max(loudest, peaks[j] ?? 0)
      const tall = Math.max(3, Math.sqrt(loudest) * (height - 14))
      pen.fillStyle = i < now || (i === now && from / PEAKS < place) ? done : open
      pen.fillRect(left + edge + k * STEP, middle - tall / 2, STEP - 1, tall)
    }
  })
}

/** Which line, and how far into it, a click at this part of the width means. */
export function placeAt(bars: Bar[], part: number): { line: number; from: number } {
  let left = part * bars.reduce((sum, bar) => sum + bar.seconds + bar.pause, 0)
  for (let line = 0; line < bars.length; line++) {
    const { seconds, pause } = bars[line]!
    if (left < seconds + pause || line === bars.length - 1) return { line, from: left < seconds ? left : 0 }
    left -= seconds + pause
  }
  return { line: 0, from: 0 }
}
