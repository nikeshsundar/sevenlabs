import { describe, expect, it } from 'vitest'
import { placesOf } from '../src/shared/lines'
import { answerOf, questionFor, simpler, STUDIO, STUDIO_LANGUAGES, toTakes } from '../src/shared/studio'
import { complaintAbout } from '../src/shared/tags'
import { toWav } from '../src/shared/wav'

const script = (text: string) => toTakes(text).flatMap((line) => line.script)

describe('a script for the studio', () => {
  it('turns directions into style and sounds', () => {
    expect(script('[excited] You came! [laughs] [whispers] Come in. [normal] Sit down. [gasps] Oh! [long pause] Well.')).toEqual([
      { text: 'You came! <laugh>', style: 'excited' },
      { text: 'Come in.', style: 'whispers' },
      { text: 'Sit down. <gasp> Oh! <long pause> Well.' }
    ])
  })

  it('passes on any other words, and joins two in a row', () => {
    expect(script('[like a football commentator] [out of breath] He shoots! See [12] and [sic].')).toEqual([
      { text: 'He shoots! See [12] and [sic].', style: 'like a football commentator, out of breath' }
    ])
  })

  it('leaves nothing in that means something to Google', () => {
    expect(script('If a < b | c > d, say <laugh> aloud.')[0]!.text).not.toMatch(/[<>|]/)
  })

  it('says short paragraphs together, and forgets the mood between them', () => {
    const lines = toTakes('[sad] He is gone.\n\nThe sun came up.')
    expect(lines).toHaveLength(1)
    expect(lines[0]!.script).toEqual([{ text: 'He is gone. <long pause>', style: 'sad' }, { text: 'The sun came up.' }])
  })

  it('cuts a long text, loses no word and keeps the mood within a paragraph', () => {
    const text = `[angry] ${'Nobody told me that the boat had left the harbour. '.repeat(40)}\n\n${'And the sea was calm. '.repeat(60)}`
    const lines = toTakes(text)
    expect(lines.length).toBeGreaterThan(4)
    expect(lines.every((line) => line.text.length <= 620)).toBe(true)
    expect(lines.map((line) => line.text).join('').replace(/\s/g, '')).toBe(text.replace(/\s/g, ''))
    expect(lines[1]!.script[0]!.style).toBe('angry')
    expect(lines.at(-1)!.script.at(-1)!.style).toBeUndefined()
    const places = placesOf(text, lines)
    expect(places).toEqual([...places].sort((a, b) => a - b))
    expect(new Set(places).size).toBe(lines.length)
  })

  it('asks for the voice, the language and the pace', () => {
    const question = JSON.parse(questionFor([{ text: 'नमस्ते' }, { text: 'अरे', style: 'angry' }], STUDIO[1]!.id, 'hi', 1.25, 7))
    expect(question.generationConfig.speechConfig).toEqual({ languageCode: 'hi-IN', voiceConfig: { voice: 'Kore' } })
    expect(question.contents[0].parts[0].speechMetadata.style).toMatch(/commanding.*, fast$/)
    expect(question.contents[0].parts[1]).toEqual({ text: 'अरे', speechMetadata: { style: 'angry, fast' } })
    expect(STUDIO_LANGUAGES).toContain('ta')
    const british = JSON.parse(questionFor([{ text: 'Hello', style: 'angry' }], STUDIO[1]!.id, 'en-GB', 1, 7))
    expect(british.generationConfig.speechConfig.languageCode).toBe('en-GB')
    expect(british.contents[0].parts[0].speechMetadata.style).toBe('angry, with a British accent')
    const less = JSON.parse(simpler(JSON.stringify(question)))
    expect(less.contents).toEqual(question.contents)
    expect(less.generationConfig).toEqual({ responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { voice: 'Kore' } } })
  })

  it('complains only about what a studio voice cannot do', () => {
    expect(complaintAbout('[as if telling a secret] Yes. [gasps]', 'studio')).toBe('')
    expect(complaintAbout('[yawns] Yes.', 'studio')).toContain('yawns')
    expect(complaintAbout('[as if telling a secret] Yes.')).not.toBe('')
  })
})

describe('what Google answers', () => {
  const samples = Float32Array.from({ length: 100 }, (_, i) => Math.sin(i / 5) / 2)
  const wav = toWav(samples, 24000)
  const base64 = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes))
  const reply = (mimeType: string, data: string): string => JSON.stringify({ candidates: [{ finishReason: 'STOP', content: { parts: [{ inlineData: { mimeType, data } }] } }] })
  const refusal = (details: object[], message = 'No'): string => JSON.stringify({ error: { message, details } })

  it('is a sound, as a file or as numbers', () => {
    for (const text of [reply('audio/wav', base64(wav)), reply('audio/L16;codec=pcm;rate=24000', base64(wav.subarray(44)))]) {
      const answer = answerOf(200, text)
      if (!('sound' in answer)) throw new Error('no sound')
      expect(answer.sound.rate).toBe(24000)
      expect(answer.sound.samples).toHaveLength(100)
      expect(answer.sound.samples[20]).toBeCloseTo(samples[20]!, 3)
    }
  })

  it('is to wait, or that it is over for today', () => {
    expect(answerOf(429, refusal([{ violations: [{ quotaId: 'GenerateRequestsPerMinutePerProject-FreeTier' }] }, { retryDelay: '23.4s' }]))).toEqual({ wait: 24.4 })
    expect(answerOf(429, 'nonsense')).toEqual({ wait: 20 })
    expect(answerOf(503, '')).toEqual({ wait: 5 })
    expect(answerOf(429, refusal([{ violations: [{ quotaId: 'GenerateRequestsPerDayPerProject-FreeTier' }] }, { retryDelay: '3s' }]))).toEqual({ spent: true })
  })

  it('is told in plain words when it is a no', () => {
    expect(() => answerOf(400, refusal([{ reason: 'API_KEY_INVALID' }], 'API key not valid.'))).toThrow('does not accept your key')
    expect(() => answerOf(200, JSON.stringify({ candidates: [{ finishReason: 'SAFETY' }] }))).toThrow('does not want to read')
    expect(() => answerOf(200, '{}')).toThrow('no sound')
    expect(() => answerOf(400, refusal([], 'Bad language'))).toThrow('Bad language')
  })
})
