import { resolve } from 'node:path'
import { readWave } from 'sherpa-onnx-node'
import { expect, it } from 'vitest'
import { House } from '../src/engine/house'
import type { Sound } from '../src/engine/studio'
import { EAR_RATE } from '../src/shared/ear'
import { mistakes } from '../src/shared/proof'
import { resample } from '../src/shared/resample'
import { chooseSample } from '../src/shared/sample'
import { textOf } from '../src/shared/words'

const house = new House(resolve('models'))

const toEar = ({ samples, rate }: Sound): Float32Array => resample(samples, rate, EAR_RATE)

const plain = (text: string): string => text.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, '')
const LINE = 'The lamps are lit, and there is a story to tell.'

it('says what it was given, in a house voice', async () => {
  const words = await house.hear(toEar(await house.say(LINE, 'en', 0, 1.05, 1)), 'europe')
  expect(plain(textOf(words))).toBe(plain(LINE))
})

it('speaks Hindi, and understands it', async () => {
  const sound = await house.say('नमस्ते, आज मौसम बहुत अच्छा है।', 'hi', 0, 1, 1)
  expect(sound.samples.length / sound.rate).toBeGreaterThan(1)
  const heard = await house.proof(toEar(sound), 'devanagari')
  expect(mistakes('नमस्ते, आज मौसम बहुत अच्छा है।', heard, 'hi')).toBeLessThan(0.18)
})

it('finds a whole-sentence sample', async () => {
  const wave = readWave(resolve('bench/src/omnivoice.cpp/examples/freeman.wav'))
  const recording = { samples: wave.samples, rate: wave.sampleRate }
  const sample = chooseSample(await house.hear(toEar(recording), 'europe'), recording.samples.length / recording.rate)!
  expect(sample.said).toBe('If you go into different cultures, they have different concepts of creation.')
})

it('gives every word its place, also after a long silence', async () => {
  const ear = toEar(await house.say(LINE, 'en', 5, 1, 1))
  const silence = new Float32Array(EAR_RATE * 8)
  const all = new Float32Array(ear.length * 2 + silence.length)
  all.set(ear)
  all.set(ear, ear.length + silence.length)
  const words = await house.hear(all, 'europe')
  expect(plain(textOf(words))).toBe(`${plain(LINE)} ${plain(LINE)}`)
  const again = words[words.length / 2]!
  expect(again.from).toBeGreaterThan((ear.length + silence.length) / EAR_RATE - 0.3)
  expect(again.from).toBeLessThan((ear.length + silence.length) / EAR_RATE + 0.8)
})

it('hears nothing in silence', async () => {
  expect(await house.hear(new Float32Array(EAR_RATE * 3), 'europe')).toEqual([])
})

it('takes noise away', async () => {
  const sound = await house.say(LINE, 'en', 0, 1, 1)
  let seed = 1
  const noisy = sound.samples.map((x) => x + ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 0.06)
  const quiet = house.clean({ samples: noisy, rate: sound.rate })
  const power = (all: Float32Array, rate: number): number => all.slice(0, rate * 0.08).reduce((sum, x) => sum + x * x, 0)
  expect(power(quiet.samples, quiet.rate)).toBeLessThan(power(noisy, sound.rate) / 10)
})

it('says it differently when asked again, and the same with the same seed', async () => {
  const [one, same, other] = [await house.say(LINE, 'en', 0, 1, 1), await house.say(LINE, 'en', 0, 1, 1), await house.say(LINE, 'en', 0, 1, 2)]
  expect(same.samples).toEqual(one.samples)
  expect(other.samples).not.toEqual(one.samples)
})
