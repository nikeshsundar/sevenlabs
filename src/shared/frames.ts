/** What calliope-voice says back. See native/calliope-voice.cpp. */
export type Said =
  | { type: 'ready'; languages: Record<string, string> }
  | { type: 'step'; id: number; step: number; of: number }
  | { type: 'audio'; id: number; samples: number; rate: number; sound: Float32Array }
  | { type: 'done'; id: number }
  | { type: 'stopped'; id: number }
  | { type: 'failed'; id?: number; why: string }

const NEWLINE = 0x0a
const BYTES = 4

/**
 * Takes the engine's output apart: lines of JSON, with raw sound after some.
 *
 * Pipes deliver bytes in whatever pieces they like. A piece can end in the
 * middle of a line, of a sample, or hold three answers at once.
 */
export class Frames {
  private pieces: Uint8Array[] = []
  private held = 0
  /** The sound still to come belongs to this answer. */
  private sound: Extract<Said, { type: 'audio' }> | null = null

  constructor(private readonly tell: (said: Said) => void) {}

  push(piece: Uint8Array): void {
    if (piece.length === 0) return
    this.pieces.push(piece)
    this.held += piece.length
    // Waiting for a long sound: do not join the pieces again for each of them.
    if (this.sound && this.held < this.sound.samples * BYTES) return
    let all = this.join()
    for (;;) {
      if (this.sound) {
        const length = this.sound.samples * BYTES
        if (all.length < length) break
        // Copied byte by byte into memory of its own. Node hands out pieces of
        // one big shared buffer, and slice() on those does not copy.
        const sound = new Float32Array(this.sound.samples)
        new Uint8Array(sound.buffer).set(all.subarray(0, length))
        const said = { ...this.sound, sound }
        this.sound = null
        all = all.subarray(length)
        this.tell(said)
        continue
      }
      const end = all.indexOf(NEWLINE)
      if (end < 0) break
      const line = new TextDecoder().decode(all.subarray(0, end)).trim()
      all = all.subarray(end + 1)
      if (!line) continue
      let said: Said
      try {
        said = JSON.parse(line) as Said
      } catch {
        // Not ours: some library or driver talking to itself.
        continue
      }
      if (said.type === 'audio') this.sound = said
      else this.tell(said)
    }
    this.pieces = all.length ? [all] : []
    this.held = all.length
  }

  private join(): Uint8Array {
    if (this.pieces.length === 1) return this.pieces[0]!
    const all = new Uint8Array(this.held)
    let at = 0
    for (const piece of this.pieces) {
      all.set(piece, at)
      at += piece.length
    }
    return all
  }
}
