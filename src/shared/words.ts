/** A word as it was heard, with its place in the recording in seconds. */
export interface Word {
  text: string
  from: number
  to: number
}

/** What the listening model returns: pieces of words, each with a time. */
export interface Heard {
  tokens: string[]
  timestamps: number[]
  durations?: number[]
}

const ENDS = /[.?!…।。？！]["'”’)]*$/u

/** Joins pieces like " har" and "bour." into words. A piece that starts with a space starts a word. */
export function toWords({ tokens, timestamps, durations }: Heard, offset = 0): Word[] {
  const words: Word[] = []
  let fresh = true
  tokens.forEach((token, i) => {
    const text = token.replace(/▁/gu, ' ')
    const from = offset + (timestamps[i] ?? 0)
    const to = from + (durations?.[i] ?? 0.08)
    const last = words.at(-1)
    // One model writes " har", the other a space of its own.
    if (/^\s/u.test(text)) fresh = true
    if (!text.trim()) return
    if (last && !fresh) {
      last.text += text.trim()
      last.to = Math.max(last.to, to)
    } else {
      words.push({ text: text.trim(), from, to })
    }
    fresh = /\s$/u.test(text)
  })
  return words
}

export const textOf = (words: Word[]): string => words.map((word) => word.text).join(' ')

const BREATH_S = 0.35

/** Whole sentences. Words after the last full stop are a sentence that was cut off. */
export function toSentences(words: Word[]): { words: Word[]; whole: boolean }[] {
  const found: { words: Word[]; whole: boolean }[] = []
  let now: Word[] = []
  // Not every listening model writes full stops. Then a pause has to do.
  const marked = words.some((word) => ENDS.test(word.text))
  const ends = (word: Word, next?: Word): boolean => (marked ? ENDS.test(word.text) : !next || next.from - word.to > BREATH_S)
  for (const [i, word] of words.entries()) {
    now.push(word)
    if (ends(word, words[i + 1])) {
      found.push({ words: now, whole: true })
      now = []
    }
  }
  if (now.length) found.push({ words: now, whole: false })
  return found
}

// ---- Subtitles ----------------------------------------------------------------

export interface Caption {
  text: string
  from: number
  to: number
}

const CAPTION = { letters: 80, seconds: 6, gap: 0.8 }

/** Short enough to read: a new one at every sentence, long pause, or when full. */
export function toCaptions(words: Word[]): Caption[] {
  const captions: Caption[] = []
  let now: Word[] = []
  const put = (): void => {
    if (now.length) captions.push({ text: textOf(now), from: now[0]!.from, to: now.at(-1)!.to })
    now = []
  }
  for (const word of words) {
    const first = now[0]
    const last = now.at(-1)
    if (first && last) {
      const full = textOf(now).length + 1 + word.text.length > CAPTION.letters
      if (full || word.to - first.from > CAPTION.seconds || word.from - last.to > CAPTION.gap) put()
    }
    now.push(word)
    if (ENDS.test(word.text)) put()
  }
  put()
  // One that flashes by cannot be read. It may stay until the next one starts.
  captions.forEach((caption, i) => {
    const next = captions[i + 1]?.from ?? Infinity
    caption.to = Math.max(caption.to, Math.min(caption.from + 1.2, next))
  })
  return captions
}

function clock(seconds: number, dot: string): string {
  const all = Math.max(0, Math.round(seconds * 1000))
  const two = (value: number): string => String(Math.floor(value)).padStart(2, '0')
  return `${two(all / 3_600_000)}:${two((all / 60_000) % 60)}:${two((all / 1000) % 60)}${dot}${String(all % 1000).padStart(3, '0')}`
}

export const toSrt = (captions: Caption[]): string =>
  captions.map((one, i) => `${i + 1}\n${clock(one.from, ',')} --> ${clock(one.to, ',')}\n${one.text}\n`).join('\n')

export const toVtt = (captions: Caption[]): string =>
  `WEBVTT\n\n${captions.map((one) => `${clock(one.from, '.')} --> ${clock(one.to, '.')}\n${one.text}\n`).join('\n')}`
