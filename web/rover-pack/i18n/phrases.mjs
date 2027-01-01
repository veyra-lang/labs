// Dictionary values are plain text. An optional plural table follows the
// named categories of Intl.PluralRules. Placeholders only accept data.
const token = /\{(n|name|time|level|total|value|map)\}/g
const words = s => s.trim().replace(/\s+/g, ' ')
const placeholders = s =>
  [...s.matchAll(token)]
    .map(m => m[1])
    .sort()
    .join(',')
export function checkedTranslations(data) {
  const entries = Object.entries(data ?? {})
  if (!entries.length || entries.length > 10000 || Array.isArray(data))
    throw Error('Invalid translation file')
  for (const [key, row] of entries) {
    const plural = row && typeof row === 'object' && !Array.isArray(row)
    const forms = plural ? Object.values(row) : [row]
    if (!key || key.length > 600 || (plural && (!row.other || forms.length > 6)))
      throw Error('Invalid phrase: ' + key)
    for (const value of forms)
      if (
        typeof value !== 'string' ||
        !value.trim() ||
        value.length > 1500 ||
        placeholders(value) !== placeholders(key)
      )
        throw Error('Invalid translation: ' + key)
  }
  return data
}
const numeric = '([+−-]?[0-9][0-9.,:]*%?)'
const literals = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const first = s => (/^[+−-]?\d/.test(s) ? '#' : s.split(/[\s,·:]/, 1)[0].toLowerCase())
function pattern(key) {
  const fields = []
  let part = '',
    cursor = 0
  for (const match of key.matchAll(token)) {
    fields.push(match[1])
    part += literals(key.slice(cursor, match.index))
    part += ['map', 'name', 'value'].includes(match[1]) ? '(.{1,96}?)' : numeric
    cursor = match.index + match[0].length
  }
  if (!fields.length) return null
  return { key, fields, re: new RegExp('^' + part + literals(key.slice(cursor)) + '$', 'iu') }
}

export function translator(tag, dict) {
  const keys = new Map(),
    insensitive = new Map(),
    patterns = new Map(),
    suffix = []
  const plural = new Intl.PluralRules(tag)
  const bidi = tag === 'fa'
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
  const weekdays = new Intl.DateTimeFormat(tag, { weekday: 'short', timeZone: 'UTC' })
  const translatedDays = days.map((_, i) => weekdays.format(new Date(Date.UTC(2023, 0, 1 + i))))
  const value = (key, args) => {
    let result = dict[key]
    if (result && typeof result === 'object')
      result = result[plural.select(Number(String(args?.n).replace(/,/g, '')))] ?? result.other
    if (typeof result !== 'string') return null
    if (!args) return result
    return result.replace(token, (match, name) => {
      const s = String(args[name] ?? '')
      return bidi ? '\u2068' + s + '\u2069' : s
    })
  }
  for (const key of Object.keys(dict)) {
    const base = words(key)
    const rule = pattern(base)
    if (!rule) {
      keys.set(base, key)
      const folded = base.toLowerCase()
      if (!insensitive.has(folded)) insensitive.set(folded, key)
      continue
    }
    if (base.startsWith('{name}')) {
      suffix.push(rule)
      continue
    }
    const group = base.startsWith('{') ? '#' : first(base)
    if (!patterns.has(group)) patterns.set(group, [])
    patterns.get(group).push(rule)
  }
  // In an empty slot, “Open place 3” describes that slot. Only fall
  // back to a generic verb plus a user-supplied name after specific forms.
  const generic = rule => /^\w+ \{name\}$/.test(rule.key)
  for (const group of patterns.values())
    group.sort((a, b) => Number(generic(a)) - Number(generic(b)))
  const find = (source, rules) => {
    if (!rules) return null
    for (const rule of rules) {
      const fields = rule.re.exec(source)
      if (!fields) continue
      const args = {}
      for (let i = 0; i < rule.fields.length; i++) args[rule.fields[i]] = fields[i + 1]
      if (
        rule.key === 'Saved for {name}' ||
        rule.key === '{name} sticker' ||
        rule.key === '{name} module'
      ) {
        // A list is composed of separate awards. Only localize a known
        // item name, never reinterpret a driver's chosen name as a command.
        if (args.name.includes(' · ')) continue
        if (keys.has(args.name) && args.name !== 'Rookie') args.name = value(keys.get(args.name))
      }
      return value(rule.key, args)
    }
    return null
  }
  const exact = source => {
    const k = keys.get(source)
    if (k) return value(k)
    const gift = source.match(/^(.{1,96}) (trail|horn|underglow)$/)
    if (gift && !gift[1].includes(' · ') && keys.has(gift[1])) {
      const item = gift[2] === 'trail' ? 'Turbo trail' : gift[2] === 'horn' ? 'Horn' : 'Underglow'
      return [value(item), value(keys.get(gift[1]))].filter(Boolean).join(' · ')
    }
    const index = days.indexOf(source)
    if (index >= 0 && tag !== 'en') return translatedDays[index]
    const found =
      find(source, patterns.get(first(source))) ??
      (source.includes(' ') ? find(source, suffix) : null)
    if (found !== null) return found
    const folded = insensitive.get(source.toLowerCase())
    if (folded) return value(folded)
    if (!/^[+−-]?\d/.test(source)) return null
    const parts = source.match(/^([+−-]?[\d.,:]+) (to go|XP to go\.|to first|to #1)$/)
    if (parts) {
      if (parts[2] === 'to go') return value('Need {n} more', { n: parts[1] })
      return parts[1] + ' ' + (value(parts[2]) ?? parts[2])
    }
    const grid = source.match(/^(\d+)\s*\/\s*(\d+) drivers$/i)
    if (grid) return value('{n} of {total} drivers', { n: grid[1], total: grid[2] })
    return null
  }
  function segment(source) {
    const rest = words(source)
    if (!rest) return source
    const word = exact(rest)
    if (word !== null) return source.replace(source.trim(), () => word)
    const figure = rest.match(/^(Balance|Level|Driver|Last online) (\d[\d.,]*)$/)
    if (figure && exact(figure[1])) return source.replace(figure[1], () => exact(figure[1]))
    const brackets = rest.match(/^([+✓★►▼▶↑↓←→■⚡!·\s]*)(.+?)([·↓↑→✓★\s:….!?]*)$/u)
    if (brackets && (brackets[1] || brackets[3])) {
      const found = exact(brackets[2])
      if (found !== null)
        return source.replace(source.trim(), () => brackets[1] + found + brackets[3])
    }
    return source
  }
  // This is a single accessibility label, even when a new level
  // or an unlocked item adds another sentence. It is not a map title.
  function earnings(s) {
    const pieces = s.match(
      /^Race earnings\. ([\d,]+) credits, balance ([\d,]+)\. ([\d,]+) XP\. (Max level|[\d,]+ XP to level \d+)\. (?:(.+) )?Full breakdown$/,
    )
    if (!pieces) return null
    const [, cash, balance, xp, next, items] = pieces
    const number = n => (bidi ? '\u2068' + n + '\u2069' : n)
    return [
      value('Race earnings'),
      value('{n} credits', { n: cash }),
      value('Balance') + ' ' + number(balance),
      number(xp) + ' XP',
      exact(next),
      ...(items ? items.split(', ').map(segment) : []),
      value('Show details'),
    ].join('. ')
  }
  function translate(source) {
    if (typeof source !== 'string' || source.length > 640 || !/[A-Za-z]/.test(source)) return source
    const s = words(source)
    const match = (tag !== 'en' && s.startsWith('Race earnings. ') ? earnings(s) : null) ?? exact(s)
    if (match !== null) return source.replace(source.trim(), () => match)
    // Help text joins existing sentences, some of which are already
    // multi-sentence phrases. Prefer the longest translated prefix.
    const sentences = s.match(/.+?(?:[.!?](?= [A-Z])|$)/g)
    if (sentences?.length > 1 && sentences.length <= 8) {
      const out = []
      for (let i = 0; i < sentences.length;) {
        let phrase = null,
          high = sentences.length
        while (high > i) {
          phrase = exact(sentences.slice(i, high).join('').trim())
          if (phrase !== null) break
          high--
        }
        if (phrase !== null) {
          out.push(phrase)
          i = high
        } else out.push(segment(sentences[i++].trim()))
      }
      return source.replace(source.trim(), () => out.join(' '))
    }
    // The forecast joins up to four independent weather fronts. Its
    // source strings and deterministic times also serve the race server.
    const weather = s.match(
      /^(.+?), (.+?) (after about \d+ seconds|from lap \d+)(, then it passes)?$/i,
    )
    if (weather) {
      const [_, initial, event, at, end] = weather
      const a = exact(initial),
        b = exact(event),
        c = exact(at)
      if (a && b && c)
        return [a, b + ' · ' + c, end ? exact('then it passes') : null].filter(Boolean).join(' → ')
    }
    const passing = s.match(/^(.+?) (ends in \d+ s|in \d+ s)$/i)
    if (passing && exact(passing[1]) && exact(passing[2]))
      return exact(passing[1]) + ' · ' + exact(passing[2])
    if (source.includes(' → '))
      return source
        .split(' → ')
        .map(v => (words(v) === 'Clear' ? (exact('Clear weather') ?? v) : segment(v)))
        .join(' → ')
    const parts = source.split(/(\s*[·•\n→]\s*|:\s+|\s+[|/]\s+)/)
    return parts.map((word, n) => (n % 2 ? word : segment(word))).join('')
  }
  return {
    translate,
    format(key, args) {
      return value(key, args) ?? key.replace(token, (_, name) => String(args?.[name] ?? ''))
    },
  }
}
