import type { Accent, Voice } from './bridge'
import type { Mood } from './tags'

/**
 * Kokoro, a bigger model that sounds more like a person and speaks only English.
 * Its best voices, by the marks that its makers give them, under names of our own.
 */
const voice = (name: string, sid: number, about: string, accent: Accent = 'American'): Voice => ({ id: `natural-${name}`, name, kind: 'natural', sid, about, accent })

export const NATURAL: Voice[] = [
  voice('Iris', 3, 'Warm woman'),
  // Mixed from two others by Engine.java, in the place of one that nobody needs. Nestor too.
  voice('Orion', 19, 'Strong man'),
  voice('Daphne', 2, 'Lively woman'),
  voice('Helios', 16, 'Calm man'),
  voice('Selene', 6, 'Soft, close woman'),
  voice('Kronos', 17, 'Deepest man'),
  voice('Hektor', 14, 'Bright man'),
  voice('Athena', 21, 'Assured woman', 'British'),
  voice('Castor', 26, 'Clear man', 'British'),
  voice('Phoebe', 22, 'Bright woman', 'British'),
  voice('Nestor', 11, 'Deeper man', 'British'),
  voice('Perseus', 25, 'Lively storyteller', 'British')
]

/** Bending the melody costs some of what is natural in them, so only half of it is done. */
export const gentle = (mood: Mood): Mood => ({ ...mood, pitch: mood.pitch / 2, melody: 1 + (mood.melody - 1) / 2 })
