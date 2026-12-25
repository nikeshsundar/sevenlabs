import type { Spoken, Voice } from '../../shared/bridge'
import type { Reaction } from '../../shared/tags'

/**
 * Laughs and sighs of the house voices. The voices can make them, but often
 * say the word "sigh" instead. These takes were chosen from some 1,700, with a
 * listener that knows sounds (CED) and one that writes down words.
 * The names are voice-reaction-take.
 */
const FILES = import.meta.glob<string>('./reactions/*.ogg', { query: '?inline', import: 'default' })

/** The voice cannot do it: a short silence is better than the voice of somebody else. */
const NOTHING: Spoken = { samples: new Float32Array(2400), rate: 24000 }

/** Another seed gives another laugh. */
export async function reactionOf(voice: Voice | undefined, reaction: Reaction, seed: number): Promise<Spoken> {
  const takes = Object.keys(FILES).filter((name) => voice?.kind === 'house' && name.startsWith(`./reactions/${voice?.sid}-${reaction}-`)).sort()
  if (!takes.length) return NOTHING
  const url = await FILES[takes[(seed - 1) % takes.length]!]!()
  const bytes = Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), (letter) => letter.charCodeAt(0))
  const buffer = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(bytes.buffer)
  return { samples: buffer.getChannelData(0).slice(), rate: buffer.sampleRate }
}
