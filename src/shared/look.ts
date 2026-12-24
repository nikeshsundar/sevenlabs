import type { Voice } from './bridge'

/** How a voice looks: a marble head, or the first letter of its name, on a colour of its own. */
export interface Look {
  color: string
  head: string | null
  letter: string
}

/** Bright enough, all of them, for dark letters on top. */
const HOUSE: Record<string, string> = {
  Thalia: '#ff6b4a',
  Clio: '#ffb726',
  Erato: '#ff8fb8',
  Urania: '#6fa8ff',
  Melpo: '#a78bfa',
  Orpheus: '#2fbf71',
  Linus: '#ffd84d',
  Arion: '#33c4c0',
  Musaeus: '#ff9440',
  Homer: '#8fd14f',
  Atlas: '#e5484d',
  Hera: '#e879f9'
}
/** Mixed voices have no marble head, only their letter in stone. */
const HEADLESS = ['Atlas', 'Hera']
/** Only the first ten, so that voices made earlier keep their colour. */
const COLORS = Object.values(HOUSE).slice(0, 10)

export function lookOf(voice: Pick<Voice, 'id' | 'name' | 'kind'>): Look {
  if (voice.kind === 'house' && HOUSE[voice.name]) {
    const head = !HEADLESS.includes(voice.name)
    return { color: HOUSE[voice.name]!, head: head ? `./heads/${voice.name.toLowerCase()}.webp` : null, letter: head ? '' : voice.name[0]! }
  }
  // The same voice always gets the same colour, also after it is renamed.
  let sum = 0
  for (const letter of voice.id) sum = (sum * 31 + letter.codePointAt(0)!) % 1_000_003
  const first = [...new Intl.Segmenter().segment(voice.name.trim())][0]?.segment ?? '?'
  return { color: COLORS[sum % COLORS.length]!, head: null, letter: first.toLocaleUpperCase() }
}
