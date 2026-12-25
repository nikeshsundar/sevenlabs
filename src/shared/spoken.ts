/** Writes out what stands in a text as numbers and signs, the way somebody would read it aloud in English. */

const ONES = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ')
const TENS = '  twenty thirty forty fifty sixty seventy eighty ninety'.split(' ')
const GROUPS = ['', ' thousand', ' million', ' billion', ' trillion']
const ORDINALS: Record<string, string> = { one: 'first', two: 'second', three: 'third', five: 'fifth', eight: 'eighth', nine: 'ninth', twelve: 'twelfth' }
const MONTHS = 'January February March April May June July August September October November December'.split(' ')

const digits = (text: string): string => [...text].filter((one) => /\d/.test(one)).map((one) => ONES[+one]).join(' ')

/** "Two hundred and five", "the third of March". Set at the start of asSpoken, for all that it calls. */
let british = false

function below1000(n: number): string {
  if (n < 20) return ONES[n]!
  if (n < 100) return TENS[Math.floor(n / 10)]! + (n % 10 ? `-${ONES[n % 10]}` : '')
  return `${ONES[Math.floor(n / 100)]} hundred${n % 100 ? `${british ? ' and' : ''} ${below1000(n % 100)}` : ''}`
}

export function cardinal(n: number): string {
  if (n < 1000) return below1000(n)
  const groups: string[] = []
  if (british && n % 1000 && n % 1000 < 100) {
    groups.push(`and ${below1000(n % 1000)}`)
    n -= n % 1000
  }
  for (let i = 0; n > 0; i++, n = Math.floor(n / 1000)) if (n % 1000) groups.unshift(below1000(n % 1000) + GROUPS[i])
  return groups.join(' ')
}

export function ordinal(n: number): string {
  return cardinal(n).replace(/[a-z]+$/, (last) => ORDINALS[last] ?? (last.endsWith('y') ? `${last.slice(0, -1)}ieth` : `${last}th`))
}

/** 1984 is nineteen eighty-four, 1905 nineteen oh five, and 2007 two thousand seven. */
export function year(n: number): string {
  if (n % 1000 < 10) return cardinal(n)
  const rest = n % 100
  return `${cardinal(Math.floor(n / 100))} ${rest === 0 ? 'hundred' : rest < 10 ? `oh ${ONES[rest]}` : cardinal(rest)}`
}

/** 12,34,567 as it is counted in India. */
function indian(n: number): string {
  const parts: string[] = []
  for (const [size, name] of [[10_000_000, 'crore'], [100_000, 'lakh']] as const) {
    if (n >= size) parts.push(`${cardinal(Math.floor(n / size))} ${name}`)
    n %= size
  }
  if (n) parts.push(cardinal(n))
  return parts.join(' ')
}

const clock = (hour: number, minute?: number): string => `${cardinal(hour)}${minute === undefined ? '' : minute < 10 ? ` oh ${ONES[minute]}` : ` ${cardinal(minute)}`}`

/** Any number as it stands in the text, with commas and a point. */
function number(text: string): string {
  const [whole = '', part] = text.split('.')
  const plain = whole.replaceAll(',', '')
  const start = plain.length > 15 || /^0\d/.test(plain) ? digits(plain) : /^\d{1,2}(,\d\d)+,\d{3}$/.test(whole) ? indian(+plain) : cardinal(+plain)
  return part ? `${start} point ${digits(part)}` : start
}

const NUMBER = String.raw`\d+(?:,\d+)*(?:\.\d+)?`
const MONEY: Record<string, [string, string, string]> = {
  $: ['dollar', 'dollars', 'cent'],
  '€': ['euro', 'euros', 'cent'],
  '£': ['pound', 'pounds', 'pence'],
  '₹': ['rupee', 'rupees', 'paise'],
  '¥': ['yen', 'yen', 'sen']
}
const SIZES: Record<string, string> = { k: 'thousand', m: 'million', mn: 'million', b: 'billion', bn: 'billion', cr: 'crore' }

function money(sign: string, amount: string, size?: string): string {
  const [one, many, small] = MONEY[sign]!
  if (size) return `${number(amount)} ${SIZES[size.toLowerCase()] ?? size.toLowerCase()} ${many}`
  const [whole = '0', part = ''] = amount.split('.')
  const cents = part.length === 2 ? +part : 0
  if (part && part.length !== 2) return `${number(amount)} ${many}`
  const coins = cents ? `${cardinal(cents)} ${small}${small === 'cent' && cents > 1 ? 's' : ''}` : ''
  if (coins && +whole === 0) return coins
  return `${number(whole)} ${whole === '1' ? one : many}${coins && ` and ${coins}`}`
}

const UNITS: Record<string, [string, string]> = {
  'km/h': ['kilometer per hour', 'kilometers per hour'],
  kmph: ['kilometer per hour', 'kilometers per hour'],
  mph: ['mile per hour', 'miles per hour'],
  km: ['kilometer', 'kilometers'],
  cm: ['centimeter', 'centimeters'],
  mm: ['millimeter', 'millimeters'],
  m: ['meter', 'meters'],
  kg: ['kilogram', 'kilograms'],
  mg: ['milligram', 'milligrams'],
  g: ['gram', 'grams'],
  ml: ['milliliter', 'milliliters'],
  l: ['liter', 'liters'],
  ft: ['foot', 'feet'],
  lb: ['pound', 'pounds'],
  lbs: ['pound', 'pounds'],
  gb: ['gigabyte', 'gigabytes'],
  mb: ['megabyte', 'megabytes'],
  kb: ['kilobyte', 'kilobytes'],
  tb: ['terabyte', 'terabytes'],
  hrs: ['hour', 'hours'],
  hr: ['hour', 'hours'],
  mins: ['minute', 'minutes'],
  min: ['minute', 'minutes'],
  secs: ['second', 'seconds'],
  sec: ['second', 'seconds'],
  '°c': ['degree Celsius', 'degrees Celsius'],
  '°f': ['degree Fahrenheit', 'degrees Fahrenheit'],
  '°': ['degree', 'degrees'],
  '%': ['percent', 'percent']
}
const UNIT = Object.keys(UNITS).sort((a, b) => b.length - a.length).join('|')

const SHORT: [RegExp, string][] = [
  [/\bMr\./g, 'Mister'],
  [/\bMrs\./g, 'Missus'],
  [/\bMs\./g, 'Miz'],
  [/\bDr\./g, 'Doctor'],
  [/\bProf\./g, 'Professor'],
  [/\bSt\.(?= \p{Lu})/gu, 'Saint'],
  [/\bSt\./g, 'Street'],
  [/\bJr\./g, 'Junior'],
  [/\bSr\./g, 'Senior'],
  [/\bNo\.(?= ?\d)/g, 'number'],
  [/\bvs?\.(?= )/g, 'versus'],
  [/\be\.g\.,?/gi, 'for example'],
  [/\bi\.e\.,?/gi, 'that is'],
  [/\betc\./g, 'et cetera'],
  [/\bapprox\./g, 'approximately'],
  [/\b(?:Rs\.?|INR) ?(?=\d)/g, '₹']
]

const FRACTIONS: Record<string, string> = { '1/2': 'one half', '1/3': 'one third', '2/3': 'two thirds', '1/4': 'one quarter', '3/4': 'three quarters', '24/7': 'twenty-four seven' }
const DRAWN: Record<string, string> = { '½': 'half', '⅓': 'a third', '⅔': 'two thirds', '¼': 'a quarter', '¾': 'three quarters' }

const roman = (text: string): number => {
  const worth: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100 }
  return [...text].reduce((sum, one, i) => sum + (worth[one]! < (worth[text[i + 1] ?? ''] ?? 0) ? -worth[one]! : worth[one]!), 0)
}

const MONTH = `(${MONTHS.join('|')}|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)\\.?`
const monthOf = (text: string): string => MONTHS.find((one) => one.startsWith(text.slice(0, 3)))!

const date = (day: number, month: string): string => (british ? `the ${ordinal(day)} of ${month}` : `${month} ${ordinal(day)}`)

/** Every step leaves words where there were signs, so that the next one does not see them. */
export function asSpoken(text: string, asBritish = false): string {
  british = asBritish
  let out = text.replace(/[‘’ʼ]/g, "'").replace(/\u00ad|\u200b/g, '')
  // Addresses first: they are full of what means something else outside of them.
  out = out
    .replace(/\bhttps?:\/\/(?:www\.)?/gi, '')
    .replace(/\bwww\./gi, '')
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, (all) => all.replace('@', ' at ').replaceAll('.', ' dot ').replace(/[_+-]/g, ' '))
    .replace(/\b[\w-]+(?:\.[\w-]+)*\.(?:com|org|net|in|io|ai|app|dev|co|edu|gov|uk|me)\b(?:\/[\w./-]*[\w/])?/g, (all) =>
      all.replace(/\/$/, '').replaceAll('.', ' dot ').replaceAll('/', ' slash ').replace(/[_-]/g, ' ')
    )
  for (const [short, long] of SHORT) out = out.replace(short, long)
  out = out
    .replace(/\b(Chapter|Part|Book|Act|Scene|Volume|Section|War) ([IVXLC]+)\b/g, (_, what: string, n: string) => `${what} ${cardinal(roman(n))}`)
    .replace(/(\d+)?([½⅓⅔¼¾])/g, (_, whole: string | undefined, part: string) => (whole ? `${number(whole)} and ${part === '½' ? 'a ' : ''}${DRAWN[part]}` : DRAWN[part]!))
    // Dates
    .replace(/\b(\d{4})-(\d\d)-(\d\d)\b/g, (all, y: string, m: string, d: string) => (MONTHS[+m - 1] && +d > 0 && +d < 32 ? `${date(+d, MONTHS[+m - 1]!)}, ${year(+y)}` : all))
    .replace(new RegExp(`\\b(?:the )?(\\d{1,2})(?:st|nd|rd|th)? (?:of )?${MONTH}(?![\\p{L}])`, 'gu'), (_, d: string, m: string) => date(+d, monthOf(m)))
    .replace(new RegExp(`\\b${MONTH} (\\d{1,2})(?:st|nd|rd|th)?\\b(?![:.]\\d)`, 'g'), (_, m: string, d: string) => date(+d, monthOf(m)))
    // Times
    .replace(/\b(\d{1,2})(?::([0-5]\d))? ?([ap])(?:m\b|\.m\.?)/gi, (all, h: string, m: string | undefined, half: string, at: number, whole: string) => {
      // The point may also be the end of the sentence.
      const last = all.endsWith('.') && /^["')\]]*(?:\s+\p{Lu}|\s*$)/u.test(whole.slice(at + all.length))
      return `${clock(+h, m && +m ? +m : undefined)} ${half.toLowerCase()}.m${last ? '.' : ''}`
    })
    .replace(/\b(\d{1,2}):([0-5]\d)(?::([0-5]\d))?\b/g, (_, h: string, m: string, s?: string) => (s ? `${clock(+h, +m)} and ${cardinal(+s)} seconds` : +m ? clock(+h, +m) : `${cardinal(+h)} o'clock`))
    // Money
    .replace(new RegExp(`([$€£₹¥]) ?(${NUMBER})(?: ?(k|mn?|bn?|cr|thousand|million|billion|trillion|lakh|crore)\\b)?`, 'gi'), (_, sign: string, amount: string, size?: string) => money(sign, amount, size))
    // Phone numbers, one digit at a time
    .replace(/(?<![\d.,])\+?\(?\d(?:[ ()-]{0,2}\d){9,13}(?![\d.,]?\d)/g, (all) => (/^\d{13,}$/.test(all) ? all : `${all.startsWith('+') ? 'plus ' : ''}${all.replace(/^\+/, '').split(/[^\d]+/).filter(Boolean).map(digits).join(', ')}`))
    .replace(/\b\d+\/\d+\b(?!\/)/g, (all) => FRACTIONS[all] ?? all.replace('/', ' out of '))
    .replace(/(\d)\/(?=\d)/g, '$1 ')
    .replace(/(\d) ?[-–] ?(?=\d)/g, '$1 to ')
    .replace(new RegExp(`(?<![\\w.])(${NUMBER}) ?(${UNIT})(?![\\p{L}\\d])`, 'giu'), (all, amount: string, unit: string) => {
      // "5 M" and "3 G" are something else.
      if (/^[MGL]$/.test(unit)) return all
      return `${number(amount)} ${UNITS[unit.toLowerCase()]![amount === '1' ? 0 : 1]}`
    })
    .replace(/'?\b(\d{2}|\d{4})s\b/g, (_, n: string) => (n.length === 4 ? year(+n) : cardinal(+n)).replace(/y$/, 'ie').replace(/x$/, 'xe') + 's')
    .replace(/\b(\d+)(?:st|nd|rd|th)\b/g, (_, n: string) => ordinal(+n))
    .replace(/(^|[\s(])[-−](?=\d)/g, '$1minus ')
    .replace(/(^|[\s(])~ ?(?=\d)/g, '$1about ')
    .replace(/#(?=\d)/g, 'number ')
    .replace(/#(?=\p{L})/gu, 'hashtag ')
    .replace(/(?<![\d,.])(1[1-9]\d\d|20\d\d)(?![\d%]|[.,]\d)/g, (n) => year(+n))
    // A letter next to a number: 4K, B2B, mp3.
    .replace(/(\p{L})(?=\d)/gu, '$1 ')
    .replace(/(\d)(?=\p{L})/gu, '$1 ')
    .replace(new RegExp(NUMBER, 'g'), number)
  return out
    .replaceAll('&', ' and ')
    .replaceAll('@', ' at ')
    .replaceAll('%', ' percent ')
    .replace(/ ?[+] ?/g, ' plus ')
    .replace(/ ?= ?/g, ' equals ')
    .replace(/ ?× ?/g, ' times ')
    .replace(/[•·|]/g, ', ')
    .replace(/[/\\]/g, ' ')
    .replace(/[*_`^~<>{}©®™#]/g, ' ')
    .replace(/ {2,}/g, ' ')
}
