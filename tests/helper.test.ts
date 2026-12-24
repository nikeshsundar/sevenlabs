import { EventEmitter } from 'node:events'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

class Child extends EventEmitter {
  stderr = new EventEmitter()
  sent: { id: number }[] = []
  killed = false
  postMessage(order: { id: number }): void {
    this.sent.push(order)
  }
  kill(): void {
    this.killed = true
    setTimeout(() => this.emit('exit', 0), 10)
  }
}
const children: Child[] = []
vi.mock('electron', () => ({
  utilityProcess: {
    fork: () => {
      children.push(new Child())
      return children.at(-1)
    }
  }
}))
const { Helper } = await import('../src/main/helper')

beforeEach(() => {
  children.length = 0
  vi.useFakeTimers()
})
afterEach(() => vi.useRealTimers())

const sound = { samples: new Float32Array(1), rate: 1 }

it('does not go to sleep in the middle of work, also after a crash with two questions open', async () => {
  const helper = new Helper('worker.js', 'models')
  const lost = Promise.allSettled([helper.ask('clean', sound), helper.ask('clean', sound)])
  children[0]!.emit('exit', 1)
  expect((await lost).map((one) => one.status)).toEqual(['rejected', 'rejected'])

  const answer = helper.ask('clean', sound)
  await vi.advanceTimersByTimeAsync(16 * 60_000)
  expect(children[1]!.killed).toBe(false)
  children[1]!.emit('message', { id: children[1]!.sent[0]!.id, answer: sound })
  expect(await answer).toBe(sound)
})

it('leaves nobody waiting when it is closed', async () => {
  const helper = new Helper('worker.js', 'models')
  const open = helper.ask('clean', sound).catch((error: Error) => error.message)
  helper.close()
  expect(await Promise.race([open, vi.advanceTimersByTimeAsync(1000).then(() => 'nothing came')])).toMatch(/stopped working/)
})
