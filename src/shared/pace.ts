/**
 * Milliseconds that people take for one letter, when they read aloud: the
 * middle of 40, 16 and 16 people of the FLEURS set (bench/pace.py, 2026-12-23).
 * The engine knows how long a letter of each script is beside a Latin one, so
 * the numbers are close together. Languages that were not measured get 70.
 */
const READING: Record<string, number> = { en: 70, ta: 66, hi: 93 }

/** Calmer than people read. At their own pace, a voice made by a machine sounds hurried. */
const CALM = 1.2

export const paceFor = (lang: string, speed: number): number => ((READING[lang] ?? 70) * CALM) / speed

/** The house voices take 74 ms by themselves, and this brings them to the same pace. */
export const houseSpeed = (speed: number): number => (speed * 74) / (70 * CALM)
