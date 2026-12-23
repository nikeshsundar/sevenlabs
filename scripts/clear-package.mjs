/**
 * Makes room for a new package. Runs by itself before `npm run package`.
 *
 * Something on Windows, most likely the virus scanner, keeps programs open long
 * after they ended. They cannot be deleted then, and block their whole folder,
 * but they can be moved. What is moved is deleted now or by a later run.
 */
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs'
import { join } from 'node:path'

const OLD = 'dist/win-unpacked'
const ASIDE = 'dist/.old'

const { stdout } = spawnSync('tasklist', ['/fi', 'imagename eq Calliope.exe', '/fo', 'csv', '/nh'], { encoding: 'utf8' })
if (stdout.includes('Calliope.exe')) {
  console.error('Calliope is running. Close it first (right click on its icon near the clock, Quit).')
  process.exit(1)
}

if (existsSync(OLD)) {
  mkdirSync(ASIDE, { recursive: true })
  for (const name of readdirSync(OLD, { recursive: true })) {
    if (/\.(exe|dll|node)$/i.test(name)) renameSync(join(OLD, name), join(ASIDE, `${Date.now()}-${name.replace(/[\\/]/g, '-')}`))
  }
  rmSync(OLD, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 })
}
if (existsSync(ASIDE)) {
  for (const name of readdirSync(ASIDE)) {
    try {
      rmSync(join(ASIDE, name))
    } catch {
      // Still held. The next run tries again.
    }
  }
}
