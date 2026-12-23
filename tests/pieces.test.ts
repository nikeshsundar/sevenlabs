import { describe, expect, it } from 'vitest'
import { toPieces } from '../src/shared/pieces'

const RATE = 1000
/** Loud, with silences at the given seconds, each 0.4 s long. */
const talk = (seconds: number, pauses: number[]): Float32Array =>
  Float32Array.from({ length: seconds * RATE }, (_, i) => (pauses.some((at) => i / RATE >= at && i / RATE < at + 0.4) ? 0 : Math.sin(i)))

describe('cutting a recording', () => {
  it('leaves a short one whole', () => {
    expect(toPieces(talk(20, [5]), RATE)).toEqual([{ start: 0, end: 20 * RATE }])
    expect(toPieces(new Float32Array(0), RATE)).toEqual([])
  })

  it('cuts in the pauses', () => {
    const pieces = toPieces(talk(50, [5, 17, 33]), RATE)
    expect(pieces.length).toBe(3)
    expect(pieces[0]!.end / RATE).toBeGreaterThan(17)
    expect(pieces[0]!.end / RATE).toBeLessThan(17.4)
    expect(pieces[1]!.end / RATE).toBeGreaterThan(33)
    expect(pieces[1]!.end / RATE).toBeLessThan(33.4)
  })

  it('leaves nothing out, and no piece is too long, even without a pause', () => {
    for (const seconds of [24, 24.1, 60, 301]) {
      const samples = talk(seconds, [])
      const pieces = toPieces(samples, RATE)
      expect(pieces[0]!.start).toBe(0)
      expect(pieces.at(-1)!.end).toBe(samples.length)
      pieces.slice(1).forEach((piece, i) => expect(piece.start).toBe(pieces[i]!.end))
      for (const { start, end } of pieces) expect(end - start).toBeLessThanOrEqual(24 * RATE)
    }
  })
})
