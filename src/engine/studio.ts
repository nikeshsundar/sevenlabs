import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync } from 'node:fs'
import { Frames, type Said } from '../shared/frames'

export interface Sound {
  samples: Float32Array
  rate: number
}

/** calliope-voice, and the model files it is started with. */
export interface Program {
  file: string
  args: string[]
}

export interface Wish {
  text: string
  /** "en", "ta"... Empty lets the model find out from the text. */
  lang: string
  /** A learned voice and the words of its sample. Without one the model makes a voice up. */
  voice?: { file: string; said: string }
  steps: number
  seed: number
  /** Milliseconds for a letter, see shared/pace.ts. Without it the sample decides. */
  pace?: number
  style?: string
}

/** For somebody who runs the source and has not come to this step yet. */
const MISSING = 'Your own voices need a program that is built once: npm run build:voice. The README tells how.'

export class Stopped extends Error {
  constructor() {
    super('stopped')
    this.name = 'Stopped'
  }
}

interface Job {
  /** The program doing it. One that has just been replaced must not fail the jobs of the next. */
  by: ChildProcess
  done: (sound: Sound | null) => void
  failed: (error: Error) => void
  step?: (part: number) => void
  sound: Sound | null
}

/**
 * The studio voice: OmniVoice in a program of its own.
 *
 * It holds more than a gigabyte, so it starts with the first request and goes
 * away after some minutes without one. If it crashes, the lines it was working
 * on fail, the app does not, and the next line starts it again.
 */
export class Studio {
  private child: ChildProcess | null = null
  private ready: Promise<ChildProcess> | null = null
  private jobs = new Map<number, Job>()
  private last = 0
  private idle: NodeJS.Timeout | undefined
  /** The names of all languages by their short code, once it has started. */
  languages: Record<string, string> = {}

  constructor(
    private readonly program: Program,
    private readonly idleMs = 5 * 60_000
  ) {}

  /** Says one line. Reports how much is done, from 0 to 1. */
  async speak(wish: Wish, step?: (part: number) => void, signal?: AbortSignal): Promise<Sound> {
    const { voice, ...rest } = wish
    const sound = await this.ask({ do: 'speak', ...rest, voice: voice?.file, said: voice?.said }, step, signal)
    if (!sound) throw new Error('The voice engine finished without a sound')
    return sound
  }

  /** Starts it before it is needed. */
  async warm(): Promise<void> {
    clearTimeout(this.idle)
    await this.start()
    this.rest()
  }

  /** Turns a recording into a voice file that speak() can use. */
  async learn(wav: string, out: string): Promise<void> {
    await this.ask({ do: 'learn', wav, out })
  }

  close(): void {
    clearTimeout(this.idle)
    this.child?.stdin?.end()
    this.child = null
    this.ready = null
  }

  private async ask(what: object, step?: (part: number) => void, signal?: AbortSignal): Promise<Sound | null> {
    clearTimeout(this.idle)
    const child = await this.start()
    if (signal?.aborted) {
      this.rest()
      throw new Stopped()
    }
    const id = ++this.last
    const stop = (): void => void child.stdin?.write(`${JSON.stringify({ do: 'stop', id })}\n`)
    try {
      return await new Promise<Sound | null>((done, failed) => {
        this.jobs.set(id, { by: child, done, failed, step, sound: null })
        signal?.addEventListener('abort', stop, { once: true })
        child.stdin?.write(`${JSON.stringify({ id, ...what })}\n`)
      })
    } finally {
      signal?.removeEventListener('abort', stop)
      this.jobs.delete(id)
      this.rest()
    }
  }

  private rest(): void {
    clearTimeout(this.idle)
    if (this.jobs.size === 0) this.idle = setTimeout(() => this.close(), this.idleMs)
  }

  private start(): Promise<ChildProcess> {
    if (!existsSync(this.program.file)) return Promise.reject(new Error(MISSING))
    this.ready ??= new Promise<ChildProcess>((resolve, reject) => {
      const child = spawn(this.program.file, this.program.args, { windowsHide: true })
      this.child = child
      let log = ''
      let started = false

      const over = (why: string): void => {
        if (this.child === child) {
          this.child = null
          this.ready = null
        }
        const error = new Error(why)
        if (!started) reject(error)
        for (const [id, job] of this.jobs) {
          if (job.by !== child) continue
          job.failed(error)
          this.jobs.delete(id)
        }
      }

      const frames = new Frames((said) => {
        if (said.type === 'ready') {
          started = true
          this.languages = said.languages
          resolve(child)
        } else if (said.type === 'failed' && !said.id) {
          log = said.why
        } else {
          this.hear(said)
        }
      })
      child.stdout.on('data', (piece: Buffer) => frames.push(piece))
      child.stderr.on('data', (piece: Buffer) => (log = (log + piece.toString()).slice(-2000)))
      // Writing to a program that has just ended is not worth a crash.
      child.stdin.on('error', () => {})
      child.on('error', (error) => over(`The voice engine did not start: ${error.message}`))
      child.on('exit', (code) => over(`The voice engine stopped (${code}). ${log.trim().split('\n').at(-1) ?? ''}`.trim()))
    })
    return this.ready
  }

  private hear(said: Exclude<Said, { type: 'ready' }>): void {
    const job = said.id === undefined ? undefined : this.jobs.get(said.id)
    if (!job) return
    if (said.type === 'step') job.step?.(said.step / said.of)
    else if (said.type === 'audio') job.sound = { samples: said.sound, rate: said.rate }
    else if (said.type === 'done') job.done(job.sound)
    else if (said.type === 'stopped') job.failed(new Stopped())
    else job.failed(new Error(said.why))
  }
}
