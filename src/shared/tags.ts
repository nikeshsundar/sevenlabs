import type { Voice } from './bridge'

/**
 * Directions for the voice, written in the text: [excited], [laughs], [pause].
 *
 * The voices were never taught to act. What a mood does here is what can be done
 * to a finished line: its pace, its pitch and melody, how loud and how breathy it is.
 */
export interface Mood {
  /** As it is written over the line. */
  name: string
  /** 1 is the chosen speed. */
  speed: number
  /** Half tones up or down. */
  pitch: number
  /** How far the melody goes up and down. 1 as it was, 0 on one note. */
  melody: number
  volume: number
  /** 0 is the plain voice, 1 is a whisper. */
  breath: number
  /** How much the voice shakes. */
  tremble: number
  /** Sharpness, in decibels for the high part of the voice. */
  edge: number
}

/** Sounds that were recorded for every house voice, see reactions.ts. */
export type Reaction = 'laugh' | 'chuckle' | 'sigh'

export type Tag = { kind: 'mood'; mood: Mood | null } | { kind: 'reaction'; reaction: Reaction } | { kind: 'pause'; seconds: number }

const PLAIN: Omit<Mood, 'name'> = { speed: 1, pitch: 0, melody: 1, volume: 1, breath: 0, tremble: 0, edge: 0 }

/** Every mood with the other words for it. The first one is the name. */
const MOODS: [string, Partial<Mood>][] = [
  ['excited|enthusiastic|thrilled|ecstatic|energetic', { speed: 1.12, pitch: 2, melody: 1.45, volume: 1.15, edge: 2 }],
  ['happy|cheerful|cheerfully|joyful|happily|delighted|playful|playfully|amused|warmly|laughing', { speed: 1.05, pitch: 1.2, melody: 1.35, volume: 1.05, edge: 1 }],
  ['surprised|amazed|shocked|astonished|in awe', { speed: 1.05, pitch: 2.4, melody: 1.6, volume: 1.1, edge: 1 }],
  ['curious|curiously|intrigued|mischievous|mischievously', { pitch: 1, melody: 1.4 }],
  ['proud|confident|confidently|proudly|dramatic|dramatically', { speed: 0.94, pitch: -0.5, melody: 1.3, volume: 1.15, edge: 1 }],
  ['sad|sadly|sorrowful|disappointed|despair|despairing|heartbroken|melancholy|lonely', { speed: 0.84, pitch: -1.2, melody: 0.6, volume: 0.8, breath: 0.15, edge: -3 }],
  ['crying|sobbing|tearful|tearfully|weeping|voice breaking', { speed: 0.82, pitch: 0.8, melody: 0.85, volume: 0.8, breath: 0.3, tremble: 1, edge: -2 }],
  ['angry|angrily|furious|furiously|mad|outraged|aggressive', { speed: 1.06, pitch: 0.8, melody: 1.4, volume: 1.4, edge: 5 }],
  ['annoyed|irritated|frustrated|impatient|impatiently|disgusted', { speed: 1.05, pitch: -0.5, melody: 0.8, volume: 1.1, edge: 3 }],
  ['sarcastic|sarcastically|deadpan|bored|flatly|monotone|unimpressed|dry', { speed: 0.88, pitch: -1, melody: 0.35 }],
  ['worried|nervous|nervously|anxious|anxiously|scared|afraid|fearful|panicked|hesitant|hesitantly', { speed: 1.04, pitch: 1.2, melody: 0.9, volume: 0.85, breath: 0.15, tremble: 0.45 }],
  ['calm|calmly|softly|soft|gently|gentle|tender|tenderly|quietly|soothing|relaxed', { speed: 0.92, pitch: -0.4, melody: 0.8, volume: 0.65, breath: 0.2, edge: -3 }],
  ['tired|sleepy|exhausted|sleepily|wearily', { speed: 0.8, pitch: -1.5, melody: 0.5, volume: 0.7, breath: 0.2, edge: -3 }],
  ['serious|seriously|solemn|stern|sternly', { speed: 0.93, pitch: -1, melody: 0.75, volume: 1.05 }],
  ['threatening|menacing|low|ominous|deep voice|darkly', { speed: 0.84, pitch: -2.5, melody: 0.6, breath: 0.1 }],
  ['mysterious|mysteriously|conspiratorial|secretive', { speed: 0.86, pitch: -1, melody: 0.7, volume: 0.65, breath: 0.4 }],
  ['whispers|whispering|whisper|whispered|in a whisper', { speed: 0.95, volume: 0.7, breath: 1 }],
  ['under his breath|under her breath|under their breath|muttering|mutters|mumbling|mumbles', { pitch: -1.2, melody: 0.45, volume: 0.5, breath: 0.45, edge: -3 }],
  ['shouts|shouting|shout|yells|yelling|screams|screaming|loudly|loud', { speed: 1.02, pitch: 3, melody: 1.25, volume: 1.7, edge: 6 }],
  ['slowly|slow|slower', { speed: 0.75 }],
  ['drawn out|very slowly', { speed: 0.62 }],
  ['fast|quickly|rushed|hurried|faster|rapidly|hurriedly', { speed: 1.3 }]
]

const REACTIONS: [string, Reaction][] = [
  ['laughs|laugh|laughter|laughs harder|starts laughing|bursts out laughing|cackles|wheezing', 'laugh'],
  ['chuckles|chuckle|giggles|giggle|snickers|giggling|chuckling|snorts', 'chuckle'],
  ['sighs|sigh|exhales|exhale|sighing|exhales sharply|breathes out', 'sigh']
]

/** Sounds that these voices cannot make, tried with every one of them. There is a moment of silence instead. */
const CANNOT = new Set(
  'gasps|gasp|gasping|inhales|inhale|inhales deeply|breathes in|breathes|takes a breath|clears throat|clears his throat|clears her throat|coughs|cough|gulps|gulp|swallows|sniffs|sniffles|yawns|yawn|groans|groan|hums|sings|singing|snoring|burps|applause|clapping|gunshot|explosion'.split('|')
)

const PAUSES: [string, number][] = [
  ['pause|pauses|beat|silence', 0.9],
  ['short pause|brief pause', 0.45],
  ['long pause|dramatic pause', 2]
]

const KNOWN = new Map<string, Tag>()
for (const [names, change] of MOODS) {
  for (const name of names.split('|')) KNOWN.set(name, { kind: 'mood', mood: { ...PLAIN, ...change, name } })
}
for (const [names, reaction] of REACTIONS) for (const name of names.split('|')) KNOWN.set(name, { kind: 'reaction', reaction })
for (const [names, seconds] of PAUSES) for (const name of names.split('|')) KNOWN.set(name, { kind: 'pause', seconds })
for (const name of CANNOT) KNOWN.set(name, { kind: 'pause', seconds: 0.4 })
for (const name of ['normal', 'neutral', 'normally', 'back to normal']) KNOWN.set(name, { kind: 'mood', mood: null })

const HOW_MUCH = /^(?:(?:a (?:bit|little)|very|really|slightly|extremely|quite|so|more|softly|loudly|nervously|heavily|quietly) )/

/** What stands between the brackets, or null when that is not for the voice: a book has [12] and [sic]. */
export function tagFor(inside: string): Tag | null {
  const whole = inside.toLowerCase().replace(/\s+/g, ' ').trim()
  const known = KNOWN.get(whole)
  if (known) return known
  // "nervous, trying to sound confident": what is understood of it counts.
  let mood: Mood | null = null
  for (const part of whole.split(/\s*(?:,|;| and | but )\s*/)) {
    const tag = KNOWN.get(part) ?? KNOWN.get(part.replace(HOW_MUCH, ''))
    if (tag?.kind === 'mood' && tag.mood) mood = mood ? both(mood, tag.mood) : tag.mood
    else if (tag && !mood) return tag
  }
  return mood && { kind: 'mood', mood }
}

const within = (least: number, value: number, most: number): number => Math.min(most, Math.max(least, value))

/** [annoyed] [whispers]: one on top of the other. */
export function both(a: Mood, b: Mood): Mood {
  return {
    name: `${a.name}, ${b.name}`,
    speed: within(0.6, a.speed * b.speed, 1.5),
    pitch: within(-4, a.pitch + b.pitch, 4),
    melody: within(0.3, a.melody * b.melody, 1.8),
    volume: within(0.4, a.volume * b.volume, 1.8),
    breath: Math.max(a.breath, b.breath),
    tremble: Math.max(a.tremble, b.tremble),
    edge: within(-6, a.edge + b.edge, 6)
  }
}

export const BRACKETS = /\[([^[\]\n]{2,60})\]/gu

export interface Stretch {
  text: string
  mood: Mood | null
  /** In the place of words. The text is the tag itself then. */
  reaction?: Reaction
  /** Silence after it, on top of what a line has anyway. */
  extra: number
}

/** Cuts one paragraph where the voice has to change. A mood lasts to its end, or to the next mood. */
export function stretchesOf(paragraph: string): { before: number; stretches: Stretch[] } {
  const stretches: Stretch[] = []
  let before = 0
  let mood: Mood | null = null
  /** Two moods with nothing between them belong together. */
  let fresh = false
  let from = 0
  let held = ''
  const put = (): void => {
    if (held.trim()) {
      stretches.push({ text: held.trim(), mood, extra: 0 })
      fresh = false
    }
    held = ''
  }
  for (const found of paragraph.matchAll(BRACKETS)) {
    const tag = tagFor(found[1]!)
    if (!tag) continue
    held += paragraph.slice(from, found.index)
    from = found.index + found[0].length
    put()
    if (tag.kind === 'mood') {
      mood = tag.mood && mood && fresh ? both(mood, tag.mood) : tag.mood
      fresh = true
    } else if (tag.kind === 'reaction') {
      stretches.push({ text: found[0], mood: null, reaction: tag.reaction, extra: 0 })
    } else if (stretches.length) stretches.at(-1)!.extra += tag.seconds
    else before += tag.seconds
  }
  held += paragraph.slice(from)
  put()
  return { before, stretches }
}

/** Looks like something for the voice. Numbers and [sic] are something else. */
export const isDirection = (inside: string): boolean => /^[a-z][a-z ,']+$/.test(inside) && !/^(?:sic|ibid|note|edit|citation needed)$/.test(inside)

/** What to tell the person about directions that will not work. A studio voice understands any words, and a natural one cannot laugh. */
export function complaintAbout(text: string, kind?: Voice['kind']): string {
  const studio = kind === 'studio'
  for (const [, inside] of text.matchAll(BRACKETS)) {
    const tag = inside!.trim()
    const reaction = kind === 'natural' && tagFor(tag)?.kind === 'reaction'
    if (reaction || (CANNOT.has(tag.toLowerCase()) && !(studio && /^gasp/i.test(tag)))) return `These voices cannot do [${tag}]. There is a short silence instead.`
    if (!studio && isDirection(tag) && !tagFor(tag)) {
      return `I do not know [${tag}], so I read it aloud. The list is under Feelings.`
    }
  }
  return ''
}

/** The words alone, for what must not see the tags. */
export const withoutTags = (text: string): string => text.replace(BRACKETS, (all, inside: string) => (tagFor(inside) ? ' ' : all))

/** For the menu. */
export const MENU: [string, string[]][] = [
  ['Sounds', ['laughs', 'chuckles', 'sighs']],
  ['Feelings', ['excited', 'happy', 'surprised', 'sad', 'crying', 'angry', 'annoyed', 'sarcastic', 'worried', 'calm', 'tired']],
  ['Way of speaking', ['whispers', 'softly', 'shouts', 'slowly', 'rushed', 'pause', 'long pause', 'normal']]
]
