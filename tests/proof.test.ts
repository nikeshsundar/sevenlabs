import { describe, expect, it } from 'vitest'
import { isFine, mistakes } from '../src/shared/proof'

const right = (wanted: string, heard: string, lang = 'en'): boolean => isFine(mistakes(wanted, heard, lang), lang)

describe('listening to its own lines', () => {
  it('accepts what is only written differently', () => {
    expect(right('The lamps are lit, and there is a story to tell.', 'the lamps are lit and there is a story to tell')).toBe(true)
    expect(right('The lamps are lit, and there is a story to tell.', "The lamps are lit and there's a story to tell.")).toBe(true)
    expect(right('It characterises the sixth-century crypt beneath the cathedral.', 'It characterizes the sixth century crypt beneath the cathedral.')).toBe(true)
    expect(right('The train leaves at 6:45, and the ticket costs 320 rupees.', 'The train leaves at six forty five and the ticket costs three hundred and twenty rupees.')).toBe(true)
    expect(right('வணக்கம், இன்று வானிலை நன்றாக இருக்கிறது.', 'வணக்கம் இன்று வானிலை நன்றாக இருக்கிறது')).toBe(true)
  })

  it('notices what really went wrong, all heard on 2026-12-23', () => {
    expect(right('The lamps are lit, and there is a story to tell.', 'the lamps are lit and and there is a story to tell.')).toBe(false)
    expect(right('She folded the letter twice and put it back in the drawer.', 'She folded the the letter twice and put it back in the drawer.')).toBe(false)
    expect(right('Is there anything else you would like me to read to you tonight?', 'Is there is there anything else you would like me to read to you tonight?')).toBe(false)
    expect(right('Is there anything else you would like me to read to you tonight?', 'Is there anything else you would like uh me to read to you tonight?')).toBe(false)
    expect(right('Have you ever wondered why the sea looks darker just before it rains?', 'Have you ever wan wondered why the sea looks darker just before it per forward right?')).toBe(false)
  })

  it('forgives the listener more outside English, but no stutter', () => {
    const text = 'नमस्ते, आज मौसम बहुत अच्छा है और हम घूमने जा रहे हैं।'
    expect(right(text, 'नमस्ते आज मौसम बहुत अच्छा है और हम घूलने जा रहे है', 'hi')).toBe(true)
    expect(right(text, 'नमस्ते आज आज मौसम बहुत अच्छा है और हम घूमने जा रहे हैं', 'hi')).toBe(false)
    expect(right(text, 'नमस्ते आज मौसम', 'hi')).toBe(false)
  })

  it('notices one small word too many or too few in a long line', () => {
    const text = 'My grandfather kept bees behind the house, and he talked to them every single morning. He said they could tell when something was wrong before any of us did.'
    expect(right(text, text)).toBe(true)
    expect(right(text, `It ${text}`)).toBe(false)
    expect(right(text, text.replace('He said', 'Ken he said'))).toBe(false)
    expect(right(text, text.replace('to them ', ''))).toBe(false)
    expect(right(text, text.replace('us did', 'us did so'))).toBe(false)
    expect(right(text, text.replace('something', 'some thing'))).toBe(true)
  })

  it('does not take what is read out for a word too many', () => {
    expect(right('Tom & Jerry pay 5% more for a long evening of music at the old theatre.', 'Tom and Jerry pay five percent more for a long evening of music at the old theater.')).toBe(true)
    expect(right('About 100 people came to the harbour to see the boats leave.', 'About a hundred people came to the harbour to see the boats leave.')).toBe(true)
  })

  it('does not mind a word that belongs there twice', () => {
    expect(right('He knew that that was all.', 'He knew that that was all.')).toBe(true)
  })

  it('has no opinion about a line without letters', () => {
    expect(mistakes('…', 'uh', 'en')).toBe(0)
  })

  it('notices silence, also where only a number should be', () => {
    expect(right('1984.', '')).toBe(false)
    expect(right('Yes.', '')).toBe(false)
    expect(right('1984.', 'nineteen eighty-four')).toBe(true)
  })
})
