import type { Settings, Voice } from '../../shared/bridge'
import { ALL_EARS, EARS, type Ear } from '../../shared/ear'

/** What all pages share. */
class State extends EventTarget {
  settings!: Settings
  voices: Voice[] = []

  async load(): Promise<void> {
    ;[this.settings, this.voices] = await Promise.all([window.calliope.settings(), window.calliope.voices()])
    if (!this.voice) this.settings.voice = 'house-0'
  }

  get voice(): Voice | undefined {
    return this.voices.find((one) => one.id === this.settings.voice)
  }

  /** Remembers a change, also for the next start. */
  async change(change: Partial<Settings>): Promise<{ hotkeyWorks: boolean }> {
    Object.assign(this.settings, change)
    return window.calliope.change(change)
  }

  /** From now on this voice speaks. */
  async use(voice: string): Promise<void> {
    const saved = this.change({ voice })
    this.dispatchEvent(new Event('voice'))
    await saved
    window.calliope.warm()
  }

  async voicesChanged(choose?: string): Promise<void> {
    this.voices = await window.calliope.voices()
    if (choose) await this.change({ voice: choose })
    if (!this.voice) await this.change({ voice: 'house-0' })
    this.dispatchEvent(new Event('voices'))
  }
}

export const state = new State()

/** The same choice stands on two pages. */
export function startEars(): void {
  const all = [...document.querySelectorAll<HTMLSelectElement>('select.ear')]
  for (const select of all) {
    select.append(...ALL_EARS.map((ear) => new Option(EARS[ear].name, ear)))
    select.value = state.settings.ear
    select.onchange = () => {
      void state.change({ ear: select.value as Ear })
      for (const other of all) other.value = select.value
    }
  }
}

export function show(page: string): void {
  for (const section of document.querySelectorAll<HTMLElement>('.page')) section.hidden = section.id !== page
  for (const tab of document.querySelectorAll<HTMLElement>('nav button')) {
    if (tab.dataset.page === page) tab.setAttribute('aria-current', 'page')
    else tab.removeAttribute('aria-current')
  }
  state.dispatchEvent(new CustomEvent('page', { detail: page }))
}
