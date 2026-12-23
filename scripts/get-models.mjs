/**
 * Downloads the voices and listening models into models/: npm run models
 *
 * About 3.3 GB. What is already there and whole is left alone.
 */
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream, existsSync, mkdirSync, renameSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'

const SHERPA = 'https://github.com/k2-fsa/sherpa-onnx/releases/download'
const OMNI = 'https://huggingface.co/Serveurperso/OmniVoice-GGUF/resolve/361609388ae572a820d085185bbbe2a2aac4b30e'

/** `check` is the largest file: when that one is right, the archive was. */
const MODELS = [
  { url: `${SHERPA}/tts-models/sherpa-onnx-supertonic-3-tts-int8-2026-05-11.tar.bz2`, into: 'supertonic', check: 'supertonic/vector_estimator.int8.onnx', sha: '20cd86fa5c6effedfda0e7cffe5b0569ca401c440a0c3a1d72bf39286c0db3fd' },
  { url: `${SHERPA}/asr-models/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8.tar.bz2`, into: 'parakeet', check: 'parakeet/encoder.int8.onnx', sha: '269c3819b33395c9a85b68afa6378d76cb52ccb2f38cb9e657285c23e0a1ebe8' },
  { url: `${SHERPA}/asr-models/sherpa-onnx-omnilingual-asr-1600-languages-1B-ctc-v2-int8-2026-02-05.tar.bz2`, into: 'omnilingual', check: 'omnilingual/model.int8.onnx', sha: '8af72da192fc2c8567c328d4f8059bdf47f182a0369077893c295ef39740c637' },
  { url: `${OMNI}/omnivoice-base-Q4_K_M.gguf`, check: 'omnivoice/omnivoice-base-Q4_K_M.gguf', sha: '4836ba5affcb83c04d08b3e96b6e48ac839947ee3864188739807b68e0e159c6' },
  { url: `${OMNI}/omnivoice-tokenizer-Q8_0.gguf`, check: 'omnivoice/omnivoice-tokenizer-Q8_0.gguf', sha: '75204fa566a8e30984e7a1066da6557184c9fd099c8f1bc0cb5b9415edfec255' },
  { url: `${SHERPA}/speech-enhancement-models/dpdfnet2_48khz_hr.onnx`, check: 'denoise-48k.onnx', sha: '0b399f8a58dc4d70d8cd97541f5c39869406145193b957d00a03b66070944928' }
]

const place = (name) => join('models', name)

async function isWhole({ check, sha }) {
  if (!existsSync(place(check))) return false
  const hash = createHash('sha256')
  await pipeline(createReadStream(place(check)), hash)
  return hash.digest('hex') === sha
}

for (const model of MODELS) {
  if (await isWhole(model)) {
    console.log(`have     ${model.check}`)
    continue
  }
  console.log(`getting  ${model.url}`)
  const answer = await fetch(model.url)
  if (!answer.ok) throw new Error(`${answer.status} for ${model.url}`)
  const target = place(model.into ? `${model.into}.tar.bz2` : model.check)
  mkdirSync(dirname(target), { recursive: true })
  await pipeline(Readable.fromWeb(answer.body), createWriteStream(`${target}.part`))
  renameSync(`${target}.part`, target)
  if (model.into) {
    mkdirSync(place(model.into), { recursive: true })
    // Windows has its own tar, which understands bz2 and Windows paths.
    const tar = process.platform === 'win32' ? join(process.env.SystemRoot, 'System32', 'tar.exe') : 'tar'
    const { status } = spawnSync(tar, ['-xjf', target, '-C', place(model.into), '--strip-components=1'], { stdio: 'inherit' })
    if (status) throw new Error(`Could not unpack ${target}`)
    rmSync(target)
  }
  if (!(await isWhole(model))) throw new Error(`${model.check} is damaged. Delete it and try again.`)
}
// Needs uv, like the build of the studio voice.
const { status } = spawnSync('uv', ['run', '--no-project', '--with', 'onnx', 'scripts/make-ears.py'], { stdio: 'inherit' })
if (status) throw new Error('Could not prepare the listening model. Is uv installed? https://docs.astral.sh/uv')
console.log('All models are there.')
