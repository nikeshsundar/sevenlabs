import { earFor } from './ear'

/**
 * Compares what a line should say with what is heard in it.
 *
 * The studio voice sometimes stutters ("lit and and there is") or adds an
 * "uh". The listening model catches that, and the line is said again.
 */

/**
 * Share of the letters that may differ. "There's" for "there is" is no mistake,
 * and outside English the listener itself gets some letters wrong. Most of all
 * in Hindi, when it has to be talked out of writing Urdu.
 */
const fineFor = (lang: string): number => (lang === 'en' ? 0.04 : earFor(lang) === 'devanagari' ? 0.18 : 0.12)

/** What a stutter or a slip counts, however short: more than any language forgives. */
const STUMBLE = 0.25

/** Numbers are written in many ways: "6:45", "645" and "six forty-five" are all right. */
const NUMBER =
  /^(\p{N}.*|zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|(thir|four|fif|six|seven|eigh|nine)teen|(twen|thir|for|fif|six|seven|eigh|nine)ty|hundred|thousand|lakh|crore|million|billion|first|second|third|percent|rupees?|dollars?|euros?|pounds?)s?$/u

function wordsOf(text: string): string[] {
  return text
    .normalize('NFC')
    .toLowerCase()
    .replace(/['’]/gu, '')
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter(Boolean)
}

const FILLERS = new Set(['uh', 'um', 'uhm', 'er', 'erm', 'hm', 'mm'])

/** An "uh" or a doubled word that the text does not have. Few letters, but one hears it at once. */
function stumbles(should: string[], does: string[]): boolean {
  const pairs = new Set(should.map((word, i) => `${word} ${should[i + 1]}`))
  return does.some((word, i) => (FILLERS.has(word) && !should.includes(word)) || (word === does[i + 1] && !pairs.has(`${word} ${word}`)))
}

/**
 * Was a whole word added or left out? "Theirs" for "there is" is a change and
 * is counted in letters, but in "it my grandfather" nothing stands for "it".
 */
function slips(should: string[], does: string[]): boolean {
  // How many words the rest of both have in common, from here on.
  const common = Array.from({ length: should.length + 1 }, () => new Array<number>(does.length + 1).fill(0))
  for (let i = should.length - 1; i >= 0; i--)
    for (let j = does.length - 1; j >= 0; j--)
      common[i]![j] = should[i] === does[j] ? common[i + 1]![j + 1]! + 1 : Math.max(common[i + 1]![j]!, common[i]![j + 1]!)

  let [i, j, missing, added] = [0, 0, 0, 0]
  while (i < should.length || j < does.length) {
    if (i < should.length && j < does.length && should[i] === does[j]) {
      if (!missing !== !added) return true
      ;[i, j, missing, added] = [i + 1, j + 1, 0, 0]
    } else if (j === does.length || (i < should.length && common[i + 1]![j]! >= common[i]![j + 1]!)) {
      i++
      missing++
    } else {
      j++
      added++
    }
  }
  return !missing !== !added
}

/** Letters to add, remove or change to get from one to the other. */
function distance(a: string[], b: string[]): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i)
  a.forEach((letter, i) => {
    const next = [i + 1]
    b.forEach((other, j) => next.push(Math.min(row[j + 1]! + 1, next[j]! + 1, row[j]! + (letter === other ? 0 : 1))))
    row = next
  })
  return row.at(-1)!
}

/** Digits and signs are read out as words that the text does not have. */
const READ_OUT = /[\p{N}\p{S}&@#%*/\\]/u

/** 0 when every word is right, 0.1 when a tenth of the letters is wrong. */
export function mistakes(wanted: string, heard: string, lang: string): number {
  let [should, does] = [wordsOf(wanted), wordsOf(heard)]
  // Also for "1984", of which nothing would be left to compare below.
  if (should.length && !does.length) return 1
  // With "645" on one side and words on the other, only the rest can be compared.
  if ([...should, ...does].some((word) => /\p{N}/u.test(word))) {
    ;[should, does] = [should, does].map((words) => words.filter((word) => !NUMBER.test(word) && word !== 'and')) as [string[], string[]]
  }
  const [a, b] = [[...does.join('')], [...should.join('')]]
  if (!b.length) return 0
  const wrong = distance(a, b) / b.length
  // Only in English is the listener good enough to trust it with every small word.
  const slipped = lang === 'en' && !READ_OUT.test(wanted + heard) && slips(should, does)
  return slipped || stumbles(should, does) ? Math.max(wrong, STUMBLE) : wrong
}

/** So wrong that the person should know: noise, or half of the words missing. */
export const isLost = (wrong: number): boolean => wrong > 0.3

export const isFine = (wrong: number, lang: string): boolean => wrong <= fineFor(lang)
