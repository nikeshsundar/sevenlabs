import { defineConfig } from 'vitest/config'

/** The real engines with the real models. Slow, so not part of `npm test`. */
export default defineConfig({
  test: { include: ['tests/**/*.live.ts'], testTimeout: 120_000, hookTimeout: 120_000, fileParallelism: false }
})
