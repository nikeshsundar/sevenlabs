import type { Ear } from '../shared/ear'
import { House } from './house'
import type { Sound } from './studio'

/** What the main process can ask of the helper process. */
export interface Jobs {
  say: { ask: { text: string; lang: string; sid: number; speed: number; seed: number }; answer: Sound }
  /** Loads the house voices before they are needed. */
  warm: { ask: null; answer: null }
  hear: { ask: { samples: Float32Array; ear: Ear }; answer: import('../shared/words').Word[] }
  proof: { ask: { samples: Float32Array; ear: Ear }; answer: string }
  clean: { ask: Sound; answer: Sound }
}

export type Ask = { [K in keyof Jobs]: { id: number; what: K; with: Jobs[K]['ask'] } }[keyof Jobs]
export type Order = Ask | { stop: number }
export type Reply = { id: number; step: number } | { id: number; answer: Jobs[keyof Jobs]['answer'] } | { id: number; error: string }

const house = new House(process.argv.at(-1)!)
const running = new Map<number, AbortController>()
const reply = (message: Reply): void => process.parentPort.postMessage(message)

async function work(ask: Ask, signal: AbortSignal): Promise<Jobs[keyof Jobs]['answer']> {
  switch (ask.what) {
    case 'say':
      return house.say(ask.with.text, ask.with.lang, ask.with.sid, ask.with.speed, ask.with.seed, signal)
    case 'warm':
      await house.say('Hello.', 'en', 0, 1, 1, signal)
      return null
    case 'hear':
      return house.hear(ask.with.samples, ask.with.ear, (step) => reply({ id: ask.id, step }), signal)
    case 'proof':
      return house.proof(ask.with.samples, ask.with.ear)
    case 'clean':
      return house.clean(ask.with)
  }
}

/** One thing at a time. Two at once would each take twice as long. */
let line: Promise<unknown> = Promise.resolve()

process.parentPort.on('message', ({ data }: { data: Order }) => {
  if ('stop' in data) {
    running.get(data.stop)?.abort()
    return
  }
  const stop = new AbortController()
  running.set(data.id, stop)
  line = line.then(async () => {
    try {
      if (stop.signal.aborted) throw new Error('stopped')
      reply({ id: data.id, answer: await work(data, stop.signal) })
    } catch (error) {
      reply({ id: data.id, error: error instanceof Error ? error.message : String(error) })
    } finally {
      running.delete(data.id)
    }
  })
})
