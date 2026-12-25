import type { Voice } from './bridge'
import names from './languages.json'
import { STUDIO_LANGUAGES } from './studio'

/** What the house voices were taught. */
export const HOUSE_LANGUAGES = 'en ar bg cs da de el es et fi fr hi hr hu id it ja ko lt lv nl pl pt ro ru sk sl sv tr uk vi'.split(' ')

/** Shown before the other six hundred. */
const FIRST = 'en hi ta te ml kn bn mr gu pa ur es fr de it pt ru ar ja ko zh'.split(' ')

const common = new Intl.DisplayNames(['en'], { type: 'language', fallback: 'none' })
const known = names as Record<string, string>

/** What the app for phones offers in the place of languages. */
const ACCENTS: Record<string, string> = { en: 'American accent', 'en-GB': 'British accent' }
let english = false
/** From now on there is only English, in two accents. */
export const onlyEnglish = (): void => void (english = true)

export function nameOf(code: string): string {
  if (english && ACCENTS[code]) return ACCENTS[code]
  const name = common.of(code) ?? known[code] ?? code
  return name.charAt(0).toUpperCase() + name.slice(1)
}

/** What a voice can speak. One of your own speaks all of them. */
export const spokenBy = (kind?: Voice['kind']): string[] => (english ? Object.keys(ACCENTS) : kind === 'house' ? HOUSE_LANGUAGES : kind === 'studio' ? STUDIO_LANGUAGES : kind === 'natural' ? ['en'] : Object.keys(known))

/** All languages a voice can speak: the common ones first, then by name. */
export function languagesOf(kind?: Voice['kind']): { first: string[]; rest: string[] } {
  const all = spokenBy(kind)
  if (english) return { first: all, rest: [] }
  const first = FIRST.filter((code) => all.includes(code))
  const rest = all.filter((code) => !first.includes(code)).sort((a, b) => nameOf(a).localeCompare(nameOf(b)))
  return { first, rest }
}

/** Alphabets, and the languages written in them. The first one is the guess. */
const SCRIPTS: [RegExp, string[]][] = [
  [/\p{Script=Tamil}/u, ['ta']],
  [/\p{Script=Devanagari}/u, ['hi', 'mr', 'ne', 'sa', 'kok', 'mai', 'bho', 'doi', 'brx']],
  [/\p{Script=Telugu}/u, ['te']],
  [/\p{Script=Malayalam}/u, ['ml']],
  [/\p{Script=Kannada}/u, ['kn', 'tcy']],
  [/\p{Script=Bengali}/u, ['bn', 'as', 'mni']],
  [/\p{Script=Gujarati}/u, ['gu']],
  [/\p{Script=Gurmukhi}/u, ['pa']],
  [/\p{Script=Oriya}/u, ['or', 'ory']],
  [/\p{Script=Sinhala}/u, ['si']],
  [/[\p{Script=Hiragana}\p{Script=Katakana}]/u, ['ja']],
  [/\p{Script=Hangul}/u, ['ko']],
  [/\p{Script=Han}/u, ['zh', 'ja', 'yue']],
  [/\p{Script=Thai}/u, ['th']],
  [/\p{Script=Greek}/u, ['el']],
  [/\p{Script=Hebrew}/u, ['he']]
]

/**
 * The language to read a text in: the chosen one, unless its letters say
 * otherwise. Tamil letters read as English come out as noise.
 */
export function languageFor(text: string, chosen: string): string {
  const letters = text.match(/\p{L}/gu) ?? []
  for (const [script, languages] of SCRIPTS) {
    const written = letters.filter((letter) => script.test(letter)).length
    // Japanese mixes in Chinese characters, so a few kana are enough.
    if (written > letters.length * (languages[0] === 'ja' ? 0.1 : 0.4)) return languages.includes(chosen) ? chosen : languages[0]!
  }
  const latin = letters.filter((letter) => /\p{Script=Latin}/u.test(letter)).length
  const other = SCRIPTS.some(([, languages]) => languages.includes(chosen))
  return other && latin > letters.length * 0.8 ? 'en' : chosen
}
