import { describe, expect, it } from 'vitest'
import { chooseSample, complaint, measure } from '../src/shared/sample'
import { toCaptions, toSentences, toSrt, toVtt, toWords, type Word } from '../src/shared/words'

/** Words spoken at an even pace, each taking up `pace` seconds. */
function spoken(text: string, start = 0, pace = 0.4): Word[] {
  return text.split(' ').map((word, i) => ({ text: word, from: start + i * pace, to: start + i * pace + pace * 0.8 }))
}

const RATE = 16000
function sound(seconds: number, voice: number, noise: number): Float32Array {
  const samples = new Float32Array(seconds * RATE)
  for (let i = 0; i < samples.length; i++) {
    const talking = Math.floor(i / RATE / 0.5) % 2 === 0
    samples[i] = (talking ? voice * Math.sin(i / 12) : 0) + noise * Math.sin(i * i)
  }
  return samples
}

describe('words from pieces', () => {
  it('joins pieces and keeps their times', () => {
    const words = toWords({ tokens: [' The', ' har', 'bour', '.'], timestamps: [0, 0.4, 0.6, 0.9], durations: [0.2, 0.2, 0.3, 0.1] }, 10)
    expect(words.map((word) => word.text)).toEqual(['The', 'harbour.'])
    expect(words[1]!.from).toBeCloseTo(10.4)
    expect(words[1]!.to).toBeCloseTo(11)
  })

  it('understands a space that is a piece of its own', () => {
    const words = toWords({ tokens: ['n', 'o', ' ', 'o', 'n', 'e'], timestamps: [0, 0.1, 0.2, 0.3, 0.4, 0.5] })
    expect(words.map((word) => word.text)).toEqual(['no', 'one'])
    expect(words[1]!.from).toBeCloseTo(0.3)
  })

  it('knows which sentence was cut off', () => {
    expect(toSentences(spoken('It rained. Then it')).map((one) => one.whole)).toEqual([true, false])
  })
})

describe('words without punctuation', () => {
  it('are cut at the pauses', () => {
    const words = [...spoken('வணக்கம் இன்று வானிலை'), ...spoken('மிகவும் நன்றாக இருக்கிறது', 2)]
    expect(toSentences(words).map((one) => [one.words.length, one.whole])).toEqual([[3, true], [3, true]])
  })
})

describe('choosing a voice sample', () => {
  const long = 'They walked down to the old harbour before the sun came up again today.'

  it('never ends in the middle of a sentence', () => {
    const words = spoken(`${long} And then all of a sudden the biggest wave that anybody had ever`)
    expect(chooseSample(words, 60)!.said).toBe(long)
  })

  it('leaves out a sentence with an "uh" when it can', () => {
    const words = spoken(`They walked down to the uh old harbour before the um sun came up. ${long}`)
    expect(chooseSample(words, 60)!.said).toBe(long)
  })

  it('leaves out a sentence that the recording began in the middle of', () => {
    const words = spoken(`down to the old harbour before the sun came up again that very day. ${long}`)
    expect(chooseSample(words, 60)!.said).toBe(long)
  })

  it('takes one with an "uh" rather than nothing', () => {
    expect(chooseSample(spoken('They walked down to the uh old harbour before the sun came up.'), 60)).not.toBeNull()
  })

  it('joins short sentences until there is enough', () => {
    const sample = chooseSample(spoken('It was late. We went home. The road was long and dark. Nobody said a word.'), 60)!
    expect(sample.to - sample.from).toBeGreaterThan(3)
    expect(sample.said).toMatch(/\.$/)
  })

  it('does not let its margins reach into the next word', () => {
    const words = spoken(`Yes. ${long} No.`)
    const sample = chooseSample(words, 60)!
    const inside = words.filter((word) => word.from >= sample.from && word.to <= sample.to)
    expect(sample.said).toBe(inside.map((word) => word.text).join(' '))
    for (const word of words) expect(inside.includes(word) || word.to <= sample.from || word.from >= sample.to).toBe(true)
  })

  it('stays inside the recording', () => {
    const words = spoken(long)
    const end = words.at(-1)!.to
    expect(chooseSample(words, end)).toMatchObject({ from: 0, to: end })
  })

  it('says no when nothing fits', () => {
    expect(chooseSample(spoken('Hello there.'), 60)).toBeNull()
    expect(chooseSample([], 60)).toBeNull()
  })
})

describe('judging a recording', () => {
  const sample = { from: 0, to: 6, said: 'Fine.' }

  it('is happy with a clear voice in a quiet room', () => {
    expect(complaint(measure(sound(6, 0.5, 0.001), RATE), sample, 6)).toBeNull()
  })

  it('names what is wrong', () => {
    expect(complaint(measure(sound(6, 0.001, 0), RATE), null, 6)).toMatch(/almost nothing/)
    expect(complaint(measure(sound(6, 0.4, 0.2), RATE), sample, 6)).toMatch(/noisy/)
    expect(complaint(measure(sound(6, 3, 0.001).map((x) => Math.max(-1, Math.min(1, x))), RATE), sample, 6)).toMatch(/too loud/)
    expect(complaint(measure(sound(2, 0.5, 0.001), RATE), null, 2)).toMatch(/very short/)
  })
})

describe('subtitles', () => {
  it('starts a new one at a sentence and at a long pause', () => {
    const words = [...spoken('It rained all day. We stayed in'), ...spoken('and read.', 9)]
    expect(toCaptions(words).map((one) => one.text)).toEqual(['It rained all day.', 'We stayed in', 'and read.'])
  })

  it('keeps every word, in short pieces that do not overlap', () => {
    const text = Array.from({ length: 200 }, (_, i) => `word${i}`).join(' ')
    const captions = toCaptions(spoken(text, 0, 0.3))
    expect(captions.map((one) => one.text).join(' ')).toBe(text)
    expect(Math.max(...captions.map((one) => one.text.length))).toBeLessThanOrEqual(80)
    captions.slice(1).forEach((one, i) => expect(one.from).toBeGreaterThanOrEqual(captions[i]!.to))
  })

  it('writes times the way players want them', () => {
    const captions = [{ text: 'Late.', from: 3723.0045, to: 3724.9996 }]
    expect(toSrt(captions)).toBe('1\n01:02:03,005 --> 01:02:05,000\nLate.\n')
    expect(toVtt(captions)).toBe('WEBVTT\n\n01:02:03.005 --> 01:02:05.000\nLate.\n')
  })
})
