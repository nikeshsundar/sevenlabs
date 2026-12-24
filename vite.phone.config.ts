import { resolve } from 'node:path'
import { defineConfig } from 'vite'

/** The pages for Android, into the place where android/ looks for them. */
export default defineConfig({
  root: resolve(__dirname, 'src/renderer'),
  base: './',
  plugins: [
    {
      name: 'phone',
      transformIndexHtml: {
        order: 'pre',
        handler: (html) =>
          html
            .replace('<html lang="en">', '<html lang="en" class="phone">')
            .replace('<meta charset="utf-8" />', '<meta charset="utf-8" />\n    <meta name="viewport" content="width=device-width, initial-scale=1" />')
            .replace('./src/main.ts', './src/phone.ts')
      }
    }
  ],
  build: { outDir: resolve(__dirname, 'android/app/src/main/assets/pages'), emptyOutDir: true, target: 'chrome123' }
})
