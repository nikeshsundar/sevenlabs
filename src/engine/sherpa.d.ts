/** The part of sherpa-onnx-node that Calliope uses. The package comes without types. */
declare module 'sherpa-onnx-node' {
  export interface Audio {
    samples: Float32Array
    sampleRate: number
  }

  export interface SpeakRequest {
    text: string
    /** False in Electron, which does not allow memory that it does not own. */
    enableExternalBuffer: boolean
    generationConfig: GenerationConfig
    /** Called with every finished piece. Return false to stop. */
    onProgress?: (piece: { samples: Float32Array; progress: number }) => boolean
  }

  export class GenerationConfig {
    constructor(options: {
      sid?: number
      speed?: number
      numSteps?: number
      referenceAudio?: Float32Array
      referenceSampleRate?: number
      extra?: Record<string, string | number>
    })
  }

  export class OfflineTts {
    static createAsync(config: object): Promise<OfflineTts>
    readonly numSpeakers: number
    readonly sampleRate: number
    generateAsync(request: SpeakRequest): Promise<Audio>
  }

  export interface Stream {
    acceptWaveform(audio: Audio): void
  }

  export interface Recognized {
    text: string
    lang: string
    tokens: string[]
    timestamps: number[]
    durations?: number[]
  }

  export class OfflineRecognizer {
    static createAsync(config: object): Promise<OfflineRecognizer>
    createStream(): Stream
    decodeAsync(stream: Stream): Promise<Recognized>
  }

  export class OfflineSpeechDenoiser {
    constructor(config: object)
    run(audio: Audio & { enableExternalBuffer: boolean }): Audio
  }

  export function readWave(file: string): Audio
}
