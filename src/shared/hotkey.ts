/** The key that Windows reports, for the keys that make sense in a hotkey. */
const CODES: Record<string, { name: string; key: number }> = {
  Space: { name: 'Space', key: 0x20 },
  Insert: { name: 'Insert', key: 0x2d },
  Home: { name: 'Home', key: 0x24 },
  End: { name: 'End', key: 0x23 },
  Backquote: { name: '`', key: 0xc0 }
}
for (let i = 0; i < 26; i++) {
  const letter = String.fromCharCode(65 + i)
  CODES[`Key${letter}`] = { name: letter, key: 65 + i }
}
for (let i = 0; i < 10; i++) CODES[`Digit${i}`] = { name: String(i), key: 48 + i }
for (let i = 1; i <= 24; i++) CODES[`F${i}`] = { name: `F${i}`, key: 0x6f + i }

export interface Pressed {
  code: string
  ctrlKey: boolean
  altKey: boolean
  shiftKey: boolean
}

/** What was pressed, the way Electron writes it. Null when it cannot be a hotkey. */
export function toHotkey({ code, ctrlKey, altKey, shiftKey }: Pressed): string | null {
  const key = CODES[code]
  if (!key) return null
  // A letter alone, or with Shift, is needed for writing.
  if (!ctrlKey && !altKey && !/^F\d+$/.test(code)) return null
  return [ctrlKey && 'Control', altKey && 'Alt', shiftKey && 'Shift', key.name].filter(Boolean).join('+')
}

/** The Windows code of the last key, to notice when it is let go. */
export const keyOf = (hotkey: string): number | undefined =>
  Object.values(CODES).find((one) => one.name === hotkey.split('+').at(-1))?.key

export const pretty = (hotkey: string): string => hotkey.replace('Control', 'Ctrl').replaceAll('+', ' + ')
