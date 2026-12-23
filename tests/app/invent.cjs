/** A voice that nobody has, used for Hindi. */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const HINDI = 'नमस्ते, आज मौसम बहुत अच्छा है और हम घूमने जा रहे हैं।'

module.exports = async ({ run, until, shot, log, wait, work, hears }) => {
  await run(`document.querySelector('[data-page=voices]').click(); document.getElementById('invent').click()`)
  log(`invented after ${(await until(`!document.getElementById('keeper').hidden`)).toFixed(1)}s:`, await run(`return document.getElementById('sample-said').textContent`))
  await wait(200)
  await shot('voices-invented')
  await run(`document.getElementById('voice-name').value = 'Asha'; document.querySelector('#keeper .main').click()`)
  await until(`!document.getElementById('speak').hidden`)
  assert.equal(await run(`return document.getElementById('voice').selectedOptions[0].textContent`), 'Asha')
  await run(`const text = document.getElementById('text'); text.value = '${HINDI}'; text.dispatchEvent(new Event('input')); document.getElementById('play').click()`)
  log(`Hindi after ${(await until(`!document.getElementById('save-sound').disabled`)).toFixed(1)}s`)
  await run(`document.getElementById('save-sound').click()`)
  for (let i = 0; i < 40 && !fs.readdirSync(work).some((one) => one.endsWith('.wav')); i++) await wait(50)
  await wait(200)
  const saved = fs.readdirSync(work).find((one) => one.endsWith('.wav'))
  fs.copyFileSync(path.join(work, saved), path.join(__dirname, '../../bench/out/app-hindi.wav'))
  await hears(path.join(work, saved), HINDI, 'devanagari')
}
