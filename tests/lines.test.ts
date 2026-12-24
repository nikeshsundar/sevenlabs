import { describe, expect, it } from 'vitest'
import { placesOf, sentences, toLines } from '../src/shared/lines'

const each = { least: 1, most: 260 }

describe('finding sentences', () => {
  it('ends at a full stop, a question and a shout', () => {
    expect(sentences('It rained. Did it stop? No! It went on.')).toEqual(['It rained.', 'Did it stop?', 'No!', 'It went on.'])
  })

  it('is not fooled by titles, initials, numbers and addresses', () => {
    expect(sentences('Dr. Rao met J. Smith. He paid 3.14 at example.com.')).toEqual([
      'Dr. Rao met J. Smith.',
      'He paid 3.14 at example.com.'
    ])
  })

  it('lets a short word end a sentence when a new one clearly starts', () => {
    expect(sentences('We met at 5 p.m. She was late.')).toEqual(['We met at 5 p.m.', 'She was late.'])
    expect(sentences('We met at 5 p.m. by the gate.')).toEqual(['We met at 5 p.m. by the gate.'])
  })

  it('keeps closing quotes and dots together', () => {
    expect(sentences('"Go on..." he said. "Now!" Then he left.')).toEqual(['"Go on..."', 'he said.', '"Now!"', 'Then he left.'])
  })

  it('knows how Hindi, Tamil and Chinese end a sentence', () => {
    expect(sentences('यह एक वाक्य है। यह दूसरा है।')).toHaveLength(2)
    expect(sentences('இது ஒரு வாக்கியம். இது இரண்டாவது.')).toHaveLength(2)
    expect(sentences('你好。今天天气很好！')).toEqual(['你好。', '今天天气很好！'])
  })
})

describe('cutting a text into lines', () => {
  it('pauses longer after a paragraph and not at all at the end', () => {
    const lines = toLines('One is here. Two is here.\n\nThree is here.', each)
    expect(lines.map((line) => line.text)).toEqual(['One is here.', 'Two is here.', 'Three is here.'])
    expect(lines[1]!.pause).toBeGreaterThan(lines[0]!.pause)
    expect(lines[2]!.pause).toBe(0)
  })

  it('joins short sentences so none sounds alone', () => {
    const lines = toLines('Yes. No. Perhaps. We shall have to wait and see what the morning brings us. Fine.')
    expect(lines).toHaveLength(1)
  })

  it('treats a wrapped line as one paragraph, and a list as many', () => {
    expect(toLines('The quick brown\nfox jumped.', each).map((line) => line.text)).toEqual(['The quick brown fox jumped.'])
    expect(toLines('- milk\n- bread\n- eggs', each)).toHaveLength(3)
  })

  it('leaves out what cannot be said', () => {
    expect(toLines('Before.\n\n* * *\n\nAfter.', each).map((line) => line.text)).toEqual(['Before.', 'After.'])
    expect(toLines('  \n\n --- ')).toEqual([])
  })

  it('never makes a line too long, and never loses or repeats a word', () => {
    const words = Array.from({ length: 900 }, (_, i) => `word${i}${i % 13 === 0 ? ',' : ''}${i % 97 === 0 ? '.' : ''}`)
    const lines = toLines(words.join(' '))
    expect(Math.max(...lines.map((line) => line.text.length))).toBeLessThanOrEqual(260)
    expect(lines.map((line) => line.text).join(' ')).toBe(words.join(' '))
  })

  it('does not cut inside a number like 1,000,000', () => {
    const text = `${'a'.repeat(30)} costs 1,000,000 rupees today`
    expect(toLines(text, { least: 1, most: 42 }).map((line) => line.text).join(' ')).toBe(text)
    expect(toLines(text, { least: 1, most: 42 }).some((line) => /1,$/.test(line.text))).toBe(false)
  })

  it('does not cut inside a time or a span of years', () => {
    const cut = (text: string): string[] => toLines(text, { least: 1, most: 42 }).map((line) => line.text)
    expect(cut('the slow night express to the coast at 6:45 was late').some((line) => /6:$/.test(line))).toBe(false)
    expect(cut('the people who lived there from 1939–1945 all left').some((line) => /1939–$/.test(line))).toBe(false)
  })
})

describe('finding the lines again in the text', () => {
  const starts = (text: string): string[] => placesOf(text, toLines(text, each)).map((at) => text.slice(at, at + 4))

  it('knows where each one starts, whatever the spaces', () => {
    expect(starts('  One is\nhere.  Two is here.\n\n* * *\n\n- Three is here.')).toEqual(['One ', 'Two ', '- Th'])
    expect(starts('你好吗。今天天气很好！我们走。')).toEqual(['你好吗。', '今天天气', '我们走。'])
  })

  it('tells the same sentence apart when it is there twice', () => {
    const text = 'Again. Again. Again.'
    expect(placesOf(text, toLines(text, each))).toEqual([0, 7, 14])
  })
})
