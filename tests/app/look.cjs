/** Pictures of every page, for the eye: CALLIOPE_THEME=light npm run test:app -- look */
module.exports = async ({ run, until, shot, wait, window }) => {
  const theme = process.env.CALLIOPE_THEME ?? 'system'
  await shot(`look-${theme}-empty`)
  await run(`document.getElementById('example').click()`)
  await until(`!document.getElementById('save-sound').disabled`)
  await wait(700)
  await shot(`look-${theme}-speak`)
  await run(`const voice = document.getElementById('voice'); voice.value = 'house-8'; voice.dispatchEvent(new Event('change'))`)
  await until(`!document.getElementById('save-sound').disabled`)
  await wait(1200)
  await shot(`look-${theme}-speak-2`)
  await run(`if (document.getElementById('play').textContent === 'Pause') document.getElementById('play').click()`)
  for (const page of ['voices', 'transcribe', 'dictate']) {
    await run(`document.querySelector('[data-page=${page}]').click()`)
    await wait(400)
    await shot(`look-${theme}-${page}`)
  }
  await run(`document.querySelector('[data-page=voices]').click(); document.getElementById('maker').scrollIntoView()`)
  await wait(300)
  await shot(`look-${theme}-maker`)
  // The smallest window there can be.
  window.setSize(900, 600)
  await run(`document.querySelector('[data-page=speak]').click()`)
  await wait(500)
  await shot(`look-${theme}-small`)
  await run(`document.querySelector('[data-page=voices]').click()`)
  await wait(300)
  await shot(`look-${theme}-small-voices`)
}
