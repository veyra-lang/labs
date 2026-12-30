// A still WebP picture from a player, taken apart and written anew, so that
// nothing else can travel inside it. The game checks its own pictures the same way.
const HEAD = 'data:image/webp;base64,'
export const LARGEST = 48 * 1024

export function still(src, largest = LARGEST) {
  if (typeof src !== 'string' || !src.startsWith(HEAD)) return null
  if (src.length > HEAD.length + ((largest + 4096) * 4) / 3) return null
  const text = src.slice(HEAD.length)
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(text)) return null
  const data = Buffer.from(text, 'base64')
  if (data.length < 20 || data.toString('latin1', 0, 4) !== 'RIFF') return null
  if (data.toString('latin1', 8, 12) !== 'WEBP' || data.readUInt32LE(4) !== data.length - 8)
    return null
  const parts = [Buffer.from('WEBP')]
  let picture = 0
  for (let at = 12; at < data.length;) {
    if (at + 8 > data.length) return null
    const kind = data.toString('latin1', at, at + 4)
    const size = data.readUInt32LE(at + 4)
    const end = at + 8 + size + (size & 1)
    if (!size || end > data.length) return null
    const part = Buffer.from(data.subarray(at, end))
    if (kind === 'VP8X') {
      if (size !== 10 || at !== 12) return null
      // Only transparency stays: no colour profile, EXIF, XMP or animation.
      part[8] &= 0x10
      parts.push(part)
    } else if (kind === 'VP8 ' || kind === 'VP8L' || kind === 'ALPH') {
      if (kind !== 'ALPH') picture++
      parts.push(part)
    } else if (kind === 'ANIM' || kind === 'ANMF') return null
    at = end
  }
  if (picture !== 1) return null
  const body = Buffer.concat(parts)
  if (body.length + 8 > largest) return null
  const head = Buffer.from('RIFF\0\0\0\0', 'latin1')
  head.writeUInt32LE(body.length, 4)
  return HEAD + Buffer.concat([head, body]).toString('base64')
}

/** A decal of the first version: one picture and its place on the rover. */
export function decal(raw) {
  if (!raw || typeof raw !== 'object') return null
  const src = still(raw.src)
  if (!src || !['left', 'right', 'lid'].includes(raw.side)) return null
  const number = (v, a, b, usual) => (Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : usual)
  return {
    src,
    side: raw.side,
    x: number(raw.x, 0, 1, 0.5),
    y: number(raw.y, 0, 1, 0.5),
    scale: number(raw.scale, 0.05, 3, 0.65),
    rotation: number(raw.rotation, -7, 7, 0),
  }
}
