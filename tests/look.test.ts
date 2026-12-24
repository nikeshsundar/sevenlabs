import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { HOUSE } from '../src/shared/house'
import { levelAt } from '../src/shared/level'
import { lookOf } from '../src/shared/look'

it('gives every house voice a colour of its own, and a head or a letter', () => {
  const looks = HOUSE.map(lookOf)
  for (const { head, letter } of looks) expect(head ? existsSync(join('src/renderer/public', head)) : letter !== '').toBe(true)
  expect(looks.filter((look) => look.head)).toHaveLength(10)
  expect(new Set(looks.map((look) => look.color)).size).toBe(HOUSE.length)
})

it('gives your own voices their first letter, in any script', () => {
  expect(lookOf({ id: 'a', name: 'nikesh', kind: 'own' })).toMatchObject({ head: null, letter: 'N' })
  expect(lookOf({ id: 'b', name: 'கிருஷ்ணா', kind: 'own' }).letter).toBe('கி')
  expect(lookOf({ id: 'c', name: '  ', kind: 'own' }).letter).toBe('?')
})

it('keeps the colour of a voice that is renamed', () => {
  expect(lookOf({ id: 'x1', name: 'Before', kind: 'own' }).color).toBe(lookOf({ id: 'x1', name: 'After', kind: 'own' }).color)
})

it('knows how loud it is, also across the end of a line', () => {
  const line = (level: number) => ({ seconds: 1, pause: 0.5, take: { peaks: new Float32Array(40).fill(level) } })
  const bars = [line(0.2), line(0.8)]
  expect(levelAt(bars, 0, 0.5, 0.1)).toBeCloseTo(0.2)
  expect(levelAt(bars, 0, 1.2, 0.1)).toBe(0)
  expect(levelAt(bars, 0, 1.7, 0.1)).toBeCloseTo(0.8)
  expect(levelAt(bars, 1, -0.7, 0.1)).toBeCloseTo(0.2)
  expect(levelAt(bars, 0, -0.7, 0.1)).toBe(0)
  expect(levelAt([], 0, 0, 0.1)).toBe(0)
  expect(levelAt([], 2, -0.5, 0.1)).toBe(0)
})
