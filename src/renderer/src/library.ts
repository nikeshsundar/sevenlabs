/** The Books page of the phone: what was opened stays here, with the place where the reading stopped. */
import { openFile, openPage, type Opened } from './open'
import { $, PHONE, button, make, why } from './dom'
import { load } from './speak'
import { show, state } from './state'

interface Book {
  id: string
  title: string
  lang?: string
  chapters: { title: string; size: number }[]
  chapter: number
  /** Letters into the chapter. */
  place: number
  opened: number
}

// ---- Keeping ------------------------------------------------------------------------

const wait = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((done, failed) => {
    request.onsuccess = () => done(request.result)
    request.onerror = () => failed(request.error)
  })

let opening: Promise<IDBDatabase> | undefined
function database(): Promise<IDBDatabase> {
  return (opening ??= (() => {
    const request = indexedDB.open('library', 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore('books', { keyPath: 'id' })
      // Apart, because the place is written with every line and the text is long.
      request.result.createObjectStore('texts')
    }
    return wait(request)
  })())
}

async function change(work: (books: IDBObjectStore, texts: IDBObjectStore) => void): Promise<void> {
  const task = (await database()).transaction(['books', 'texts'], 'readwrite')
  work(task.objectStore('books'), task.objectStore('texts'))
  await new Promise<void>((done, failed) => {
    task.oncomplete = () => done()
    task.onerror = task.onabort = () => failed(new Error('The phone is full. Remove some books first.', { cause: task.error }))
  })
}

const allBooks = async (): Promise<Book[]> =>
  (await wait<Book[]>((await database()).transaction('books').objectStore('books').getAll())).sort((a, b) => b.opened - a.opened)
const textOf = async (book: Book, chapter: number): Promise<string> =>
  (await wait<string | undefined>((await database()).transaction('texts').objectStore('texts').get([book.id, chapter]))) ?? ''

async function add({ title, lang, chapters }: Opened): Promise<Book> {
  const id = crypto.randomUUID()
  const book: Book = {
    id,
    title,
    ...(lang && { lang }),
    chapters: chapters.map((one) => ({ title: one.title, size: one.text.length })),
    chapter: 0,
    place: 0,
    opened: Date.now()
  }
  await change((books, texts) => {
    books.put(book)
    chapters.forEach((one, i) => texts.put(one.text, [id, i]))
  })
  return book
}

// ---- Reading ------------------------------------------------------------------------

let reading: Book | null = null
/** Only the last book that was asked for may appear. */
let asked = 0

const bar = make('div', '', 'book')
const chapters = make('select')
chapters.ariaLabel = 'Chapter'
const close = button('Close', () => {
  asked++
  reading = null
  bar.hidden = true
  load(null)
})
bar.append(chapters, close)
bar.hidden = true
chapters.onchange = () => reading && void read(reading, Number(chapters.value), 0, true)

const remember = (book: Book): void => void change((books) => books.put(book)).catch(() => {})

async function read(book: Book, chapter: number, place: number, go: boolean): Promise<void> {
  const mine = ++asked
  const text = await textOf(book, chapter)
  if (mine !== asked) return
  if (reading !== book) {
    reading = book
    chapters.replaceChildren(...book.chapters.map((one, i) => new Option(one.title, String(i))))
    // On the phone everything is English, and this would change the accent.
    if (!PHONE && book.lang && book.lang !== state.settings.lang) {
      const { HOUSE_LANGUAGES } = await import('../../shared/languages')
      if (HOUSE_LANGUAGES.includes(book.lang)) {
        $<HTMLSelectElement>('lang').value = book.lang
        $('lang').dispatchEvent(new Event('change'))
      }
      if (mine !== asked) return
    }
  }
  chapters.value = String(chapter)
  bar.hidden = false
  Object.assign(book, { chapter, place, opened: Date.now() })
  remember(book)
  const name = book.chapters.length > 1 ? `${book.title} - ${book.chapters[chapter]!.title}` : book.title
  load(
    {
      title: book.title,
      name,
      text,
      place,
      moved(now) {
        if (now === book.place) return
        book.place = now
        remember(book)
      },
      changed(corrected) {
        book.chapters[chapter]!.size = corrected.length
        void change((books, texts) => {
          books.put(book)
          texts.put(corrected, [book.id, chapter])
        }).catch(() => {})
      },
      next() {
        const more = chapter + 1 < book.chapters.length
        if (more) void read(book, chapter + 1, 0, true)
        else {
          // From the beginning, the next time.
          Object.assign(book, { chapter: 0, place: 0 })
          remember(book)
        }
        return more
      }
    },
    go
  )
}

// ---- The page -----------------------------------------------------------------------

const page = make('section', '', 'page scroll')
page.id = 'books'
page.hidden = true
const status = make('p', '', 'status')
status.ariaLive = 'polite'
const progress = make('progress')
progress.hidden = true
progress.max = 1
const list = make('ul', '', 'library')
const input = make('input')
Object.assign(input, { type: 'file', hidden: true, multiple: true, accept: '.pdf,.epub,.txt,.html,application/pdf,application/epub+zip,text/plain,text/html,image/*' })
const address = make('input')
Object.assign(address, { type: 'text', inputMode: 'url', placeholder: 'https://…', ariaLabel: 'Address of a web page', autocapitalize: 'off', spellcheck: false })

let busy = false

/** Something new for the library. It begins to read when the voices are there. */
async function bring(what: string, work: (step: (part: number) => void) => Promise<Opened>): Promise<void> {
  if (busy) {
    status.textContent = 'One after the other, please. I am still opening the last one.'
    return
  }
  busy = true
  show('books')
  status.textContent = what
  progress.removeAttribute('value')
  progress.hidden = false
  try {
    const book = await add(await work((part) => (progress.value = part)))
    status.textContent = ''
    show('speak')
    await read(book, 0, 0, window.phone.has('voices'))
  } catch (error) {
    status.textContent = why(error)
  }
  busy = false
  progress.hidden = true
}

/** Photos and pictures become one book, a page each. */
export function bringPictures(name: string, pictures: Blob[]): Promise<void> {
  return bring(pictures.length > 1 ? `Reading ${pictures.length} pages…` : 'Reading the page…', async (step) => {
    const { readPhotos } = await import('./photo')
    const texts = await readPhotos(pictures, state.settings.lang === 'hi', step)
    const chapters = texts.map((text, i) => ({ title: `Page ${i + 1}`, text })).filter((one) => one.text)
    if (!chapters.length) throw new Error('I cannot find any words. Hold the phone straight above the page, in good light. I can read English and Hindi.')
    const words = chapters[0]!.text.split(/\s+/).slice(0, 6).join(' ')
    return { title: name || words, chapters }
  })
}

const isPicture = (name: string, type: string): boolean => type.startsWith('image/') || /\.(jpe?g|png|webp|heic|bmp)$/i.test(name)

export async function bringFiles(files: File[]): Promise<void> {
  const [first] = files
  if (!first) return
  if (files.every((file) => isPicture(file.name, file.type))) return bringPictures('', files)
  await bring(`Opening ${first.name}…`, async (step) => openFile(first.name, first.type, new Uint8Array(await first.arrayBuffer()), step))
}

export function bringText(text: string, title = ''): Promise<void> {
  return bring('Opening…', () => openFile(title || text.trim().split(/\s+/).slice(0, 6).join(' ').replaceAll('.', ''), 'text/plain', new TextEncoder().encode(text)))
}

/** Opens a web page through the phone, because a page may not look at another. */
export function bringLink(link: string, get: (url: string) => Promise<{ path: string; url: string; type: string }>): Promise<void> {
  return bring('Getting the page…', async (step) => {
    const wanted = /^[a-z]+:\/\//i.test(link) ? link : `https://${link}`
    if (!URL.canParse(wanted) || !/^https?:$/.test(new URL(wanted).protocol) || !new URL(wanted).hostname.includes('.')) throw new Error('This is not the address of a web page.')
    const { path, url, type } = await get(wanted)
    const bytes = new Uint8Array(await (await fetch(path)).arrayBuffer())
    if (/^(text\/html|application\/xhtml)/i.test(type) || !type) return openPage(url, bytes, type)
    return openFile(decodeURIComponent(new URL(url).pathname.split('/').pop() || 'Document'), type, bytes, step)
  })
}

const progressOf = (book: Book): string => {
  const total = book.chapters.reduce((sum, one) => sum + one.size, 0)
  const read = book.chapters.slice(0, book.chapter).reduce((sum, one) => sum + one.size, 0) + book.place
  const part = Math.floor((100 * read) / Math.max(1, total))
  const minutes = Math.max(1, Math.round(((total - read) * 0.07) / 60 / state.settings.speed))
  const left = minutes < 90 ? `${minutes} min` : `${Math.round(minutes / 60)} hours`
  return part ? `${part}% read · about ${left} left` : `About ${left}`
}

async function fill(): Promise<void> {
  const books = await allBooks()
  list.replaceChildren(
    ...books.map((book) => {
      const row = make('li')
      const open = button('', () => {
        show('speak')
        // The one that is open knows better where it is.
        const same = reading?.id === book.id ? reading : book
        void read(same, same.chapter, same.place, window.phone.has('voices'))
      })
      open.className = 'open'
      open.append(make('strong', book.title), make('span', progressOf(book), 'status'))
      const remove = button('Remove', async () => {
        if (remove.textContent !== 'Sure?') {
          remove.textContent = 'Sure?'
          remove.classList.add('danger')
          setTimeout(() => {
            remove.textContent = 'Remove'
            remove.classList.remove('danger')
          }, 3000)
          return
        }
        if (reading?.id === book.id) close.click()
        await change((all, texts) => {
          all.delete(book.id)
          book.chapters.forEach((_, i) => texts.delete([book.id, i]))
        })
        await fill()
      })
      row.append(open, remove)
      return row
    })
  )
  if (!books.length) list.append(make('li', 'What you open or share stays here, with the place where you stopped.', 'lead'))
}

/** Before the other pages start, which look for the buttons of all pages. */
export function startLibrary(photo: () => void, get: Parameters<typeof bringLink>[1]): void {
  const column = make('div', '', 'column')
  const buttons = make('div', '', 'row')
  const open = button('Open a file', () => input.click())
  open.className = 'main'
  buttons.append(open, button('Take a photo', photo))
  const form = make('form', '', 'row link')
  const go = make('button', 'Read')
  form.append(address, go)
  form.onsubmit = (event) => {
    event.preventDefault()
    address.blur()
    const link = address.value.trim()
    if (link) void bringLink(link, get).then(() => (address.value = status.textContent ? address.value : ''))
  }
  input.onchange = () => {
    const files = [...(input.files ?? [])]
    input.value = ''
    void bringFiles(files)
  }
  column.append(
    make('h1', 'Books and pages'),
    make('p', 'PDFs, e-books, text files, or a photo of a page in English or Hindi. Everything is read on your phone.', 'lead'),
    buttons,
    make('p', 'Or a web page:', 'lead'),
    form,
    status,
    progress,
    input,
    list
  )
  page.append(column)
  $('voices').before(page)
  $('speak').prepend(bar)
  const tab = make('button', 'Books')
  tab.dataset.page = 'books'
  document.querySelector('nav [data-page=voices]')!.before(tab)
  state.addEventListener('page', (event) => {
    if ((event as CustomEvent<string>).detail === 'books') void fill().catch((error: unknown) => (status.textContent = why(error)))
  })
}
