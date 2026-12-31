// The pennant of a rover as plain data: shapes, colours, how its light beats,
// what it costs. No browser code: the page, the server and the bots share it.
//
// In a loadout it is { shape, ink, glow, beat }. The standard leaf is not
// written down at all, so old saves, old pages and old servers miss nothing.

/** soft: 0 = stiff plastic, 1 = cloth. */
export const SHAPES = [
  { id: 'leaf', name: 'Leaf', price: 0, text: 'The one on every real delivery robot.' },
  { id: 'dart', name: 'Dart', price: 0, text: 'A stiff triangle, lit along its edges.' },
  { id: 'square', name: 'Banner', price: 0, text: 'Plain cloth. Waves with the wind.' },
  { id: 'swallow', name: 'Swallowtail', price: 0, text: 'Cloth with two points.' },
  { id: 'disc', name: 'Disc', price: 30, text: 'A round sign with a bright rim.' },
  { id: 'streamer', name: 'Streamer', price: 45, text: 'Long, and never still.' },
  { id: 'heart', name: 'Heart', price: 45, text: 'For somebody who is waiting for a parcel.' },
  { id: 'bolt', name: 'Bolt', price: 60, text: 'Sharp, and seen from afar.' },
  { id: 'kite', name: 'Kite', price: 75, text: 'With a tail and three bows.' },
  { id: 'ball', name: 'Ball', price: 75, text: 'A lamp on a stick.' },
  { id: 'duck', name: 'Duck', price: 150, text: 'It does not race. It supervises.' },
  {
    id: 'checks',
    name: 'Chequers',
    price: 0,
    prize: 'win',
    from: 'Win a race',
    text: 'For somebody who knows the finish.',
  },
]
/** `livery`: the colour of the paint. glow: the light behind it, when it is not the same. */
export const INKS = [
  { id: 'red', name: 'Red', ink: '#f0180c', glow: '#ff2a0c' },
  { id: 'livery', name: 'Livery', ink: '' },
  { id: 'orange', name: 'Orange', ink: '#ff5a08', glow: '#ff5606' },
  { id: 'yellow', name: 'Yellow', ink: '#ffc400', glow: '#ffae08' },
  { id: 'acid', name: 'Acid', ink: '#d2f000', glow: '#c4ff06' },
  { id: 'green', name: 'Green', ink: '#0cb83c', glow: '#14ff4c' },
  { id: 'aqua', name: 'Aqua', ink: '#06bccb', glow: '#0cf0ff' },
  { id: 'blue', name: 'Blue', ink: '#1450f0', glow: '#1e5cff' },
  { id: 'violet', name: 'Violet', ink: '#7a2cf0', glow: '#8a30ff' },
  { id: 'pink', name: 'Pink', ink: '#ff2c98', glow: '#ff2a9c' },
  { id: 'white', name: 'White', ink: '#f2f2ee', glow: '#fff0d8' },
  { id: 'black', name: 'Smoke', ink: '#1b1c20', glow: '#ffe9c8' },
]
/** The colour of the lamp alone. */
export const GLOWS = [
  { id: 'same', name: 'As the flag' },
  ...INKS.filter(x => x.ink && x.id !== 'black'),
]
export const BEATS = [
  { id: 'blink', name: 'Blink', price: 0, text: 'Half a second on, half a second off.' },
  { id: 'pulse', name: 'Pulse', price: 0, text: 'It breathes, slowly.' },
  { id: 'steady', name: 'Steady', price: 0, text: 'Always on.' },
  { id: 'rainbow', name: 'Rainbow', price: 120, text: 'All colours, one after another.' },
  { id: 'off', name: 'Off', price: 0, text: 'Only the flag, no lamp.' },
]
export const PARTS = { shape: SHAPES, ink: INKS, glow: GLOWS, beat: BEATS }
export const STANDARD = Object.freeze({ shape: 'leaf', ink: 'red', glow: 'same', beat: 'blink' })
const KEYS = Object.keys(STANDARD)

/** The colour of the eight liveries, as it looks good on a small flag. */
const LIVERIES = [
  { ink: '#d2f000', glow: '#c4ff06' },
  { ink: '#f0180c', glow: '#ff2a0c' },
  { ink: '#1450f0', glow: '#1e5cff' },
  { ink: '#a4e400', glow: '#96ff10' },
  { ink: '#0596c4', glow: '#0ad2ff' },
  { ink: '#8c34d8', glow: '#a03cff' },
  { ink: '#ff7a14', glow: '#ff7208' },
  { ink: '#ff9921', glow: '#ff8c10' },
]

export const item = (part, id) => PARTS[part].find(x => x.id === id) ?? null
/** All four parts, whatever comes in. Unknown becomes the standard. */
export function full(raw) {
  const from = raw && typeof raw === 'object' ? raw : {}
  return Object.fromEntries(
    KEYS.map(k => [k, typeof from[k] === 'string' && item(k, from[k]) ? from[k] : STANDARD[k]]),
  )
}
/** For a loadout or a save: only what is not the standard, or nothing at all. */
export function tidy(raw) {
  const all = full(raw)
  const list = KEYS.filter(k => all[k] !== STANDARD[k])
  return list.length ? Object.fromEntries(list.map(k => [k, all[k]])) : undefined
}
/** The two colours of a pennant: { ink, glow } as '#rrggbb'. */
export function colours(raw, skin = 0) {
  const { ink, glow } = full(raw)
  const own = ink === 'livery' ? (LIVERIES[skin] ?? LIVERIES[0]) : item('ink', ink)
  return { ink: own.ink, glow: glow === 'same' ? own.glow : item('glow', glow).glow }
}

/**
 * What a player may wear. book: what was bought, { 'shape:duck': 1 }. won: whether
 * the achievement of this name is done.
 */
export const open = (part, id, book, won = () => false) => {
  const x = item(part, id)
  return !!x && (x.prize ? won(x.prize) : !x.price || !!book?.[part + ':' + id])
}

/** What a bot wears. The same seed gives the same pennant on every machine. */
export function rival(k, seed) {
  let n = (Math.imul((seed | 0) + 31 * k, 2654435761) ^ 0x3c6ef372) >>> 0
  const roll = most => {
    n = (Math.imul(n ^ (n >>> 15), 2246822507) + 0x9e3779b9) >>> 0
    return (n >>> 8) % most
  }
  // Every third one has the leaf that everybody knows.
  const shape = roll(3) ? SHAPES[roll(SHAPES.length)].id : 'leaf'
  const plain = INKS.filter(x => x.id !== 'black')
  const ink = roll(5) < 2 ? 'livery' : plain[roll(plain.length)].id
  const beat = ['blink', 'blink', 'blink', 'pulse', 'steady'][roll(5)]
  return tidy({ shape, ink, beat })
}
