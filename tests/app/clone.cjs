/** A voice from a file, in English and Tamil. */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const out = (name) => path.join(__dirname, '../../bench/out', name)

module.exports = async ({ run, until, shot, give, log, wait, work, hears }) => {
  const speak = async (text, name, ear) => {
    await run(`document.querySelector('[data-page=speak]').click(); const edit = document.getElementById('edit'); if (!edit.hidden) edit.click(); const text = document.getElementById('text'); text.value = ${JSON.stringify(text)}; text.dispatchEvent(new Event('input')); document.getElementById('play').click()`)
    const first = await until(`document.querySelector('.line.ready')`)
    const rest = await until(`!document.getElementById('save-sound').disabled`)
    log(`${name}: first line after ${first.toFixed(1)}s, all after ${(first + rest).toFixed(1)}s`)
    assert.equal(await run(`return document.querySelectorAll('.line.failed').length`), 0)
    await run(`document.getElementById('save-sound').click()`)
    await until(`document.getElementById('speak-status').textContent === 'Saved.' || document.getElementById('speak-status').textContent.includes(' of ')`)
    for (let i = 0; i < 40 && !fs.readdirSync(work).some((one) => one.endsWith('.wav')); i++) await wait(50)
    const saved = fs.readdirSync(work).find((one) => one.endsWith('.wav'))
    fs.copyFileSync(path.join(work, saved), out(`app-${name}.wav`))
    fs.rmSync(path.join(work, saved))
    await hears(out(`app-${name}.wav`), text, ear)
    await run(`document.querySelector('[data-page=speak]').click()`)
  }

  await run(`document.querySelector('[data-page=voices]').click()`)
  await shot('voices-empty')
  await give('voice-file', path.join(__dirname, '../../bench/src/omnivoice.cpp/examples/freeman.wav'))
  log(`sample found after ${(await until(`!document.getElementById('keeper').hidden`)).toFixed(1)}s`)
  assert.equal(await run(`return document.getElementById('sample-said').textContent`), 'If you go into different cultures, they have different concepts of creation.')
  await shot('voices-keep')

  // Without the consent there is no voice.
  await run(`document.querySelector('#keeper .main').click()`)
  await wait(200)
  assert.equal(await run(`return document.getElementById('keeper').hidden`), false)
  await run(`document.getElementById('voice-name').value = 'Test voice'; document.getElementById('consent').click(); document.querySelector('#keeper .main').click()`)
  await until(`!document.getElementById('speak').hidden`)
  assert.equal(await run(`return document.getElementById('voice').selectedOptions[0].textContent`), 'Test voice')

  await speak('The lamps are lit, and there is a story to tell. Sit down, there is plenty of time.', 'studio', 'europe')
  await shot('speak-own')
  await speak('வணக்கம், இன்று வானிலை மிகவும் நன்றாக இருக்கிறது.', 'tamil', 'tamil')
  await shot('speak-own-tamil')

  // Rename and delete, which asks twice.
  await run(`document.querySelector('[data-page=voices]').click()`)
  await shot('voices-one')
  const press = (name) => run(`[...document.querySelectorAll('#own button')].find((one) => one.textContent === '${name}').click()`)
  await press('Rename')
  await run(`const field = document.querySelector('#own input'); field.value = 'Better name'; field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))`)
  await until(`document.querySelector('#own .called').textContent === 'Better name'`)
  await press('Delete')
  assert.equal(await run(`return document.querySelectorAll('#own .called').length`), 1)
  await press('Delete for good')
  await until(`document.querySelectorAll('#own .called').length === 0`)
  assert.equal(await run(`return document.getElementById('voice').value`), 'house-0')
}
