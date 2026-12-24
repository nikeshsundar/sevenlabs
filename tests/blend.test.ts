import { describe, expect, it } from 'vitest'
import { BLENDS, withBlends } from '../src/shared/blend'
import { embody } from '../src/shared/body'
import { finish, HOUSE, speedOf } from '../src/shared/house'

/** Ten voices with two numbers for the sound and one for the rhythm. */
function file(): Uint8Array {
  const out = new Uint8Array(48 + 10 * 3 * 4)
  const view = new DataView(out.buffer)
  ;[10, 1, 2, 10, 1, 1].forEach((size, i) => view.setBigInt64(i * 8, BigInt(size), true))
  for (let i = 0; i < 30; i++) view.setFloat32(48 + i * 4, i, true)
  return out
}

describe('mixed voices', () => {
  it('stand behind the ten, which stay as they are', () => {
    const half = [0.5, 0.5, 0, 0, 0, 0, 0, 0, 0, 0]
    const beyond = [0, 0, 0, 0, 0, 0, 0, 0, -0.5, 1.5]
    const made = withBlends(file(), [half, beyond])
    const view = new DataView(made.buffer)
    expect(made).toHaveLength(48 + 12 * 3 * 4)
    expect([0, 24].map((at) => Number(view.getBigInt64(at, true)))).toEqual([12, 12])
    const numbers = Array.from({ length: 36 }, (_, i) => view.getFloat32(48 + i * 4, true))
    expect(numbers.slice(0, 20)).toEqual(Array.from({ length: 20 }, (_, i) => i))
    expect(numbers.slice(20, 24)).toEqual([1, 2, 19, 20])
    expect(numbers.slice(24)).toEqual([20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 20.5, 29.5])
  })

  it('refuse a file that is cut off', () => {
    expect(() => withBlends(file().subarray(0, 100))).toThrow('damaged')
  })

  it('have a recipe each, whose parts make one whole', () => {
    expect(HOUSE.map((voice) => voice.sid).sort((a, b) => a! - b!)).toEqual(Array.from({ length: 10 + BLENDS.length }, (_, i) => i))
    for (const blend of BLENDS) {
      expect(blend).toHaveLength(10)
      expect(blend.reduce((sum, part) => sum + part, 0)).toBeCloseTo(1, 2)
    }
  })
})

describe('the body of a voice', () => {
  const rate = 44100
  const hum = Float32Array.from({ length: rate }, (_, i) => 0.1 * (1 + Math.sin((2 * Math.PI * 3 * i) / rate)) * Math.sin((2 * Math.PI * 200 * i) / rate))
  const loudness = (sound: Float32Array): number => Math.sqrt(sound.reduce((sum, x) => sum + x * x, 0) / sound.length)
  const body = { size: 1, chest: 0, edge: 0, loud: 0.1 }

  it('makes it larger, as loud as it should be, and never too loud', () => {
    expect(embody(hum, rate, { ...body, size: 1.05 })).toHaveLength(Math.round(rate * 1.05))
    expect(loudness(embody(hum, rate, body))).toBeCloseTo(0.1, 2)
    expect(embody(hum, rate, { ...body, loud: 0.6, chest: 6, edge: 6 }).every((x) => Math.abs(x) < 1)).toBe(true)
  })

  it('makes silence more silent, and leaves the words alone', () => {
    const words = Float32Array.from({ length: rate }, (_, i) => (i < rate / 2 ? 0.3 : 0.001) * Math.sin((2 * Math.PI * 200 * i) / rate))
    const made = embody(words, rate, body)
    const gap = (sound: Float32Array): number => loudness(sound.subarray(rate * 0.8, rate * 0.95)) / loudness(sound.subarray(rate * 0.1, rate * 0.4))
    expect(gap(made)).toBeLessThan(gap(words) * 0.5)
    const [first, middle] = [loudness(made.subarray(rate * 0.05, rate * 0.1)), loudness(made.subarray(rate * 0.2, rate * 0.4))]
    expect(first / middle).toBeCloseTo(1, 2)
  })

  it('leaves the ten as they were', () => {
    const sound = { samples: hum, rate }
    expect(finish(3, sound)).toBe(sound)
    expect(finish(10, sound).samples).not.toBe(hum)
    expect(speedOf(10, 1, 'Hello')).toBeGreaterThan(speedOf(0, 1, 'Hello'))
  })

  it('does not hurry short lines so much that words get lost', () => {
    expect(speedOf(10, 1.5, 'And nobody told me!')).toBe(speedOf(0, 1.5, 'And nobody told me!'))
    expect(speedOf(0, 1.5, 'And nobody told me! '.repeat(5))).toBeGreaterThan(speedOf(0, 1.5, 'And nobody told me!'))
  })
})
