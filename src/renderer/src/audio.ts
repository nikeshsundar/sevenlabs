import type { SoundData } from '../../shared/bridge'
import { PEAKS } from '../../shared/level'
import { PHONE } from './dom'

/** A finished sound. Kept as 16 bits, half the memory, since a long text has hundreds. */
export interface Take {
  pcm: Int16Array
  rate: number
  seconds: number
  /** The loudest moment of every 1/PEAKS second, 0 to 1, to draw it. */
  peaks: Float32Array
}

export function toTake({ samples, rate }: SoundData): Take {
  const pcm = new Int16Array(samples.length)
  const width = rate / PEAKS
  const peaks = new Float32Array(Math.ceil(samples.length / width))
  for (let i = 0; i < samples.length; i++) {
    const x = Math.max(-1, Math.min(1, samples[i]!))
    pcm[i] = Math.round(x * 32767)
    const at = Math.floor(i / width)
    if (Math.abs(x) > peaks[at]!) peaks[at] = Math.abs(x)
  }
  return { pcm, rate, seconds: samples.length / rate, peaks }
}

export function toSamples({ pcm }: Take): Float32Array {
  const samples = new Float32Array(pcm.length)
  for (let i = 0; i < pcm.length; i++) samples[i] = pcm[i]! / 32767
  return samples
}

/** Plays one sound at a time. Starting another stops the first, wherever it was started. */
class Player {
  private context: AudioContext | null = null
  /** Told when a sound starts and when it is over. */
  changed: ((playing: boolean) => void) | undefined
  private now: { source: AudioBufferSourceNode; started: number; from: number; stopped?: () => void } | null = null

  play(sound: SoundData, options: { from?: number; delay?: number; ended?: () => void; stopped?: () => void } = {}): void {
    this.stop()
    this.context ??= new AudioContext({ latencyHint: 'playback' })
    void this.context.resume()
    const { from = 0, delay = 0, ended, stopped } = options
    const buffer = this.context.createBuffer(1, Math.max(1, sound.samples.length), sound.rate)
    buffer.copyToChannel(sound.samples as Float32Array<ArrayBuffer>, 0)
    const source = this.context.createBufferSource()
    source.buffer = buffer
    source.connect(this.context.destination)
    const started = this.context.currentTime + delay
    const now = { source, started, from, stopped }
    source.onended = () => {
      if (this.now !== now) return
      this.now = null
      this.changed?.(false)
      ended?.()
    }
    source.start(started, from)
    this.now = now
    this.changed?.(true)
  }

  /** Seconds into the sound that is playing. */
  get place(): number {
    if (!this.now || !this.context) return 0
    return this.now.from + Math.max(0, this.context.currentTime - this.now.started)
  }

  stop(): void {
    const now = this.now
    this.now = null
    if (!now) return
    now.source.stop()
    this.changed?.(false)
    now.stopped?.()
  }
}

export const player = new Player()

/** Everything a recording needs apart from the microphone. Making it takes time, so it is kept. */
const contexts = new Map<number | undefined, Promise<AudioContext>>()

function contextFor(rate?: number): Promise<AudioContext> {
  let made = contexts.get(rate)
  if (!made) {
    made = (async () => {
      const context = new AudioContext(rate ? { sampleRate: rate } : undefined)
      await context.audioWorklet.addModule('./recorder.js')
      await context.suspend()
      return context
    })()
    contexts.set(rate, made)
    made.catch(() => contexts.delete(rate))
  }
  return made
}

/** Records one channel, untouched: what echo removal does to a voice would end up in its copy. */
export class Recorder {
  private readonly pieces: Float32Array[] = []
  private length = 0
  private finished: (() => void) | null = null

  private constructor(
    private readonly stream: MediaStream,
    private readonly context: AudioContext,
    private readonly source: MediaStreamAudioSourceNode,
    private readonly tap: AudioWorkletNode,
    onLevel: (loudest: number) => void
  ) {
    tap.port.onmessage = ({ data }: MessageEvent<Float32Array | null>) => {
      if (!data) return this.finished?.()
      this.pieces.push(data)
      this.length += data.length
      onLevel(data.reduce((most, x) => Math.max(most, Math.abs(x)), 0))
    }
  }

  /**
   * Makes the first recording start as fast as the others. Asking which devices
   * there are starts the sound system of Chromium, and leaves the microphone off.
   */
  static async prepare(rate?: number): Promise<void> {
    await Promise.all([contextFor(rate), navigator.mediaDevices.enumerateDevices()])
  }

  static async open(onLevel: (loudest: number) => void, rate?: number): Promise<Recorder> {
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false }
      })
    } catch (error) {
      const name = error instanceof DOMException ? error.name : ''
      if (name === 'NotFoundError') throw new Error('I cannot find a microphone.', { cause: error })
      if (name === 'NotAllowedError') {
        const help = PHONE ? 'Android does not let me use the microphone. See Settings, Apps, Calliope, Permissions.' : 'Windows does not let me use the microphone. See Settings, Privacy, Microphone.'
        throw new Error(help, { cause: error })
      }
      throw new Error('The microphone does not work. Is another program using it?', { cause: error })
    }
    try {
      const context = await contextFor(rate)
      const tap = new AudioWorkletNode(context, 'tap', { numberOfOutputs: 0 })
      const source = context.createMediaStreamSource(stream)
      const recorder = new Recorder(stream, context, source, tap, onLevel)
      source.connect(tap)
      await context.resume()
      return recorder
    } catch (error) {
      stream.getTracks().forEach((track) => track.stop())
      throw error
    }
  }

  get seconds(): number {
    return this.length / this.context.sampleRate
  }

  async stop(): Promise<SoundData> {
    // The last bit is still on its way.
    await Promise.race([
      new Promise<void>((done) => {
        this.finished = done
        this.tap.port.postMessage('stop')
      }),
      new Promise((done) => setTimeout(done, 300))
    ])
    this.stream.getTracks().forEach((track) => track.stop())
    const rate = this.context.sampleRate
    this.source.disconnect()
    void this.context.suspend()
    const samples = new Float32Array(this.length)
    let at = 0
    for (const piece of this.pieces) {
      samples.set(piece, at)
      at += piece.length
    }
    return { samples, rate }
  }
}

const MOST_BYTES = 1.9e9

/** Reads the sound of an audio or video file, as one channel. */
export async function decode(file: File, rate: number): Promise<SoundData> {
  if (file.size > MOST_BYTES) throw new Error('This file is too big. Files up to 1.9 GB work.')
  let buffer: AudioBuffer
  try {
    buffer = await new OfflineAudioContext(1, 1, rate).decodeAudioData(await file.arrayBuffer())
  } catch (error) {
    throw new Error('I cannot find any sound in this file that I can read.', { cause: error })
  }
  const samples = new Float32Array(buffer.length)
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    const one = buffer.getChannelData(channel)
    for (let i = 0; i < samples.length; i++) samples[i]! += one[i]! / buffer.numberOfChannels
  }
  return { samples, rate }
}
