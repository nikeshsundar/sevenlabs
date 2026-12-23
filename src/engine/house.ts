import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { GenerationConfig, OfflineRecognizer, OfflineSpeechDenoiser, OfflineTts } from 'sherpa-onnx-node'
import { EAR_RATE, type Ear } from '../shared/ear'
import { toPieces } from '../shared/pieces'
import { textOf, toWords, type Word } from '../shared/words'
import { Stopped, type Sound } from './studio'

/** Half of the cores: the other half keeps the PC pleasant to use. Measured best on 4 + 4 cores. */
const THREADS = 4

type Slot<T> = { made: Promise<T> | null }

/**
 * The house voices, listening and cleaning: everything that runs on the
 * processor faster than one can speak.
 *
 * Each model is loaded the first time it is needed and then kept.
 */
export class House {
  private readonly speaker: Slot<OfflineTts> = { made: null }
  private readonly europe: Slot<OfflineRecognizer> = { made: null }
  /** A gigabyte for each alphabet, so only the last used one stays. */
  private readonly world: Slot<OfflineRecognizer> & { file: string } = { made: null, file: '' }
  private cleaner: OfflineSpeechDenoiser | null = null

  constructor(private readonly models: string) {}

  /** The library only says that something failed. Mostly it is this. */
  private file(folder: string, name: string): string {
    const file = join(this.models, folder, name)
    if (!existsSync(file)) throw new Error('The voices are not here yet. Fetch them once: npm run models')
    return file
  }

  /** Says a line in one of the ten voices that come with Calliope. */
  async say(text: string, lang: string, sid: number, speed: number, seed: number, signal?: AbortSignal): Promise<Sound> {
    const at = (name: string): string => this.file('supertonic', name)
    const tts = await once(this.speaker, () =>
      OfflineTts.createAsync({
        model: {
          supertonic: {
            durationPredictor: at('duration_predictor.int8.onnx'),
            textEncoder: at('text_encoder.int8.onnx'),
            vectorEstimator: at('vector_estimator.int8.onnx'),
            vocoder: at('vocoder.int8.onnx'),
            ttsJson: at('tts.json'),
            unicodeIndexer: at('unicode_indexer.bin'),
            voiceStyle: at('voice.bin')
          },
          numThreads: THREADS,
          provider: 'cpu',
          debug: false
        },
        maxNumSentences: 1
      })
    )
    return generate(tts, text, new GenerationConfig({ sid, speed, numSteps: 8, extra: { lang, seed } }), signal)
  }

  /**
   * Writes down what is said, with the time of every word.
   * Takes one channel at EAR_RATE.
   */
  async hear(samples: Float32Array, which: Ear, step?: (part: number) => void, signal?: AbortSignal): Promise<Word[]> {
    // Loads it even when there is nothing to hear yet.
    const ear = await this.ear(which)
    const words: Word[] = []
    for (const { start, end } of toPieces(samples, EAR_RATE)) {
      if (signal?.aborted) throw new Stopped()
      words.push(...(await listen(ear, which, samples.slice(start, end), start / EAR_RATE)))
      step?.(end / samples.length)
    }
    return words
  }

  /** What is heard in one line, all of it, however faint. */
  async proof(samples: Float32Array, which: Ear): Promise<string> {
    return textOf(await listen(await this.ear(which), which, samples, 0))
  }

  private ear(which: Ear): Promise<OfflineRecognizer> {
    const load = (folder: string, model: object): Promise<OfflineRecognizer> =>
      OfflineRecognizer.createAsync({
        featConfig: { sampleRate: EAR_RATE, featureDim: 80 },
        modelConfig: { ...model, tokens: join(this.models, folder, 'tokens.txt'), numThreads: THREADS, provider: 'cpu', debug: 0 }
      })
    if (which === 'europe') {
      const at = (name: string): string => this.file('parakeet', name)
      return once(this.europe, () =>
        load('parakeet', {
          transducer: { encoder: at('encoder.int8.onnx'), decoder: at('decoder.int8.onnx'), joiner: at('joiner.int8.onnx') },
          modelType: 'nemo_transducer'
        })
      )
    }
    const slot = this.world
    const file = join(this.models, 'omnilingual', `${which}.onnx`)
    if (slot.file !== file) {
      slot.made = null
      slot.file = file
      // Otherwise the old gigabyte stays until Node feels like it.
      ;(globalThis as { gc?: () => void }).gc?.()
    }
    return once(slot, () => load('omnilingual', { omnilingual: { model: this.file('omnilingual', `${which}.onnx`) } }))
  }

  /** Takes the room out of a recording and leaves the voice. */
  clean(sound: Sound): Sound {
    this.cleaner ??= new OfflineSpeechDenoiser({
      model: { dpdfnet: { model: this.file('.', 'denoise-48k.onnx') }, numThreads: THREADS, provider: 'cpu', debug: 0 }
    })
    const cleaned = this.cleaner.run({ samples: sound.samples, sampleRate: sound.rate, enableExternalBuffer: false })
    return { samples: cleaned.samples, rate: cleaned.sampleRate }
  }
}

/**
 * Seconds of silence to put around what is heard. The next one is for when
 * nothing came out.
 *
 * The model for Europe sometimes writes nothing at all for clear speech. In 100
 * cuts of one talk that happened 11 times with 0.4 s of silence and twice with
 * 2 s; 40 people read with 3.8% and 2.6% of the words wrong. Faint noise also
 * helps with that talk, but ruins quiet recordings. See bench/choose.cjs.
 */
const QUIET = { europe: [2, 0.2, 3], world: [0.4, 1] }

async function listen(ear: OfflineRecognizer, which: Ear, samples: Float32Array, offset: number): Promise<Word[]> {
  for (const quiet of which === 'europe' ? QUIET.europe : QUIET.world) {
    const start = Math.round(quiet * EAR_RATE)
    const padded = new Float32Array(samples.length + 2 * start)
    padded.set(samples, start)
    const stream = ear.createStream()
    stream.acceptWaveform({ samples: padded, sampleRate: EAR_RATE })
    const words = toWords(await ear.decodeAsync(stream), offset - quiet)
    const latest = offset + samples.length / EAR_RATE
    const inside = (time: number): number => Math.min(latest, Math.max(offset, time))
    if (words.length) return words.map(({ text, from, to }) => ({ text, from: inside(from), to: inside(to) }))
  }
  return []
}

/** Loads a thing once, even when two ask at the same time. A failure may be tried again. */
function once<T>(slot: Slot<T>, make: () => Promise<T>): Promise<T> {
  slot.made ??= make().catch((error: unknown) => {
    slot.made = null
    throw error
  })
  return slot.made
}

async function generate(tts: OfflineTts, text: string, how: GenerationConfig, signal?: AbortSignal): Promise<Sound> {
  if (signal?.aborted) throw new Stopped()
  const { samples, sampleRate } = await tts.generateAsync({
    text,
    enableExternalBuffer: false,
    generationConfig: how,
    onProgress: () => !signal?.aborted
  })
  if (signal?.aborted) throw new Stopped()
  if (!samples.length) throw new Error('The voice made no sound for this line')
  return { samples, rate: sampleRate }
}
