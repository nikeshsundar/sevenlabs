import { describe, expect, it } from 'vitest'
import { Frames, type Said } from '../src/shared/frames'

const line = (value: object): Uint8Array => new TextEncoder().encode(`${JSON.stringify(value)}\n`)
const bytes = (sound: Float32Array): Uint8Array => new Uint8Array(sound.buffer)
const join = (...parts: Uint8Array[]): Uint8Array => new Uint8Array(Buffer.concat(parts))

/** Sound whose bytes are full of newlines and braces, the worst there is. */
const nasty = new Float32Array(new Uint8Array(4000).fill(0x0a).map((byte, i) => (i % 7 === 0 ? 0x7b : byte)).buffer)

const whole = join(
  line({ type: 'ready', languages: { ta: 'tamil' } }),
  line({ type: 'step', id: 1, step: 1, of: 2 }),
  line({ type: 'audio', id: 1, samples: nasty.length, rate: 24000 }),
  bytes(nasty),
  line({ type: 'done', id: 1 }),
  line({ type: 'failed', id: 2, why: 'குரல் இல்லை' })
)

function hear(pieces: Uint8Array[]): Said[] {
  const heard: Said[] = []
  const frames = new Frames((said) => heard.push(said))
  for (const piece of pieces) frames.push(piece)
  return heard
}

function cutBy(size: number): Uint8Array[] {
  const pieces: Uint8Array[] = []
  for (let at = 0; at < whole.length; at += size) pieces.push(whole.subarray(at, at + size))
  return pieces
}

describe('taking the engine output apart', () => {
  it('finds every answer when all of it comes at once', () => {
    expect(hear([whole]).map((said) => said.type)).toEqual(['ready', 'step', 'audio', 'done', 'failed'])
  })

  it('hears the same however the pipe cuts it', () => {
    const once = hear([whole])
    for (const size of [1, 2, 3, 5, 64, 1000, 4096]) expect(hear(cutBy(size))).toEqual(once)
  })

  it('keeps the sound exactly, even when it looks like text', () => {
    const audio = hear(cutBy(37)).find((said) => said.type === 'audio')
    expect(audio?.type === 'audio' && bytes(audio.sound)).toEqual(bytes(nasty))
  })

  it('is right with the shared buffers Node really delivers', () => {
    const pool = Buffer.alloc(whole.length + 3)
    pool.set(whole, 3)
    const audio = hear([pool.subarray(3, 70), pool.subarray(70)]).find((said) => said.type === 'audio')
    expect(audio?.type === 'audio' && bytes(audio.sound)).toEqual(bytes(nasty))
  })

  it('skips a line that is not an answer', () => {
    const chatter = new TextEncoder().encode('driver: hello\n')
    expect(hear([join(chatter, line({ type: 'done', id: 9 }))])).toEqual([{ type: 'done', id: 9 }])
  })

  it('copes with a sound of no length', () => {
    const heard = hear([join(line({ type: 'audio', id: 3, samples: 0, rate: 24000 }), line({ type: 'done', id: 3 }))])
    expect(heard.map((said) => said.type)).toEqual(['audio', 'done'])
  })
})
