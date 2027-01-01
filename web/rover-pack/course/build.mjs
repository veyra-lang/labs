// A plan in, a circuit out. The plan is plain data (see kinds.mjs), the circuit is the
// object that the game, the simulation, the bots and the pictures read.
//
// build(plan) works in Node and in a browser, needs no clock and no random numbers, and
// gives the same bits everywhere.
import { goods } from './goods.mjs'
import { complete } from './kinds.mjs'
import { centre } from './line.mjs'
import { around, clamp, cos, curve, far, mix, sin, smooth, soften, stairs, turn } from './math.mjs'
import { shape } from './shapes.mjs'

export const WIDE = 65 // numbers in one row of the ground
const CELL = 0.19 // metres between them, as in the simulation
/** Raise it when the same plan gives another road: best times belong to a road. */
const EDITION = 1

// Small waves of each ground, in metres.
const ROUGH = [0, 0.0019, 0.0026, 0.01, 0.013, 0.008, 0.0015, 0.0006, 0.005]
// What lies on top of what.
const ORDER =
  'steps crest ledge bowl halfpipe camber ditch table kicker rhythm moguls split patch belt washboard logs deck ford tide narrow gap waves drawbridge'.split(
    ' ',
  )

/** A number that changes with the road. */
export function stamp(plan) {
  const { path, line, start, height, width, bank, ground, items, boosts, props, laps } = plan
  const text = JSON.stringify([
    EDITION,
    ...[path, line, start, height, width, bank, ground, items, boosts, props, laps].map(
      v => v ?? 0,
    ),
  ])
  let h = 2166136261
  for (let k = 0; k < text.length; k++) h = Math.imul(h ^ text.charCodeAt(k), 16777619)
  return h >>> 0
}

/** Half widths that a rover can follow: never a jump, never wider than the bend allows. */
export function widths(nodes, half, step) {
  const n = nodes.length
  for (const a of nodes) a.width = Math.min(half(a.s), 0.83 / Math.max(0.01, Math.abs(a.curve)))
  for (let round = 0; round < 2; round++) {
    for (let k = 0; k < n; k++)
      nodes[(k + 1) % n].width = Math.min(nodes[(k + 1) % n].width, nodes[k].width + 0.3 * step)
    for (let k = n; k-- > 0;)
      nodes[k].width = Math.min(nodes[k].width, nodes[(k + 1) % n].width + 0.3 * step)
  }
}

export function build(plan) {
  const { length, step, nodes, corners } = centre(plan)
  const n = nodes.length
  const floor = curve(plan.height ?? [[0, 0]], length)
  const ground = stairs(plan.ground ?? [[0, 0]], length)
  widths(nodes, curve(plan.width ?? [[0, 3]], length), step)

  const own = plan.bank && curve(plan.bank, length)
  const lean = soften(
    nodes.map(a => {
      const calm = smooth((Math.min(a.s, length - a.s) - 4) / 8)
      return own ? own(a.s) : calm * clamp(-a.curve * 0.48, -0.065, 0.065)
    }),
    own ? 0.01 : 0.9 / step,
  )
  for (const [k, a] of nodes.entries()) {
    a.floor = floor(a.s)
    a.slope = lean[k]
    a.surf = ground(a.s)
  }

  const items = (plan.items ?? []).map(complete)
  for (const item of items) item.s = around(item.s, length)
  const shapes = items.map(item => shape(item, { floor }))
  const layers = [...shapes]
    .filter(a => a.f)
    .sort((a, b) => ORDER.indexOf(a.type) - ORDER.indexOf(b.type))

  // The ground: one row per node, `across` cells from edge to edge.
  const across = Math.min(
    WIDE - 1,
    2 * Math.ceil(nodes.reduce((w, a) => Math.max(w, a.width), 0) / CELL),
  )
  const heights = new Float32Array(n * WIDE)
  const codes = new Uint8Array(n * WIDE)
  const groomed = plan.groomed === true
  const here = layers.map(() => 0)
  const o = { y: 0, g: 0 }
  for (let k = 0; k < n; k++) {
    const a = nodes[k]
    let busy = 0
    for (const [i, l] of layers.entries()) {
      here[i] = around(a.s - l.s + 0.001, length) - 0.001
      if (here[i] > l.length) here[i] = -1
      else busy++
    }
    for (let c = 0; c <= across; c++) {
      const d = ((c * 2) / across - 1) * a.width
      o.y = a.floor + a.slope * d
      o.g = a.surf
      if (busy)
        for (let i = 0; i < layers.length; i++)
          if (here[i] !== -1) layers[i].f(Math.max(0, here[i]), d, a.width, o, a)
      const rough = groomed ? 0 : ROUGH[o.g]
      if (rough) {
        // Soft ground has long waves only: a rover that stands must be able to drive off.
        o.y +=
          o.g < 3 || o.g > 6
            ? rough *
              (sin(7.23 * a.s + 1.3 * d) * 0.51 +
                sin(16.78 * a.s - 4 * d) * 0.35 +
                cos(5.5 * a.s + 5.721 * d) * 0.48)
            : rough *
              (sin(2.4 * a.s + 1.3 * d) * 0.72 +
                sin(6.1 * a.s - 4 * d) * 0.2 +
                cos(1.3 * a.s + 5.721 * d) * 0.5)
        if (o.g === 4 || o.g === 5) {
          const rut = d + 0.141 * sin(0.52 * a.s + n)
          o.y += 0.037 * Math.min(1, Math.abs(rut) * 0.4) - 0.008 * cos(rut * 13.37)
        }
      }
      heights[k * WIDE + c] = o.y
      codes[k * WIDE + c] = o.g
    }
  }

  firm(heights, codes, n, across, step)

  const column = (a, d) => clamp((d / a.width + 1) * 0.5 * across, 0, across)
  const level = (k, d) => {
    const u = column(nodes[k], d)
    const c = Math.min(across - 1, Math.floor(u))
    return mix(heights[k * WIDE + c], heights[k * WIDE + c + 1], u - c)
  }
  for (let k = 0; k < n; k++) {
    const a = nodes[k]
    a.y = level(k, 0)
    a.surface = codes[k * WIDE + across / 2]
    a.bank = (level(k, 0.04) - level(k, -0.04)) / 0.08
  }
  for (let k = 0; k < n; k++)
    nodes[k].grade = (nodes[(k + 1) % n].y - nodes[(k + n - 1) % n].y) / (2 * step)

  /** The road at s metres from the start and d metres from its middle, + is right. */
  function sample(s, d = 0) {
    s = around(s, length)
    const k = Math.min(n - 1, Math.floor(s / step))
    const a = nodes[k]
    const next = (k + 1) % n
    const b = nodes[next]
    const t = clamp((s - a.s) / step)
    const yaw = a.yaw + turn(b.yaw - a.yaw) * t
    const from = level(k, d)
    const to = level(next, d)
    const near = t < 0.5 ? k : next
    return {
      x: mix(a.x, b.x, t) + cos(yaw) * d,
      y: mix(from, to, t),
      z: mix(a.z, b.z, t) + sin(yaw) * d,
      yaw,
      s,
      bank: d === 0 ? mix(a.bank, b.bank, t) : (level(near, d + 0.1) - level(near, d - 0.1)) / 0.2,
      grade: d === 0 ? mix(a.grade, b.grade, t) : (to - from) / step,
      width: mix(a.width, b.width, t),
      surface: codes[near * WIDE + Math.round(column(nodes[near], d))],
      curve: mix(a.curve, b.curve, t),
    }
  }

  const at = s => nodes[Math.floor(around(s, length) / step) % n]
  /** An upright box of an element in the world. */
  function block(b, l, item, d) {
    const s = around(l.s + b.q, length)
    const a = at(s)
    // A wall follows the edge of a road that gets wider, without a step between its pieces.
    let lean = 0
    if (typeof b.d === 'function' && b.along > 0.2)
      lean = (b.d(at(around(s + 0.5, length)).width) - b.d(at(around(s - 0.5, length)).width)) / 1
    d ??= typeof b.d === 'function' ? b.d(a.width) : b.d
    const p = sample(s, 0)
    const base = a.floor + a.slope * d
    return {
      item,
      s,
      d,
      x: p.x + cos(p.yaw) * d,
      z: p.z + sin(p.yaw) * d,
      yaw: p.yaw + lean + (b.turn ?? 0),
      hx: b.across,
      hz: b.along,
      y0: base + b.low,
      y1: base + b.high,
      look: b.look ?? (b.island ? 'island' : b.hidden ? '' : 'block'),
    }
  }
  // The middle of an element, where a moving one stands: the simulation and the page use it.
  for (const [no, l] of shapes.entries()) {
    l.no = no
    l.frame = sample(l.s + l.length / 2)
    l.base = at(l.frame.s)
  }
  const solids = shapes.flatMap((l, item) => (l.solids ?? []).map(b => block(b, l, item)))

  /** Water: `y` is its height in the world, `rise(t)` moves it with the clock. */
  const pools = shapes.flatMap((l, item) =>
    (l.pools ?? []).map(p => ({
      ...p,
      item,
      s: around(l.s + p.from, length),
      length: p.to - p.from,
      y: at(l.s + (p.from + p.to) / 2).floor + p.level,
    })),
  )
  bridges(nodes, step)

  const boosts = (plan.boosts ?? [])
    .slice(0, 4)
    .map(([s, d]) => ({ s, d, width: 0.98, length: 1.52 }))
  let lying = null
  return {
    id: plan.id ?? 1000,
    region: plan.region ?? 0,
    name: plan.name ?? 'Circuit',
    theme: plan.theme ?? 'park',
    laps: plan.laps ?? 2,
    par: plan.par ?? Math.round((length * (plan.laps ?? 2)) / 6.4),
    length,
    step,
    nodes,
    corners,
    // The game asks for tunnels by this name; all other elements stand in `items`.
    features: items
      .filter(a => a.type === 'tunnel')
      .map(a => ({
        type: 'tunnel',
        s: around(a.s + a.length / 2, length),
        d: 0,
        length: a.length,
        width: 8,
        side: 0,
      })),
    boosts,
    ...(plan.props ? { props: plan.props, autoProps: false } : {}),
    plan,
    rev: stamp(plan),
    items,
    shapes,
    solids,
    pools,
    block,
    /** Coins, small and big, laid out when somebody asks. */
    get goods() {
      return (lying ??= goods(this))
    },
    grid: { heights, codes, across, columns: WIDE },
    sample,
  }
}

// The steepest climb that road tires can start on, and what a steeper one is laid with.
const HOLD = { 3: [0.17, 2], 4: [0.085, 2], 5: [0.17, 8], 6: [0.13, 8] }

/** Climbs on soft ground get planks or stone, so that no rover is ever trapped below one. */
function firm(heights, codes, n, across, step) {
  const reach = Math.max(1, Math.round(2.2 / step))
  const grow = Math.round(1.4 / step)
  const at = (k, c) => (around(k, n) * WIDE + c) | 0
  const steep = new Uint8Array(n * WIDE)
  for (let k = 0; k < n; k++) {
    let soft = 0
    let many = 0
    for (let c = 0; c <= across; c++) {
      const rule = HOLD[codes[at(k, c)]]
      if (!rule) continue
      soft++
      if (heights[at(k + reach, c)] - heights[at(k, c)] < rule[0] * reach * step) continue
      steep[at(k, c)] = 1
      many++
    }
    // Planks lie across the whole road when a good part of it needs them.
    if (many > soft * 0.3) for (let c = 0; c <= across; c++) steep[at(k, c)] = 1
  }
  const was = codes.slice()
  const start = k => k * step < 13 || (n - k) * step < 9
  for (let k = 0; k < n; k++)
    for (let c = 0; c <= across; c++) {
      if (!HOLD[was[at(k, c)]]) continue
      // Nobody starts in the mud.
      if (was[at(k, c)] === 4 && start(k)) codes[at(k, c)] = 2
      for (let o = -grow; o <= reach; o++)
        if (steep[at(k - o, c)]) {
          codes[at(k, c)] = HOLD[was[at(k, c)]][1]
          break
        }
    }
}

/** Mark the nodes that have another stretch of the road under them: node.over = metres. */
function bridges(nodes, step) {
  const n = nodes.length
  const cell = 4
  const map = new Map()
  const key = (x, z) => Math.floor(x / cell) * 65536 + Math.floor(z / cell)
  for (let k = 0; k < n; k += 2) {
    const at = key(nodes[k].x, nodes[k].z)
    if (!map.has(at)) map.set(at, [])
    map.get(at).push(k)
  }
  for (const [k, a] of nodes.entries()) {
    let least = 99
    for (let i = -2; i <= 2; i++)
      for (let j = -2; j <= 2; j++)
        for (const m of map.get(key(a.x, a.z) + i * 65536 + j) ?? []) {
          const b = nodes[m]
          const apart = Math.min(around(k - m, n), around(m - k, n)) * step
          if (apart < 9 || a.floor - b.floor < 0.9) continue
          if (far(a.x - b.x, a.z - b.z) < b.width + 0.9) least = Math.min(least, a.floor - b.floor)
        }
    if (least < 99) a.over = least
  }
}
