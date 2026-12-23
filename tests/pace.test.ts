import { expect, it } from 'vitest'
import { houseSpeed, paceFor } from '../src/shared/pace'

it('speaks more calmly than people read, in every language', () => {
  expect(paceFor('en', 1)).toBeCloseTo(84)
  expect(paceFor('hi', 1)).toBeGreaterThan(paceFor('en', 1))
  expect(paceFor('sw', 1)).toBe(paceFor('en', 1))
  expect(paceFor('en', 2)).toBeCloseTo(42)
})

it('gives the house voices the same pace', () => {
  expect(74 / houseSpeed(1)).toBeCloseTo(paceFor('en', 1))
})
