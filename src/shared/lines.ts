/**
 * Cuts a text into lines to be spoken one at a time.
 *
 * Every line is one take: it can be heard as soon as it is ready, and said
 * again without touching the others. Voice models also speak best when given
 * a sentence or two, neither three words nor a whole page.
 */
import type { Said } from './studio'
import { stretchesOf, type Mood, type Reaction } from './tags'

export interface Line {
  text: string
  /** Silence after it, in seconds. Longer at the end of a paragraph. */
  pause: number
  /** How it is said, when the text has a direction like [excited] before it. */
  mood?: Mood
  /** A laugh or a sigh in the place of words. The text is the tag then. */
  reaction?: Reaction
  /** For a studio voice: the words with their directions. */
  script?: Said[]
  /** The part of the pause that the text asked for with [pause]. */
  asked?: number
}

export interface Cut {
  /** Short sentences are joined until they reach this many characters. */
  least: number
  /** A sentence longer than this is cut at a comma, or failing that a space. */
  most: number
  /** The first line needs only so many, the next one twice as many, and so on until `least`. */
  first?: number
}

const PAUSE = { sentence: 0.4, paragraph: 0.85, reaction: 0.12, turn: 0.15 }
const DEFAULT: Cut = { least: 60, most: 260 }

/** Words that end in a full stop without ending the sentence. */
const SHORT = new Set(
  'mr mrs ms dr prof sr jr st mt vs etc eg ie e.g i.e no nos fig figs vol ch pp ed al inc ltd co corp dept est approx capt col gen lt sgt rev hon gov sen rep a.m p.m u.s u.k jan feb mar apr jun jul aug sep sept oct nov dec'.split(
    ' '
  )
)

/** Sentence enders of Latin, Indic, CJK, Arabic, Ethiopic and Burmese writing. */
const END = /[.!?…।॥。！？؟۔።။]/u
/** Closing marks that belong to the sentence they follow. */
const CLOSE = /["'”’»)\]}」』）】]/u
const CLOSERS = /["'”’»)\]}」』）】\s]+$/u
/** These scripts put no space after the end of a sentence. */
const NO_SPACE = /[。！？]/u

const lengthOf = (text: string): number => [...text].length

/** Is this full stop part of "Dr.", "3.14", "J. Smith" or "example.com"? */
function innerStop(text: string, at: number): boolean {
  if (text[at] !== '.') return false
  const next = text[at + 1]
  if (next !== undefined && /[\p{L}\p{N}]/u.test(next)) return true
  const word = /[\p{L}\p{N}.]*$/u.exec(text.slice(0, at))?.[0] ?? ''
  if (/^\p{Lu}$/u.test(word)) return true
  if (!SHORT.has(word.toLowerCase())) return false
  // "at 5 p.m. She left": a short word can still end the sentence.
  const after = /^\s+(\S)/u.exec(text.slice(at + 1))?.[1]
  const title = /^(mr|mrs|ms|dr|prof|st|mt|capt|col|gen|lt|sgt|rev|hon|gov|sen|rep)$/i.test(word)
  return title || after === undefined || !/\p{Lu}/u.test(after)
}

export function sentences(paragraph: string): string[] {
  const found: string[] = []
  let from = 0
  for (let i = 0; i < paragraph.length; i++) {
    if (!END.test(paragraph[i]!) || innerStop(paragraph, i)) continue
    let end = i + 1
    while (end < paragraph.length && (END.test(paragraph[end]!) || CLOSE.test(paragraph[end]!))) end++
    const after = paragraph[end]
    if (after !== undefined && !/\s/u.test(after) && !NO_SPACE.test(paragraph[i]!)) {
      i = end - 1
      continue
    }
    found.push(paragraph.slice(from, end).trim())
    from = end
    i = end - 1
  }
  found.push(paragraph.slice(from).trim())
  return found.filter(Boolean)
}

/** Cuts a long sentence where a reader would breathe. */
export function breathe(sentence: string, most: number): string[] {
  const letters = [...sentence]
  if (letters.length <= most) return [sentence]
  // Not in the first third: a few stray words sound worse than a long line.
  const earliest = Math.floor(most / 3)
  // 1,000 and 6:45 and 1939–1945, but not the space in "in 1939".
  const insideNumber = (i: number): boolean => /\S/u.test(letters[i]!) && /\p{N}/u.test(letters[i + 1] ?? '')
  const cutAt = (mark: RegExp): number => {
    for (let i = most - 1; i >= earliest; i--) {
      if (mark.test(letters[i]!) && !insideNumber(i)) return i + 1
    }
    return -1
  }
  let at = cutAt(/[;:—–；：]/u)
  if (at < 0) at = cutAt(/[,،，、]/u)
  if (at < 0) at = cutAt(/\s/u)
  if (at < 0) at = most
  const first = letters.slice(0, at).join('').trim()
  const rest = letters.slice(at).join('').trim()
  return rest ? [first, ...breathe(rest, most)] : [first]
}

/** Something a voice can say. A row of stars or a lone dash is not. */
const speakable = (text: string): boolean => /[\p{L}\p{N}]/u.test(text)

export const paragraphsOf = (text: string): string[] =>
  text
    .replace(/\r\n?/g, '\n')
    .split(/\n\s*\n|\n(?=\s*(?:[-*•]|\d+[.)])\s)/u)
    .map((one) => one.replace(/\s+/gu, ' ').trim())
    .filter(speakable)

export function toLines(text: string, cut: Cut = DEFAULT): Line[] {
  const lines: Line[] = []
  for (const paragraph of paragraphsOf(text)) {
    const { before, stretches } = stretchesOf(paragraph)
    wait(lines, before)
    if (!stretches.some((one) => one.reaction || speakable(one.text))) continue
    for (const { text, mood, reaction, extra } of stretches) {
      const from = lines.length
      if (reaction) {
        // A laugh follows closely, and so do the words after it.
        if (from && lines[from - 1]!.pause === PAUSE.sentence) lines[from - 1]!.pause = PAUSE.reaction
        lines.push({ text, pause: PAUSE.reaction, reaction })
      } else {
        addWords(lines, text, cut)
        for (const line of lines.slice(from)) if (mood) line.mood = mood
        // "But [whispers] nobody knows": in the middle of a sentence there is no long pause.
        const last = lines.at(-1)
        if (last && lines.length > from && !END.test(text.replace(CLOSERS, '').at(-1) ?? '')) last.pause = PAUSE.turn
      }
      wait(lines, extra)
    }
    const end = lines.at(-1)
    if (end) end.pause += PAUSE.paragraph - Math.min(end.pause, PAUSE.sentence)
  }
  const end = lines.at(-1)
  if (end) end.pause = 0
  return lines
}

function wait(lines: Line[], seconds: number): void {
  const last = lines.at(-1)
  if (!last || !seconds) return
  last.pause += seconds
  last.asked = (last.asked ?? 0) + seconds
}

/** One stretch of words that are said in the same way. */
function addWords(lines: Line[], words: string, cut: Cut): void {
  const first = lines.length
  let held = ''
  const least = (): number => (cut.first ? Math.min(cut.least, cut.first * (lines.length + 1)) : cut.least)
  const put = (): void => {
    if (speakable(held)) lines.push({ text: held, pause: PAUSE.sentence })
    held = ''
  }
  for (const part of sentences(words).flatMap((one) => breathe(one, cut.most))) {
    const joined = held ? `${held}${NO_SPACE.test(held.at(-1)!) ? '' : ' '}${part}` : part
    if (held && lengthOf(joined) > cut.most) {
      put()
      held = part
    } else {
      held = joined
    }
    if (lengthOf(held) >= least()) put()
  }
  // A short last sentence joins the one before it, so "Yes." is not alone.
  const last = lines.length > first ? lines.at(-1) : undefined
  if (held && last && lengthOf(held) < Math.min(cut.least, 60) / 2 && lengthOf(last.text) + lengthOf(held) < cut.most) {
    last.text += ` ${held}`
    held = ''
  }
  put()
}

/**
 * Where every line starts in the text it was cut from. Spaces are not compared,
 * since a line has other ones than a text with wrapped lines and paragraphs.
 */
export function placesOf(text: string, lines: Pick<Line, 'text'>[]): number[] {
  const places: number[] = []
  let solid = ''
  for (let i = 0; i < text.length; i++) {
    if (/\s/u.test(text[i]!)) continue
    solid += text[i]
    places.push(i)
  }
  let from = 0
  return lines.map((line) => {
    const wanted = line.text.replace(/\s+/gu, '')
    const found = solid.indexOf(wanted, from)
    if (found < 0) return places[from] ?? text.length
    from = found + wanted.length
    return places[found]!
  })
}
