/** Opens books, documents and web pages. Everything is read on the phone. */
import type { Printed } from '../../shared/books'
import { chaptersOf, toPortions, toText, type Chapter } from '../../shared/books'

export interface Opened {
  title: string
  lang?: string
  chapters: Chapter[]
}

const BLOCK = new Set('address article aside blockquote body dd div dl dt figcaption figure footer h1 h2 h3 h4 h5 h6 header hr li main ol p pre section table tr ul'.split(' '))
const SILENT = new Set('script style noscript svg math nav button form template head iframe audio video'.split(' '))

/** The words of a page, with an empty line between paragraphs. */
export function wordsOf(root: Node): string {
  let text = ''
  const walk = (node: Node): void => {
    if (node.nodeType === Node.TEXT_NODE) text += node.nodeValue!.replace(/\s+/g, ' ')
    if (!(node instanceof Element) && node.nodeType !== Node.DOCUMENT_NODE && node.nodeType !== Node.DOCUMENT_FRAGMENT_NODE) return
    const name = node.nodeName.toLowerCase()
    // The number of a footnote in the middle of a sentence is no word.
    if (SILENT.has(name) || (name === 'sup' && /^[\s\d*†‡[\]]+$/.test(node.textContent ?? ''))) return
    if (name === 'br') text += '\n'
    if (BLOCK.has(name)) text += '\n\n'
    node.childNodes.forEach(walk)
    if (BLOCK.has(name)) text += '\n\n'
  }
  walk(root)
  return text
    .replaceAll('\u00ad', '')
    .replace(/[ \t]*\n[ \t]*/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

const short = (lang: string | null | undefined): string | undefined => lang?.trim().split(/[-_]/)[0]?.toLowerCase() || undefined

// ---- E-books ----------------------------------------------------------------------

function parse(text: string): Document {
  const strict = new DOMParser().parseFromString(text, 'application/xhtml+xml')
  return strict.querySelector('parsererror') ? new DOMParser().parseFromString(text, 'text/html') : strict
}

const named = (root: ParentNode, name: string): Element[] => [...root.querySelectorAll('*')].filter((one) => one.localName === name)

async function openEpub(name: string, bytes: Uint8Array): Promise<Opened> {
  const { unzipSync, strFromU8 } = await import('fflate')
  let files: Record<string, Uint8Array>
  try {
    files = unzipSync(bytes, { filter: (file) => /\.(x?html?|xml|opf|ncx)$/i.test(file.name) })
  } catch (error) {
    throw new Error('This e-book is damaged.', { cause: error })
  }
  if (files['META-INF/rights.xml'] || files['META-INF/license.lcpl']) throw new Error('This e-book is copy-protected. Only the app of its shop can open it.')
  const read = (path: string): string => (files[path] ? strFromU8(files[path]) : '')
  const main = named(parse(read('META-INF/container.xml')), 'rootfile')[0]?.getAttribute('full-path') ?? Object.keys(files).find((path) => path.endsWith('.opf'))
  if (!main || !files[main]) throw new Error('This is not an e-book that I can read.')
  const from = (base: string, href: string): string => decodeURIComponent(new URL(href, `https://book/${base}`).pathname.slice(1))
  const pack = parse(read(main))
  const items = new Map(named(pack, 'item').map((item) => [item.getAttribute('id'), { path: from(main, item.getAttribute('href') ?? ''), kind: item.getAttribute('properties') ?? '' }]))

  const titles = new Map<string, string>()
  const remember = (base: string, href: string | null, title: string): void => {
    const path = href && from(base, href)
    if (path && title.trim() && !titles.has(path)) titles.set(path, title.replace(/\s+/g, ' ').trim())
  }
  const contents = [...items.values()].find((item) => item.kind.split(' ').includes('nav'))
  if (contents) for (const link of named(parse(read(contents.path)), 'a')) remember(contents.path, link.getAttribute('href'), link.textContent ?? '')
  const older = Object.keys(files).find((path) => path.endsWith('.ncx'))
  if (older) for (const point of named(parse(read(older)), 'navPoint')) remember(older, named(point, 'content')[0]?.getAttribute('src') ?? null, named(point, 'text')[0]?.textContent ?? '')

  const chapters: Chapter[] = []
  for (const place of named(pack, 'itemref')) {
    const item = items.get(place.getAttribute('idref'))
    if (!item || item === contents || !files[item.path]) continue
    const page = parse(read(item.path))
    const body = named(page, 'body')[0]
    const text = body ? wordsOf(body) : ''
    if (!/[\p{L}\p{N}]/u.test(text)) continue
    const heading = ['h1', 'h2', 'h3'].flatMap((tag) => (body ? named(body, tag) : []))[0]?.textContent?.replace(/\s+/g, ' ').trim()
    const title = titles.get(item.path) ?? heading
    const before = chapters.at(-1)
    // A long chapter is often split over several files, and only the first has a name.
    if (!title && before) before.text += `\n\n${text}`
    else chapters.push({ title: title || 'Beginning', text })
  }
  if (!chapters.length) throw new Error('I cannot find any text in this e-book.')
  return {
    title: named(pack, 'title')[0]?.textContent?.trim() || name,
    lang: short(named(pack, 'language')[0]?.textContent),
    chapters: chapters.flatMap((chapter) => toPortions(chapter))
  }
}

// ---- PDF ---------------------------------------------------------------------------

type Mark = { title: string; dest: string | unknown[] | null }

async function openPdf(name: string, bytes: Uint8Array, step: (part: number) => void): Promise<Opened> {
  const pdf = await import('pdfjs-dist/legacy/build/pdf.mjs')
  pdf.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/legacy/build/pdf.worker.min.mjs', import.meta.url).href
  const task = pdf.getDocument({ data: bytes, disableFontFace: true, useWasm: false, verbosity: 0 })
  try {
    const doc = await task.promise.catch((error: unknown) => {
      if (error instanceof Error && error.name === 'PasswordException') throw new Error('This PDF is locked with a password.')
      throw new Error('This PDF is damaged, or is not one.', { cause: error })
    })
    const pages: Printed[][] = []
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n)
      const { items } = await page.getTextContent()
      const lines: Printed[] = []
      let line: Printed | null = null
      for (const item of items) {
        if (!('str' in item)) continue
        const [, , , , x, y] = item.transform as number[]
        const height: number = item.height || line?.height || 10
        if (line && Math.abs(line.top + y!) > height * 0.5) line = null
        if (!line && item.str.trim()) lines.push((line = { text: '', top: -y!, height, right: 0 }))
        if (line) {
          // Words are sometimes placed one by one, without a space between them.
          if (x! - line.right > height * 0.15 && line.text && !/\s$/.test(line.text) && !/^\s/.test(item.str)) line.text += ' '
          line.text += item.str
          line.right = x! + item.width
        }
        if (item.hasEOL) line = null
      }
      pages.push(lines)
      page.cleanup()
      step(n / doc.numPages)
    }
    const letters = pages.flat().reduce((sum, line) => sum + line.text.length, 0)
    if (letters < 20 * Math.min(5, doc.numPages)) throw new Error('This PDF holds only pictures of its pages. Take a photo of a page instead, and I can read that.')

    const marks: { title: string; page: number }[] = []
    for (const mark of ((await doc.getOutline()) ?? []) as Mark[]) {
      try {
        const dest = typeof mark.dest === 'string' ? await doc.getDestination(mark.dest) : mark.dest
        const at = dest?.[0]
        const page = typeof at === 'number' ? at : at ? await doc.getPageIndex(at as Parameters<typeof doc.getPageIndex>[0]) : -1
        if (page >= 0 && page > (marks.at(-1)?.page ?? -1)) marks.push({ title: mark.title.trim() || `Page ${page + 1}`, page })
      } catch {
        // A bookmark that leads nowhere.
      }
    }
    const { info } = await doc.getMetadata()
    const said = (info as { Title?: string }).Title?.trim()
    const title = said && !/^(untitled|microsoft word)|\.(docx?|indd|pdf)$/i.test(said) ? said : name
    if (marks.length < 2) return { title, chapters: toPortions({ title, text: toText(pages) }) }
    if (marks[0]!.page > 0) marks.unshift({ title: 'Beginning', page: 0 })
    const chapters = marks.map((mark, i) => ({ title: mark.title, text: toText(pages.slice(mark.page, marks[i + 1]?.page)) }))
    return { title, chapters: chapters.filter((chapter) => /[\p{L}\p{N}]/u.test(chapter.text)).flatMap((chapter) => toPortions(chapter)) }
  } finally {
    void task.destroy()
  }
}

// ---- Web pages and plain text --------------------------------------------------------

function decodeText(bytes: Uint8Array, charset?: string): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes)
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes)
  for (const label of [charset, 'utf-8']) {
    try {
      if (label) return new TextDecoder(label, { fatal: true }).decode(bytes)
    } catch {
      // Not that one, or nobody knows it.
    }
  }
  return new TextDecoder('windows-1252').decode(bytes)
}

export async function openPage(address: string, bytes: Uint8Array, type: string): Promise<Opened> {
  const { Readability } = await import('@mozilla/readability')
  const start = new TextDecoder('windows-1252').decode(bytes.subarray(0, 4096))
  const charset = /charset=["']?([\w-]+)/i.exec(type)?.[1] ?? /<meta[^>]+charset=["']?([\w-]+)/i.exec(start)?.[1]
  // Such a document is never shown: nothing in it runs or gets loaded.
  const page = new DOMParser().parseFromString(decodeText(bytes, charset), 'text/html')
  const lang = short(page.documentElement.lang)
  const site = new URL(address).hostname.replace(/^www\./, '')
  const heading = page.title.trim()
  const article = new Readability(page).parse()
  const text = article?.content ? wordsOf(new DOMParser().parseFromString(article.content, 'text/html').body) : ''
  if (text.length < 80) throw new Error('I cannot find an article on this page. Some pages only show it to people who sign in.')
  const title = article?.title?.trim() || heading || site
  return { title, lang, chapters: toPortions({ title, text }) }
}

export async function openFile(name: string, type: string, bytes: Uint8Array, step: (part: number) => void = () => {}): Promise<Opened> {
  const title = name.replace(/\.\w{1,5}$/, '').replaceAll('_', ' ').trim() || 'Document'
  const start = String.fromCharCode(...bytes.subarray(0, 1024))
  if (start.includes('%PDF-')) return openPdf(title, bytes, step)
  if (start.startsWith('PK')) {
    if (/\.docx$/i.test(name)) throw new Error('I cannot open Word files. Save it as a PDF first.')
    return openEpub(title, bytes)
  }
  if (/html/.test(type) || /\.x?html?$/i.test(name)) return openPage('https://file', bytes, type)
  if (start.includes('\0') && !/^(\xff\xfe|\xfe\xff)/.test(start)) throw new Error('I can open PDF, EPUB, text files and pictures of pages. This is something else.')
  const text = decodeText(bytes)
  if (!/[\p{L}\p{N}]/u.test(text)) throw new Error('There is no text in this file.')
  return { title, chapters: chaptersOf(title, text) }
}
