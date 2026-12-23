import { appendFileSync, existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { readWave } from 'sherpa-onnx-node'
import { expect, it } from 'vitest'
import { House } from '../src/engine/house'
import { mistakes } from '../src/shared/proof'
import { textOf } from '../src/shared/words'

const folder = resolve('bench/out/fleurs')
const house = new House(resolve('models'))

/** Real people. Fetched by: python bench/fleurs.py bench/out/fleurs 40 en_us ta_in hi_in */
it.runIf(existsSync(folder)).each([
  ['ta_in', 'tamil'],
  ['hi_in', 'devanagari'],
  ['en_us', 'europe']
] as const)('understands people who speak %s', async (lang, ear) => {
  const texts = JSON.parse(readFileSync(resolve(folder, `${lang}.json`), 'utf8')) as Record<string, string>
  let sum = 0
  const chosen = Object.entries(texts).slice(0, 8)
  for (const [name, text] of chosen) sum += mistakes(text, textOf(await house.hear(readWave(resolve(folder, name)).samples, ear)), lang.slice(0, 2))
  appendFileSync('bench/out/ears.txt', `${lang}: ${((100 * sum) / chosen.length).toFixed(1)}% of letters wrong\n`)
  expect(sum / chosen.length).toBeLessThan(0.1)
})
