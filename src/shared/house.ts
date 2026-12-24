import { embody, type Body } from './body'
import type { SoundData, Voice } from './bridge'
import { houseSpeed } from './pace'

/** The voices of the house model, women first, in the order the model has them. */
const TEN = ['Thalia', 'Clio', 'Erato', 'Urania', 'Melpo', 'Orpheus', 'Linus', 'Arion', 'Musaeus', 'Homer']

/** The mixed ones, in the order of blends.json. The ten are calm. These two are not. */
const MIXED: Record<string, { pace: number; body: Body }> = {
  Atlas: { pace: 1.1, body: { size: 1.15, pitch: -4, melody: 1.1, chest: 4, edge: 3, press: 2.5, loud: 0.115 } },
  Hera: { pace: 1.15, body: { size: 1.03, pitch: 0, melody: 1.1, chest: 2, edge: 2, press: 2.5, loud: 0.11 } }
}

const voice = (name: string, sid: number): Voice => ({ id: `house-${sid}`, name, kind: 'house', sid })

export const HOUSE: Voice[] = [...Object.keys(MIXED).map((name, i) => voice(name, TEN.length + i)), ...TEN.map(voice)]

const mixedOf = (sid: number): (typeof MIXED)[string] | undefined => Object.values(MIXED)[sid - TEN.length]

/** Faster than this, the engine swallows the last words of a short line: 8 of 48 at 1.21 to 1.28, none at 1.14. */
const SAFE = 1.13
const SHORT = 45

/** What to ask of the engine, for the speed that the person chose. */
export function speedOf(sid: number, speed: number, text: string): number {
  const mixed = mixedOf(sid)
  // A bigger body stretches the sound afterwards.
  const wanted = houseSpeed(speed) * (mixed ? mixed.pace * mixed.body.size : 1)
  return text.length < SHORT ? Math.min(SAFE, wanted) : wanted
}

/** What the engine made, as the voice sounds in the end. */
export function finish(sid: number, sound: SoundData): SoundData {
  const mixed = mixedOf(sid)
  return mixed ? { ...sound, samples: embody(sound.samples, sound.rate, mixed.body) } : sound
}
