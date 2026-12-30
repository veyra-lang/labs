// More things to break on the circuits of the game: small groups that belong to the place.
//
// The notes of a circuit (course/plans/) name the things that matter there. fill() adds
// groups between them, the longest empty stretch first: at the outside of bends, beside
// jumps, where a short cut begins, else along the edge. It measures from the edge of the
// road and from the ways that drivers take, so a road may change without new numbers.
// Plain arithmetic only: every page and the server must get the same list.
import { around, clamp, cos, sin } from './course/math.mjs'
import { prepare } from './course/pilot.mjs'
import { KINDS } from './props.mjs'
import { dice } from './race.mjs'

// A group is a row of [kind, metres along the road, metres from the edge, turn, size].
// `wide` things lie along the edge by themselves.
const cones = [
  ['cone', -1.5, 0.12],
  ['cone', -0.5, 0.1],
  ['cone', 0.5, 0.1],
  ['cone', 1.5, 0.12],
]
const crates = [
  ['crate', -0.26, 0.04, 0.08],
  ['crate', 0.3, 0.06, -0.14, 0.94],
  ['crate', 0.02, 0.56, 0.5, 0.86],
]
const drums = [
  ['drum', -0.24, 0.05],
  ['drum', 0.2, 0.07],
  ['drum', 0.02, 0.48],
]
const hay = [
  ['hay', -0.5, 0.05],
  ['hay', 0.5, 0.05, 0.1],
]
const fence = [
  ['fence', -0.68, 0.06],
  ['fence', 0.68, 0.06],
]
const barrier = [
  ['barrier', -0.6, 0.06],
  ['barrier', 0.6, 0.06],
  ['cone', 1.6, 0.16],
]
const sacks = [
  ['sandbags', -0.55, 0.05],
  ['sandbags', 0.55, 0.05],
]
const bushes = [
  ['bush', -0.5, 0.06],
  ['bush', 0.2, 0.05, 0.6, 1.12],
  ['leaves', 0.9, 0.3],
]
const tubs = [
  ['planter', -0.75, 0.05],
  ['planter', 0.75, 0.05],
  ['bush', 0, 0.08, 0.4, 0.9],
]
const post = [
  ['parcels', -0.4, 0.05, 0.2],
  ['crate', 0.25, 0.05, -0.1],
  ['parcels', 0.05, 0.62, 0.9, 0.86],
]
const heap = [
  ['pallet', -0.5, 0.05, 0.06],
  ['drum', 0.45, 0.06],
  ['crate', 0.05, 0.72, 0.4, 0.9],
]
const snowmen = [
  ['snowman', 0, 0.12, 0.1],
  ['snow', -0.85, 0.08],
  ['snow', 0.8, 0.1, 0.5, 1.1],
]
const presents = [
  ['snowman', -0.45, 0.1, -0.2, 0.9],
  ['gifts', 0.3, 0.08, 0.3],
  ['gifts', 0.1, 0.62, 1, 0.84],
]
const ice = [
  ['icicles', -0.5, 0.06],
  ['snow', 0.3, 0.08],
  ['icicles', 0.95, 0.1],
]
const baskets = [
  ['fruit', -0.4, 0.05, 0.1],
  ['fruit', 0.35, 0.06, -0.2],
  ['crate', 0, 0.58, 0.4, 0.88],
]
const stall = [
  ['lantern', -0.7, 0.08],
  ['fruit', 0, 0.05, 0.15],
  ['parcels', 0.65, 0.06, -0.3],
]
const bins = [
  ['bin', -0.3, 0.06],
  ['parcels', 0.35, 0.06, 0.3],
  ['leaves', 0.1, 0.6],
]
const camp = [
  ['flag', -0.8, 0.1],
  ['sandbags', 0, 0.05],
  ['drum', 0.85, 0.06],
]
const wood = [
  ['tree', -0.3, 0.06],
  ['leaves', 0.55, 0.2],
  ['bush', 0.95, 0.06],
]
const lamps = [
  ['lantern', -0.9, 0.08],
  ['bush', 0, 0.06],
  ['lantern', 0.9, 0.08],
]

// Place: [at the outside of bends, along the road, light things for the inside of bends]
const TOWN = [[cones, hay, tubs], [tubs, bins, post, bushes, cones], 'cone leaves bush']
const PARK = [[hay, bushes, fence], [tubs, lamps, wood, bushes, bins], 'leaves bush cone']
const PIER = [[crates, drums, barrier], [heap, crates, post, drums], 'cone parcels flag']
const BEACH = [[sacks, hay, fence], [camp, crates, fence, drums], 'flag cone parcels']
const PIT = [[barrier, sacks, drums], [heap, drums, camp, cones], 'cone cone flag']
const WOOD = [[hay, fence, wood], [wood, bushes, crates, hay], 'leaves bush']
const FROST = [[snowmen, hay, ice], [snowmen, presents, ice, crates], 'snow cone']
const DOCK = [[drums, barrier, crates], [crates, heap, post, drums], 'cone parcels']
const MARKET = [[baskets, hay, crates], [baskets, stall, bins, post], 'cone parcels leaves']
const PLACES = {
  sails: TOWN,
  glass: TOWN,
  park: PARK,
  pier: PIER,
  beach: BEACH,
  pit: PIT,
  cliff: WOOD,
  forest: WOOD,
  fern: WOOD,
  ice: FROST,
  lights: FROST,
  slush: FROST,
  dock: DOCK,
  tunnel: DOCK,
  market: MARKET,
}

// Elements that leave their edges alone. Nothing stands on or in any other.
const CALM = new Set('patch camber crest wind washboard bowl ditch ledge split'.split(' '))
const JUMPS = new Set('kicker table gap rhythm'.split(' '))
const HALF = 0.27 // half a rover
const GRID = 5.5 // metres before the line where the rovers stand
const LIGHT = 0.16 // metres between a light thing and a rover on its way
const HEAVY = 0.42

/** How many things a lap should have: 27 on the shortest circuits, 40 on the longest. */
export const wanted = length => Math.max(27, Math.min(40, Math.round(20 + length / 25)))
const FAR = 30 // metres without anything: more than that gets one more group

/** The things to add to `own` on this circuit. */
export function fill(track, own) {
  const { length, nodes, step, shapes, solids, pools, boosts, goods = [] } = track
  const [outside, along, easy] = PLACES[track.theme] ?? TOWN
  const light = easy.split(' ')
  const roll = dice((track.id | 0) * 6151 + 977)
  const ways = prepare(track)
  const n = nodes.length
  const node = s => nodes[Math.floor(around(s, length) / step) % n]
  const apart = (a, b) => Math.abs(around(a - b + length / 2, length) - length / 2)
  const list = []

  /** Half of the room that a thing takes, across the road and along it. */
  const room = (kind, turn, scale) => {
    const [w, l] = KINDS[kind].foot
    const c = Math.abs(cos(turn))
    const n = Math.abs(sin(turn))
    return [(c * w + n * l) * scale, (n * w + c * l) * scale]
  }

  /** May something stand here? `x`, `z`: half of its room across and along. */
  function open(s, d, x, z, spare) {
    const a = node(s)
    if (around(s + GRID, length) < GRID + 5 || Math.abs(d) + x > a.width) return false
    for (let k = -4; k <= 4; k++) if (node(s + k).over !== undefined) return false
    for (const l of shapes) {
      if (CALM.has(l.type)) continue
      const margin = JUMPS.has(l.type) ? 1 : 1.6
      if (around(s - l.s + z + margin, length) < l.length + 2 * (z + margin)) return false
    }
    for (const p of pools)
      if (around(s - p.s + z + 1, length) < p.length + 2 * (z + 1)) return false
    // Level ground: no ramp, no hole, no step under it.
    const at = track.sample(s, d)
    if (Math.abs(at.bank) > 0.3 || Math.abs(at.grade) > 0.35) return false
    if (at.y < a.floor + a.slope * d - 0.35) return false
    for (const [i, k] of [
      [z, x],
      [z, -x],
      [-z, x],
      [-z, -x],
    ]) {
      const p = track.sample(s + i, clamp(d + k, -a.width, a.width))
      if (Math.abs(p.y - at.y - at.grade * i - at.bank * k) > 0.07) return false
    }
    for (const b of boosts) if (apart(s, b.s) < 2.2 + z && Math.abs(d - b.d) < 1) return false
    for (const b of solids) {
      const [dx, dz] = [at.x - b.x, at.z - b.z]
      const r = Math.max(x, z) + 0.12
      const [c, e] = [cos(b.yaw), sin(b.yaw)]
      if (Math.abs(dx * c + dz * e) < b.hx + r && Math.abs(dz * c - dx * e) < b.hz + r) return false
    }
    for (const g of goods) if (apart(s, g.s) < z + 0.7 && Math.abs(g.d - d) < x + 0.6) return false
    for (const p of [...own, ...list]) {
      const [px, pz] = room(p.kind, p.turn ?? 0, p.scale ?? 1)
      if (apart(s, p.s) < z + pz + 0.03 && Math.abs(p.d - d) < x + px + 0.03) return false
    }
    // Both ways round stay free, and beside the thing there is room for a rover.
    for (const w of ways)
      for (let i = -1; i <= 1; i++) {
        const r = Math.floor(around(s + i * (z + 0.3), length) / w.step) % w.count
        if (Math.abs(w.d[r] - d) < x + HALF + spare) return false
        const { shut } = w.rows[r]
        const wide = w.rows[r].w
        const from =
          w.d[r] < d ? Math.max(-wide, ...shut.map(b => (b[1] <= w.d[r] ? b[1] : -99))) : d + x
        const to =
          w.d[r] < d ? d - x : Math.min(wide, ...shut.map(b => (b[0] >= w.d[r] ? b[0] : 99)))
        if (to - from < 1.7) return false
      }
    return true
  }

  /** Put a thing at the edge, or as near to it as there is level ground. */
  function put(kind, s, side, gap, turn = 0, scale = 1) {
    s = around(s, length)
    // Long things look across the road when their turn is 0. At the edge they lie along it.
    const long = KINDS[kind].foot[0] > 0.3 && KINDS[kind].foot[1] < 0.16
    if (long) turn += (Math.PI / 2) * side
    const [x, z] = room(kind, turn, scale)
    const { mass, hold } = KINDS[kind]
    const spare = mass * hold < 2 ? LIGHT : HEAVY
    for (let more = 0; more < 1.7; more += 0.15) {
      const d = side * (node(s).width - x - gap - more)
      if (!open(s, d, x, z, spare)) continue
      list.push({ kind, s, d, turn, scale })
      return true
    }
    return false
  }
  /** One light thing lies away from its group, a hand beside the way: a tight line costs it. */
  function stray(s, side) {
    const kind = light[Math.floor(roll() * light.length)]
    const turn = (roll() - 0.5) * 1.4
    const [x, z] = room(kind, turn, 1)
    const r = Math.floor(around(s, length) / ways[0].step) % ways[0].count
    const way = Math.max(...ways.map(w => w.d[r] * side))
    const d = side * (way + HALF + LIGHT + 0.02 + x + roll() * 0.2)
    s = around(s, length)
    if (open(s, d, x, z, LIGHT)) list.push({ kind, s, d, turn, scale: 1 })
  }
  function group(rows, s, side) {
    const was = list.length
    // Now and then the other way round, so that two alike do not look alike.
    const flip = roll() < 0.5 ? -1 : 1
    // On a wide road a group comes in from the edge to where a rover runs wide: light
    // things to a good metre beside the way, heavy ones a little.
    const r = Math.floor(around(s, length) / ways[0].step) % ways[0].count
    const edge = node(s).width - Math.max(...ways.map(w => w.d[r] * side))
    const easy = rows.every(([kind]) => KINDS[kind].mass * KINDS[kind].hold < 2)
    const inwards = easy ? clamp(edge - 1.9, 0, 1.8) : clamp(edge - 2.8, 0, 0.7)
    for (const [kind, u, gap, turn = 0, scale = 1] of rows)
      put(kind, s + u * flip, side, gap + inwards, turn * flip + (roll() - 0.5) * 0.16, scale)
    if (list.length > was && roll() < 0.7) stray(s + 2 + roll() * 1.5, side)
    return list.length - was
  }

  // ---- good places ----
  const spots = [] // { s, side, bend }
  const reach = Math.max(1, Math.round(2.2 / step))
  let last = -1e9
  for (let i = 0; i < n; i++) {
    const c = Math.abs(nodes[i].curve)
    if (c < 0.06 || i * step - last < 6) continue
    let top = true
    for (let k = -reach; k <= reach && top; k++)
      if (Math.abs(nodes[(i + k + n) % n].curve) > c) top = false
    if (!top) continue
    last = i * step
    const inside = nodes[i].curve > 0 ? 1 : -1
    spots.push({ s: last + 2.6, side: -inside, bend: inside, apex: last, sharp: c })
  }
  for (const l of shapes) {
    if (JUMPS.has(l.type)) {
      spots.push(
        { s: l.s - 2.6, side: 1, jump: true },
        { s: l.s + l.length + 3, side: -1, jump: true },
      )
    }
  }
  // Where the bold way leaves the careful one a short cut begins.
  const [safe, bold] = ways
  if (bold !== safe)
    for (let r = 0; r < safe.count; r++) {
      const now = bold.d[r] - safe.d[r]
      const then =
        bold.d[(r + safe.count - 1) % safe.count] - safe.d[(r + safe.count - 1) % safe.count]
      if (Math.abs(now) > 0.8 && Math.abs(then) <= 0.8)
        spots.push({ s: r * safe.step - 1, side: now > 0 ? 1 : -1, jump: true })
    }

  // ---- fill the longest empty stretch, again and again ----
  const most = Math.max(wanted(length), own.length)
  const dead = new Set()
  let turnOf = Math.floor(roll() * 8)
  let hand = roll() < 0.5 ? -1 : 1
  for (let round = 0; round < 60; round++) {
    const at = [...own, ...list].map(p => around(p.s, length)).sort((a, b) => a - b)
    if (!at.length) at.push(0)
    let gap = null
    for (const [k, from] of at.entries()) {
      const long = k + 1 < at.length ? at[k + 1] - from : length - from + at[0]
      if (long > 5 && !dead.has(Math.round(from)) && (!gap || long > gap.long)) gap = { from, long }
    }
    const count = own.length + list.length
    if (!gap || count >= most + 14 || (count >= most && gap.long < FAR)) break
    const inner = s => {
      const q = around(s - gap.from, length)
      return q > gap.long * 0.2 && q < gap.long * 0.8 ? Math.abs(q / gap.long - 0.5) : 9
    }
    const good = spots.filter(p => inner(p.s) < 9).sort((a, b) => inner(a.s) - inner(b.s))
    let done = 0
    for (const p of good) {
      const sets = p.bend ? outside : along
      done = group(sets[turnOf++ % sets.length], p.s, p.side)
      if (p.bend) {
        // The tightest line costs a light thing, and arrows show a sharp bend.
        const w = safe.d[Math.floor(around(p.apex, length) / safe.step) % safe.count]
        const off = Math.max(0.1, node(p.apex).width - Math.abs(w) - HALF - LIGHT - 0.55)
        if (w * p.bend > 0)
          done += put(light[Math.floor(roll() * light.length)], p.apex + 0.8, p.bend, off) ? 1 : 0
        if (p.sharp > 0.12 && roll() < 0.5)
          done += put(p.bend > 0 ? 'sign' : 'signLeft', p.apex - 1.6, p.side, 0.05, -p.bend * 0.4)
            ? 1
            : 0
      }
      if (done) break
    }
    // No bend and no jump here: along the edge, now left, now right. Where a group does
    // not fit a single light thing may.
    const set = along[turnOf % along.length]
    const alone = [[light[turnOf % light.length], 0, 0.1]]
    for (const rows of [set, alone])
      for (let k = 0; k < gap.long * 0.7 && !done; k++) {
        const s = gap.from + gap.long / 2 + ((k % 2 ? 1 : -1) * k) / 2
        done = group(rows, s, hand) || group(rows, s, -hand)
      }
    if (done) {
      turnOf++
      hand = -hand
    }
    if (!done) dead.add(Math.round(gap.from))
  }
  return list
}
