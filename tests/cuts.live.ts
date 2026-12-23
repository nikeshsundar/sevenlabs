import { resolve } from 'node:path'
import { readWave } from 'sherpa-onnx-node'
import { expect, it } from 'vitest'
import { House } from '../src/engine/house'
import { EAR_RATE } from '../src/shared/ear'
import { resample } from '../src/shared/resample'

/** Dictation begins and ends in the middle of things. That must not cost all the words. */
it('hears something in every cut of a talk', async () => {
  const house = new House(resolve('models'))
  const talk = readWave(resolve('bench/src/omnivoice.cpp/examples/freeman.wav'))
  const samples = resample(talk.samples, talk.sampleRate, EAR_RATE)
  let seed = 7
  const random = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647
  const silent: string[] = []
  for (let i = 0; i < 100; i++) {
    const seconds = 4 + 3 * random()
    const start = Math.floor(random() * (samples.length - seconds * EAR_RATE))
    const words = await house.hear(samples.slice(start, start + seconds * EAR_RATE), 'europe')
    if (words.length < 5) silent.push(`${seconds.toFixed(1)}s from ${(start / EAR_RATE).toFixed(2)}s`)
    else {
      expect(words[0]!.from).toBeGreaterThanOrEqual(0)
      expect(words.at(-1)!.to).toBeLessThanOrEqual(seconds)
    }
  }
  expect(silent).toEqual([])
})
