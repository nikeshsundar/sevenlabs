/** Takes the pictures of the README that are not the app: npx electron scripts/pictures/make.cjs */
const { app, BrowserWindow } = require('electron')
const fs = require('node:fs')
const path = require('node:path')

app.commandLine.appendSwitch('force-device-scale-factor', '1')
app.whenReady().then(async () => {
  for (const [name, width, height] of [['banner', 1536, 640]]) {
    const window = new BrowserWindow({ width, height, useContentSize: true, x: -4000, y: 0, show: false, frame: false, transparent: true })
    await window.loadFile(path.join(__dirname, `${name}.html`))
    window.showInactive()
    await window.webContents.executeJavaScript(`Promise.all([document.fonts.ready, ...[...document.images].map((one) => one.decode())]).then(() => new Promise((done) => setTimeout(done, 300)))`)
    fs.writeFileSync(path.join(__dirname, '../../docs', `${name}.png`), (await window.webContents.capturePage()).toPNG())
  }
  app.quit()
})
