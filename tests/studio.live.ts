import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { Stopped, Studio } from '../src/engine/studio'

const bench = resolve('bench')
const model = (name: string): string => resolve('models/omnivoice', name)
const file = join(bench, 'out/whole.rvq')
const said = 'If you go into different cultures, they have different concepts of creation.'
const args = ['--model', model('omnivoice-base-Q4_K_M.gguf'), '--codec', model('omnivoice-tokenizer-Q8_0.gguf')]
const studio = new Studio({ file: resolve('native/bin/calliope-voice.exe'), args })

beforeAll(() => studio.learn(join(bench, 'out/whole.wav'), file))
afterAll(() => studio.close())

it('learned the voice and knows its languages', () => {
  expect(existsSync(file)).toBe(true)
  expect(Object.keys(studio.languages).length).toBeGreaterThan(600)
  expect(studio.languages.ta).toMatch(/tamil/i)
  expect(studio.languages.hi).toMatch(/hindi/i)
})

it('says a line in that voice', async () => {
  let steps = 0
  const sound = await studio.speak({ text: 'The kettle is on.', lang: 'en', voice: { file, said }, steps: 8, seed: 42 }, () => steps++)
  const seconds = sound.samples.length / sound.rate
  const loudest = sound.samples.reduce((most, one) => Math.max(most, Math.abs(one)), 0)
  expect(steps).toBe(8)
  expect(seconds).toBeGreaterThan(0.6)
  expect(seconds).toBeLessThan(4)
  expect(loudest).toBeGreaterThan(0.05)
  expect(loudest).toBeLessThanOrEqual(1)
})

it('stops within a step or two', async () => {
  const stop = new AbortController()
  let asked = 0
  const text = 'This sentence is long enough to take a good while, which is why somebody might want to stop it.'
  const line = studio.speak({ text, lang: 'en', voice: { file, said }, steps: 32, seed: 1 }, () => {
    if (asked === 0) {
      asked = performance.now()
      stop.abort()
    }
  }, stop.signal)
  await expect(line).rejects.toBeInstanceOf(Stopped)
  expect(performance.now() - asked).toBeLessThan(4000)
})

it('speaks slower and faster when asked', async () => {
  const lengths: number[] = []
  for (const pace of [105, 85, 65]) {
    const sound = await studio.speak({ text: 'The kettle is on, and the cups are ready.', lang: 'en', voice: { file, said }, steps: 8, seed: 42, pace })
    lengths.push(sound.samples.length / sound.rate)
  }
  expect(lengths[0]!).toBeGreaterThan(lengths[1]! * 1.1)
  expect(lengths[2]!).toBeLessThan(lengths[1]! * 0.9)
})
