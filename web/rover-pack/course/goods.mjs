// Where the coins lie on a circuit. Same circuit, same places.
//
// A row of coins shows a way: the line through a bend or a chicane, an arc over a jump,
// and once on every circuit a strip along the edge. Three big coins stand where it takes
// courage. In the data a coin is a 'cell' and a big one is a 'nut': saved games know
// these names. Each item is { kind, s, d, up, row, step, size } or { kind, index, s, d,
// up }: `up` metres over the road, `step` of `size` in its row.
import { around, clamp, cos, mix, sin } from './math.mjs'
import { prepare } from './pilot.mjs'

const BIG = 3
const GAP = 1.35 // metres from coin to coin
const EDGE = 0.46 // metres between a coin and the end of the road
const G = 9.81
const PACE = 8.4 // m/s: how fast a rover leaves a ramp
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
  const [calm, bold] = prepare(track)
  /** Metres right of the middle of a driver's line. */
  const line = (way, s) => {
    const u = around(s, length) / way.step
    const k = Math.floor(u) % way.count
    return mix(way.d[k], way.d[(k + 1) % way.count], u - Math.floor(u))
  }
  const edge = s => node(s).width - EDGE

  const moves = s =>
    shapes.some(
      l => (l.moving || (l.clock && !l.belt)) && around(s - l.s + 1.6, length) < l.length + 3.2,
    )
  /** Does a box of an element stand here? */
  function shut(p) {
    for (const b of solids) {
      const [x, z] = [p.x - b.x, p.z - b.z]
      if (Math.abs(x) + Math.abs(z) > b.hx + b.hz + 2) continue
      const [c, n] = [cos(b.yaw), sin(b.yaw)]
      if (Math.abs(x * c + z * n) < b.hx + 0.42 && Math.abs(z * c - x * n) < b.hz + 0.42)
        return true
    }
    return false
  }
  /** Can a rover drive here at any time? */
  function open(s, d) {
    const a = node(s)
    if (apart(s, 0) < 7 || Math.abs(d) > a.width - 0.42) return false
    const p = track.sample(s, d)
    if (Math.abs(p.bank) > 0.6 || Math.abs(p.grade) > 0.6) return false
    if (p.y < a.floor + a.slope * d - 0.35) return false // a hole or a ditch
    for (const b of boosts) if (apart(s, b.s) < 1.6 && Math.abs(d - b.d) < 0.8) return false
    return !moves(s) && !shut(p)
  }
  const risk = s =>
    shapes.some(l => TRICKY.has(l.type) && around(s - l.s + 1, length) < l.length + 2) ? 1 : 0

  const items = []
  const taken = [] // stretches that have coins: { s, r }
  const free = (s, r) => taken.every(b => apart(s, b.s) > b.r + r)
  let rows = 0
  const lay = list => {
    for (const [step, p] of list.entries())
      items.push({
        kind: 'cell',
        s: p.s,
        d: p.d,
        up: p.up ?? 0,
        row: rows,
        step,
        size: list.length,
      })
    rows++
  }

  // ---- arcs over jumps ----
  /** The way of a rover through the air from a ramp, as places on it. */
  function arc(l, big) {
    const f = l.flights[0]
    const lip = around(l.s + f.q, length)
    const d = f.wide < 90 ? f.d : line(bold, lip)
    if (moves(lip) || apart(lip, 0) < 14 || Math.abs(d) > edge(lip)) return null
    const from = track.sample(lip - 0.2, d)
    const pace = Math.max(PACE, (l.air?.[0]?.least ?? 0) * 1.12)
    const rise = Math.max(from.grade * 0.5, f.slope * 0.86 + from.grade * 0.1)
    const at = x => {
      const s = around(lip + x, length)
      const p = track.sample(s, d)
      if (x < 0) return { s, d, up: 0, p }
      const y = from.y + rise * x - (G / 2) * (x / pace) ** 2 * (1 + rise * rise)
      return { s, d, up: Math.max(0, y - p.y), p }
    }
    // It ends where the rover comes down.
    let far = 0.6
    while (far < 12 && at(far).up > 0.04) far += 0.2
    if (far < 2.4) return null
    const count = far > 5.4 ? 7 : 6
    const from0 = -1.1
    const gap = clamp((far + 0.8 - from0) / (count - 1 + (big ? 1 : 0)), 0.95, 1.5)
    const list = Array.from({ length: count + (big ? 1 : 0) }, (_, k) => at(from0 + k * gap))
    if (list.some(q => Math.abs(q.d) > node(q.s).width - 0.42 || shut(q.p))) return null
    // The big one hangs at the top, in the middle of the row.
    const top = big ? list.reduce((a, b) => (b.up > a.up ? b : a)) : null
    return {
      list: list.filter(q => q !== top),
      top,
      s: around(lip + far / 2, length),
      r: far / 2 + 3,
    }
  }
  const jumps = shapes
    .filter(l => l.flights?.length && l.flights[0].slope > 0.1 && !l.clock && !l.moving)
    .sort((a, b) => b.flights[0].rise - a.flights[0].rise || a.s - b.s)
  let crown = null
  for (const l of jumps) {
    if (rows >= 2) break
    const it = arc(l, !crown)
    if (!it || !free(it.s, it.r)) continue
    crown ??= it.top
    lay(it.list)
    taken.push({ s: it.s, r: it.r })
  }

  // ---- rows on the road ----
  /** `count` coins around s on the way that d(s, k) says, or nothing. */
  function row(s, count, gap, way) {
    const list = []
    for (let k = 0; k < count; k++) {
      const at = around(s + (k - (count - 1) / 2) * gap, length)
      const d = clamp(way(at, k), -edge(at), edge(at))
      if (!open(at, d)) return null
      list.push({ s: at, d })
    }
    return list
  }
  const swing = list => Math.max(...list.map(p => p.d)) - Math.min(...list.map(p => p.d))
  const groups = Math.max(3, Math.round(length / 38)) - rows
  let brave = 0 // rows along the edge
  let weave = 0 // rows that swing from side to side
  for (let g = 0; g < groups; g++) {
    let best = null
    const count = 6 + Math.floor(roll() * 3)
    for (const [n, gap] of [
      [count, GAP],
      [6, 1.2],
    ]) {
      const r = ((n - 1) * gap) / 2
      for (let t = 0; t < 14; t++) {
        const s = around(((g + 0.06 + (t / 14) * 0.88) / groups) * length, length)
        if (!free(s, r + 2.5)) continue
        const luck = roll()
        const side = roll() < 0.5 ? -1 : 1
        const mine = [['line', row(s, n, gap, at => line(calm, at))]]
        if (bold !== calm) mine.push(['line', row(s, n, gap, at => line(bold, at))])
        if (!brave) mine.push(['edge', row(s, n, gap, at => side * edge(at))])
        // A slalom of its own, where the road is wide and straight.
        const straight = Math.abs(node(s).curve) < 0.03 && node(s).width > 1.9
        if (!weave && straight)
          mine.push([
            'weave',
            row(
              s,
              n,
              gap,
              (at, k) => side * 0.8 * sin((k - (n - 1) / 2) * 0.95) + line(calm, at) * 0.4,
            ),
          ])
        for (const [what, list] of mine) {
          if (!list) continue
          const score =
            luck +
            (what === 'edge'
              ? 0.35 + 0.8 * risk(s)
              : what === 'weave'
                ? 0.4
                : Math.min(1.1, swing(list) * 0.55) + 0.3 * risk(s))
          if (!best || score > best.score) best = { score, list, s, r, what }
        }
      }
      if (best) break
    }
    if (!best) continue
    if (best.what === 'edge') brave++
    if (best.what === 'weave' || swing(best.list) > 1.5) weave++
    lay(best.list)
    taken.push({ s: best.s, r: best.r })
  }
  items.sort((a, b) => a.row - b.row || a.step - b.step)

  // ---- the big ones ----
  const third = crown ? Math.floor((crown.s / length) * BIG) : -1
  for (let k = 0; k < BIG; k++) {
    if (k === third) {
      items.push({ kind: 'nut', index: k, s: crown.s, d: crown.d, up: crown.up })
      continue
    }
    let best = null
    for (const room of [1.6, 0.2]) {
      for (let t = 0; t < 26; t++) {
        const s = around(((k + 0.1 + (t / 26) * 0.85) / BIG) * length, length)
        if (!free(s, room)) continue
        for (let c = -3; c <= 3; c++) {
          const d = (c / 3) * (node(s).width - 0.42)
          if (!open(s, d)) continue
          const score = roll() + 1.2 * risk(s) + 0.25 * Math.abs(c)
          if (!best || score > best.score) best = { score, s, d }
        }
      }
      if (best) break
    }
    if (best) items.push({ kind: 'nut', index: k, s: best.s, d: best.d, up: 0 })
  }
  return items
}
