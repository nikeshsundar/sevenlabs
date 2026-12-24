import { describe, expect, it } from 'vitest'
import { keystrokes } from '../src/main/keys'
import { earFor } from '../src/shared/ear'
import { languageFor, languagesOf, nameOf } from '../src/shared/languages'
import { resample } from '../src/shared/resample'
import { DEFAULTS, merge, settingsFrom } from '../src/shared/settings'
import { trim } from '../src/shared/trim'
import { fromWav, toWav } from '../src/shared/wav'

const tone = (hertz: number, rate: number, seconds = 0.5): Float32Array =>
  Float32Array.from({ length: rate * seconds }, (_, i) => Math.sin((2 * Math.PI * hertz * i) / rate))
const loudness = (samples: Float32Array): number => Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length)

describe('changing the sample rate', () => {
  it('keeps a voice as it was', () => {
    for (const from of [22050, 24000, 44100, 48000]) {
      const made = resample(tone(440, from), from, 16000)
      const wanted = tone(440, 16000)
      expect(made.length).toBe(wanted.length)
      const worst = made.slice(200, -200).reduce((most, x, i) => Math.max(most, Math.abs(x - wanted[i + 200]!)), 0)
      expect(worst).toBeLessThan(0.01)
    }
  })

  it('removes what the new rate cannot hold instead of folding it down', () => {
    expect(loudness(resample(tone(12000, 48000), 48000, 16000))).toBeLessThan(0.01)
  })
})

describe('silence at the ends', () => {
  it('goes, and the voice stays whole', () => {
    const [silence, voice] = [new Float32Array(12000).map((_, i) => 0.0003 * Math.sin(i)), tone(200, 24000, 1).map((x) => x * 0.5)]
    const line = Float32Array.from([...silence, ...voice, ...silence])
    const cut = trim(line, 24000)
    expect(cut.length / 24000).toBeGreaterThan(1.1)
    expect(cut.length / 24000).toBeLessThan(1.2)
    expect(loudness(cut) ** 2 * cut.length).toBeCloseTo(loudness(voice) ** 2 * voice.length, -1)
    expect(cut[0]).toBeCloseTo(0)
  })

  it('leaves silence alone when there is nothing else', () => {
    expect(trim(new Float32Array(500), 24000).length).toBe(500)
  })
})

describe('WAV files', () => {
  it('come back as they were written', () => {
    const samples = tone(300, 24000, 0.1)
    const read = fromWav(toWav(samples, 24000))
    expect(read.rate).toBe(24000)
    expect(read.samples.length).toBe(samples.length)
    read.samples.forEach((x, i) => expect(Math.abs(x - samples[i]!)).toBeLessThan(0.0001))
  })

  it('do not wrap around when too loud', () => {
    const { samples } = fromWav(toWav(new Float32Array([2, -2]), 8000))
    expect(samples[0]).toBeGreaterThan(0.99)
    expect(samples[1]).toBe(-1)
  })
})

describe('typing', () => {
  it('presses and releases every letter, also outside the first alphabet', () => {
    const bytes = keystrokes('aத😀')
    expect(bytes.length).toBe(4 * 2 * 40)
    const units = Array.from({ length: 8 }, (_, i) => [bytes.readUInt16LE(i * 40 + 10), bytes.readUInt32LE(i * 40 + 12)])
    expect(units.map(([letter]) => letter)).toEqual([0x61, 0x61, 0xba4, 0xba4, 0xd83d, 0xd83d, 0xde00, 0xde00])
    expect(units.map(([, flags]) => flags)).toEqual([4, 6, 4, 6, 4, 6, 4, 6])
  })
})

describe('who listens', () => {
  it('is chosen by language', () => {
    expect(['en', 'ta', 'hi', 'mr', 'ja'].map(earFor)).toEqual(['europe', 'tamil', 'devanagari', 'devanagari', 'any'])
    expect(settingsFrom('{"ear": "elephant"}').ear).toBe('europe')
    expect(settingsFrom('{"ear": "tamil"}').ear).toBe('tamil')
  })
})

describe('settings', () => {
  it('survive a missing or broken file', () => {
    expect(settingsFrom('')).toEqual(DEFAULTS)
    expect(settingsFrom('null')).toEqual(DEFAULTS)
    expect(settingsFrom('{"speed": "fast", "lang": "ta", "hack": 1}')).toEqual({ ...DEFAULTS, lang: 'ta' })
  })

  it('keep the speed within reason', () => {
    expect(merge(DEFAULTS, { speed: 90 }).speed).toBe(2)
    expect(merge(DEFAULTS, { speed: NaN }).speed).toBe(1)
    expect(merge(DEFAULTS, { quality: 'worst' }).quality).toBe('best')
    expect(merge(DEFAULTS, { quality: 'quick' }).quality).toBe('quick')
  })
})

describe('languages', () => {
  it('follow the letters of the text', () => {
    expect(languageFor('வணக்கம், எப்படி இருக்கிறீர்கள்?', 'en')).toBe('ta')
    expect(languageFor('नमस्ते दुनिया', 'en')).toBe('hi')
    expect(languageFor('नमस्कार जग', 'mr')).toBe('mr')
    expect(languageFor('今日はいい天気ですね', 'en')).toBe('ja')
    expect(languageFor('Good morning', 'ta')).toBe('en')
    expect(languageFor('Guten Morgen', 'de')).toBe('de')
    expect(languageFor('My name is தமிழ் and I live here', 'en')).toBe('en')
    expect(languageFor('', 'ta')).toBe('ta')
  })

  it('have names, the common ones first', () => {
    const { first, rest } = languagesOf('own')
    expect(nameOf('ta')).toBe('Tamil')
    expect(first.slice(0, 3)).toEqual(['en', 'hi', 'ta'])
    expect(first.length + rest.length).toBeGreaterThan(600)
    expect(languagesOf('house').first).not.toContain('ta')
  })
})
