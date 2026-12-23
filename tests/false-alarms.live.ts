import { appendFileSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, it } from 'vitest'
import { House } from '../src/engine/house'
import { EAR_RATE } from '../src/shared/ear'
import { isFine, mistakes } from '../src/shared/proof'
import { resample } from '../src/shared/resample'

const LINES = [
  'My grandfather kept bees behind the house, and he talked to them every single morning.',
  'He said they could tell when something was wrong before any of us did, and I never believed him.',
  "I still catch myself saying hello when I walk past the garden on my way home from work, and I'm not ashamed of it.",
  'If you want to learn a language, listen to it for a while before you try to speak; a child does nothing else for a year.',
  'The meeting has been moved to Thursday, so please send me your notes by the end of the day tomorrow.',
  'Before you close the window, have a look at the clouds over the hills: it is going to be a long, wet night.',
  "It's not that she didn't want to come; she just couldn't find anyone who would look after the shop.",
  'There was a time when a letter took three weeks to cross the sea, and nobody thought that was slow.'
]
const house = new House(resolve('models'))

/** The house voices do not stutter, so nearly all that is found here is a false alarm. */
it('does not find mistakes where there are none', async () => {
  rmSync('bench/out/alarms.txt', { force: true })
  let alarms = 0
  for (const [i, text] of LINES.entries())
    for (const sid of [i % 5, 5 + (i % 5)]) {
      const { samples, rate } = await house.say(text, 'en', sid, 1, 1)
      const said = await house.proof(resample(samples, rate, EAR_RATE), 'europe')
      const wrong = mistakes(text, said, 'en')
      if (isFine(wrong, 'en')) continue
      alarms++
      appendFileSync('bench/out/alarms.txt', `${sid} ${wrong.toFixed(2)}\n  ${text}\n  ${said}\n`)
    }
  expect(alarms).toBeLessThanOrEqual(1)
})
