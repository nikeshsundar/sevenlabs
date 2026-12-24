/** Reads the words in a picture of a page, on the phone itself. */
import type { Worker } from 'tesseract.js'

/** Letters of about 30 pixels are read best. That is a page of this many. */
const LONGEST = 2400
/** Below this, it was probably another alphabet. */
const SURE = 65

/**
 * A photo has shadows, and the reader wants black on white. So every spot is
 * compared with the paper around it.
 */
async function flatten(picture: Blob): Promise<HTMLCanvasElement> {
  let image: ImageBitmap
  try {
    image = await createImageBitmap(picture)
  } catch (error) {
    throw new Error('I cannot open this picture.', { cause: error })
  }
  const scale = Math.min(2, LONGEST / Math.max(image.width, image.height))
  const canvas = document.createElement('canvas')
  const [width, height] = [(canvas.width = Math.round(image.width * scale)), (canvas.height = Math.round(image.height * scale))]
  const pen = canvas.getContext('2d', { willReadFrequently: true })!
  pen.fillStyle = '#fff'
  pen.fillRect(0, 0, width, height)
  pen.imageSmoothingQuality = 'high'
  pen.drawImage(image, 0, 0, width, height)
  image.close()
  const pixels = pen.getImageData(0, 0, width, height)
  const { data } = pixels
  const grey = new Uint8Array(width * height)
  for (let i = 0; i < grey.length; i++) grey[i] = (data[i * 4]! * 77 + data[i * 4 + 1]! * 150 + data[i * 4 + 2]! * 29) >> 8

  // The paper: the brightest of each small square, softened between them.
  const size = Math.max(16, Math.round(Math.max(width, height) / 60))
  const [across, down] = [Math.ceil(width / size), Math.ceil(height / size)]
  const paper = new Float32Array(across * down)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const at = Math.floor(y / size) * across + Math.floor(x / size)
    paper[at] = Math.max(paper[at]!, grey[y * width + x]!)
  }
  const at = (x: number, y: number): number => paper[Math.min(down - 1, Math.max(0, y)) * across + Math.min(across - 1, Math.max(0, x))]!
  for (let y = 0; y < height; y++) {
    const v = y / size - 0.5
    const [y0, dy] = [Math.floor(v), v - Math.floor(v)]
    for (let x = 0; x < width; x++) {
      const u = x / size - 0.5
      const [x0, dx] = [Math.floor(u), u - Math.floor(u)]
      const light = (at(x0, y0) * (1 - dx) + at(x0 + 1, y0) * dx) * (1 - dy) + (at(x0, y0 + 1) * (1 - dx) + at(x0 + 1, y0 + 1) * dx) * dy
      const i = y * width + x
      const value = Math.min(255, (grey[i]! * 255) / Math.max(40, light))
      data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = value
      data[i * 4 + 3] = 255
    }
  }
  pen.putImageData(pixels, 0, 0)
  return canvas
}

const near = (path: string): string => new URL(path, document.baseURI).href

/** Paragraphs end with an empty line. Within one, the lines of the page mean nothing. */
const tidy = (text: string): string =>
  text
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.replace(/(\p{L})-\n(?=\p{Ll})/gu, '$1').replace(/\s+/g, ' ').trim())
    // Specks and lines on the paper come out as stray marks.
    .filter((paragraph) => (paragraph.match(/[\p{L}\p{M}\p{N}]/gu)?.length ?? 0) > Math.max(1, paragraph.length * 0.4))
    .join('\n\n')

export async function readPhotos(pictures: Blob[], hindiFirst: boolean, step: (part: number) => void): Promise<string[]> {
  const { createWorker, OEM, PSM } = await import('tesseract.js')
  const texts: string[] = []
  let done = 0
  const start = async (langs: string[]): Promise<Worker> => {
    const worker = await createWorker(langs, OEM.LSTM_ONLY, {
      workerPath: near('./ocr/worker.js'),
      corePath: near('./ocr/core.js'),
      langPath: near('./ocr'),
      workerBlobURL: false,
      cacheMethod: 'none',
      gzip: false,
      logger: ({ status, progress }) => status === 'recognizing text' && step((done + progress) / pictures.length)
    })
    await worker.setParameters({ tessedit_pageseg_mode: PSM.AUTO })
    return worker
  }
  const order = hindiFirst ? [['hin'], ['eng']] : [['eng'], ['hin']]
  let worker = await start(order[0]!)
  let changed = false
  try {
    for (const picture of pictures) {
      const page = await flatten(picture)
      let { data } = await worker.recognize(page)
      if (data.confidence < SURE && !changed) {
        // Most likely the other alphabet, and then for all the pages.
        const other = await start(order[1]!)
        const again = await other.recognize(page)
        const better = again.data.confidence > data.confidence
        await (better ? worker : other).terminate()
        if (better) {
          worker = other
          data = again.data
          changed = true
        }
      }
      texts.push(data.confidence < 30 ? '' : tidy(data.text))
      done++
    }
  } finally {
    await worker.terminate()
  }
  return texts
}
