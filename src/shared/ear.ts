/** Samples a second that the listening models want. */
export const EAR_RATE = 16_000

/**
 * Who listens. "europe" is a model for 25 European languages that also writes
 * punctuation. All others are one model for the rest of the world, held to one
 * alphabet, or in "any" to none. See scripts/make-ears.py.
 */
export const EARS = {
  europe: { name: 'English and European languages', langs: 'en bg cs da de el es et fi fr hr hu it lt lv mt nl pl pt ro ru sk sl sv uk' },
  tamil: { name: 'Tamil', langs: 'ta' },
  devanagari: { name: 'Hindi, Marathi, Nepali', langs: 'hi mr ne sa kok mai bho doi brx' },
  telugu: { name: 'Telugu', langs: 'te' },
  malayalam: { name: 'Malayalam', langs: 'ml' },
  kannada: { name: 'Kannada', langs: 'kn tcy' },
  bengali: { name: 'Bengali, Assamese', langs: 'bn as' },
  gujarati: { name: 'Gujarati', langs: 'gu' },
  gurmukhi: { name: 'Punjabi', langs: 'pa' },
  any: { name: 'Any other language', langs: '' }
} as const

export type Ear = keyof typeof EARS
export const ALL_EARS = Object.keys(EARS) as Ear[]

export const earFor = (lang: string): Ear => ALL_EARS.find((ear) => EARS[ear].langs.split(' ').includes(lang)) ?? 'any'
