import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { Library } from '../src/main/library'
import { HOUSE } from '../src/shared/house'

const folder = mkdtempSync(join(tmpdir(), 'calliope-library-'))
afterEach(() => rmSync(folder, { recursive: true, force: true }))

it('shows the other voices when one has a damaged card', () => {
  const library = new Library(folder)
  const mine = library.add('Mine', { samples: new Float32Array(10), rate: 24000 }, 'Hello.')
  ;['{}', '[]', 'null', '{"name": 5, "said": "x"}', 'broken'].forEach((card, i) => {
    mkdirSync(join(folder, `bad-${i}`))
    writeFileSync(join(folder, `bad-${i}`, 'voice.json'), card)
  })
  expect(library.all()).toEqual([mine, ...HOUSE])
})
