import recipes from './blends.json'

/**
 * Voices that the house model does not come with, mixed from the ten it has:
 * how much of each of them, in their order. More than one and less than zero is
 * allowed, and that is what takes a voice beyond the ten. They belong to nobody.
 */
export const BLENDS: number[][] = recipes

const HEAD = 48

/**
 * Adds the mixed voices to the file of the house model, behind its own. The file
 * has six numbers that say how many voices there are and how big, then the
 * sound of every voice, then the rhythm of every voice. Engine.java does the same.
 */
export function withBlends(file: Uint8Array, blends = BLENDS): Uint8Array {
  const from = new DataView(file.buffer, file.byteOffset, file.byteLength)
  const sizes = Array.from({ length: 6 }, (_, i) => Number(from.getBigInt64(i * 8, true)))
  const [count, a, b, again, c, d] = sizes as [number, number, number, number, number, number]
  const parts = [a * b, c * d]
  if (count !== again || file.length !== HEAD + count * (parts[0]! + parts[1]!) * 4) throw new Error('The file of the voices is damaged.')
  const all = count + blends.length
  const out = new Uint8Array(HEAD + all * (parts[0]! + parts[1]!) * 4)
  const to = new DataView(out.buffer)
  ;[all, a, b, all, c, d].forEach((size, i) => to.setBigInt64(i * 8, BigInt(size), true))
  let read = HEAD
  let write = HEAD
  for (const size of parts) {
    out.set(file.subarray(read, read + count * size * 4), write)
    write += count * size * 4
    for (const blend of blends) {
      for (let i = 0; i < size; i++) {
        let sum = 0
        for (let voice = 0; voice < count; voice++) sum += (blend[voice] ?? 0) * from.getFloat32(read + (voice * size + i) * 4, true)
        to.setFloat32(write, sum, true)
        write += 4
      }
    }
    read += count * size * 4
  }
  return out
}
