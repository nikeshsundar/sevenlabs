const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

module.exports = async (harness) => {
  const { run, until, shot, give, log, work } = harness
  await run(`document.querySelector('[data-page=transcribe]').click()`)
  await shot('transcribe-empty')
  await give('sound-file', path.join(__dirname, '../../bench/src/omnivoice.cpp/examples/freeman.wav'))
  log(`done after ${(await until(`!document.getElementById('heard').hidden`)).toFixed(1)}s`)
  await run(`document.getElementById('heard-play').click()`)
  await harness.wait(2500)
  await shot('transcribe')
  await run(`document.getElementById('heard-play').click(); const words = document.querySelector('.captions .script'); words.textContent = 'Corrected by hand.'; words.dispatchEvent(new Event('input')); document.getElementById('save-srt').click(); document.getElementById('copy-text').click()`)
  await harness.wait(500)
  const srt = fs.readFileSync(path.join(work, 'freeman.srt'), 'utf8')
  log(`\n${srt}`)
  assert.match(srt, /^1\n00:00:0\d,\d{3} --> 00:00:0\d,\d{3}\nCorrected by hand\.\n\n2\n/)
  assert.match(harness.copied, /^Corrected by hand\. /)

  // Something without sound says so, and the page can be used again.
  await run(`document.getElementById('another-file').click()`)
  await give('sound-file', __filename)
  await until(`document.getElementById('hear-status').textContent.includes('cannot find any sound')`)
  assert.equal(await run(`return document.getElementById('choose-file').hidden`), false)
}
