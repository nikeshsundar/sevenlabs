import { utilityProcess, type UtilityProcess } from 'electron'
import type { Ask, Jobs, Order, Reply } from '../engine/worker'

interface Waiting {
  done: (answer: never) => void
  failed: (error: Error) => void
  step?: (part: number) => void
}

const IDLE_MS = 15 * 60_000

/**
 * The helper process with the everyday models, seen from the main process.
 * If it falls over, what it was doing fails and the next question starts it again.
 */
export class Helper {
  private child: UtilityProcess | null = null
  private waiting = new Map<number, Waiting>()
  private last = 0
  private idle: NodeJS.Timeout | undefined

  constructor(
    private readonly script: string,
    private readonly models: string
  ) {}

  ask<K extends keyof Jobs>(what: K, ask: Jobs[K]['ask'], signal?: AbortSignal, step?: (part: number) => void): Promise<Jobs[K]['answer']> {
    clearTimeout(this.idle)
    const id = ++this.last
    const child = this.start()
    const send = (order: Order): void => child.postMessage(order)
    const stop = (): void => send({ stop: id })
    return new Promise<Jobs[K]['answer']>((done, failed) => {
      this.waiting.set(id, { done, failed, step })
      signal?.addEventListener('abort', stop, { once: true })
      send({ id, what, with: ask } as Ask)
      if (signal?.aborted) stop()
    }).finally(() => {
      this.waiting.delete(id)
      // After a crash several end at once, and only the last timer can be stopped.
      clearTimeout(this.idle)
      // The models take a gigabyte or two. Nobody needs them all day.
      if (!this.waiting.size) this.idle = setTimeout(() => this.close(), IDLE_MS)
      signal?.removeEventListener('abort', stop)
    })
  }

  close(): void {
    clearTimeout(this.idle)
    this.child?.kill()
    this.child = null
    this.failAll()
  }

  private failAll(): void {
    for (const one of this.waiting.values()) one.failed(new Error('The voices stopped working. Please try again.'))
    this.waiting.clear()
  }

  private start(): UtilityProcess {
    if (this.child) return this.child
    const child = utilityProcess.fork(this.script, [this.models], { serviceName: 'Calliope voices', stdio: 'pipe', execArgv: ['--expose-gc'] })
    let log = ''
    child.stderr?.on('data', (piece: Buffer) => (log = (log + piece.toString()).slice(-1500)))
    child.on('message', (reply: Reply) => {
      const one = this.waiting.get(reply.id)
      if (!one) return
      if ('step' in reply) one.step?.(reply.step)
      else if ('error' in reply) one.failed(new Error(reply.error))
      else one.done(reply.answer as never)
    })
    child.on('exit', (code) => {
      if (this.child !== child) return
      this.child = null
      if (code) console.error('The voices stopped', code, log)
      this.failAll()
    })
    this.child = child
    return child
  }
}
