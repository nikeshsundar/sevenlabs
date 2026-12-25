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
  // These two keep the names that people know them by.
  voice('Sara', 9, 'Clear, friendly woman'),
  voice('Sky', 10, 'Low, easy woman'),
  voice('Selene', 6, 'Soft, close woman'),
  voice('Kronos', 17, 'Deepest man'),
  voice('Hektor', 14, 'Bright man'),
  voice('Jason', 18, 'Lively man'),
  voice('Athena', 21, 'Assured woman', 'British'),
  voice('Castor', 26, 'Clear man', 'British'),
  voice('Phoebe', 22, 'Bright woman', 'British'),
  voice('Nestor', 11, 'Deeper man', 'British'),
  voice('Perseus', 25, 'Lively storyteller', 'British')
]

/**
 * Some of them hurry. This brings each one to the pace of a person who reads
 * aloud, about 5.7 syllables a second. Measured with the same story.
 */
const HURRY: Record<number, number> = { 3: 0.96, 9: 0.95, 10: 0.82, 19: 0.97, 17: 0.85, 21: 0.9, 22: 0.9, 25: 0.85 }
export const paceOf = (sid: number): number => HURRY[sid] ?? 1

/** They need a few sentences at a time for a melody that goes on. The first line is short, so that it starts soon. */
export const NATURAL_CUT = { least: 140, most: 260, first: 60 }

/** The silence after a line. After many words a reader takes a deeper breath. */
export const breathAfter = (text: string, pause: number): number => (pause < 0.4 ? pause : pause + Math.min(0.25, text.length / 1200))

/** Bending the melody costs some of what is natural in them, so only half of it is done. */
export const gentle = (mood: Mood): Mood => ({ ...mood, pitch: mood.pitch / 2, melody: 1 + (mood.melody - 1) / 2 })
