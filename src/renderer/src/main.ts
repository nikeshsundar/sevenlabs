import { startDictate } from './dictate'
import { startSpeak } from './speak'
import { startStage } from './stage'
import { show, startEars, state } from './state'
import { startTranscribe } from './transcribe'
import { startVoices } from './voices'

await state.load()
startStage()
startSpeak()
startVoices()
startTranscribe()
startDictate()
startEars()

for (const tab of document.querySelectorAll<HTMLElement>('nav button')) tab.onclick = () => show(tab.dataset.page!)
// A file that misses its place must not replace the page.
for (const kind of ['dragover', 'drop']) window.addEventListener(kind, (event) => event.preventDefault())
document.body.classList.add('loaded')
