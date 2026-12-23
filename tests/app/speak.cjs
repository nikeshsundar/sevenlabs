const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const TEXT = `The harbour wakes up slowly, long before the first boats come home. A woman in a yellow coat unlocks the bakery and hums a tune.

By seven the whole street smells of bread. Even the gulls seem to be in a good mood, and nobody is in a hurry.`

module.exports = async ({ run, until, shot, log, wait, work, hears }) => {
  await shot('speak-empty')
  await run(`const text = document.getElementById('text'); text.focus(); text.value = ${JSON.stringify(TEXT)}; text.dispatchEvent(new Event('input'))`)
  await shot('speak-write')
  // Nobody types this in less time, and the voice is loading meanwhile.
  await wait(6000)
  await run(`document.getElementById('play').click()`)
  log(`first line playing after ${(await until(`document.getElementById('play').textContent === 'Pause' && document.querySelector('.line.ready')`)).toFixed(1)}s`)
  await wait(900)
  await shot('speak-first')
  log(`all lines ready after ${(await until(`!document.getElementById('save-sound').disabled`)).toFixed(1)}s more`)
  await shot('speak-ready')

  // Another reading replaces one line and leaves the others alone.
  await run(`document.getElementById('again').click()`)
  assert.equal(await run(`return document.querySelectorAll('.line').length - document.querySelectorAll('.line.ready').length`), 1)
  await until(`!document.getElementById('save-sound').disabled`)

  await run(`document.getElementById('play').click()`)
  assert.equal(await run(`return document.getElementById('play').textContent`), 'Play')
  await run(`document.getElementById('save-sound').click()`)
  await until(`document.getElementById('speak-status').textContent === 'Saved.'`)
  const saved = fs.readdirSync(work).find((name) => name.endsWith('.wav'))
  log('saved', saved, fs.statSync(path.join(work, saved)).size, 'bytes')
  fs.copyFileSync(path.join(work, saved), path.join(__dirname, '../../bench/out/app-speak.wav'))

  await hears(path.join(work, saved), TEXT, 'europe')
  await run(`document.querySelector('[data-page=speak]').click()`)

  // Pressing a voice pauses the reading, so that its hello can be heard.
  await run(`document.getElementById('play').click()`)
  assert.equal(await run(`return document.getElementById('play').textContent`), 'Pause')
  await run(`document.querySelector('[data-page=voices]').click(); document.querySelector('[data-voice=house-3]').click()`)
  await until(`document.querySelector('.tile.speaking')`)
  await wait(3000)
  assert.equal(await run(`return document.getElementById('play').textContent`), 'Play')
  assert.equal(await run(`return document.getElementById('voice').value`), 'house-3')
  await run(`document.querySelector('[data-page=speak]').click()`)

  // A house voice does not know Tamil, and says so.
  await run(`document.getElementById('edit').click(); const text = document.getElementById('text'); text.value = 'வணக்கம், எப்படி இருக்கிறீர்கள்?'; text.dispatchEvent(new Event('input')); document.getElementById('play').click()`)
  await wait(200)
  assert.match(await run(`return document.getElementById('speak-status').textContent`), /does not speak Tamil/)
  assert.equal(await run(`return document.getElementById('lang').value`), 'ta')
  await shot('speak-tamil')
}
