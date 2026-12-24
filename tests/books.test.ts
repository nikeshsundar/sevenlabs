import { describe, expect, it } from 'vitest'
import { chaptersOf, toPortions, toText, type Printed } from '../src/shared/books'

const sentence = 'The road went on over the hill and down to the sea. '

describe('cutting long chapters', () => {
  it('leaves a short one alone', () => {
    expect(toPortions({ title: 'One', text: ' Hello there. ' })).toEqual([{ title: 'One', text: 'Hello there.' }])
  })

  it('cuts between paragraphs and loses nothing', () => {
    const text = Array.from({ length: 60 }, (_, i) => `${i} ${sentence.repeat(10).trim()}`).join('\n\n')
    const portions = toPortions({ title: 'One', text })
    expect(portions.length).toBeGreaterThan(1)
    expect(portions[0]!.title).toBe(`One (1 of ${portions.length})`)
    expect(portions.map((one) => one.text).join('\n\n')).toBe(text)
  })

  it('cuts between sentences when there are no paragraphs, and anywhere when there is nothing else', () => {
    for (const portion of toPortions({ title: '', text: sentence.repeat(600) })) expect(portion.text).toMatch(/^The road.*sea\.$/s)
    expect(toPortions({ title: '', text: 'x'.repeat(40_000) }).map((one) => one.text).join('')).toHaveLength(40_000)
  })
})

describe('chapters of a plain text', () => {
  it('begin with a heading', () => {
    const text = `A foreword of a few words, which is long enough to be kept.\n\nChapter 1\n\n${sentence}\n\nChapter 2: The sea\n\n${sentence}`
    expect(chaptersOf('Book', text).map((one) => one.title)).toEqual(['Book', 'Chapter 1', 'Chapter 2: The sea'])
  })

  it('are not found in a table of contents, or in the middle of a paragraph', () => {
    const text = `Chapter 1\n\nChapter 2\n\nChapter 1\n\n${sentence}and then\nChapter 9 was read\n\nChapter 2\n\n${sentence}`
    expect(chaptersOf('Book', text).map((one) => one.title)).toEqual(['Chapter 1', 'Chapter 2'])
  })
})

describe('the lines of a PDF', () => {
  const line = (text: string, top: number, right = 100, height = 10): Printed => ({ text, top, right, height })

  it('become paragraphs again', () => {
    const page = [line('It was a dark and stor-', 0), line('my night. The rain fell', 12), line('in torrents.', 24, 50), line('Nobody was out', 36), line('of doors.', 48, 40)]
    expect(toText([page])).toBe('It was a dark and stormy night. The rain fell in torrents.\n\nNobody was out of doors.')
  })

  it('go on over the end of a page, without its number and the name of the book', () => {
    const pages = ['one goes', 'on to two and', 'then to three and', 'ends here.'].map((text, i) => [line('My Book', 0), line(text, 30), line(`more of ${text.slice(0, 3)}`, 42), line(String(i + 1), 300)])
    expect(toText(pages)).toBe('one goes more of one on to two and more of on then to three and more of the ends here. more of end')
  })

  it('keep a year that stands alone in the text', () => {
    expect(toText([[line('He was born in', 0), line('1939', 12, 20), line('in a small', 24), line('town', 36), line('by the sea.', 48)]])).toContain('1939')
  })

  it('keep headings apart', () => {
    expect(toText([[line('The Sea', 0, 60, 20), line('It was blue and', 30), line('very wide', 42)]])).toBe('The Sea\n\nIt was blue and very wide')
  })
})
