/** A voice from the (pretend) microphone. */
const assert = require('node:assert/strict')

module.exports = async ({ run, until, shot, log, wait }) => {
  await run(`document.querySelector('[data-page=voices]').click(); document.getElementById('record').click()`)
  log(`recording after ${(await until(`document.getElementById('maker-status').textContent.startsWith('Recording')`)).toFixed(1)}s`)
  await wait(14_000)
  await shot('voices-recording')
  await run(`document.getElementById('record').click()`)
  log(`sample found after ${(await until(`!document.getElementById('keeper').hidden || !/^(Recording|Listening|$)/.test(document.getElementById('maker-status').textContent)`)).toFixed(1)}s`)
  log(await run(`return [document.getElementById('sample-said').textContent, document.getElementById('advice').textContent, document.getElementById('maker-status').textContent]`))
  assert.match(await run(`return document.getElementById('sample-said').textContent`), /[.?!]$/)
}
