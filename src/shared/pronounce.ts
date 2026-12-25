import { asSpoken } from './spoken'
import variants from './variants.json'

/**
 * English text as the sounds it is made of, for the natural voices. Their engine
 * leaves out every word that is not in its dictionary, numbers and names too, and
 * says "a" and "the" as if they stood alone.
 *
 * The rules and variants.json are those of misaki, which wrote the texts that these
 * voices were taught with. letters.bin is the network of g2p_en. Both: Apache 2.0.
 */

type Variants = Partial<Record<'else' | 'verb' | 'noun' | 'past' | 'end', string>>
interface Special {
  words: Record<string, Variants>
  capitals: Record<string, string>
}

const VOWELS = 'AIOQWYaiuæɑɒɔəɛɜɪʊʌᵻɐ'
const SOUNDS = /[AIOQWYaiuæɑɒɔəɛɜɪʊʌᵻɐbdfhjklmnpstvwzðŋɡɹɾʃʒʤʧθ]/
/** After these, a t between two vowels is soft, like in "water". */
const SOFT = 'AIOWYiuæɑəɛɪɹʊʌ'
/** These count twice. */
const LONG = 'AIOQWYʤʧ'

/** The file of the engine: a word, and its sounds with spaces between them. */
export function dictionaryFrom(text: string): Map<string, string> {
  const words = new Map<string, string>()
  for (const line of text.split('\n')) {
    const cut = line.indexOf(' ')
    if (cut > 0) words.set(line.slice(0, cut), line.slice(cut + 1).replace(/\s/g, ''))
  }
  return words
}

// ---- Words that no dictionary has ---------------------------------------------------

const ARPA =
  'AA0 AA1 AA2 AE0 AE1 AE2 AH0 AH1 AH2 AO0 AO1 AO2 AW0 AW1 AW2 AY0 AY1 AY2 B CH D DH EH0 EH1 EH2 ER0 ER1 ER2 EY0 EY1 EY2 F G HH IH0 IH1 IH2 IY0 IY1 IY2 JH K L M N NG OW0 OW1 OW2 OY0 OY1 OY2 P R S SH T TH UH0 UH1 UH2 UW UW0 UW1 UW2 V W Y Z ZH'.split(' ')
const AS_IPA: Record<string, string> = {
  AA: 'ɑ', AE: 'æ', AH: 'ʌ', AO: 'ɔ', AW: 'W', AY: 'I', EH: 'ɛ', ER: 'ɜɹ', EY: 'A', IH: 'ɪ', IY: 'i', OW: 'O', OY: 'Y', UH: 'ʊ', UW: 'u',
  B: 'b', CH: 'ʧ', D: 'd', DH: 'ð', F: 'f', G: 'ɡ', HH: 'h', JH: 'ʤ', K: 'k', L: 'l', M: 'm', N: 'n', NG: 'ŋ', P: 'p', R: 'ɹ', S: 's', SH: 'ʃ', T: 't', TH: 'θ', V: 'v', W: 'w', Y: 'j', Z: 'z', ZH: 'ʒ'
}

function toIpa(sound: string): string {
  if (sound === 'AH0') return 'ə'
  if (sound === 'ER0') return 'əɹ'
  const stress = sound.endsWith('1') ? 'ˈ' : sound.endsWith('2') ? 'ˌ' : ''
  return stress + AS_IPA[sound.replace(/\d/, '')]!
}

interface Table {
  rows: number
  columns: number
  values: Float32Array
}

/** Two small networks: one reads the letters, the other one says the sounds. */
export function guesserFrom(file: ArrayBuffer): (word: string) => string {
  let at = 0
  const table = (rows: number, columns: number): Table => {
    const scales = new Float32Array(file.slice(at, at + rows * 4))
    const small = new Int8Array(file, at + rows * 4, rows * columns)
    at = Math.ceil((at + rows * 4 + rows * columns) / 4) * 4
    return { rows, columns, values: Float32Array.from(small, (one, i) => one * scales[Math.floor(i / columns)]!) }
  }
  const SIZE = 256
  const net = (count: number): { letters: Table; input: Table; memory: Table; inputBias: Table; memoryBias: Table } => ({
    letters: table(count, SIZE),
    input: table(3 * SIZE, SIZE),
    memory: table(3 * SIZE, SIZE),
    inputBias: table(1, 3 * SIZE),
    memoryBias: table(1, 3 * SIZE)
  })
  const reader = net(29)
  const speaker = net(74)
  const last = table(74, SIZE)
  const lastBias = table(1, 74)

  const times = ({ rows, columns, values }: Table, x: Float32Array, bias: Table): Float32Array => {
    const out = new Float32Array(rows)
    for (let row = 0; row < rows; row++) {
      let sum = bias.values[row]!
      for (let i = 0; i < columns; i++) sum += values[row * columns + i]! * x[i]!
      out[row] = sum
    }
    return out
  }
  const sigmoid = (x: number): number => 1 / (1 + Math.exp(-x))
  const step = (one: typeof reader, letter: number, state: Float32Array): Float32Array => {
    const a = times(one.input, one.letters.values.subarray(letter * SIZE, (letter + 1) * SIZE), one.inputBias)
    const b = times(one.memory, state, one.memoryBias)
    return state.map((was, i) => {
      const reset = sigmoid(a[i]! + b[i]!)
      const keep = sigmoid(a[SIZE + i]! + b[SIZE + i]!)
      return (1 - keep) * Math.tanh(a[2 * SIZE + i]! + reset * b[2 * SIZE + i]!) + keep * was
    })
  }
  return (word) => {
    let state: Float32Array = new Float32Array(SIZE)
    for (const letter of word) state = step(reader, letter.charCodeAt(0) - 97 + 3, state)
    state = step(reader, 2, state)
    let said = ''
    for (let sound = 2, count = 0; count < word.length * 2 + 4; count++) {
      state = step(speaker, sound, state)
      const chances = times(last, state, lastBias)
      sound = chances.indexOf(Math.max(...chances))
      if (sound < 4) break
      said += toIpa(ARPA[sound - 4]!)
    }
    return said.replace(new RegExp(`(?<=[${SOFT}])t(?=[əɪi])`, 'g'), 'ɾ')
  }
}

/** Names that a network taught with American words gets wrong. */
const NAMES: Record<string, string> = {
  bengaluru: 'bˌɛŋɡəlˈuɹu', deepika: 'dˈipɪkˌɑ', diwali: 'dɪwˈɑli', ganesh: 'ɡənˈAʃ', idli: 'ˈɪdli', kumar: 'kumˈɑɹ', lakshmi: 'lˈʌkʃmi', madurai: 'mˈʌduɹˌI',
  mahesh: 'məhˈAʃ', nikesh: 'nɪkˈAʃ', rajesh: 'ɹɑʤˈAʃ', ramesh: 'ɹəmˈAʃ', rupee: 'ɹupˈi', sundar: 'sˈʊndəɹ', suresh: 'suɹˈAʃ', venkatesh: 'vˌɛŋkətˈAʃ', vijay: 'vˈɪʤA'
}

/** An American guess, as somebody in London would say it. */
export function toBritish(said: string, word: string): string {
  return said
    .replaceAll('ɾ', 't')
    .replaceAll('O', 'Q')
    .replaceAll('æ', 'a')
    .replaceAll('ᵻ', 'ɪ')
    // An r is only heard before a vowel.
    .replace(new RegExp(`ɹ(?![ˈˌ]?[${VOWELS}])`, 'g'), 'R')
    .replace(/ɪR|iR/g, 'ɪə')
    .replaceAll('ʊR', 'ʊə')
    .replaceAll('əR', 'ə')
    .replace(/([ɜɔɑɛ])R/g, '$1ː')
    .replace(/ɜ(?!ː)/g, 'ɜː')
    .replaceAll('R', '')
    .replace(/ɔ(?!ː)/g, 'ɔː')
    // "Hot" and "father" are the same sound only in America.
    .replace(/ɑ(?!ː)/g, word.includes('o') ? 'ɒ' : 'ɑː')
    .replace(/([ˈˌ][iu])(?!ː)/g, '$1ː')
    .replace(/u(?!ː)/g, 'uː')
}

// ---- Stress ----------------------------------------------------------------------------

const beforeVowel = (said: string, mark: string): string => said.replace(new RegExp(`[${VOWELS}]`), (vowel) => mark + vowel)

/** 2: as loud as it gets. 0.5: not swallowed. -1: weaker than its neighbour. */
function stressed(said: string, how: number): string {
  if (how < 0) return said.replaceAll('ˌ', '').replaceAll('ˈ', 'ˌ')
  if (/[ˈˌ]/.test(said)) return how > 1 && !said.includes('ˈ') ? said.replaceAll('ˌ', 'ˈ') : said
  return beforeVowel(said, how > 1 ? 'ˈ' : 'ˌ')
}

// ---- Sentences ---------------------------------------------------------------------------

/** Said letter by letter, though in small letters they are words. */
const SPELLED = new Set('US IT UN EU PM AM ID IP UP MP PR HR OS PC AC DC BA MA PA'.split(' '))

const VERB_AFTER = new Set("to i you we they who will would can could should must may might shall don't didn't doesn't won't can't couldn't wouldn't shouldn't i'll you'll we'll they'll he'll she'll let's please cannot never always".split(' '))
const NOUN_AFTER = new Set('the a an my your his her its our their this that these those no some any of in on for with new good great same first last make makes made making much little such full public private daily personal common'.split(' '))
const OBJECT = new Set('the a an my your his her its our their this that it him them us me'.split(' '))
const PERFECT = new Set("have has had was were been be is are i've you've we've they've he'd she'd they'd i'd having being just already never ever".split(' '))
const APART = new Set('up down apart off out open'.split(' '))
const PLACE = new Set('in with at on near here there together alone by without under through forever'.split(' '))

/** "He did not use it", "did she live here": the words before the one before tell. */
const HELPS = new Set("do does did don't doesn't didn't will would can could should must may might shall let make made help see saw hear heard".split(' '))
const BE = new Set('be is are was were am been being'.split(' '))

interface Around {
  before: string
  /** The word before that one. */
  earlier: string
  after: string
  /** The sound that follows: a vowel, or not, or nothing because of a comma. */
  vowel: boolean | null
}

export class Pronouncer {
  private readonly special: Special
  private readonly guess: (word: string) => string

  constructor(
    private readonly words: Map<string, string>,
    guess: (word: string) => string,
    private readonly british = false
  ) {
    this.special = british ? variants.british : variants.american
    this.guess = british ? (word) => toBritish(guess(word), word) : guess
  }

  /** The same in pieces that the model can take: it stops at 510 sounds. */
  inPieces(text: string, most = 440): string[] {
    const pieces: string[] = []
    let rest = this.say(text)
    while (rest.length > most) {
      const start = rest.slice(0, most)
      const mark = Math.max(...[...';:,.!?…—'].map((one) => start.lastIndexOf(one)))
      const space = start.lastIndexOf(' ')
      const cut = mark > most / 3 ? mark + 1 : space > 0 ? space : most
      pieces.push(rest.slice(0, cut).trim())
      rest = rest.slice(cut).trim()
    }
    // How this model writes the soft t of "water" and the swallowed one of "button".
    return (rest ? [...pieces, rest] : pieces).map((piece) => piece.replaceAll('ɾ', 'T').replaceAll('ʔ', 't'))
  }

  /** The sounds of a text. */
  say(text: string): string {
    const pieces = asSpoken(text, this.british).normalize('NFC').match(/'?[\p{L}\p{M}]+(?:['.-][\p{L}\p{M}]+)*'?|\.{2,}|[^\p{L}\p{M}]/gu) ?? []
    const isWord = (piece: string | undefined): boolean => !!piece && /\p{L}/u.test(piece)
    const names = pieces.map((piece) => (isWord(piece) ? piece.toLowerCase() : ''))
    const near = (from: number, step: number, count = 1): string => {
      for (let i = from + step; i >= 0 && i < pieces.length; i += step) {
        if (names[i] && !--count) return names[i]!
        if (/[.,;:!?…—]/.test(pieces[i]!)) return ''
      }
      return ''
    }
    const shouting = !pieces.some((piece) => isWord(piece) && piece !== piece.toUpperCase())
    let vowel: boolean | null = null
    let out = ''
    let open = false
    const quotes = pieces.map((piece) => (piece === '"' ? ((open = !open), open ? '“' : '”') : piece))
    // From the end, because how "the" is said depends on what comes next.
    for (let i = pieces.length - 1; i >= 0; i--) {
      const piece = pieces[i]!
      let said = ''
      if (isWord(piece)) said = this.word(piece, { before: near(i, -1), earlier: near(i, -1, 2), after: near(i, 1), vowel }, shouting)
      else if (/^\.{2,}$/.test(piece)) said = '…'
      else if (piece === '–' || piece === '−' || (piece === '-' && /^\s?$/.test(pieces[i - 1] ?? ''))) said = '—'
      else if (/^[;:,.!?—…"“”() ]$/.test(piece)) said = quotes[i]!
      else if (/^\s$/.test(piece)) said = ' '
      out = said + out
      const first = SOUNDS.exec(said)?.[0]
      // Before the short "a" people say "tuh a", as if no vowel came.
      if (first) vowel = VOWELS.includes(first) && first !== 'ɐ'
      else if (/[;:,.!?—…]/.test(said)) vowel = null
    }
    return out.replace(/\s+/g, ' ').replace(/ (?=[;:,.!?…])/g, '').trim()
  }

  private word(piece: string, around: Around, shouting: boolean): string {
    const bare = this.words.has(piece.toLowerCase()) ? piece : piece.replace(/^'+|'+$/g, '')
    const latin = bare.normalize('NFD').replace(/\p{M}/gu, '').replace(/ß/g, 'ss').replace(/[æÆ]/g, 'ae').replace(/[øØ]/g, 'o').replace(/[œŒ]/g, 'oe').replace(/[łŁ]/g, 'l')
    const word = this.words.has(bare.toLowerCase()) ? bare : latin
    if (!/^[A-Za-z'.-]+$/.test(word)) return ''
    const small = word.toLowerCase()
    const loud = word.length > 1 && word === word.toUpperCase()
    const how = word === small ? 0 : loud ? 2 : 0.5

    if (loud && !shouting && SPELLED.has(word)) return this.letters(small)
    if (loud && !shouting && this.special.capitals[word]) return this.special.capitals[word]!
    const weak = this.weak(small, word, around)
    if (weak) return how === 2 ? stressed(weak, 2) : weak
    if (word.includes('.')) {
      const parts = word.split('.')
      if (parts.every((part) => part.length < 3)) return this.letters(small.replaceAll('.', ''))
      return parts.map((part) => this.word(part, { before: '', earlier: '', after: '', vowel: null }, shouting)).join('. ')
    }
    const known = this.variant(small, around) ?? this.known(small)
    if (known) return how ? stressed(known, how) : known
    if (word.includes('-')) return this.compound(word.split('-'), around, shouting, true)
    // WhatsApp, iPhone, PDFs
    const humps = /^\p{Lu}{2,}s$/u.test(word) ? null : word.match(/\p{Lu}{2,}(?!\p{Ll})|\p{Lu}?\p{Ll}+|\p{Lu}/gu)
    if (humps && humps.length > 1 && humps.join('') === word) return this.compound(humps, around, shouting)
    if (/^\p{Lu}{2,5}(?:s|'s)?$/u.test(word) && (!shouting || !/[AEIOUY]/.test(word))) {
      const plural = /'?s$/.test(word)
      return this.letters(small.replace(/'?s$/, (end) => (plural ? '' : end))) + (plural ? 'z' : '')
    }
    return this.ending(small) ?? this.joined(small) ?? this.guess(small.replace(/[^a-z]/g, ''))
  }

  private known(word: string): string | undefined {
    // The British dictionary has it wrong.
    if (this.british && word === 'z') return 'zˈɛd'
    const name = NAMES[word]
    if (name) return this.british ? toBritish(name, word) : name
    return this.special.words[word]?.else ?? this.words.get(word)
  }

  /** The small words, which change with what follows. */
  private weak(small: string, word: string, { before, after, vowel }: Around): string | undefined {
    if (small === 'a') return word === 'a' || after ? 'ɐ' : undefined
    if (small === 'an') return 'ɐn'
    if (small === 'i') return 'ˌI'
    if (small === 'the') return vowel ? 'ði' : 'ðə'
    if (small === 'to') return vowel === null ? (this.british ? 'tuː' : 'tu') : vowel ? 'tʊ' : 'tə'
    if (small === 'am' && vowel !== null) return 'ɐm'
    // "Come in."
    if (small === 'in' && vowel === null && !after) return 'ˈɪn'
    if (word === 'Polish' && before) return this.british ? 'pˈQlɪʃ' : 'pˈOlɪʃ'
    return undefined
  }

  private variant(word: string, { before, earlier, after, vowel }: Around): string | undefined {
    const one = this.special.words[word]
    if (!one) return undefined
    if (one.end && vowel === null && !after) return one.end
    if (word === 'used') return after === 'to' && !PERFECT.has(before) ? one.past : one.else
    const helped = HELPS.has(before === 'not' || /^(he|she|it|i|you|we|they)$/.test(before) ? earlier : '')
    if (one.past && (PERFECT.has(before) || (/^(he|she)$/.test(before) && !helped))) return one.past
    if (helped && one.verb) return one.verb
    if (word === 'live') return VERB_AFTER.has(before) || (PLACE.has(after) && !PERFECT.has(before)) ? one.verb : one.else
    // "She lives here", "he records", but "nine lives".
    if (one.verb && word.endsWith('s') && /^(he|she|it|who|which|everyone|everybody|someone|nobody)$/.test(before)) return one.verb
    if (word === 'close' && NOUN_AFTER.has(before)) return one.noun && after === 'of' ? one.noun : one.else
    if (word === 'use' && !helped && !VERB_AFTER.has(before) && (after === 'of' || before.endsWith("'s"))) return one.noun
    if (one.noun && NOUN_AFTER.has(before)) return one.noun
    if (one.verb && ((word === 'object' && after === 'to') || (/^(tear|wind)$/.test(word) && APART.has(after))) && !NOUN_AFTER.has(before)) return one.verb
    if (one.verb && !NOUN_AFTER.has(before) && !BE.has(before) && (VERB_AFTER.has(before) || OBJECT.has(after))) return one.verb
    return one.else
  }

  private letters(word: string): string {
    const said = [...word].map((letter) => (letter === 'a' ? 'ˈA' : stressed(this.known(letter) ?? '', 0.5))).join('').replaceAll('ˈ', 'ˌ')
    const last = said.lastIndexOf('ˌ')
    return last < 0 ? said : `${said.slice(0, last)}ˈ${said.slice(last + 1)}`
  }

  /** The first part of a name like YouTube is the strong one, and the longer half of a word like "well-known". */
  private compound(parts: string[], around: Around, shouting: boolean, hyphens = false): string {
    const said = parts.filter(Boolean).map((part) => (part.length === 1 ? this.letters(part.toLowerCase()) : this.word(part, { ...around, vowel: false }, shouting)))
    if (!hyphens || parts[0]?.length === 1) return said.map((one, i) => stressed(one, i ? -1 : 2)).join('')
    const loud = said.map((one, i) => ({ i, one, long: [...one].reduce((sum, sound) => sum + (LONG.includes(sound) ? 2 : 1), 0) })).filter(({ one }) => one.includes('ˈ'))
    if (loud.length <= (said.length + 1) >> 1) return said.join('')
    for (const { i } of loud.sort((a, b) => a.long - b.long || a.i - b.i).slice(0, said.length >> 1)) said[i] = stressed(said[i]!, -1)
    return said.join('')
  }

  /** Known words with -s, -ed, -ing at their end. */
  private ending(word: string): string | undefined {
    const of = (...stems: string[]): string | undefined => stems.map((stem) => (stem.length > 1 ? this.known(stem) : undefined)).find(Boolean)
    // "Lived" and "housed" come from the verbs.
    const verb = (...stems: string[]): string | undefined => stems.map((stem) => this.special.words[stem]?.verb).find(Boolean) ?? of(...stems)
    const weak = this.british ? 'ɪ' : 'ᵻ'
    const soft = (said: string): string => (this.british ? said : said.replace(new RegExp(`(?<=[${SOFT}])t$`), 'ɾ'))
    let stem: string | undefined
    if (/s'?$/.test(word) && !word.endsWith('ss')) {
      stem = word.endsWith("'s") ? (of(word.slice(0, -2)) ?? this.guess(word.slice(0, -2).replace(/[^a-z]/g, ''))) : of(word.replace(/s'?$/, ''), word.replace(/es$/, ''), word.replace(/ies$/, 'y'))
      if (stem) return stem + (/[ptkfθ]$/.test(stem) ? 's' : /[szʃʒʧʤ]$/.test(stem) ? `${weak}z` : 'z')
    }
    if (word.endsWith('ed')) {
      stem = verb(word.slice(0, -1), word.slice(0, -2), word.replace(/(.)\1ed$/, '$1'), word.replace(/ied$/, 'y'))
      if (stem) return /[td]$/.test(stem) ? `${soft(stem)}${weak}d` : stem + (/[pkfθʃsʧ]$/.test(stem) ? 't' : 'd')
    }
    if (/in[g']$/.test(word)) {
      stem = verb(word.slice(0, -3), `${word.slice(0, -3)}e`, word.replace(/(.)\1ing$/, '$1'))
      if (stem && this.british) return `${stem}${/re?in[g']$/.test(word) && /[əː]$/.test(stem) ? 'ɹ' : ''}ɪŋ`
      if (stem) return `${soft(stem)}ɪŋ`
    }
    return undefined
  }

  /** "livestream": two words that somebody wrote as one. */
  private joined(word: string): string | undefined {
    for (let cut = word.length - 4; cut >= 4; cut--) {
      const first = this.known(word.slice(0, cut))
      const second = this.known(word.slice(cut))
      if (first && second) return first + stressed(second, -1)
    }
    return undefined
  }
}
