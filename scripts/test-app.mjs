/**
 * Tries out the built app, page by page: npm run build && npm run test:app
 *
 * Two at a time; each holds its models, so all at once would fill the memory.
 */
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const electron = createRequire(import.meta.url)('electron')
const MICROPHONE = 'bench/src/omnivoice.cpp/examples/freeman.wav'
const all = [['clone'], ['dictate', MICROPHONE], ['invent'], ['record', MICROPHONE], ['speak'], ['transcribe']]
const chosen = process.argv.slice(2)
// `look` and `film` only take pictures, so they have to be asked for.
const waiting = chosen.length ? [...all, ['look'], ['film']].filter(([name]) => chosen.includes(name)) : all

let failed = 0
const run = ([name, ...rest]) =>
  new Promise((done) => {
    const work = mkdtempSync(join(tmpdir(), `calliope-${name}-`))
    const child = spawn(electron, ['tests/app/harness.cjs', work, name, ...rest])
    let said = ''
    for (const stream of [child.stdout, child.stderr]) stream.on('data', (piece) => (said += piece))
    child.on('close', () => {
      const ok = /^PASSED/m.test(said)
      // Its helpers need a moment to let go of their files.
      rmSync(work, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
      if (!ok) failed++
      // The rest is chatter of the libraries.
      const lines = said.split(/\r?\n/)
      const from = lines.findIndex((line) => line.startsWith('FAILED'))
      const shown = [...lines.filter((line) => /^(>|PAGE)/.test(line)), ...(from < 0 ? [] : lines.slice(from, from + 12))]
      console.log(`${ok ? 'passed' : 'FAILED'}  ${name}\n${shown.map((line) => `        ${line}`).join('\n')}`)
      done()
    })
  })

const worker = async () => {
  while (waiting.length) await run(waiting.shift())
}
await Promise.all([worker(), worker()])
process.exitCode = failed ? 1 : 0
