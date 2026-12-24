import koffi from 'koffi'

const user32 = koffi.load('user32.dll')
const SendInput = user32.func('uint32 __stdcall SendInput(uint32 count, const void *inputs, int32 size)')
const GetForegroundWindow = user32.func('intptr_t __stdcall GetForegroundWindow()')
const GetAsyncKeyState = user32.func('int16 __stdcall GetAsyncKeyState(int32 key)')

/** sizeof(INPUT) on 64-bit Windows, and where the parts of KEYBDINPUT are in it. */
const INPUT = 40
const AT = { type: 0, scan: 10, flags: 12 }
const KEYBOARD = 1
const UNICODE = 0x4
const UP = 0x2
/** Shift, Ctrl, Alt and both Windows keys. */
const MODIFIERS = [0x10, 0x11, 0x12, 0x5b, 0x5c]
/** Some programs lose letters when hundreds arrive at once. */
const AT_ONCE = 32

const wait = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms))

/** Changes when the person goes to another window. */
export const frontWindow = (): string => String(GetForegroundWindow())

/** Is this key held down right now? */
export const isDown = (key: number): boolean => ((GetAsyncKeyState(key) as number) & 0x8000) !== 0

/** The bytes that press and release every letter. Exported for the tests. */
export function keystrokes(text: string): Buffer {
  // By 16-bit unit, not by letter: Windows puts the halves of an emoji together again.
  const inputs = Buffer.alloc(text.length * 2 * INPUT)
  for (let i = 0; i < text.length * 2; i++) {
    const at = i * INPUT
    inputs.writeUInt32LE(KEYBOARD, at + AT.type)
    inputs.writeUInt16LE(text.charCodeAt(i >> 1), at + AT.scan)
    inputs.writeUInt32LE(UNICODE | (i % 2 ? UP : 0), at + AT.flags)
  }
  return inputs
}

/**
 * Types into the window in front, without touching the clipboard.
 * False when Windows refused, as it does for programs that run as administrator,
 * and when the person does not let go of the hotkey.
 */
export async function type(text: string): Promise<boolean> {
  // With Ctrl still down from the hotkey, every letter would be a shortcut.
  for (let i = 0; i < 40 && MODIFIERS.some(isDown); i++) await wait(25)
  if (MODIFIERS.some(isDown)) return false
  const front = frontWindow()
  for (let at = 0; at < text.length; at += AT_ONCE) {
    if (frontWindow() !== front) return false
    const inputs = keystrokes(text.slice(at, at + AT_ONCE))
    const count = inputs.length / INPUT
    if ((SendInput(count, inputs, INPUT) as number) !== count) return false
    await wait(8)
  }
  return true
}
