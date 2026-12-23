import type { Settings } from './bridge'
import { ALL_EARS, type Ear } from './ear'

export const DEFAULTS: Settings = {
  voice: 'house-0',
  lang: 'en',
  speed: 1,
  quality: 'best',
  text: '',
  hotkey: 'Control+Alt+Space',
  dictation: true,
  ear: 'europe'
}

/** Reads settings from a file that may be old, damaged or edited by hand. */
export function settingsFrom(text: string): Settings {
  let read: Record<string, unknown> = {}
  try {
    const value: unknown = JSON.parse(text)
    if (value && typeof value === 'object') read = value as Record<string, unknown>
  } catch {
    // Start from the beginning.
  }
  return merge(DEFAULTS, read)
}

/** Takes over only what has the right type, and keeps speed within reason. */
export function merge(settings: Settings, change: Record<string, unknown>): Settings {
  const merged: Record<string, unknown> = { ...settings }
  for (const [key, old] of Object.entries(settings)) {
    if (typeof change[key] === typeof old) merged[key] = change[key]
  }
  if (!ALL_EARS.includes(merged.ear as Ear)) merged.ear = 'europe'
  if (merged.quality !== 'quick') merged.quality = 'best'
  const speed = merged.speed as number
  merged.speed = Number.isFinite(speed) ? Math.min(2, Math.max(0.5, speed)) : 1
  return merged as unknown as Settings
}
