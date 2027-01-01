// A whole circuit in a link: rover/#circuit=<text>, a few hundred letters, no server.
//
// Links come from strangers. The reader has a limit for every number and every list, gives
// up at the first impossible value, and what it returns goes through clean() and through the
// same checks as a circuit of the editor. Names are plain text, wherever they are shown.
//
// How it is packed: one description of the data (`walk`) both writes and reads. Each number
// becomes a few yes and no answers, and an arithmetic coder that learns while it works makes
// frequent answers nearly free. A change here needs a new VERSION: old links must stay
// readable. tests/rover-editor.test.mjs keeps a link of each version.
import { KINDS } from './course/kinds.mjs'
import { MOST, PROPS, TYPES, clean, nameOf } from './editor-sketch.mjs'
import { LIMITS } from './editor-line.mjs'
import { pack, unpack } from './duel.mjs'

// Older clients can still read a circuit that only uses the original tools.
export const VERSION = 2
const original = s =>
  s.width.every(([, half]) => Number.isInteger(half)) &&
  s.props.every(p => p[0] < 12 && p.length === 3)
export const LONGEST = 4000 // letters of a link
const DAMAGED = 'This link is damaged. Ask for a new one.'
const NEWER = 'This circuit comes from a newer version of the game. Reload the page.'

// ---- the coder: chances of 12 bits, as in LZMA ----
const HALF = 2048
const LEARN = 4
class Writer {
  constructor() {
    this.bytes = []
    this.low = 0
    this.range = 0xffffffff
    this.cache = 0
    this.wait = 1
    this.odds = new Map()
  }
  shift() {
    if (this.low < 0xff000000 || this.low > 0xffffffff) {
      const carry = this.low > 0xffffffff ? 1 : 0
      let byte = this.cache
      do {
        this.bytes.push((byte + carry) & 255)
        byte = 255
      } while (--this.wait)
      this.cache = Math.floor(this.low / 0x1000000) & 255
    }
    this.wait++
    this.low = (this.low % 0x1000000) * 256
  }
  bit(name, bit) {
    const p = this.odds.get(name) ?? HALF
    const bound = (this.range >>> 12) * p
    if (bit) {
      this.low += bound
      this.range -= bound
      this.odds.set(name, p - (p >> LEARN))
    } else {
      this.range = bound
      this.odds.set(name, p + ((4096 - p) >> LEARN))
    }
    while (this.range < 0x1000000) {
      this.range = (this.range * 256) >>> 0
      this.shift()
    }
    return bit
  }
  end() {
    for (let k = 0; k < 5; k++) this.shift()
    // The first byte is always zero, zeros at the end can be guessed.
    let n = this.bytes.length
    while (n > 1 && !this.bytes[n - 1]) n--
    return Uint8Array.from(this.bytes.slice(1, n))
  }
}
class Reader {
  constructor(bytes) {
    this.bytes = bytes
    this.at = 0
    this.range = 0xffffffff
    this.code = 0
    this.odds = new Map()
    for (let k = 0; k < 4; k++) this.code = this.code * 256 + this.next()
  }
  next() {
    // A few zeros were cut off at the end. More than that is not a link.
    if (this.at > this.bytes.length + 8) throw Error(DAMAGED)
    return this.bytes[this.at++] ?? 0
  }
  bit(name) {
    const p = this.odds.get(name) ?? HALF
    const bound = (this.range >>> 12) * p
    let bit = 0
    if (this.code >= bound) {
      this.code -= bound
      this.range -= bound
      this.odds.set(name, p - (p >> LEARN))
      bit = 1
    } else {
      this.range = bound
      this.odds.set(name, p + ((4096 - p) >> LEARN))
    }
    while (this.range < 0x1000000) {
      this.range = (this.range * 256) >>> 0
      this.code = this.code * 256 + this.next()
    }
    return bit
  }
}

/** Numbers and text on top of single bits. Reading ignores the value that is given. */
function tools(coder) {
  const bit = (name, v) => coder.bit(name, v ? 1 : 0)
  /** A whole number from 0 to `most`: how many bits it has, then the bits. */
  const num = (name, v, most) => {
    const w = (v ?? 0) + 1
    let bits = 0
    while (bits < 24 && bit(name + '+' + bits, w >> (bits + 1) > 0)) bits++
    let out = 1
    for (let k = bits - 1; k >= 0; k--)
      out = out * 2 + bit(name + (bits - k < 4 ? ':' + bits + ':' + out : '.' + k), (w >> k) & 1)
    if (out - 1 > most) throw Error(DAMAGED)
    return out - 1
  }
  /** The same with a sign. */
  const int = (name, v, most) => {
    const size = num(name, Math.abs(v ?? 0), most)
    return size && bit(name + '-', v < 0) ? -size : size
  }
  /** One of a few things, all bits of its number. */
  const pick = (name, v, count) => {
    let out = 1
    const bits = 32 - Math.clz32(count - 1)
    for (let k = bits - 1; k >= 0; k--) out = out * 2 + bit(name + '=' + out, (v >> k) & 1)
    out -= 1 << bits
    if (out >= count) throw Error(DAMAGED)
    return out
  }
  const text = (name, v, most) => {
    const from = v === undefined ? [] : new TextEncoder().encode(v)
    const size = num(name + '#', from.length, most)
    const bytes = Uint8Array.from({ length: size }, (_, k) => pick(name, from[k] ?? 0, 256))
    return new TextDecoder().decode(bytes)
  }
  const list = (name, v, most, fn) => {
    const size = num(name + '#', v?.length, most)
    return Array.from({ length: size }, (_, k) => fn(v?.[k], k))
  }
  return { bit, num, int, pick, text, list }
}

/** Every part of a circuit in its order. `c` is the circuit when writing, {} when reading. */
function walk(t, c, version) {
  const out = {}
  out.name = t.text('text', c.name, MOST.name * 4)
  out.by = t.text('text', c.by, 64)
  out.place = t.num('place', c.place, 63)
  out.time = t.num('time', c.time, 63)
  out.sky = t.num('sky', c.sky, 63)
  out.laps = t.num('laps', c.laps, 5)
  // Points as steps from the one before, in quarters of a metre.
  let last = { x: 0, z: 0, h: 0 }
  out.points = t.list('points', c.points, LIMITS.most, p => {
    const x = last.x + t.int('x', p && Math.round((p.x - last.x) * 4), 1300) / 4
    const z = last.z + t.int('z', p && Math.round((p.z - last.z) * 4), 1300) / 4
    const h = Math.round(last.h * 10 + t.int('h', p && Math.round((p.h - last.h) * 10), 200)) / 10
    return (last = { x, z, h })
  })
  const span = out.points.length * 64
  // Places as steps along the lap.
  const places = () => {
    let from = 0
    return (name, u) => {
      from += t.num(name, u === undefined ? 0 : Math.round(u * 64) - from, span)
      if (from >= span) throw Error(DAMAGED)
      return from / 64
    }
  }
  out.start = places()('start', c.start)
  out.over = t.num('over', c.over, (1 << LIMITS.bridges) - 1)
  let place = places()
  out.width = t.list('width', c.width, MOST.knots, k => [
    place('at', k?.[0]),
    version === 1
      ? t.num('wide', k?.[1], 9)
      : 2 + t.num('width10', k && Math.round(k[1] * 10) - 20, 30) / 10,
  ])
  place = places()
  out.ground = t.list('ground', c.ground, MOST.knots, k => [
    place('at', k?.[0]),
    t.pick('surface', k?.[1], 16),
  ])
  place = places()
  out.items = t.list('items', c.items, MOST.items, a => {
    const u = place('item', a?.u)
    const type = TYPES[t.pick('type', a && TYPES.indexOf(a.type), 64)]
    const kind = KINDS[type]
    if (!kind) throw Error(NEWER)
    const item = { type, u, length: t.num('long', a && Math.round(a.length * 2), 400) / 2 }
    // Only numbers that differ from the usual one, in hundredths.
    for (const [key, rule] of Object.entries(kind.params)) {
      const usual = Array.isArray(rule) ? rule[3] : rule.usual
      const other = t.bit(type + '.' + key + '?', a && a[key] !== usual)
      item[key] = other ? t.int(key, a && Math.round(a[key] * 100), 1e5) / 100 : usual
    }
    return item
  })
  place = places()
  out.props = t.list('props', c.props, MOST.props, p => {
    const u = place('prop', p?.[1])
    const kind = t.pick('kind', p?.[0], 32)
    if (!PROPS[kind] || (version === 1 && kind >= 12)) throw Error(NEWER)
    const out = [kind, u, t.int('beside', p && Math.round(p[2] * 10), 80) / 10]
    if (version >= 2 && t.bit('transformed', p && p.length > 3)) {
      out.push(
        t.int('angle', p && Math.round(p[3] / 5), 36) * 5,
        1 + t.int('size', p && Math.round(p[4] * 10) - 10, 6) / 10,
      )
    }
    return out
  })
  place = places()
  out.boosts = t.list('boosts', c.boosts, MOST.boosts, p => [
    place('pad', p?.[0]),
    t.int('beside', p && Math.round(p[1] * 10), 80) / 10,
  ])
  // The lap of the author in milliseconds, 0 = not driven yet.
  out.best = t.num('best', Math.round((c.best ?? 0) * 1000), 3600000) / 1000
  return out
}

function sum(bytes) {
  let h = 2166136261
  for (const b of bytes) h = Math.imul(h ^ b, 16777619)
  return ((h >>> 16) ^ h) & 0xffff
}

/** sketch, and the time of the author in seconds -> text for a link */
export function encode(sketch, best = 0) {
  const coder = new Writer()
  const normalized = clean(sketch)
  const version = original(normalized) ? 1 : VERSION
  walk(tools(coder), { ...normalized, best }, version)
  const body = coder.end()
  const all = new Uint8Array(body.length + 3)
  all[0] = version
  all.set(body, 3)
  const check = sum(body)
  all[1] = check >> 8
  all[2] = check & 255
  return pack(all)
}

/** Text of a link -> { sketch, best }. Throws an Error with a sentence for the player. */
export function decode(text) {
  if (typeof text !== 'string' || text.length < 12 || !/^[\w-]+$/.test(text)) throw Error(DAMAGED)
  if (text.length > LONGEST) throw Error(DAMAGED)
  const all = unpack(text)
  if (all[0] > VERSION) throw Error(NEWER)
  if (!all[0]) throw Error(DAMAGED)
  const body = all.subarray(3)
  if (sum(body) !== ((all[1] << 8) | all[2])) throw Error(DAMAGED)
  const { best, ...raw } = walk(tools(new Reader(body)), {}, all[0])
  try {
    return { sketch: { ...clean(raw), by: nameOf(raw.by, 16) }, best }
  } catch {
    throw Error(DAMAGED)
  }
}
