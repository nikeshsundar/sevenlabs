/** Which model understands Tamil and Hindi? The sentences are known. */
const path = require('node:path'), s = require('sherpa-onnx-node')
const at = (...p) => path.join(__dirname, '..', 'models', ...p)
const SAID = { 'app-tamil': ['ta', 'வணக்கம், இன்று வானிலை மிகவும் நன்றாக இருக்கிறது.'], 'app-hindi': ['hi', 'नमस्ते, आज मौसम बहुत अच्छा है और हम घूमने जा रहे हैं।'], 'app-studio': ['en', 'The lamps are lit, and there is a story to tell. Sit down, there is plenty of time.'] }
const letters = (t) => [...t.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '')]
const wrong = (a, b) => { let row = b.map((_, i) => i + 1); a.forEach((x, i) => { let last = i; let left = i + 1; row = b.map((y, j) => { const v = Math.min(row[j] + 1, left + 1, last + (x === y ? 0 : 1)); last = row[j]; left = v; return v }) }); return row.at(-1) / b.length }
const base = { featConfig: { sampleRate: 16000, featureDim: 80 } }
const run = (name, make) => {
  let t = performance.now(); let r = make('en')
  console.log(`${name}: loads in ${((performance.now() - t) / 1000).toFixed(1)}s`)
  for (const [file, [lang, text]] of Object.entries(SAID)) {
    if (name === 'whisper') r = make(lang)
    const wave = s.readWave(path.join(__dirname, 'out', `${file}.wav`)), stream = r.createStream()
    stream.acceptWaveform(wave)
    t = performance.now(); r.decode(stream)
    const got = r.getResult(stream)
    console.log(`  ${file}: ${(wave.samples.length / wave.sampleRate).toFixed(1)}s heard in ${((performance.now() - t) / 1000).toFixed(1)}s, ${(100 * wrong(letters(got.text), letters(text))).toFixed(0)}% of letters wrong, times: ${got.timestamps?.length ?? 0}\n    ${got.text}`)
  }
}
const which = process.argv[2]
if (which === 'omni') run('omnilingual', () => new s.OfflineRecognizer({ ...base, modelConfig: { omnilingual: { model: at('omnilingual/model.int8.onnx') }, tokens: at('omnilingual/tokens.txt'), numThreads: 6, provider: 'cpu', debug: 0 } }))
else run('whisper', (language) => new s.OfflineRecognizer({ ...base, modelConfig: { whisper: { encoder: at('whisper/turbo-encoder.int8.onnx'), decoder: at('whisper/turbo-decoder.int8.onnx'), language, task: 'transcribe', tailPaddings: -1 }, tokens: at('whisper/turbo-tokens.txt'), numThreads: 6, provider: 'cpu', debug: 0 } }))
