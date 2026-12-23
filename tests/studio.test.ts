import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { Stopped, Studio } from '../src/engine/studio'

/**
 * A pretend voice engine with the manners of the real one: slow to start, one
 * job at a time, and able to crash. "crash" and "refuse" as text make it do so.
 */
const PRETEND = `
const lines = require('node:readline').createInterface({ input: process.stdin })
const say = (value) => process.stdout.write(JSON.stringify(value) + '\\n')
const waiting = [], stopped = new Set()
let busy = false
setTimeout(() => { say({ type: 'ready', languages: { en: 'english' } }); busy = false; next() }, 60)
busy = true
lines.on('line', (line) => {
  const ask = JSON.parse(line)
  if (ask.do === 'stop') return stopped.add(ask.id)
  waiting.push(ask); next()
})
lines.on('close', () => process.exit(0))
function next() {
  if (busy || !waiting.length) return
  busy = true
  const ask = waiting.shift()
  let step = 0
  const tick = () => {
    if (ask.text === 'crash') { console.error('out of memory'); process.exit(3) }
    if (stopped.has(ask.id)) say({ type: 'stopped', id: ask.id })
    else if (ask.text === 'refuse') say({ type: 'failed', id: ask.id, why: 'unknown language' })
    else if (++step <= ask.steps) { say({ type: 'step', id: ask.id, step, of: ask.steps }); return setTimeout(tick, 5) }
    else {
      const sound = new Float32Array(ask.text.length).fill(0.5)
      say({ type: 'audio', id: ask.id, samples: sound.length, rate: 24000 })
      process.stdout.write(Buffer.from(sound.buffer))
      say({ type: 'done', id: ask.id })
    }
    busy = false; next()
  }
  tick()
}
`

let folder = ''
let studio: Studio
const wish = (text: string, steps = 3) => ({ text, lang: 'en', steps, seed: 1 })

beforeAll(() => {
  folder = mkdtempSync(join(tmpdir(), 'calliope-'))
  writeFileSync(join(folder, 'pretend.cjs'), PRETEND)
})
afterAll(() => rmSync(folder, { recursive: true, force: true }))
afterEach(() => studio.close())

function open(idleMs?: number): Studio {
  studio = new Studio({ file: process.execPath, args: [join(folder, 'pretend.cjs')] }, idleMs)
  return studio
}

describe('the studio voice', () => {
  it('says a line and tells how far it is', async () => {
    const parts: number[] = []
    const sound = await open().speak(wish('hello'), (part) => parts.push(part))
    expect(sound.samples).toHaveLength(5)
    expect(sound.rate).toBe(24000)
    expect(parts).toEqual([1 / 3, 2 / 3, 1])
    expect(studio.languages.en).toBe('english')
  })

  it('gives every line its own sound when several are asked at once', async () => {
    open()
    const sounds = await Promise.all(['a', 'four', 'sixteen'].map((text) => studio.speak(wish(text))))
    expect(sounds.map((sound) => sound.samples.length)).toEqual([1, 4, 7])
  })

  it('stops one line and still says the next', async () => {
    open()
    const stop = new AbortController()
    const first = studio.speak(wish('long', 500), () => stop.abort(), stop.signal)
    const second = studio.speak(wish('next'))
    await expect(first).rejects.toBeInstanceOf(Stopped)
    expect((await second).samples).toHaveLength(4)
  })

  it('passes on why a line was refused', async () => {
    await expect(open().speak(wish('refuse'))).rejects.toThrow('unknown language')
  })

  it('survives a crash, says why, and starts again', async () => {
    open()
    await expect(studio.speak(wish('crash'))).rejects.toThrow(/out of memory/)
    expect((await studio.speak(wish('back'))).samples).toHaveLength(4)
  })

  it('is not disturbed when an idle engine leaves as the next one starts', async () => {
    open()
    await studio.speak(wish('one'))
    studio.close()
    expect((await studio.speak(wish('three'))).samples).toHaveLength(5)
  })

  it('says so when the program is missing', async () => {
    studio = new Studio({ file: join(folder, 'nothing.exe'), args: [] })
    await expect(studio.speak(wish('hi'))).rejects.toThrow(/npm run build:voice/)
  })
})
