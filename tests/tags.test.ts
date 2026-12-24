import { describe, expect, it } from 'vitest'
import { act, pitchOf } from '../src/shared/act'
import { placesOf, toLines } from '../src/shared/lines'
import { MENU, complaintAbout, stretchesOf, tagFor, withoutTags, type Mood } from '../src/shared/tags'

const said = (text: string) => toLines(text).map((line) => [line.mood?.name ?? line.reaction ?? '', line.text])

describe('directions in the text', () => {
  it('change the voice, and are not read aloud', () => {
    for (const mood of ['furious', 'excited', 'sarcastic', 'crying', 'worried']) {
      expect(said(`[${mood}] I didn't think you'd actually come back.`)).toEqual([[mood, "I didn't think you'd actually come back."]])
    }
  })

  it('work in the middle of a scene', () => {
    const scene =
      "[annoyed] [under his breath] Oh, you again... [sigh] Did you take care of that little problem I mentioned earlier? No, not yet? [rushed] All right, off you go. I don't have time to chitchat."
    expect(said(scene)).toEqual([
      ['annoyed, under his breath', 'Oh, you again...'],
      ['sigh', '[sigh]'],
      ['annoyed, under his breath', 'Did you take care of that little problem I mentioned earlier? No, not yet?'],
      ['rushed', "All right, off you go. I don't have time to chitchat."]
    ])
  })

  it('know every one in the menu', () => {
    for (const tag of MENU.flatMap(([, tags]) => tags)) expect(tagFor(tag), tag).not.toBeNull()
  })

  it('understand a part of a longer one', () => {
    expect(tagFor('nervous, trying to sound confident')).toMatchObject({ mood: { name: 'nervous' } })
    expect(tagFor('Low, threatening')).toMatchObject({ mood: { name: 'low, threatening' } })
    expect(tagFor('very sad')).toMatchObject({ mood: { name: 'sad' } })
  })

  it('leave other brackets alone', () => {
    const text = 'He said [sic] that the angry man [see page 12] was gone [3], and [the angry man] agreed.'
    expect(toLines(text)).toEqual([{ text, pause: 0 }])
    expect(complaintAbout('[sic] [3] [Smith 2004] [happy]')).toBe('')
    expect(complaintAbout('[happy] [recites a poem] Hello.')).toContain('do not know [recites a poem]')
    expect(withoutTags('[happy] நன்றி [1]').trim()).toBe('நன்றி [1]')
  })

  it('never read aloud a sound that the voices cannot make', () => {
    expect(said('Oh. [gulps] It is you.')).toEqual([
      ['', 'Oh.'],
      ['', 'It is you.']
    ])
    expect(complaintAbout('Oh. [gulps] It is you.')).toContain('cannot do [gulps]')
  })

  it('end with the paragraph, or with [normal]', () => {
    expect(said('[sad] He is gone. [normal] Now eat.\n\nIt was late.')).toEqual([
      ['sad', 'He is gone.'],
      ['', 'Now eat.'],
      ['', 'It was late.']
    ])
  })

  it('put silence where it is asked for', () => {
    const [first, second] = toLines('Wait. [pause] Now go.\n\n[long pause] Stop.')
    expect(first!.pause).toBeCloseTo(1.3)
    expect(second!.pause).toBeCloseTo(2.85)
    expect(toLines('[pause]')).toEqual([])
  })

  it('can stand alone, and are found again in the text', () => {
    expect(said('[laughs]')).toEqual([['laugh', '[laughs]']])
    const text = 'One. [laughs] Two.\n[sad] Three.'
    expect(placesOf(text, toLines(text)).map((at) => text[at])).toEqual(['O', '[', 'T', 'T'])
  })

  it('stay in the right order', () => {
    expect(stretchesOf('a [happy] b [laughs] c').stretches.map((one) => [one.text, one.mood?.name])).toEqual([['a', undefined], ['b', 'happy'], ['[laughs]', undefined], ['c', 'happy']])
  })
})

describe('acting', () => {
  const rate = 44100
  /** A hum with overtones, whose pitch goes up and down around 150. */
  const hum = (): Float32Array => {
    const out = new Float32Array(rate)
    let turn = 0
    for (let i = 0; i < out.length; i++) {
      turn += (150 * 2 ** (0.25 * Math.sin((2 * Math.PI * 2 * i) / rate))) / rate
      for (let k = 1; k < 12; k++) out[i]! += (0.2 / k) * Math.sin(2 * Math.PI * k * turn)
    }
    return out
  }
  const plain: Mood = { name: '', speed: 1, pitch: 0, melody: 1, volume: 1, breath: 0, tremble: 0, edge: 0 }
  const spread = (sound: Float32Array) => {
    const all = [...pitchOf(sound, rate)].filter(Boolean).sort((a, b) => a - b)
    return { middle: all[all.length >> 1] ?? 0, wide: Math.log2(all[Math.floor(all.length * 0.9)]! / all[Math.floor(all.length * 0.1)]!), voiced: all.length }
  }

  it('raises the pitch and keeps the length', () => {
    const higher = act(hum(), rate, { ...plain, pitch: 3 })
    expect(higher).toHaveLength(rate)
    expect(spread(higher).middle / spread(hum()).middle).toBeCloseTo(2 ** (3 / 12), 1)
  })

  it('leaves the beats of the voice in their places', () => {
    const before = hum()
    const after = act(before, rate, { ...plain, melody: 1.00001 })
    let wrong = 0
    let all = 0
    // Not the first and last moment, where the pitch cannot be seen yet.
    for (let i = rate * 0.1; i < rate * 0.9; i++) {
      wrong += (after[i]! - before[i]!) ** 2
      all += before[i]! ** 2
    }
    expect(wrong / all).toBeLessThan(0.01)
  })

  it('makes the melody flat or wide', () => {
    const { wide } = spread(hum())
    expect(spread(act(hum(), rate, { ...plain, melody: 0.3 })).wide).toBeLessThan(wide * 0.5)
    expect(spread(act(hum(), rate, { ...plain, melody: 1.5 })).wide).toBeGreaterThan(wide * 1.25)
  })

  it('has no voice left in a whisper', () => {
    expect(spread(act(hum(), rate, { ...plain, breath: 1 })).voiced).toBeLessThan(spread(hum()).voiced * 0.3)
  })

  it('never gets louder than a file can hold, and stands silence', () => {
    const loud = act(hum().map((x) => x * 2), rate, { ...plain, volume: 1.8, edge: 6, tremble: 1, pitch: 1, breath: 0.5 })
    expect(loud.every((x) => Math.abs(x) < 1)).toBe(true)
    for (const length of [0, 10, 5000]) expect(act(new Float32Array(length), rate, { ...plain, pitch: 2, breath: 0.4, tremble: 1, edge: 3 }).every((x) => x === 0)).toBe(true)
  })
})
