// Small, public geometry for the discovery page. The full driving plan only
// travels when a driver opens one map. Index zero is always the start line.
import { pack, unpack } from '../duel.mjs'
import { centre } from '../course/line.mjs'

export function outline(plan) {
  try {
    const rows = plan.path || plan.start ? centre(plan).nodes : plan.line
    if (!rows?.length || rows.length > 1536) return ''
    let lo = Infinity,
      hi = -Infinity,
      top = Infinity,
      bottom = -Infinity
    for (const p of rows) {
      const x = p.x ?? p[0],
        z = p.z ?? p[1]
      if (!Number.isFinite(x) || !Number.isFinite(z)) return ''
      lo = Math.min(lo, x)
      hi = Math.max(hi, x)
      top = Math.min(top, z)
      bottom = Math.max(bottom, z)
    }
    const scale = 254 / Math.max(hi - lo, bottom - top, 1)
    const n = Math.min(128, rows.length)
    const bytes = new Uint8Array(n * 2)
    for (let k = 0; k < n; k++) {
      const p = rows[Math.floor((k * rows.length) / n)]
      bytes[k * 2] = Math.round(((p.x ?? p[0]) - lo) * scale)
      bytes[k * 2 + 1] = Math.round(((p.z ?? p[1]) - top) * scale)
    }
    return pack(bytes)
  } catch {
    return ''
  }
}

export function coordinates(text) {
  if (typeof text !== 'string' || !/^[\w-]{8,342}$/.test(text)) return []
  try {
    const bytes = unpack(text)
    if (bytes.length % 2 || bytes.length > 256) return []
    return Array.from({ length: bytes.length / 2 }, (_, i) => [bytes[2 * i], bytes[2 * i + 1]])
  } catch {
    return []
  }
}
