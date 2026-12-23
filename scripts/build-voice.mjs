/**
 * Builds native/bin/calliope-voice.exe, the voice that can be cloned: npm run build:voice
 *
 * Fetches the compiler and the Vulkan tools first, about 300 MB. They are only
 * unpacked into bench/toolchain and never installed. The building itself is in
 * build-voice.sh. Needs git and uv.
 */
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const LLVM = {
  url: 'https://github.com/mstorsjo/llvm-mingw/releases/download/20261215/llvm-mingw-20261215-ucrt-x86_64.zip',
  sha: '3a8a99a53ba23f48e8f9c41214e3170a97aeb1b0b7d9dd2eb4e2c514669a2797'
}
const MSYS = 'https://repo.msys2.org/mingw/ucrt64/'
const PACKAGES = [
  ['mingw-w64-ucrt-x86_64-libgcc-16.2.0-8-any.pkg.tar.zst', '433e7e569d38ceae215c996aa60ed3c0a554c83e021799d942895ab2bf47f517'],
  ['mingw-w64-ucrt-x86_64-libstdc++-16.2.0-8-any.pkg.tar.zst', '6da2ca3989e0f9c35ba9e7caad102a4d616d579985c68dd0f03169c950a524af'],
  ['mingw-w64-ucrt-x86_64-libwinpthread-14.0.0.r777.g38da246f8-2-any.pkg.tar.zst', '521ff237e112e56378d0a29457e88dabdccc1d8d1718d26cd813ab22e25ea875'],
  ['mingw-w64-ucrt-x86_64-glslang-16.7.0-1-any.pkg.tar.zst', '28af68d03eb1464fd0c0b0cacc04526c23c20333c17d4ea27aa8b884dc07e891'],
  ['mingw-w64-ucrt-x86_64-spirv-headers-2~1.4.370.0-1-any.pkg.tar.zst', 'c5659aba47b431a99f17bfa61ff210e90fced07f2d6b48f0315d1690b0100bf3'],
  ['mingw-w64-ucrt-x86_64-spirv-tools-3~1.4.370.0-1-any.pkg.tar.zst', '84c13704bb9961326b32bbbf011c1d2288ac6b649ad28368eff44e88143f0450'],
  ['mingw-w64-ucrt-x86_64-vulkan-headers-1.4.317-1-any.pkg.tar.zst', '24ec8fce856cf51a55a7a71e7b979d440a6841b731d7321ea6ea38e88a3408da'],
  ['mingw-w64-ucrt-x86_64-vulkan-loader-1.4.317-2-any.pkg.tar.zst', 'a52f72d6e80ef4114db16cbfb53b6975af52d7b2fc116f548c27fd5daa6a60f3'],
  ['mingw-w64-ucrt-x86_64-shaderc-2026.5-1-any.pkg.tar.zst', '44a4d187c4bc5040ab69e0750af53acf620ea783b71d67bf7d720d590bbc1979']
]

const TOOLS = resolve('bench/toolchain')
const tar = join(process.env.SystemRoot ?? 'C:/Windows', 'System32', 'tar.exe')

function run(program, ...args) {
  const { status, error } = spawnSync(program, args, { stdio: 'inherit' })
  if (error || status) throw new Error(`${program} did not work: ${error?.message ?? `it ended with ${status}`}`)
}

async function unpack(url, sha, into, ...how) {
  console.log(`getting  ${url}`)
  const answer = await fetch(url.replaceAll('+', '%2B'))
  if (!answer.ok) throw new Error(`${answer.status} for ${url}`)
  const file = Buffer.from(await answer.arrayBuffer())
  if (createHash('sha256').update(file).digest('hex') !== sha) throw new Error(`${url} is not the file it should be`)
  mkdirSync(into, { recursive: true })
  const kept = join(TOOLS, 'download')
  writeFileSync(kept, file)
  run(tar, '-xf', kept, '-C', into, ...how)
  rmSync(kept)
}

if (!existsSync(join(TOOLS, 'llvm/bin/clang++.exe'))) await unpack(LLVM.url, LLVM.sha, join(TOOLS, 'llvm'), '--strip-components=1')
if (!existsSync(join(TOOLS, 'vk/ucrt64/bin/glslc.exe'))) {
  // shaderc comes last: it brings glslc, which tells the line above that all of them are there.
  for (const [name, sha] of PACKAGES) await unpack(MSYS + name, sha, join(TOOLS, 'vk'), 'ucrt64')
}

// The bash of Git, and not the one of Windows, which starts Linux.
const { stdout } = spawnSync('git', ['--exec-path'], { encoding: 'utf8' })
const bash = stdout && resolve(stdout.trim(), '../../../bin/bash.exe')
if (!bash || !existsSync(bash)) throw new Error('Git for Windows is needed: https://git-scm.com/download/win')
run(bash, 'scripts/build-voice.sh')
console.log(`It is ready, ${(readFileSync('native/bin/calliope-voice.exe').length / 1e6).toFixed(0)} MB.`)
