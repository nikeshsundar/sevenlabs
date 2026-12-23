/** Hold, tap, and a window that changed in between. */
const assert = require('node:assert/strict')

const SPACE = 0x20

module.exports = async (harness) => {
  const { run, shot, log, wait, typed, held } = harness
  await run(`document.querySelector('[data-page=dictate]').click()`)
  await wait(300)
  await shot('dictate')
  const pill = () => harness.pill.webContents.executeJavaScript(`[document.body.dataset.state, document.getElementById('says').textContent]`)
  const pillSays = async (state) => {
    const started = performance.now()
    while ((await pill())[0] !== state) {
      if (performance.now() - started > 30_000) throw new Error(`The pill never came to ${state}: ${await pill()}`)
      await wait(20)
    }
    return ((performance.now() - started) / 1000).toFixed(2)
  }

  await wait(5000)
  held.add(SPACE)
  harness.press()
  harness.press()
  log(`listening after ${await pillSays('listening')}s`)
  await wait(6000)
  await shot('pill-listening', harness.pill)
  held.delete(SPACE)
  await pillSays('writing')
  const let_go = performance.now()
  while (!typed.length && performance.now() - let_go < 40_000) await wait(20)
  await wait(500)
  log(`typed after ${((performance.now() - let_go - 500) / 1000).toFixed(1)}s:`, typed.join(''))
  if (!typed.length) log('nothing was typed; the pill says', await pill(), 'copied:', harness.copied)
  assert.match(typed.join(''), /cultures|creation|afterlife|story/i)
  assert.equal(harness.pill.isVisible(), false)

  // A tap, then another window in front: the words are copied, not typed.
  typed.length = 0
  harness.press()
  log(`listening again after ${await pillSays('listening')}s`)
  await wait(5000)
  assert.equal((await pill())[0], 'listening')
  harness.front = 2
  harness.press()
  log(`note after ${await pillSays('note')}s:`, await pill(), harness.copied)
  assert.equal(typed.length, 0)
  assert.match(harness.copied ?? '', /\w+ \w+/)
  await shot('pill-note', harness.pill)
}
