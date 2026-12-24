import { pretty, toHotkey } from '../../shared/hotkey'
import { $, make } from './dom'
import { state } from './state'

const on = $<HTMLInputElement>('dictation-on')
const change = $<HTMLButtonElement>('hotkey')
const status = $('dictate-status')

let asking = false
/** Whether the keys are ours. Kept, so that the warning stays until it is no longer true. */
let works = true

function show(): void {
  const keys = pretty(state.settings.hotkey).split('+').map((key) => key.trim())
  $('hotkey-shown').replaceChildren(...keys.map((key) => make('kbd', key, key.length > 4 ? 'wide' : '')))
  on.checked = state.settings.dictation
  change.textContent = asking ? 'Press the new keys…' : 'Change the keys'
  if (!works && state.settings.dictation) status.textContent = `Another program already uses ${pretty(state.settings.hotkey)}. Choose other keys.`
  else status.textContent = ''
}

export function startDictate(): void {
  on.onchange = async () => {
    ;({ hotkeyWorks: works } = await state.change({ dictation: on.checked }))
    show()
  }
  change.onclick = () => {
    asking = !asking
    show()
  }
  change.onblur = () => {
    asking = false
    show()
  }
  change.onkeydown = async (event) => {
    if (!asking) return
    event.preventDefault()
    event.stopPropagation()
    if (['Control', 'Alt', 'Shift', 'Meta'].includes(event.key)) return
    if (event.key === 'Escape') {
      asking = false
      return show()
    }
    const hotkey = toHotkey(event)
    if (!hotkey) {
      status.textContent = 'Use Ctrl or Alt together with a letter, a number or the space bar. F1 to F24 work alone.'
      return
    }
    asking = false
    ;({ hotkeyWorks: works } = await state.change({ hotkey }))
    show()
  }
  // Tells right away when the keys are taken.
  void state.change({}).then(({ hotkeyWorks }) => {
    works = hotkeyWorks
    show()
  })
}
