// A lap in a link: circuit, light, time, name and the line that was driven.
const VERSION = 1
const RATE = 5
export const MAX_SAMPLES = RATE * 8 * 60 // the longest local race
const MAX_LINK = Math.ceil(((9 + 48 + MAX_SAMPLES * 4 + 2) * 4) / 3)

const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
export function pack(bytes) {
  let out = ''
  for (let i = 0; i < bytes.length; i += 3) {
    const v = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0)
    out += abc[v >> 18] + abc[(v >> 12) & 63]
    if (i + 1 < bytes.length) out += abc[(v >> 6) & 63]
    if (i + 2 < bytes.length) out += abc[v & 63]
  }
  return out
}
export function unpack(text) {
  const bytes = []
  for (let i = 0; i < text.length; i += 4) {
    const v = [0, 1, 2, 3].map(k => (i + k < text.length ? abc.indexOf(text[i + k]) : 0))
    if (v.some(x => x < 0)) throw Error('This link is damaged.')
    const n = (v[0] << 18) | (v[1] << 12) | (v[2] << 6) | v[3]
    bytes.push(n >> 16)
    if (i + 2 < text.length) bytes.push((n >> 8) & 255)
    if (i + 3 < text.length) bytes.push(n & 255)
  }
  return Uint8Array.from(bytes)
}
function sum(bytes) {
  let h = 2166136261
  for (const b of bytes) h = Math.imul(h ^ b, 16777619)
  return (h >>> 0) & 0xffff
}

const skies = ['', 'gold', 'night', 'storm', 'mist', 'aurora']
const clean = name =>
  String(name ?? '')
    .replace(/[^\p{L}\p{M}\p{N}_. '’-]/gu, '')
    .trim()
    .slice(0, 16)

/** path: [{ s, d, yaw }] sampled every tick / 24. */
export function encode({ track, sky = null, time, name, skin = 0, path }) {
  const who = new TextEncoder().encode(clean(name) || 'Racer').slice(0, 48)
  const head = new Uint8Array(9 + who.length)
  const view = new DataView(head.buffer)
  head[0] = VERSION
  head[1] = track.id
  head[2] = Math.max(0, skies.indexOf(sky ?? '')) | (skin << 4)
  view.setUint32(3, Math.round(time * 1000), true)
  view.setUint8(7, who.length)
  head.set(who, 8)
  const body = new Uint8Array(path.length * 4)
  const cells = new DataView(body.buffer)
  path.forEach((p, k) => {
    const at = track.sample(p.s)
    const turn = Math.atan2(Math.sin(p.yaw - at.yaw), Math.cos(p.yaw - at.yaw))
    cells.setUint16(k * 4, Math.round((p.s / track.length) * 65535) & 65535, true)
    cells.setInt8(k * 4 + 2, Math.max(-127, Math.min(127, Math.round((p.d / at.width) * 100))))
    cells.setInt8(k * 4 + 3, Math.round((turn / Math.PI) * 127))
  })
  const all = new Uint8Array(head.length + body.length + 2)
  all.set(head)
  all.set(body, head.length)
  new DataView(all.buffer).setUint16(all.length - 2, sum(all.subarray(0, -2)), true)
  return pack(all)
}

export function decode(text, load) {
  if (typeof text !== 'string' || text.length < 20 || text.length > MAX_LINK)
    throw Error('This link is damaged.')
  const all = unpack(text)
  const view = new DataView(all.buffer)
  if (view.getUint16(all.length - 2, true) !== sum(all.subarray(0, -2)))
    throw Error('This link is damaged.')
  if (all[0] !== VERSION) throw Error('This link comes from a newer version of the game.')
  let track
  try {
    track = load(all[1])
  } catch {
    throw Error('This link comes from a newer version of the game.')
  }
  const sky = skies[all[2] & 15] || null
  const size = view.getUint8(7)
  const name = clean(new TextDecoder().decode(all.subarray(8, 8 + size))) || 'Racer'
  const from = 9 + size
  const count = (all.length - 2 - from) / 4
  if (size > 48 || !Number.isInteger(count) || count < 1 || count > MAX_SAMPLES)
    throw Error('This link is damaged.')
  const path = Array.from({ length: count }, (_, k) => {
    const s = (view.getUint16(from + k * 4, true) / 65535) * track.length
    const d = (view.getInt8(from + k * 4 + 2) / 100) * track.sample(s).width
    return { s, d, yaw: track.sample(s).yaw + (view.getInt8(from + k * 4 + 3) / 127) * Math.PI }
  })
  return { track: all[1], sky, time: view.getUint32(3, true) / 1000, name, skin: all[2] >> 4, path }
}

/** The line in the shape the game draws as a ghost: 30 poses a second. */
export function line(track, path) {
  const out = []
  const steps = 30 / RATE
  let run = 0
  for (let k = 0; k + 1 < path.length; k++) {
    const a = path[k]
    const b = path[k + 1]
    const ds = b.s - a.s - Math.round((b.s - a.s) / track.length) * track.length
    for (let q = 0; q < steps; q++) {
      const t = q / steps
      const s = (a.s + ds * t + track.length) % track.length
      const d = a.d + (b.d - a.d) * t
      const at = track.sample(s, d)
      const yaw = a.yaw + Math.atan2(Math.sin(b.yaw - a.yaw), Math.cos(b.yaw - a.yaw)) * t
      out.push([at.x, at.y, at.z, yaw, Math.atan(at.grade || 0), at.bank || 0, run + ds * t])
    }
    run += ds
  }
  return out
}
export const SAMPLE = 120 / RATE
