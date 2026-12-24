import { rmSync } from 'node:fs'
import { afterAll, beforeEach, expect, it, vi } from 'vitest'

/** The real main process, with a pretend Electron and a pretend Windows around it. */
const world = vi.hoisted(() => ({
  data: '',
  held: new Set<number>(),
  typed: [] as string[],
  copied: '',
  registers: true,
  press: (): void => {},
  handlers: new Map<string, (...values: unknown[]) => unknown>(),
  /** What the pill was told last. */
  pill: ''
}))

vi.mock('koffi', () => ({
  default: {
    load: () => ({
      func: (text: string) => {
        if (text.includes('SendInput'))
          return (count: number, inputs: Buffer) => {
            for (let i = 0; i < count; i += 2) world.typed.push(String.fromCharCode(inputs.readUInt16LE(i * 40 + 10)))
            return count
          }
        if (text.includes('GetAsyncKeyState')) return (key: number) => (world.held.has(key) ? -32768 : 0)
        return () => 1
      }
    })
  }
}))

vi.mock('electron', async () => {
  const { EventEmitter } = await import('node:events')
  const { mkdtempSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  world.data = mkdtempSync(join(tmpdir(), 'calliope-dictation-'))
  class BrowserWindow extends EventEmitter {
    webContents = {
      send: (channel: string, value: string) => {
        if (channel === 'dictation' || channel === 'note') world.pill = value
      }
    }
    isDestroyed = (): boolean => false
    isVisible = (): boolean => false
    getSize = (): number[] => [340, 64]
    loadFile = async (): Promise<void> => {}
    setPosition(): void {}
    showInactive(): void {}
    show(): void {}
    hide(): void {}
    setAlwaysOnTop(): void {}
    setIgnoreMouseEvents(): void {}
  }
  class Tray extends EventEmitter {
    setToolTip(): void {}
    setContextMenu(): void {}
  }
  const keep = (name: string, call: (...values: unknown[]) => unknown): void => void world.handlers.set(name, call)
  return {
    BrowserWindow,
    Tray,
    Menu: { buildFromTemplate: () => ({}), setApplicationMenu: () => {} },
    app: Object.assign(new EventEmitter(), {
      isPackaged: false,
      requestSingleInstanceLock: () => true,
      getAppPath: () => world.data,
      getPath: () => world.data,
      whenReady: async () => {},
      quit: () => {},
      exit: () => {}
    }),
    clipboard: { writeText: (text: string) => (world.copied = text) },
    dialog: {},
    globalShortcut: {
      unregisterAll: () => {},
      register: (_keys: string, call: () => void) => {
        world.press = call
        return world.registers
      }
    },
    ipcMain: { handle: keep, on: keep },
    nativeTheme: Object.assign(new EventEmitter(), { shouldUseDarkColors: false }),
    screen: { getCursorScreenPoint: () => ({}), getDisplayNearestPoint: () => ({ workArea: { x: 0, y: 0, width: 1000, height: 800 } }) },
    session: { defaultSession: { setPermissionRequestHandler: () => {} } },
    utilityProcess: {
      fork: () => {
        const child = Object.assign(new EventEmitter(), {
          stderr: new EventEmitter(),
          kill: () => {},
          postMessage: ({ id, with: ask }: { id: number; with: { samples: Float32Array } }) =>
            setTimeout(() => child.emit('message', { id, answer: ask.samples.length ? [{ text: 'hello', from: 0, to: 1 }] : [] }), 10)
        })
        return child
      }
    }
  }
})

vi.useFakeTimers()
await import('../src/main/index')
await vi.advanceTimersByTimeAsync(10)
afterAll(() => rmSync(world.data, { recursive: true, force: true }))

const [CTRL, SPACE] = [0x11, 0x20]
const pass = (ms: number): Promise<unknown> => vi.advanceTimersByTimeAsync(ms)
const change = (settings: object): unknown => world.handlers.get('change')!({}, settings)
/** The pill hands over what it recorded. */
const recorded = (): unknown => world.handlers.get('dictated')!({}, new Float32Array(16_000))

async function tap(): Promise<void> {
  world.held.add(SPACE)
  world.press()
  await pass(100)
  world.held.clear()
  await pass(100)
}

beforeEach(async () => {
  world.held.clear()
  await pass(100)
  // Ends whatever the test before has left.
  world.handlers.get('dictated')!({}, null)
  await pass(100)
  world.typed.length = 0
  world.copied = ''
  world.registers = true
  change({ dictation: true, hotkey: 'Control+Alt+Space' })
  await pass(5000)
})

it('listens while the keys are held, and types when they are let go', async () => {
  world.held.add(SPACE)
  world.press()
  await pass(1000)
  expect(world.pill).toBe('listening')
  world.held.clear()
  await pass(50)
  expect(world.pill).toBe('writing')
  recorded()
  await pass(500)
  expect(world.typed.join('')).toBe('hello ')
  expect(world.pill).toBe('off')
})

it('does not leave the microphone on when dictation is switched off', async () => {
  await tap()
  expect(world.pill).toBe('listening')
  change({ dictation: false })
  expect(world.pill).toBe('writing')
})

it('does not leave the microphone on when the new keys do not work', async () => {
  await tap()
  world.registers = false
  change({ hotkey: 'Control+Alt+K' })
  expect(world.pill).toBe('writing')
})

it('does not type while Ctrl is still down, since every letter would be a shortcut', async () => {
  await tap()
  world.held.add(CTRL)
  world.press()
  recorded()
  await pass(3000)
  expect(world.typed).toEqual([])
  expect(world.copied).toBe('hello')
})

it('does not start again when the keys of the second tap are held for long', async () => {
  await tap()
  world.held.add(SPACE)
  world.press()
  recorded()
  await pass(500)
  expect(world.pill).toBe('off')
  // Windows repeats a key that is held down.
  world.press()
  expect(world.pill).toBe('off')
  world.held.clear()
  await pass(100)
  world.press()
  expect(world.pill).toBe('listening')
})
