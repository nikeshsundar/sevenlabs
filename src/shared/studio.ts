/**
 * The studio voices speak on Google's computers, not on the phone. They are far
 * better than any voice that fits on a phone, and they act: they were taught to
 * laugh, to sigh and to follow a direction in plain words.
 * How to ask: github.com/google-gemini/cookbook, quickstarts/Get_started_TTS.
 */
import type { SoundData, Voice } from './bridge'
import { breathe, paragraphsOf, sentences, type Line } from './lines'
import { BRACKETS, isDirection, tagFor } from './tags'

/** The better one first. Each has a free amount of its own. */
export const MODELS = ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts']

/** Eight of Google's thirty, with what they do when the text asks for nothing else. */
const VOICES: [name: string, about: string, style: string][] = [
  ['Charon', 'Deep and sure', 'deep, confident and powerful, with energy'],
  ['Kore', 'Firm', 'strong, confident and commanding, with energy'],
  ['Algenib', 'Gravelly', 'deep and gravelly, intense, like the voice of a film trailer'],
  ['Gacrux', 'Mature', 'mature, warm and self-assured'],
  ['Fenrir', 'Excitable', 'lively, passionate and engaging'],
  ['Aoede', 'Light', 'natural, bright and engaging'],
  ['Orus', 'Steady', 'clear, firm and engaging'],
  ['Sulafat', 'Warm', 'warm, close and expressive']
]

export const STUDIO: Voice[] = VOICES.map(([name, about]) => ({ id: `studio-${name}`, name, kind: 'studio', about }))

/** What Google wants to hear for a language. */
const LANGUAGES: Record<string, string> = {
  en: 'en-US', 'en-GB': 'en-GB', hi: 'hi-IN', ta: 'ta-IN', te: 'te-IN', ml: 'ml-IN', kn: 'kn-IN', bn: 'bn-IN', mr: 'mr-IN', gu: 'gu-IN',
  es: 'es-US', fr: 'fr-FR', de: 'de-DE', it: 'it-IT', pt: 'pt-BR', ru: 'ru-RU', ar: 'ar-XA', ja: 'ja-JP', ko: 'ko-KR', zh: 'cmn-CN',
  id: 'id-ID', nl: 'nl-NL', pl: 'pl-PL', th: 'th-TH', tr: 'tr-TR', vi: 'vi-VN'
}
export const STUDIO_LANGUAGES = Object.keys(LANGUAGES)

/** Some words, and how they are said. No direction: the way the voice speaks by itself. */
export interface Said {
  text: string
  style?: string
}

/**
 * Only a few questions a minute are free, so a line is as long as somebody wants to
 * wait for: about 40 seconds of speech. It also sounds better, as one performance.
 */
const MOST = 600
const PAUSE = { sentence: 0.35, paragraph: 0.8 }

/** Cuts a text like toLines does, but into long lines that keep their directions. */
export function toTakes(text: string): (Line & { script: Said[] })[] {
  const lines: (Line & { script: Said[] })[] = []
  for (const paragraph of paragraphsOf(text)) {
    // A direction lasts to the end of its paragraph, also when that is cut.
    let style: string | undefined
    let held = ''
    const put = (end: boolean): void => {
      const made = scriptOf(held, style)
      style = made.style
      if (made.script.some((one) => /[\p{L}\p{N}]/u.test(one.text))) {
        const last = lines.at(-1)
        if (end && last && last.pause === PAUSE.paragraph && last.text.length + held.length < MOST) {
          last.script.at(-1)!.text += ' <long pause>'
          last.script.push(...made.script)
          last.text += `\n${held}`
        } else lines.push({ text: held, script: made.script, pause: end ? PAUSE.paragraph : PAUSE.sentence })
      }
      held = ''
    }
    for (const part of sentences(paragraph).flatMap((one) => breathe(one, MOST))) {
      if (held && held.length + part.length > MOST) put(false)
      held += held ? ` ${part}` : part
    }
    put(true)
  }
  const end = lines.at(-1)
  if (end) end.pause = 0
  return lines
}

/** These have a meaning for Google, so the person's own ones must go. */
const plain = (text: string): string => text.replace(/[<>|]/g, ' ')

function scriptOf(raw: string, before?: string): { script: Said[]; style?: string } {
  const script: Said[] = []
  let style = before
  let fresh = false
  let held = ''
  let from = 0
  const put = (): void => {
    if (held.trim()) {
      script.push({ text: held.trim().replace(/\s+/g, ' '), ...(style && { style }) })
      fresh = false
    }
    held = ''
  }
  for (const found of raw.matchAll(BRACKETS)) {
    const inside = found[1]!.trim()
    const tag = tagFor(inside)
    if (!tag && !isDirection(inside)) continue
    held += plain(raw.slice(from, found.index))
    from = found.index + found[0].length
    if (/^gasp/i.test(inside)) held += ' <gasp> '
    else if (tag?.kind === 'reaction') held += ` <${tag.reaction}> `
    else if (tag?.kind === 'pause') held += tag.seconds > 1 ? ' <long pause> ' : ' <short pause> '
    else {
      put()
      // Without a mood the voice goes back to its own way. Any other words go to Google as they are.
      style = tag && !tag.mood ? undefined : style && fresh ? `${style}, ${inside}` : inside
      fresh = true
    }
  }
  held += plain(raw.slice(from))
  put()
  return { script, style }
}

function paceOf(speed: number): string {
  if (speed <= 0.8) return 'slow and measured'
  if (speed < 1) return 'a little slower than usual'
  if (speed >= 1.5) return 'very fast'
  if (speed >= 1.25) return 'fast'
  return speed > 1 ? 'a little faster than usual' : ''
}

/** The question, as Google wants it. */
export function questionFor(script: Said[], voice: string, lang: string, speed: number, seed: number): string {
  const [name, , own] = VOICES.find(([one]) => `studio-${one}` === voice) ?? VOICES[0]!
  const parts = script.map(({ text, style }) => ({ text, speechMetadata: { style: [style ?? own, lang === 'en-GB' ? 'with a British accent' : '', paceOf(speed)].filter(Boolean).join(', ') } }))
  return JSON.stringify({
    contents: [{ role: 'user', parts }],
    generationConfig: { responseModalities: ['AUDIO'], seed, speechConfig: { languageCode: LANGUAGES[lang] ?? 'en-US', voiceConfig: { voice: name } } }
  })
}

/** The same without what is only nice to have, for a model that refuses it. */
export function simpler(question: string): string {
  const asked = JSON.parse(question) as { generationConfig: { seed?: number; speechConfig: { languageCode?: string } } }
  delete asked.generationConfig.seed
  delete asked.generationConfig.speechConfig.languageCode
  return JSON.stringify(asked)
}

/** The sound, or how long to wait, or that this model gives nothing more today. */
export type Answer = { sound: SoundData } | { wait: number } | { spent: true }

interface Reply {
  candidates?: { finishReason?: string; content?: { parts?: { inlineData?: { mimeType?: string; data?: string } }[] } }[]
  error?: { message?: string; details?: { reason?: string; retryDelay?: string; violations?: { quotaId?: string; quotaValue?: string }[] }[] }
}

export function answerOf(status: number, text: string): Answer {
  let reply: Reply = {}
  try {
    reply = JSON.parse(text) as Reply
  } catch {
    // The status says enough.
  }
  const { message = '', details = [] } = reply.error ?? {}
  if (status === 429) {
    const limits = details.flatMap((one) => one.violations ?? [])
    if (limits.some((one) => /PerDay/i.test(one.quotaId ?? '') || one.quotaValue === '0') || /limit: 0\b/.test(message)) return { spent: true }
    const seconds = parseFloat(details.find((one) => one.retryDelay)?.retryDelay ?? '')
    return { wait: Math.min(90, Math.max(2, Number.isFinite(seconds) ? seconds + 1 : 20)) }
  }
  if (status === 404) return { spent: true }
  if (status >= 500) return { wait: 5 }
  if (details.some((one) => /API_KEY|SERVICE_BLOCKED/.test(one.reason ?? '')) || status === 401 || status === 403 || /api key/i.test(message)) {
    throw new Error('Google does not accept your key. Go to Voices and connect again with a new one.')
  }
  if (status !== 200) throw new Error(`Google could not read this${message ? `: ${message.slice(0, 160)}` : ` (${status}).`}`)
  const [first] = reply.candidates ?? []
  const pieces = (first?.content?.parts ?? []).filter((one) => one.inlineData?.data)
  if (!pieces.length) {
    throw new Error(/SAFETY|PROHIBITED|BLOCKLIST|SPII|RECITATION/.test(first?.finishReason ?? '') ? 'Google does not want to read this line. A voice on the phone will.' : 'Google sent no sound. Press the line to try again.')
  }
  const sounds = pieces.map(({ inlineData }) => soundOf(Uint8Array.from(atob(inlineData!.data!), (letter) => letter.charCodeAt(0)), inlineData!.mimeType ?? ''))
  const samples = new Float32Array(sounds.reduce((sum, one) => sum + one.samples.length, 0))
  let at = 0
  for (const one of sounds) {
    samples.set(one.samples, at)
    at += one.samples.length
  }
  return { sound: { samples, rate: sounds[0]!.rate } }
}

/** A WAV file, or its numbers alone: both of 16 bits and one channel. */
function soundOf(bytes: Uint8Array, kind: string): SoundData {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let rate = Number(/rate=(\d+)/.exec(kind)?.[1] ?? 24000)
  let from = 0
  let to = bytes.length
  if (bytes.length > 44 && view.getUint32(0) === 0x52494646) {
    for (let at = 12; at + 8 <= bytes.length; ) {
      const name = view.getUint32(at)
      const size = view.getUint32(at + 4, true)
      if (name === 0x666d7420) rate = view.getUint32(at + 12, true)
      if (name === 0x64617461) {
        from = at + 8
        // A sound that is still being made says that it is endless.
        to = Math.min(bytes.length, from + size)
        break
      }
      at += 8 + size + (size % 2)
    }
  }
  const samples = new Float32Array((to - from) >> 1)
  for (let i = 0; i < samples.length; i++) samples[i] = view.getInt16(from + i * 2, true) / 0x8000
  return { samples, rate }
}
