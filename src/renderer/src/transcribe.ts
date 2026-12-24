import { wasStopped, type SoundData } from '../../shared/bridge'
import { EAR_RATE } from '../../shared/ear'
import { toCaptions, toSrt, type Caption } from '../../shared/words'
import { decode, player } from './audio'
import { $, clock, make, why } from './dom'
import { state } from './state'

const status = $('hear-status')
const progress = $<HTMLProgressElement>('hear-progress')
const choose = $<HTMLButtonElement>('choose-file')
const stop = $<HTMLButtonElement>('hear-stop')
const input = $<HTMLInputElement>('sound-file')
const list = $('captions')
const play = $<HTMLButtonElement>('heard-play')

let captions: Caption[] = []
let sound: SoundData | null = null
let title = ''
let job: string | null = null
let playing = false
let resumeAt = 0
let frame = 0

/** Opens a file, or takes what was just recorded. */
export async function transcribe(file: File | (SoundData & { name: string }) | undefined): Promise<void> {
  input.value = ''
  if (!file || job) return
  player.stop()
  $('heard').hidden = true
  $('drop').hidden = false
  resumeAt = 0
  const id = crypto.randomUUID()
  job = id
  choose.hidden = true
  title = file.name.replace(/\.\w+$/, '')
  status.textContent = `Opening ${file.name}…`
  try {
    sound = file instanceof File ? await decode(file, EAR_RATE) : file
    const long = clock(sound.samples.length / EAR_RATE)
    status.textContent = `Listening to ${file.name} (${long})…`
    progress.value = 0
    progress.hidden = stop.hidden = false
    captions = toCaptions(await window.calliope.hear(id, sound.samples))
    status.textContent = captions.length ? '' : 'I did not hear any words in it.'
    if (captions.length) showCaptions()
  } catch (error) {
    status.textContent = wasStopped(error) ? '' : why(error)
  }
  job = null
  choose.hidden = false
  progress.hidden = stop.hidden = true
}

function showCaptions(): void {
  $('heard-name').textContent = title
  list.replaceChildren(
    ...captions.map((caption) => {
      const row = make('li')
      const time = make('button', clock(caption.from), 'time')
      time.ariaLabel = `Play from ${clock(caption.from)}`
      time.onclick = () => playFrom(caption.from)
      const words = make('span', caption.text, 'script')
      words.contentEditable = 'plaintext-only'
      words.spellcheck = false
      words.role = 'textbox'
      words.ariaLabel = 'Text, can be corrected'
      words.oninput = () => (caption.text = words.textContent.replace(/\s+/g, ' ').trim())
      row.append(time, words)
      return row
    })
  )
  $('drop').hidden = true
  $('heard').hidden = false
}

function playFrom(from: number): void {
  if (!sound) return
  const over = (): void => {
    playing = false
    play.textContent = 'Play'
  }
  resumeAt = from
  player.play(sound, {
    from,
    ended: () => {
      resumeAt = 0
      over()
    },
    stopped: over
  })
  playing = true
  play.textContent = 'Pause'
  // Another place may have been playing until now, and is still being followed.
  cancelAnimationFrame(frame)
  frame = requestAnimationFrame(follow)
}

function follow(): void {
  if (!playing) return
  resumeAt = player.place
  let now = captions.findLastIndex((caption) => caption.from <= resumeAt + 0.05)
  if (now >= 0 && resumeAt > captions[now]!.to + 0.5) now = -1
  for (const [i, row] of [...list.children].entries()) row.classList.toggle('now', i === now)
  frame = requestAnimationFrame(follow)
}

/** Sentences that belong together in one paragraph, a new one after a longer silence. */
function asText(): string {
  let text = ''
  captions.forEach((caption, i) => {
    if (!caption.text) return
    const gap = i ? caption.from - captions[i - 1]!.to : 0
    text += `${text ? (gap > 1.5 ? '\n\n' : ' ') : ''}${caption.text}`
  })
  return `${text}\n`
}

async function save(kind: string, content: string): Promise<void> {
  try {
    await window.calliope.save(`${title}.${kind}`, content)
  } catch (error) {
    $('heard-name').textContent = `Could not save it. ${why(error)}`
  }
}

export function startTranscribe(): void {
  choose.onclick = () => input.click()
  input.onchange = () => void transcribe(input.files?.[0])
  stop.onclick = () => job && window.calliope.stop(job)
  window.calliope.onStep((id, part) => {
    if (id === job) progress.value = part
  })
  play.onclick = () => (playing ? player.stop() : playFrom(resumeAt))
  const copy = $<HTMLButtonElement>('copy-text')
  copy.onclick = () => {
    window.calliope.copy(asText())
    copy.textContent = 'Copied'
    setTimeout(() => (copy.textContent = 'Copy text'), 1500)
  }
  $('save-text').onclick = () => void save('txt', asText())
  $('save-srt').onclick = () => void save('srt', toSrt(captions.filter((caption) => caption.text)))
  $('another-file').onclick = () => {
    player.stop()
    sound = null
    resumeAt = 0
    $('heard').hidden = true
    $('drop').hidden = false
  }
  const page = $('transcribe')
  const drop = $('drop')
  page.ondragover = (event) => {
    event.preventDefault()
    drop.classList.add('over')
  }
  page.ondragleave = () => drop.classList.remove('over')
  page.ondrop = (event) => {
    event.preventDefault()
    drop.classList.remove('over')
    if (!drop.hidden) void transcribe(event.dataTransfer?.files[0])
  }
  state.addEventListener('page', () => playing && player.stop())
}
