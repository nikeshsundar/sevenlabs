/**
 * Makes the app for Android: npm run android
 *
 * Needs a JDK, 17 or newer, and the Android SDK, whose folder is in ANDROID_HOME.
 * Everything else is fetched. The app ends up in dist, as calliope.v1.6.apk or whatever its version is.
 */
import { spawnSync } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const SHERPA = 'https://github.com/k2-fsa/sherpa-onnx/releases/download/v2.0.4/sherpa-onnx-2.0.4.aar'
const SHA = '1a0408dd0b315e20c2f7a340476c56e5581e923f44e0dc38e9f7750640905efc'
const LIBRARY = 'android/libs/sherpa-onnx.aar'
const windows = process.platform === 'win32'

function run(program, args, options = {}) {
  const { status, error } = spawnSync(program, args, { stdio: 'inherit', ...options })
  if (error || status) throw new Error(`${program} did not work: ${error?.message ?? `it ended with ${status}`}`)
}

const isWhole = () => existsSync(LIBRARY) && createHash('sha256').update(readFileSync(LIBRARY)).digest('hex') === SHA
if (!isWhole()) {
  console.log(`getting  ${SHERPA}`)
  const answer = await fetch(SHERPA)
  if (!answer.ok) throw new Error(`${answer.status} for ${SHERPA}`)
  mkdirSync('android/libs', { recursive: true })
  writeFileSync(LIBRARY, Buffer.from(await answer.arrayBuffer()))
  if (!isWhole()) throw new Error(`${SHERPA} is not the file it should be`)
}

// Android takes a new version only when it is signed with the same key as the
// one before. Keep android/calliope.jks and android/key.properties, and to yourself.
if (!existsSync('android/key.properties')) {
  const password = randomBytes(18).toString('base64url')
  const keytool = process.env.JAVA_HOME ? resolve(process.env.JAVA_HOME, 'bin/keytool') : 'keytool'
  run(keytool, ['-genkeypair', '-keystore', 'android/calliope.jks', '-storetype', 'PKCS12', '-alias', 'calliope', '-keyalg', 'RSA', '-keysize', '3072', '-validity', '10000', '-dname', 'CN=Calliope', '-storepass:env', 'CALLIOPE_KEY'], {
    env: { ...process.env, CALLIOPE_KEY: password }
  })
  writeFileSync('android/key.properties', `file=calliope.jks\nalias=calliope\npassword=${password}\n`, { mode: 0o600 })
}

run(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--config', 'vite.phone.config.ts'])
run(windows ? 'gradlew.bat' : './gradlew', process.argv.length > 2 ? process.argv.slice(2) : ['assembleRelease'], { cwd: 'android', shell: windows })
const made = 'android/app/build/outputs/apk/release/app-release.apk'
if (existsSync(made)) {
  mkdirSync('dist', { recursive: true })
  const version = /versionName '([^']+)'/.exec(readFileSync('android/app/build.gradle', 'utf8'))[1]
  const app = `dist/calliope.v${version}.apk`
  copyFileSync(made, app)
  console.log(`${app} is ready, ${(statSync(made).size / 1e6).toFixed(0)} MB.`)
}
