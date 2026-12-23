/** How many times a second the loudest moment of a sound is kept, to draw it. */
export const PEAKS = 40

interface Loud {
  seconds: number
  pause: number
  take?: { peaks: Float32Array }
}

/** How loud it is, 0 to 1, during `span` seconds from a moment before or after the start of a line. */
export function levelAt(bars: Loud[], line: number, at: number, span: number): number {
  // While the text is edited, there are no lines.
  if (line >= bars.length) return 0
  while (at < 0 && line > 0) at += bars[--line]!.seconds + bars[line]!.pause
  while (line < bars.length - 1 && at >= bars[line]!.seconds + bars[line]!.pause) at -= bars[line]!.seconds + bars[line++]!.pause
  const peaks = bars[line]?.take?.peaks
  if (!peaks || at < 0) return 0
  let loudest = 0
  for (let i = Math.floor(at * PEAKS); i < (at + span) * PEAKS; i++) loudest = Math.max(loudest, peaks[i] ?? 0)
  return loudest
}
