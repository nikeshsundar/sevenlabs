import type { Ear } from './ear'
import type { Said } from './studio'
import type { Word } from './words'

export type Accent = 'American' | 'British'

export interface Voice {
  id: string
  name: string
  /** One of those that come with Calliope, learned from a person, one that speaks on Google's computers, or one of the bigger model for phones. */
  kind: 'house' | 'own' | 'studio' | 'natural'
  /** Its place in the model. */
  sid?: number
  /** What is said in the sample of an own voice. */
  said?: string
  /** What a studio voice or a natural one is like. */
  about?: string
  /** Of a natural voice. A studio voice can do both. */
  accent?: Accent
}

export interface SoundData {
  samples: Float32Array
  rate: number
}

export interface Spoken extends SoundData {
  /** What was heard instead, when even the last try had wrong words. */
  heard?: string
}

/** How much work goes into your own voices. House voices have only one way. */
export type Quality = 'best' | 'quick'

export interface Wish {
  /** Names this request, to follow it and to stop it. */
  id: string
  text: string
  /** For a studio voice: the same text with its directions. */
  script?: Said[]
  lang: string
  voice: string
  speed: number
  quality: Quality
  /** Another number gives another reading of the same line. */
  seed: number
}

/** A recording that could become a voice. */
export interface Draft {
  id: string
  /** What would make it better, or null. */
  complaint: string | null
  /** The part the voice is made from. Null: it cannot be used at all. */
  sample: (SoundData & { said: string }) | null
}

export interface Settings {
  voice: string
  lang: string
  speed: number
  quality: Quality
  text: string
  /** Pressed once to start dictating and once more to stop. */
  hotkey: string
  dictation: boolean
  /** What the person speaks: for dictation, recordings and new voices. */
  ear: Ear
}

export type Dictation = 'off' | 'listening' | 'writing'

export interface Bridge {
  settings(): Promise<Settings>
  change(settings: Partial<Settings>): Promise<{ hotkeyWorks: boolean }>

  voices(): Promise<Voice[]>
  say(wish: Wish): Promise<Spoken>
  /** Loads what the chosen voice needs, so that the first line does not wait for it. */
  warm(): void
  stop(id: string): void
  onStep(call: (id: string, part: number) => void): void

  /** One channel, any rate. */
  draft(recording: SoundData, clean: boolean, ear: Ear): Promise<Draft>
  /** Makes a voice up from a few words like "female, elderly, low pitch". Nobody else has it. */
  invent(id: string, style: string): Promise<Draft>
  keep(draft: string, name: string): Promise<Voice>
  rename(voice: string, name: string): Promise<void>
  forget(voice: string): Promise<void>
  sampleOf(voice: string): Promise<SoundData>

  /** One channel at 16,000 a second. */
  hear(id: string, samples: Float32Array): Promise<Word[]>

  /** Asks where, and writes it. False when the person changed their mind. */
  save(name: string, content: string | Uint8Array): Promise<boolean>
  copy(text: string): void

  // The little window that shows while dictating
  onDictation(call: (now: Dictation) => void): void
  onNote(call: (text: string) => void): void
  dictated(samples: Float32Array | null, problem?: string): void
}

/** How a request that was stopped on purpose fails. Errors lose their class on the way. */
export const STOPPED = 'stopped'
export const wasStopped = (error: unknown): boolean => error instanceof Error && error.message.endsWith(STOPPED)
