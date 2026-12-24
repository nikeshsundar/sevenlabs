import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { SoundData, Voice } from '../shared/bridge'
import { fromWav, toWav } from '../shared/wav'

/** The voices of the house model, women first, in the order the model has them. */
export const HOUSE: Voice[] = ['Thalia', 'Clio', 'Erato', 'Urania', 'Melpo', 'Orpheus', 'Linus', 'Arion', 'Musaeus', 'Homer'].map(
  (name, sid) => ({ id: `house-${sid}`, name, kind: 'house', sid })
)

interface Card {
  name: string
  said: string
}

/**
 * The learned voices. Each has a folder: voice.json, the sample as it was
 * recorded, and what the studio engine made of it (made again when missing).
 */
export class Library {
  constructor(private readonly folder: string) {
    mkdirSync(folder, { recursive: true })
  }

  all(): Voice[] {
    const own = readdirSync(this.folder, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .flatMap((entry): Voice[] => {
        try {
          const card = JSON.parse(readFileSync(join(this.folder, entry.name, 'voice.json'), 'utf8')) as Partial<Card>
          if (typeof card.name !== 'string' || typeof card.said !== 'string') return []
          return [{ id: entry.name, name: card.name, kind: 'own', said: card.said }]
        } catch {
          // Half deleted, or not ours.
          return []
        }
      })
      .sort((a, b) => a.name.localeCompare(b.name))
    return [...own, ...HOUSE]
  }

  find(id: string): Voice {
    const voice = this.all().find((one) => one.id === id)
    if (!voice) throw new Error('This voice is gone')
    return voice
  }

  add(name: string, sample: SoundData, said: string): Voice {
    const id = randomUUID()
    // Written beside its place and then moved, so half a voice is never seen.
    const making = join(this.folder, `.${id}`)
    mkdirSync(making)
    writeFileSync(join(making, 'sample.wav'), toWav(sample.samples, sample.rate))
    writeFileSync(join(making, 'voice.json'), JSON.stringify({ name: tidy(name), said } satisfies Card, null, 2))
    renameSync(making, join(this.folder, id))
    return this.find(id)
  }

  rename(id: string, name: string): void {
    const { said = '' } = this.own(id)
    writeFileSync(join(this.folder, id, 'voice.json'), JSON.stringify({ name: tidy(name), said } satisfies Card, null, 2))
  }

  forget(id: string): void {
    this.own(id)
    rmSync(join(this.folder, id), { recursive: true, force: true })
  }

  sample(id: string): SoundData {
    this.own(id)
    return fromWav(readFileSync(this.samplePath(id)))
  }

  samplePath(id: string): string {
    return join(this.folder, id, 'sample.wav')
  }

  studioPath(id: string): string {
    return join(this.folder, id, 'studio.rvq')
  }

  learned(id: string): boolean {
    return existsSync(this.studioPath(id))
  }

  /** Only ids of voices that are really there ever become part of a path. */
  private own(id: string): Voice {
    const voice = this.find(id)
    if (voice.kind !== 'own') throw new Error('This voice came with Calliope')
    return voice
  }
}

const tidy = (name: string): string => name.replace(/\s+/g, ' ').trim().slice(0, 60) || 'My voice'
