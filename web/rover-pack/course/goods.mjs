// Where the bags (turbo) and the three lost nuts lie on a circuit. Same circuit, same places.
// Bags like the riskier side of the road, nuts like planks, ledges and narrow lanes.
import { around, cos, sin } from './math.mjs'

const NUTS = 3
const TRICKY = new Set(['split', 'narrow', 'gap', 'deck', 'ledge', 'blocks', 'pillar', 'halfpipe'])

/** Even numbers from a seed. */
function dice(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function goods(track) {
  const { length, nodes, step, shapes, solids, boosts } = track
  const roll = dice((track.plan?.seed ?? track.id) * 7919 + 17)
  const node = s => nodes[Math.floor(around(s, length) / step) % nodes.length]
  const apart = (a, b) => Math.abs(around(a - b + length / 2, length) - length / 2)
  /** Can a rover drive here at any time? */
  function open(s, d) {
    const a = node(s)
    if (apart(s, 0) < 7 || Math.abs(d) > a.width - 0.42) return false
    const p = track.sample(s, d)
    if (Math.abs(p.bank) > 0.6 || Math.abs(p.grade) > 0.6) return false
    if (p.y < a.floor + a.slope * d - 0.35) return false // a hole or a ditch
    for (const b of boosts) if (apart(s, b.s) < 2.4 && Math.abs(d - b.d) < 1) return false
    for (const l of shapes)
      if ((l.moving || (l.clock && !l.belt)) && around(s - l.s + 1.6, length) < l.length + 3.2)
        return false
    for (const b of solids) {
      const [x, z] = [p.x - b.x, p.z - b.z]
      if (Math.abs(x) + Math.abs(z) > b.hx + b.hz + 2) continue
      const [c, n] = [cos(b.yaw), sin(b.yaw)]
      if (Math.abs(x * c + z * n) < b.hx + 0.42 && Math.abs(z * c - x * n) < b.hz + 0.42)
        return false
    }
    return true
  }
  const risk = s =>
    shapes.some(l => TRICKY.has(l.type) && around(s - l.s + 1, length) < l.length + 2) ? 1 : 0
  const items = []
  const taken = []
  const groups = Math.max(3, Math.round(length / 38))
  for (let g = 0; g < groups; g++) {
    let best = null
    for (let t = 0; t < 12; t++) {
      const s = around(((g + 0.12 + (t / 12) * 0.76) / groups) * length, length)
      if (taken.some(b => apart(s, b) < 9)) continue
      for (let c = -2; c <= 2; c++) {
        const lane = (c / 2) * 0.86
        const four = [-1.5, -0.5, 0.5, 1.5].map(k => {
          const at = around(s + k * 1.35, length)
          return { kind: 'cell', s: at, d: lane * (node(at).width - 0.42) }
        })
        if (!four.every(p => open(p.s, p.d))) continue
        const score = roll() + 0.7 * risk(s) + 0.12 * Math.abs(c)
        if (!best || score > best.score) best = { score, four, s }
      }
    }
    if (!best) continue
    items.push(...best.four)
    taken.push(best.s)
  }
  for (let k = 0; k < NUTS; k++) {
    let best = null
    for (let t = 0; t < 26; t++) {
      const s = around(((k + 0.1 + (t / 26) * 0.85) / NUTS) * length, length)
      if (taken.some(b => apart(s, b) < 3.4)) continue
      for (let c = -3; c <= 3; c++) {
        const d = (c / 3) * (node(s).width - 0.42)
        if (!open(s, d)) continue
        const score = roll() + 1.2 * risk(s) + 0.25 * Math.abs(c)
        if (!best || score > best.score) best = { score, s, d }
      }
    }
    if (best) items.push({ kind: 'nut', index: k, s: best.s, d: best.d })
  }
  return items
}
