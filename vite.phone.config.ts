import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { defineConfig } from 'vite'

const from = (path: string): Buffer => readFileSync(resolve(__dirname, 'node_modules', path))

/** What reads photos. It starts by itself, so it is not part of the other scripts. */
const OCR: Record<string, () => Buffer> = {
  'worker.js': () => from('tesseract.js/dist/worker.min.js'),
  'core.js': () => from('tesseract.js-core/tesseract-core-simd-lstm.wasm.js'),
  // Unpacked, because Android opens .gz files on its own, and the app is compressed anyway.
  'eng.traineddata': () => gunzipSync(from('@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz')),
  'hin.traineddata': () => gunzipSync(from('@tesseract.js-data/hin/4.0.0_best_int/hin.traineddata.gz'))
}

/** The pages for Android, into the place where android/ looks for them. */
export default defineConfig({
  root: resolve(__dirname, 'src/renderer'),
  base: './',
  plugins: [
    {
      name: 'phone',
      generateBundle() {
        // For Engine.java.
        this.emitFile({ type: 'asset', fileName: 'blends.json', source: readFileSync(resolve(__dirname, 'src/shared/blends.json')) })
        // For pronounce.ts.
        this.emitFile({ type: 'asset', fileName: 'letters.bin', source: readFileSync(resolve(__dirname, 'src/shared/letters.bin')) })
        this.emitFile({ type: 'asset', fileName: 'british.txt', source: gunzipSync(readFileSync(resolve(__dirname, 'src/shared/british.txt.gz'))) })
        for (const [name, read] of Object.entries(OCR)) this.emitFile({ type: 'asset', fileName: `ocr/${name}`, source: read() })
      },
      transformIndexHtml: {
        order: 'pre',
        handler: (html) =>
          html
            .replace('<html lang="en">', '<html lang="en" class="phone">')
            .replace('<meta charset="utf-8" />', '<meta charset="utf-8" />\n    <meta name="viewport" content="width=device-width, initial-scale=1" />')
            // For the reader of photos, which is a program in WebAssembly.
            .replace("script-src 'self'", "script-src 'self' 'wasm-unsafe-eval'")
            .replace('./src/main.ts', './src/phone.ts')
      }
    }
  ],
  build: { outDir: resolve(__dirname, 'android/app/src/main/assets/pages'), emptyOutDir: true, target: 'chrome123' }
})
