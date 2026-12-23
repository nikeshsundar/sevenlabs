import { expect, it } from 'vitest'
import { House } from '../src/engine/house'

it('says what to do while the models are missing', async () => {
  const house = new House('nowhere')
  await expect(house.say('Hello.', 'en', 0, 1, 1)).rejects.toThrow('npm run models')
  await expect(house.hear(new Float32Array(16), 'europe')).rejects.toThrow('npm run models')
  await expect(house.hear(new Float32Array(16), 'tamil')).rejects.toThrow('npm run models')
  expect(() => house.clean({ samples: new Float32Array(16), rate: 48_000 })).toThrow('npm run models')
})
