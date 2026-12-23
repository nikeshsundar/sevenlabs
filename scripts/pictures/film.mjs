/**
 * Turns the frames that tests/app/film.cjs took into docs/calliope.webp, which
 * plays inside the README, and docs/calliope.mp4, which has the sound.
 * Needs ffmpeg: on the PATH, or named by the variable FFMPEG.
 */
import { spawnSync } from 'node:child_process'
import { readFileSync, statSync, writeFileSync } from 'node:fs'

const FOLDER = 'bench/out/film'
const { rate, frames, sounds } = JSON.parse(readFileSync(`${FOLDER}/sounds.json`, 'utf8'))

// Every sound goes to the moment it was played, from where it was played.
const HZ = 48_000
const all = new Float32Array(Math.ceil((frames / rate) * HZ))
for (const { at, from, until, rate: own, samples } of sounds) {
  const start = Math.round(at * HZ)
  const end = Math.min(all.length, Math.round(until * HZ))
  for (let i = Math.max(0, start); i < end; i++) {
    const place = ((i - start) / HZ + from) * own
    const k = Math.floor(place)
    const x = (samples[k] ?? 0) + ((samples[k + 1] ?? 0) - (samples[k] ?? 0)) * (place - k)
    // No click where a voice is cut off.
    all[i] += (x / 32767) * Math.min(1, (end - i) / (HZ * 0.06))
  }
}
const pcm = new Int16Array(all.length)
all.forEach((x, i) => (pcm[i] = Math.max(-1, Math.min(1, x)) * 32767))
writeFileSync(`${FOLDER}/sound.pcm`, Buffer.from(pcm.buffer))

const run = (...args) => {
  const { status, stderr, error } = spawnSync(process.env.FFMPEG ?? 'ffmpeg', ['-y', '-loglevel', 'error', ...args], { encoding: 'utf8' })
  if (error || status) throw new Error(stderr || String(error))
}
const pictures = ['-framerate', String(rate), '-i', `${FOLDER}/%04d.jpg`]
run(...pictures, '-f', 's16le', '-ar', String(HZ), '-ac', '1', '-i', `${FOLDER}/sound.pcm`, '-vf', 'scale=1280:-2:flags=lanczos:out_range=tv', '-color_range', 'tv', '-c:v', 'libx264', '-crf', '20', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-shortest', '-movflags', '+faststart', 'docs/calliope.mp4')
run(...pictures, '-vf', `fps=${rate / 2},scale=1120:-2:flags=lanczos`, '-c:v', 'libwebp_anim', '-quality', '72', '-compression_level', '5', '-loop', '0', 'docs/calliope.webp')
for (const name of ['calliope.mp4', 'calliope.webp']) console.log(name, `${(statSync(`docs/${name}`).size / 1e6).toFixed(1)} MB`)
