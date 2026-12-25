import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { toLines } from '../src/shared/lines'
import { breathAfter, gentle, NATURAL, NATURAL_CUT, paceOf } from '../src/shared/natural'
import { gunzipSync } from 'node:zlib'
import { dictionaryFrom, guesserFrom, Pronouncer, toBritish } from '../src/shared/pronounce'
import { asSpoken } from '../src/shared/spoken'
import { complaintAbout, tagFor } from '../src/shared/tags'

describe('numbers and signs in words', () => {
  it.each([
    ['Dr. Smith paid $42.50 on 3 March 2024, at 7:30 p.m.', 'Doctor Smith paid forty-two dollars and fifty cents on March third twenty twenty-four, at seven thirty p.m.'],
    ['At 6 a.m. we ran. At 6 a.m. We ran. I am 7.', 'At six a.m we ran. At six a.m. We ran. I am seven.'],
    ['It opens at 9:00 and closes at 17:05.', "It opens at nine o'clock and closes at seventeen oh five."],
    ['₹1,50,000 or Rs. 500 or $1 or $0.05 or £2 million', 'one lakh fifty thousand rupees or five hundred rupees or one dollar or five cents or two million pounds'],
    ['about 5-10% of 2,500 km in 30°C', 'about five to ten percent of two thousand five hundred kilometers in thirty degrees Celsius'],
    ['in 1905, 1984, 2007 and 2024, the 1990s and the 60s', 'in nineteen oh five, nineteen eighty-four, two thousand seven and twenty twenty-four, the nineteen nineties and the sixties'],
    ['the 1st, 2nd, 3rd, 12th, 20th and 21st', 'the first, second, third, twelfth, twentieth and twenty-first'],
    ['Chapter IV of World War II', 'Chapter four of World War two'],
    ['3/4, 24/7, 7/10, 2½', 'three quarters, twenty-four seven, seven out of ten, two and a half'],
    ['+91 98765 43210', 'plus nine one, nine eight seven six five, four three two one zero'],
    ['See https://www.example.com/news and mail a.b@example.org!', 'See example dot com slash news and mail a dot b at example dot org!'],
    ['-5 and 3.14 and 1,000,000 and 007', 'minus five and three point one four and one million and zero zero seven'],
    ['Tom & Jerry, 4K, B2B', 'Tom and Jerry, four K, B two B'],
    ['No numbers here, e.g. none.', 'No numbers here, for example none.']
  ])('%s', (text, words) => expect(asSpoken(text)).toBe(words))
})

const words = {
  a: 'A', b: 'bˈi', d: 'dˈi', f: 'ˈɛf', p: 'pˈi', s: 'ˈɛs', t: 'tˈi', u: 'jˈu', the: 'ði', to: 'tu', an: 'æn', and: 'ænd', i: 'ˈI', car: 'kˈɑɹ', apple: 'ˈæpᵊl', go: 'ɡˌO', eat: 'ˈit', book: 'bˈʊk', have: 'hæv', is: 'ɪz',
  music: 'mjˈuzɪk', new: 'nˈu', he: 'hi', in: 'ɪn', app: 'ˈæp', whats: 'wˌʌts', cat: 'kˈæt', box: 'bˈɑks', stop: 'stˈɑp', want: 'wˈɑnt', wait: 'wˈAt', live: 'lˈIv', stream: 'stɹˈim', india: 'ˈɪndiə', us: 'ʌs', over: 'ˈOvəɹ', it: 'ɪt', show: 'ʃˈO',
  she: 'ʃi',
  there: 'ðɛɹ',
  here: 'hˈɪɹ',
  nine: 'nˈIn',
  did: 'dˈɪd',
  not: 'nˌɑt',
  of: 'ʌv',
  read: 'ɹˈid',
  letter: 'lˈɛɾəɹ',
  our: 'ˌWəɹ',
  friends: 'fɹˈɛndz',
  close: 'klˈOs',
  door: 'dˈɔɹ',
  plan: 'plˈæn',
  deep: 'dˈip',
  voice: 'vˈYs',
  then: 'ðˈɛn',
  went: 'wˈɛnt',
  shop: 'ʃˈɑp',
  better: 'bˈɛɾəɹ',
  buttons: 'bˈʌtnz',
  two: 'tˈu',
  thirds: 'θˈɜɹdz',
  well: 'wˈɛl',
  worn: 'wˈɔɹn',
  lives: 'lˈIvz',
  button: 'bˈʌʔn',
  third: 'θˈɜɹd',
  use: 'jˈuz'
}
const bytes = readFileSync(resolve(__dirname, '../src/shared/letters.bin'))
const guess = guesserFrom(new Uint8Array(bytes).buffer)
const voice = new Pronouncer(dictionaryFrom(Object.entries(words).map(([word, said]) => `${word} ${[...said].join(' ')}`).join('\n')), guess)

describe('how words are said', () => {
  it('fits the small words to what follows', () => {
    expect(voice.say('the car, the apple')).toBe('ðə kˈɑɹ, ði ˈæpᵊl')
    expect(voice.say('to go, to eat, a car')).toBe('tə ɡˌO, tʊ ˈit, ɐ kˈɑɹ')
  })

  it('tells words apart that are written the same', () => {
    expect(voice.say('I read the book. I have read it.')).toBe('ˌI ɹˈid ðə bˈʊk. ˌI hæv ɹˈɛd ɪt.')
    expect(voice.say('to record a new record')).toBe('tə ɹəkˈɔɹd ɐ nˈu ɹˈɛkəɹd')
    expect(voice.say('He used to live in India.')).toBe('hˌi jˈust tə lˈɪv ɪn ˈɪndiə.')
    expect(voice.say('The show is live.')).toContain('lˈIv.')
  })

  it('builds words from what it knows', () => {
    expect(voice.say('WhatsApp')).toBe('wˈʌtsˌæp')
    expect(voice.say('PDFs')).toBe('pˌidˌiˈɛfz')
    expect(voice.say("cats, boxes, stopped, wanted, waiting, the cat's")).toBe('kˈæts, bˈɑksᵻz, stˈɑpt, wˈɑntᵻd, wˈAɾɪŋ, ðə kˈæts')
    expect(voice.say('The US is it.')).toContain('jˌuˈɛs')
    expect(voice.say('GIVE IT TO US')).toMatch(/ˈʌs$/)
  })

  it('guesses the others, and never leaves a word out', () => {
    expect(voice.say('Nikesh')).toBe('nɪkˈAʃ')
    expect(guess('anthropic')).toBe('ænθɹˈɑpɪk')
    expect(guess('zomato')).toBe('zOmˈɑtO')
    for (const word of ['Priyanka', 'Swiggy', 'Müller', 'xyzzy', 'brrr', "D'Souza", 'q']) expect(voice.say(word)).toMatch(/[a-zA-Zɑ-ʷ]{1}/)
  })

  it('keeps marks and quotes, and drops what cannot be said', () => {
    expect(voice.say('"It is over..." he - I — go?!')).toBe('“ˌɪt ɪz ˈOvəɹ…” hi — ˌI — ɡˌO?!')
    expect(voice.say('* नमस्ते *')).toBe('')
  })

  it('makes pieces that the model can take, and loses nothing', () => {
    const text = 'The car is in India, and the cat is in the box. '.repeat(40)
    const pieces = voice.inPieces(text)
    expect(pieces.length).toBeGreaterThan(2)
    expect(pieces.every((one) => one.length <= 440)).toBe(true)
    expect(pieces.join(' ')).toBe(voice.say(text))
    expect(voice.inPieces('x'.repeat(10)).length).toBe(1)
  })
})

describe('in British English', () => {
  const london = new Pronouncer(dictionaryFrom(gunzipSync(readFileSync(resolve(__dirname, '../src/shared/british.txt.gz'))).toString()), guess, true)

  it('counts and names days as they do there', () => {
    expect(asSpoken('On 3 March 2024 or March 3', true)).toBe('On the third of March twenty twenty-four or the third of March')
    expect(asSpoken('the 3rd of March', true)).toBe('the third of March')
    expect(asSpoken('205, 1,005 and 2001', true)).toBe('two hundred and five, one thousand and five and two thousand and one')
    // The other accent stays as it was.
    expect(asSpoken('205 on 3 March')).toBe('two hundred five on March third')
  })

  it('uses its own words', () => {
    expect(london.say('Better water, a new car.')).toBe('bˈɛtə wˈɔːtə, ɐ njˈuː kˈɑː.')
    expect(london.say('I have read it to you. The Z.')).toMatch(/hav ɹˈɛd ɪt tə juː\. ðə zˈɛd\.$/)
    expect(london.say('laughed, boxes, watering')).toBe('lˈɑːft, bˈɒksɪz, wˈɔːtəɹɪŋ')
  })

  it('turns American guesses into British ones', () => {
    expect(toBritish('zOmˈɑtO', 'zomato')).toBe('zQmˈɒtQ')
    expect(toBritish('kˈɑɹtəɹ', 'karter')).toBe('kˈɑːtə')
    expect(toBritish('mˈɛɹi', 'mery')).toBe('mˈɛɹi')
    for (const word of ['Priyanka', 'Zomato', 'Flipkart', 'Swiggy', 'Nikesh']) expect(london.say(word)).not.toMatch(/[Oæɾᵻ]|ɹ(?![ˈˌ]?[aiuɑɒɔəɛɜɪʊʌAIQWY])/)
  })
})

describe('words with two pronunciations', () => {
  const said = (text: string): string => voice.say(text)

  it('knows the verb from the noun', () => {
    expect(said('She lived there. He lives here. Nine lives.')).toBe('ʃˌi lˈɪvd ðˈɛɹ. hˌi lˈɪvz hˈɪɹ. nˈIn lˈIvz.')
    expect(said('He did not use it. The use of it.')).toBe('hˌi dˈɪd nˌɑt jˈuz ɪt. ðə jˈus ʌv ɪt.')
    expect(said('He read the letter. Did he read it?')).toBe('hˌi ɹˈɛd ðə lˈɛɾəɹ. dˈɪd hi ɹˈid ɪt?')
    expect(said('Our close friends. Close the door.')).toBe('ˌWəɹ klˈOs fɹˈɛndz. klˈOz ðə dˈɔɹ.')
    expect(said('An elaborate plan.')).toContain('əlˈæbəɹət')
    expect(said('A deep bass voice.')).toContain('bˈAs')
  })

  it('has a soft t in "waited", and "to a" as people say it', () => {
    expect(said('He waited, then went to a shop.')).toBe('hˌi wˈAɾᵻd, ðˈɛn wˈɛnt tə ɐ ʃˈɑp.')
  })

  it('writes both kinds of t as the model learned them', () => {
    expect(voice.inPieces('Better buttons')).toEqual(['bˈɛTəɹ bˈʌtnz'])
  })

  it('puts the weight on the longer half of a double word', () => {
    expect(said('two-thirds, well-worn')).toBe('tˌuθˈɜɹdz, wˌɛlwˈɔɹn')
  })
})

describe('the rhythm of a reader', () => {
  const story = Array.from({ length: 12 }, (_, i) => `This is the sentence with number ${i}, and it goes on for a while.`).join(' ')

  it('starts with a short line and goes on with longer ones', () => {
    const sizes = toLines(story, NATURAL_CUT).map((line) => line.text.length)
    expect(sizes[0]).toBeLessThan(100)
    expect(Math.min(...sizes.slice(2, -1))).toBeGreaterThanOrEqual(NATURAL_CUT.least)
    expect(Math.max(...sizes)).toBeLessThanOrEqual(NATURAL_CUT.most)
    expect(toLines(story, NATURAL_CUT).map((line) => line.text).join(' ')).toBe(story)
  })

  it('takes a deeper breath after more words, and none that a direction forbids', () => {
    expect(breathAfter('Short.', 0.4)).toBeLessThan(breathAfter('x'.repeat(250), 0.4))
    expect(breathAfter('x'.repeat(250), 0.15)).toBe(0.15)
  })

  it('slows down only the voices that hurry', () => {
    for (const { sid } of NATURAL) {
      expect(paceOf(sid!)).toBeGreaterThanOrEqual(0.85)
      expect(paceOf(sid!)).toBeLessThanOrEqual(1)
    }
  })
})

describe('the natural voices', () => {
  it('have names and places of their own', () => {
    expect(new Set(NATURAL.map((one) => one.sid)).size).toBe(NATURAL.length)
    expect(new Set(NATURAL.map((one) => one.id)).size).toBe(NATURAL.length)
  })

  it('tell that they cannot laugh, and bend less', () => {
    expect(complaintAbout('[laughs] Yes.', 'natural')).toContain('laughs')
    expect(complaintAbout('[laughs] Yes.', 'house')).toBe('')
    const tag = tagFor('excited')
    if (tag?.kind !== 'mood' || !tag.mood) throw new Error('no mood')
    expect(gentle(tag.mood)).toMatchObject({ pitch: 1, speed: 1.12 })
  })
})
