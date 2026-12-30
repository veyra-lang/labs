// Names of players and of circuits: what is allowed, and who may look like whom.
//
// A name need not be unique, the tag behind it is. But nobody may take the name
// of a well-known driver, not even with a zero for an O or a Cyrillic letter for
// a Latin one. `look` brings names that look alike to the same text.

export const LONGEST = 16
const ALLOWED = /^[\p{L}\p{M}\p{N}_. '’-]+$/u

// Letters and digits that look like a Latin letter.
const TWINS = {
  0: 'o',
  1: 'l',
  3: 'e',
  4: 'a',
  5: 's',
  7: 't',
  8: 'b',
  i: 'l',
  j: 'l',
  а: 'a',
  в: 'b',
  е: 'e',
  ё: 'e',
  з: 'e',
  и: 'u',
  й: 'u',
  к: 'k',
  м: 'm',
  н: 'h',
  о: 'o',
  р: 'p',
  с: 'c',
  т: 't',
  у: 'y',
  х: 'x',
  ь: 'b',
  і: 'l',
  ї: 'l',
  ј: 'l',
  ѕ: 's',
  α: 'a',
  β: 'b',
  ε: 'e',
  η: 'n',
  ι: 'l',
  κ: 'k',
  ν: 'v',
  ο: 'o',
  ρ: 'p',
  τ: 't',
  υ: 'u',
  χ: 'x',
}
const bare = text =>
  text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '')

const twin = name => [...bare(name)].map(c => TWINS[c] ?? c).join('')

/** The same text for all names that look alike. */
export const look = name =>
  twin(name)
    .replace(/(.)\1+/gu, '$1')
    .replace(/rn/g, 'm')
    .replace(/vv/g, 'w')

// Nobody speaks for the game.
const OURS = [
  'admin',
  'administrator',
  'moderator',
  'mod',
  'support',
  'official',
  'server',
  'system',
  'staff',
  'developer',
  'veyra',
  'rover rally',
  'lavka',
  'yandex',
  'админ',
  'модератор',
  'поддержка',
  'лавка',
  'яндекс',
].map(look)

// Insults, turned by 13 letters (Latin) or 16 (Cyrillic), so that nobody has to
// read them here. Only words that hardly hide inside ordinary ones.
const turned = {
  part: 'avttre avttn snttbg shpx ovgpu encvfg uvgyre juber crqbcu crqbsv',
  whole: 'encr pbpx qvpx fuvg nff nany crqb fyhg phag anmv avmv',
  часть: 'егщ егх яшчф сыпф сыпв хсрэ хсрв яшфюа яшфра ьгфръ ьгфшы урэфюэ иыое чрыгя',
  целиком: 'цшф бгър',
}
const turn = text =>
  text.replace(/[a-zа-я]/g, c => {
    const [from, size, by] = c <= 'z' ? [97, 26, 13] : [1072, 32, 16]
    return String.fromCharCode(((c.charCodeAt(0) - from + by) % size) + from)
  })
const list = (a, b) => (a + ' ' + b).split(' ').map(turn)
const PART = list(turned.part, turned.часть)
const WHOLE = list(turned.whole, turned.целиком)

function rude(name) {
  const plain = bare(name)
  const alike = twin(name)
  if (PART.some(w => plain.includes(w) || alike.includes(twin(w)))) return true
  const words = name.split(/[^\p{L}\p{M}\p{N}]+/u)
  return WHOLE.some(w => plain === w || words.some(x => bare(x) === w || twin(x) === twin(w)))
}

const SCRIPTS = [
  /\p{Script=Latin}/u,
  /\p{Script=Cyrillic}/u,
  /\p{Script=Greek}/u,
  /\p{Script=Arabic}/u,
  /\p{Script=Hebrew}/u,
]

/** { name } cleaned, or { why, text } when it may not be used. */
export function check(raw, longest = LONGEST) {
  if (typeof raw !== 'string' || raw.length > 200) return no('name', 'This name cannot be used.')
  const name = raw.normalize('NFKC').replace(/\s+/g, ' ').trim()
  const letters = [...name].filter(c => !/\p{M}/u.test(c)).length
  if (letters < 2) return no('short', 'A name needs at least two letters.')
  if ([...name].length > longest || name.length > 2 * longest)
    return no('long', `A name has at most ${longest} letters.`)
  if (!ALLOWED.test(name) || /\p{M}{3}/u.test(name) || !/[\p{L}\p{N}]/u.test(name))
    return no('letters', 'Use letters and numbers.')
  if (SCRIPTS.filter(s => s.test(name)).length > 1)
    return no('mixed', 'Use letters of one alphabet only.')
  const alike = look(name)
  if (OURS.some(w => alike === w || (w.length > 4 && alike.includes(w))))
    return no('reserved', 'This name belongs to the game.')
  if (rude(name)) return no('rude', 'Choose another name.')
  return { name }
}
const no = (why, text) => ({ why, text })

/** A name for somebody without an account: the wish when it is allowed, else a plain one. */
export const calm = (raw, usual = 'Racer') => check(raw).name ?? usual
