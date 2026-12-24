export function $<T extends HTMLElement = HTMLElement>(id: string): T {
  const found = document.getElementById(id)
  if (!found) throw new Error(`No #${id} on the page`)
  return found as T
}

/** The app for Android shows the same pages. It has no voices of your own and no dictation. */
export const PHONE = document.documentElement.classList.contains('phone')

export function make<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', className = ''): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag)
  if (text) element.textContent = text
  if (className) element.className = className
  return element
}

export function button(text: string, click: () => void): HTMLButtonElement {
  const element = make('button', text)
  element.type = 'button'
  element.onclick = click
  return element
}

/** What went wrong, without the wrapping that comes from crossing processes. */
export const why = (error: unknown): string =>
  (error instanceof Error ? error.message : String(error)).replace(/^Error invoking remote method '[^']*': (?:\w*Error: )?/, '')

export const clock = (seconds: number): string => {
  const whole = Math.max(0, Math.floor(seconds))
  const hours = Math.floor(whole / 3600)
  const minutes = Math.floor(whole / 60) % 60
  const rest = String(whole % 60).padStart(2, '0')
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`
}

const colors = new Map<string, string>()
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => colors.clear())

/** After another voice was chosen, which changes some of them. */
export const forgetColors = (): void => colors.clear()

/** A color of the style sheet, the way a canvas understands it. It does not know light-dark(). */
export function color(name: string): string {
  let found = colors.get(name)
  if (!found) {
    const probe = make('i')
    probe.style.color = `var(--${name})`
    document.body.append(probe)
    found = getComputedStyle(probe).color
    probe.remove()
    colors.set(name, found)
  }
  return found
}

/** Makes the canvas as sharp as the screen. Returns what to draw on, measured in CSS pixels. */
export function sharpen(canvas: HTMLCanvasElement): { pen: CanvasRenderingContext2D; width: number; height: number } {
  const { clientWidth: width, clientHeight: height } = canvas
  const scale = devicePixelRatio
  const [w, h] = [Math.round(width * scale), Math.round(height * scale)]
  if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h]
  const pen = canvas.getContext('2d')!
  pen.setTransform(scale, 0, 0, scale, 0, 0)
  pen.clearRect(0, 0, width, height)
  return { pen, width, height }
}
