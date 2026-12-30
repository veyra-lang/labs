// The paint of a rover as plain data: which stickers and pictures lie where.
// This file has no browser code, so a server can use it as well.
//
// design = { v: 1, items: [item, …], bare: true, pics: { key: 'data:image/webp…' } }
//   bare   no number plate on the lid (may be missing)
// item = { id, side, x, y, size, turn, flip, alpha, tint, only }
//   id     name of a sticker, or '#key' for a picture of the player
//   side   left | right | lid | back | front, seen from outside, the lid with the nose on top
//   x, y   the middle, as a share of that surface from its top left corner
//   size   the longer side, as a share of sqrt(width * height) of the surface
//   turn   degrees, clockwise
//   only   the picture stays on its surface and does not go around the edges
// The first item lies lowest. Nothing here knows the body.
import { NAMES } from './names.mjs'

export const SURFACES = ['left', 'right', 'lid', 'back', 'front']
export const LIMITS = {
  items: 60,
  pics: 8,
  code: 1200, // characters of pack()
  pic: 32 * 1024, // bytes of one picture on its way to others
  pics_all: 64 * 1024, // bytes of all of them
  side: 1024, // pixels
}
const RANGE = { x: [-0.25, 1.25], size: [0.02, 3], alpha: [0.1, 1] }
const NUMBER = new Map(NAMES.map((n, i) => [n, i]))

const clamp = (v, [a, b]) => Math.min(b, Math.max(a, v))
const number = (v, usual) => (Number.isFinite(v) ? v : usual)
const round = (v, k) => Math.round(v * k) / k
export const wrapTurn = d => {
  const t = ((((d + 180) % 360) + 360) % 360) - 180
  return t === -180 ? 180 : t
}
const isKey = k => typeof k === 'string' && /^[a-z0-9]{1,16}$/.test(k)
const isTint = c => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c)

/** One clean item, or null. Missing keys get their usual value or stay away. */
export function tidyItem(i) {
  if (!i || typeof i !== 'object' || !SURFACES.includes(i.side)) return null
  const own = typeof i.id === 'string' && i.id[0] === '#'
  if (own ? !isKey(i.id.slice(1)) : !NUMBER.has(i.id)) return null
  const item = {
    id: i.id,
    side: i.side,
    x: round(clamp(number(i.x, 0.5), RANGE.x), 1e4),
    y: round(clamp(number(i.y, 0.5), RANGE.x), 1e4),
    size: round(clamp(number(i.size, 0.4), RANGE.size), 1e4),
    turn: round(wrapTurn(number(i.turn, 0)), 100),
  }
  if (i.flip === true) item.flip = true
  if (i.only === true) item.only = true
  const alpha = round(clamp(number(i.alpha, 1), RANGE.alpha), 100)
  if (alpha < 1) item.alpha = alpha
  if (isTint(i.tint)) item.tint = i.tint.toLowerCase()
  return item
}

/** A clean design from anything, or null when nothing is left of it. */
export function tidy(any) {
  if (!any || typeof any !== 'object' || !Array.isArray(any.items)) return null
  const items = []
  const keys = new Set()
  for (const raw of any.items) {
    if (items.length === LIMITS.items) break
    const item = tidyItem(raw)
    if (!item) continue
    if (item.id[0] === '#') {
      if (!keys.has(item.id) && keys.size === LIMITS.pics) continue
      keys.add(item.id)
    }
    items.push(item)
  }
  const bare = any.bare === true
  if (!items.length && !bare) return null
  const design = { v: 1, items }
  if (bare) design.bare = true
  if (any.pics && typeof any.pics === 'object') {
    const pics = {}
    for (const id of keys) {
      const src = Object.hasOwn(any.pics, id.slice(1)) ? any.pics[id.slice(1)] : null
      if (typeof src === 'string' && /^data:image\/(webp|png);base64,/.test(src))
        pics[id.slice(1)] = src
    }
    if (Object.keys(pics).length) design.pics = pics
  }
  return design
}
/** The keys of the player's pictures in a design, in order of use. */
export const picsOf = design => [
  ...new Set((design?.items ?? []).filter(i => i.id[0] === '#').map(i => i.id.slice(1))),
]

// ---- short text ----
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
export function toText(bytes) {
  let s = ''
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0)
    const more = Math.min(3, bytes.length - i)
    for (let k = 0; k <= more; k++) s += LETTERS[(n >> (18 - 6 * k)) & 63]
  }
  return s
}
export function fromText(s) {
  const out = new Uint8Array(Math.floor((s.length * 3) / 4))
  let n = 0
  let at = 0
  for (let i = 0; i < s.length; i++) {
    const v = LETTERS.indexOf(s[i])
    if (v < 0) return null
    n = (n << 6) | v
    if (i % 4 === 3) {
      out[at++] = n >> 16
      out[at++] = n >> 8
      out[at++] = n
      n = 0
    }
  }
  const rest = s.length % 4
  if (rest === 1) return null
  if (rest === 2) out[at++] = n >> 4
  if (rest === 3) {
    out[at++] = n >> 10
    out[at++] = n >> 2
  }
  return out
}

const FULL = 4095
const share = (v, [a, b]) => Math.round(((clamp(v, [a, b]) - a) / (b - a)) * FULL)
const back = (n, [a, b]) => a + (n / FULL) * (b - a)
const LOG = RANGE.size.map(Math.log)
/** A design as a short text. Own pictures become '#0', '#1', … in the order of picsOf. */
export function pack(design) {
  const clean = tidy(design)
  if (!clean) return ''
  const keys = picsOf(clean)
  const out = [clean.bare ? 129 : 1]
  const two = (a, b) => out.push(a >> 4, ((a & 15) << 4) | (b >> 8), b & 255)
  for (const i of clean.items) {
    const own = i.id[0] === '#'
    out.push(
      SURFACES.indexOf(i.side) |
        (i.flip ? 8 : 0) |
        (own ? 16 : 0) |
        (i.alpha ? 32 : 0) |
        (i.tint ? 64 : 0) |
        (i.only ? 128 : 0),
      own ? keys.indexOf(i.id.slice(1)) : NUMBER.get(i.id),
    )
    two(share(i.x, RANGE.x), share(i.y, RANGE.x))
    two(share(Math.log(i.size), LOG), Math.round(((i.turn + 180) / 360) * 4096) & FULL)
    if (i.alpha) out.push(Math.round(i.alpha * 100))
    if (i.tint) {
      const c = parseInt(i.tint.slice(1), 16)
      out.push(c >> 16, (c >> 8) & 255, c & 255)
    }
  }
  return 'A' + toText(out)
}
/** The design of a short text, or null. */
export function unpack(text) {
  if (typeof text !== 'string' || text[0] !== 'A' || text.length > LIMITS.code) return null
  const b = fromText(text.slice(1))
  if (!b || (b[0] & 127) !== 1) return null
  const items = []
  let at = 1
  const two = () => {
    const [p, q, r] = [b[at++], b[at++], b[at++]]
    return [(p << 4) | (q >> 4), ((q & 15) << 8) | r]
  }
  while (at + 8 <= b.length) {
    const head = b[at++]
    const id = b[at++]
    const [x, y] = two()
    const [size, turn] = two()
    const more = (head & 32 ? 1 : 0) + (head & 64 ? 3 : 0)
    if (at + more > b.length) return null
    const item = {
      id: head & 16 ? '#' + id : NAMES[id],
      side: SURFACES[head & 7],
      x: back(x, RANGE.x),
      y: back(y, RANGE.x),
      size: Math.exp(back(size, LOG)),
      turn: (turn / 4096) * 360 - 180,
      flip: !!(head & 8),
      only: !!(head & 128),
    }
    if (head & 32) item.alpha = b[at++] / 100
    if (head & 64)
      item.tint = '#' + ((b[at++] << 16) | (b[at++] << 8) | b[at++]).toString(16).padStart(6, '0')
    items.push(item)
  }
  return at === b.length ? tidy({ items, bare: b[0] > 127 }) : null
}

// ---- pictures ----
const HEAD = 'data:image/webp;base64,'
/**
 * A still WebP taken apart and written anew: { src, bytes, width, height }, or
 * null. Everything but the picture is dropped: animation, EXIF, XMP, colour profiles.
 */
export function stillWebp(src, most = LIMITS.pic) {
  if (typeof src !== 'string' || !src.startsWith(HEAD)) return null
  if (src.length > HEAD.length + (most + 4096) * 1.34) return null
  let t
  try {
    t = atob(src.slice(HEAD.length))
  } catch {
    return null
  }
  const u32 = o =>
    (t.charCodeAt(o) |
      (t.charCodeAt(o + 1) << 8) |
      (t.charCodeAt(o + 2) << 16) |
      (t.charCodeAt(o + 3) << 24)) >>>
    0
  if (t.slice(0, 4) !== 'RIFF' || t.slice(8, 12) !== 'WEBP') return null
  const chunks = {}
  for (let o = 12; o + 8 <= t.length;) {
    const name = t.slice(o, o + 4)
    const size = u32(o + 4)
    const end = o + 8 + size + (size & 1)
    if (o + 8 + size > t.length || !size) return null
    if (name === 'ANIM' || name === 'ANMF') return null
    if (['VP8 ', 'VP8L', 'ALPH', 'VP8X'].includes(name)) {
      if (chunks[name]) return null
      chunks[name] = { data: t.slice(o + 8, o + 8 + size), size }
    }
    o = end
  }
  let width, height, body
  const code = (s, i) => s.charCodeAt(i)
  const chunk = (name, data) => {
    const n = data.length
    const le = String.fromCharCode(n & 255, (n >> 8) & 255, (n >> 16) & 255, n >>> 24)
    return name + le + data + (n & 1 ? '\0' : '')
  }
  if (chunks.VP8L) {
    const d = chunks.VP8L.data
    if (d.length < 6 || code(d, 0) !== 0x2f) return null
    const bits = (code(d, 1) | (code(d, 2) << 8) | (code(d, 3) << 16) | (code(d, 4) << 24)) >>> 0
    width = (bits & 16383) + 1
    height = ((bits >>> 14) & 16383) + 1
    body = chunk('VP8L', d)
  } else if (chunks['VP8 ']) {
    const d = chunks['VP8 '].data
    if (d.length < 11 || d.slice(3, 6) !== '\x9d\x01\x2a') return null
    width = (code(d, 6) | (code(d, 7) << 8)) & 16383
    height = (code(d, 8) | (code(d, 9) << 8)) & 16383
    body = chunk('VP8 ', d)
    if (chunks.ALPH) {
      const n = v => String.fromCharCode((v - 1) & 255, ((v - 1) >> 8) & 255, (v - 1) >> 16)
      body =
        chunk('VP8X', '\x10\0\0\0' + n(width) + n(height)) + chunk('ALPH', chunks.ALPH.data) + body
    }
  } else return null
  if (!width || !height || width > LIMITS.side || height > LIMITS.side) return null
  const all = chunk('RIFF', 'WEBP' + body)
  if (all.length > most) return null
  return { src: HEAD + btoa(all), bytes: all.length, width, height }
}

/** What one player sends to the others, checked and written anew, or null. */
export function checkPaint(any) {
  const design = unpack(any?.code)
  if (!design) return null
  const pics = []
  let bytes = 0
  const list = Array.isArray(any.pics) ? any.pics.slice(0, LIMITS.pics) : []
  for (const src of list) {
    const pic = stillWebp(src)
    if (pic) bytes += pic.bytes
    pics.push(pic && bytes <= LIMITS.pics_all ? pic.src : null)
  }
  const items = design.items.filter(i => i.id[0] !== '#' || pics[+i.id.slice(1)])
  // The numbers of the pictures stay, so the text can be written again as it was.
  const code = pack({ items, bare: design.bare })
  if (!code) return null
  const kept = picsOf({ items })
  return {
    code,
    pics: kept.map(k => pics[+k]),
  }
}
/** The design that checkPaint() let through, with its pictures. */
export function openPaint(any) {
  const paint = checkPaint(any)
  if (!paint) return null
  const design = unpack(paint.code)
  design.pics = Object.fromEntries(paint.pics.map((src, i) => [String(i), src]))
  return tidy(design)
}

// ---- decals of the first version of the game ----
// Its panels in metres: from the left edge, from the top edge, width, height.
const OLD = {
  left: [0.228, 0.052, 0.486, 0.311, 0.758, 0.398],
  right: [0.044, 0.052, 0.486, 0.311, 0.758, 0.398],
  lid: [0.034, 0.264, 0.404, 0.452, 0.472, 0.742],
}
/** A saved decal { side, x, y, scale, rotation } with a picture of w x h as items. */
export function fromDecal(decal, id, w, h) {
  const sides = { both: ['left', 'right'], lid: ['lid'], right: ['right'] }[decal?.side] ?? ['left']
  return sides
    .map(side => {
      const [x0, y0, pw, ph, fw, fh] = OLD[side]
      const wide = number(decal.scale, 0.65) * pw
      return tidyItem({
        id,
        side,
        x: (x0 + number(decal.x, 0.5) * pw) / fw,
        y: (y0 + number(decal.y, 0.5) * ph) / fh,
        size: (wide * Math.max(1, h / w)) / Math.sqrt(fw * fh),
        turn: (number(decal.rotation, 0) * 180) / Math.PI,
      })
    })
    .filter(Boolean)
}

/** The same item on the other side of the rover. `read` keeps letters readable. */
export function mirrored(item, read = false) {
  const side = { left: 'right', right: 'left' }[item.side] ?? item.side
  return tidyItem({
    ...item,
    side,
    x: 1 - item.x,
    turn: -item.turn,
    flip: read ? item.flip : !item.flip,
  })
}
