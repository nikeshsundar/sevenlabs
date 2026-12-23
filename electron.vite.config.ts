import { resolve } from 'node:path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'

const at = (path: string): string => resolve(__dirname, path)

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()],
    // The worker runs in a process of its own, so it is a file of its own.
    build: { rollupOptions: { input: { index: at('src/main/index.ts'), worker: at('src/engine/worker.ts') } } }
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    build: { rollupOptions: { input: { index: at('src/preload/index.ts') } } }
  },
  renderer: {
    root: at('src/renderer'),
    build: { rollupOptions: { input: { index: at('src/renderer/index.html'), pill: at('src/renderer/pill.html') } } }
  }
})
