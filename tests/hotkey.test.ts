import { expect, it } from 'vitest'
import { keyOf, pretty, toHotkey } from '../src/shared/hotkey'

const press = (code: string, held = ''): string | null =>
  toHotkey({ code, ctrlKey: held.includes('c'), altKey: held.includes('a'), shiftKey: held.includes('s') })

it('takes keys that nobody needs for writing', () => {
  expect(press('Space', 'ca')).toBe('Control+Alt+Space')
  expect(press('KeyD', 'cs')).toBe('Control+Shift+D')
  expect(press('F9')).toBe('F9')
  expect(press('KeyD')).toBeNull()
  expect(press('KeyD', 's')).toBeNull()
  expect(press('ControlLeft', 'c')).toBeNull()
})

it('knows which key to watch', () => {
  expect(keyOf('Control+Alt+Space')).toBe(0x20)
  expect(keyOf('Alt+D')).toBe(0x44)
  expect(keyOf('F9')).toBe(0x78)
  expect(pretty('Control+Alt+Space')).toBe('Ctrl + Alt + Space')
})
