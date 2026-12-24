/** Turns what a book is made of into chapters that can be read aloud. */
export interface Chapter {
  title: string
  text: string
}

/** About a quarter of an hour. All of a chapter is made and kept at once, and a phone has little memory. */
const MOST = 12_000

/** Cuts a long chapter between two paragraphs, or failing that between two sentences. */
export function toPortions({ title, text }: Chapter, most = MOST): Chapter[] {
  const portions: string[] = []
  let rest = text.trim()
  while (rest.length > most * 1.25) {
    const head = rest.slice(0, most)
    const paragraph = head.lastIndexOf('\n\n')
    const sentence = Math.max(...['. ', '? ', '! ', '। ', '.\n'].map((mark) => head.lastIndexOf(mark))) + 1
    const space = head.lastIndexOf(' ')
    const at = [paragraph, sentence, space].find((place) => place > most / 2) ?? most
    portions.push(rest.slice(0, at).trim())
    rest = rest.slice(at).trim()
  }
  if (rest) portions.push(rest)
  return portions.map((portion, i) => ({ title: portions.length > 1 ? `${title} (${i + 1} of ${portions.length})` : title, text: portion }))
}

const HEADING = /^(?:(?:chapter|part|book|act|kapitel|chapitre|cap[ií]tulo|capitolo|अध्याय|भाग)\s+[\p{L}\p{N}.:–— -]{1,60}|prologue|epilogue|introduction|preface)$/iu

/** The chapters of a text without any marks, where a line like "Chapter 4" begins one. */
export function chaptersOf(name: string, text: string): Chapter[] {
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  const starts = lines.flatMap((line, i) => (HEADING.test(line.trim()) && !lines[i - 1]?.trim() ? [i] : []))
  if (starts.length < 2) return toPortions({ title: name, text })
  if (lines.slice(0, starts[0]).some((line) => line.trim())) starts.unshift(0)
  return starts
    .map((start, i) => ({ title: HEADING.test(lines[start]!.trim()) ? lines[start]!.trim() : name, text: lines.slice(start, starts[i + 1]).join('\n').trim() }))
    // A table of contents names every chapter, with nothing below.
    .filter((chapter) => chapter.text.length > chapter.title.length + 40)
    .flatMap((chapter) => toPortions(chapter))
}

/** A printed line of a page. Measured from the top, in any unit. */
export interface Printed {
  text: string
  top: number
  height: number
  right: number
}

const plain = (text: string): string => text.replace(/\p{N}+/gu, '#').replace(/\s+/g, ' ').trim().toLowerCase()

const isNumber = (line: Printed): boolean => /^(?:page )?[-–—\s]*(?:#|[ivxlc]+)[-–—\s]*(?:(?:of|\/) #)?$/.test(plain(line.text))

/** The name of the book on top of every page, and the page numbers. Nobody wants to hear those. */
function withoutMargins(pages: Printed[][]): Printed[][] {
  const seen = new Map<string, number>()
  const edges = (page: Printed[]): Printed[] => [...new Set([...page.slice(0, 2), ...page.slice(-2)])]
  for (const page of pages) for (const text of new Set(edges(page).map((line) => plain(line.text)))) seen.set(text, (seen.get(text) ?? 0) + 1)
  const enough = Math.max(3, pages.length * 0.3)
  return pages.map((page) => {
    const edge = new Set(edges(page))
    const rest = page.filter((line) => !edge.has(line) || (seen.get(plain(line.text)) ?? 0) < enough || isNumber(line))
    // Only the outermost: a year can stand alone on the second line.
    if (rest[0] && isNumber(rest[0])) rest.shift()
    if (rest.length && isNumber(rest.at(-1)!)) rest.pop()
    return rest
  })
}

/** Puts printed lines together again as paragraphs. */
export function toText(pages: Printed[][]): string {
  let text = ''
  let last: Printed | undefined
  const lines = withoutMargins(pages)
  const widths = lines.flat().map((line) => line.right).sort((a, b) => a - b)
  const full = widths[Math.floor(widths.length * 0.8)] ?? 0
  for (const page of lines) {
    page.forEach((line, i) => {
      const said = line.text.replace(/\s+/g, ' ').trim()
      if (!said) return
      if (last) {
        const ended = /[.!?…।:"”’)]$/u.test(last.text.trim())
        const gap = i ? line.top - last.top : 0
        const apart = gap > 1.7 * Math.max(line.height, last.height) || gap < 0
        const other = Math.abs(line.height - last.height) > 0.2 * last.height
        if (/\p{L}[-\u00ad]$/u.test(text) && /^\p{Ll}/u.test(said)) text = text.slice(0, -1)
        else text += (i && (apart || other)) || (ended && last.right < full * 0.88) ? '\n\n' : ' '
      }
      text += said
      last = line
    })
  }
  return text.replaceAll('\u00ad', '').trim()
}
