// Frost Fair, the New Year circuit: number 51, on an island of its own.
//
// Only the shape of the road is here: numbers and arithmetic, no browser, so a
// race server can import it. `winter()` returns the same kind of object that
// the game makes for the other fifty circuits.
const TAU = Math.PI * 2
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))
const smooth = v => ((v = clamp(v)), v * v * (3 - 2 * v))
const mix = (a, b, t) => a + (b - a) * t
const around = (n, m) => n - m * Math.floor(n / m)
const turn = a => a - TAU * Math.floor((a + Math.PI) / TAU)

export const STONE = 8
export const SNOW = 5
export const ICE = 6
export const WOOD = 2

export const WINTER = {
  id: 50,
  region: 5,
  name: 'Frost Fair',
  island: 'New Year Isle',
  theme: 'fair',
  laps: 2,
  par: 98,
}

/**
 * Control points of a closed spline: east, north, height and half the width of
 * the road, all in metres. The start line is at the first point, facing north.
 */
const POINTS = [
  [0, 0, 0.95, 3.3, 'start'],
  [0, 12, 0.95, 3.3],
  [0, 23, 0.95, 3.4, 'tree'],
  [6, 34, 0.92, 3.5],
  [18, 37, 0.75, 3.4, 'gate'],
  [28, 34, 0.35, 3.9, 'lake'],
  [38, 34, 0.03, 4.6],
  [47, 40, 0, 5],
  [56, 49, 0, 5],
  [69, 54, 0, 5],
  [82, 51, 0, 5],
  [90, 40, 0, 5],
  [88, 27, 0.05, 4.7],
  [81, 18, 0.35, 4, 'shore'],
  [77, 8, 1.4, 3.3, 'climb'],
  [79, -3, 2.9, 3],
  [78, -14, 4.2, 3],
  [69, -22, 5, 3.1, 'top'],
  [58, -23, 4.95, 3.1, 'run'],
  [47, -21, 4.5, 3.2],
  [36, -20, 3.05, 3.3, 'landing'],
  [27, -24, 2.2, 3.1, 'wood'],
  [19, -32, 1.75, 2.9],
  [10, -35, 1.45, 2.7],
  [2, -30, 1.2, 2.55, 'town'],
  [-6, -34, 1.05, 2.5],
  [-15, -32, 1, 2.45],
  [-15, -21, 0.97, 2.4],
  [-5, -16, 0.95, 2.5],
  [0, -9, 0.95, 2.9],
]
const STEP = 0.215

/**
 * Rows of coins: mark, metres after it, how many, metres right of the centre line and how
 * d changes from one coin to the next. They pay for the slower or braver line: the planks
 * on the lake, the jump, the outside of a bend, a slalom between the houses.
 */
const ROWS = [
  ['start', 10, 7, -1.3, 0.3],
  ['lake', 13, 7, 1.8, -0.35],
  ['lake', 49, 8, 'planks', 0],
  ['climb', 8, 7, 1.1, -0.3],
  ['run', 6, 6, 'jump', 0],
  ['wood', 7, 7, -1, 0.33],
  ['town', 28, 7, 'weave', 0.75],
]
const GAP = 1.35
/** The big coins: mark, metres after it, side, metres from the edge. The second hangs over the jump. */
const BIG = [
  ['lake', 78, 1, 0.75],
  ['run', 6 + 3 * 1.35, 0, 0],
  ['town', 18.5, 1, 0.42],
]

/**
 * Things that break, for smash.mjs: kind, mark of the road, metres after it,
 * side, metres from the edge of the road (minus is outside), turn and scale.
 * All of them stand where only a rover that runs wide meets them.
 */
const THINGS = [
  // The square: presents under the big tree, crates in front of the stalls.
  ['fruit', 'start', 6.1, 1, 0.12, 0.2, 1],
  ['gifts', 'start', 10.6, 1, 0.1, -0.3, 1.1],
  ['crate', 'start', 10.4, -1, 0.14, 0.4, 1],
  ['snowman', 'start', 17.5, 1, 0.16, 0.5, 1.15],
  ['gifts', 'tree', 1.5, 1, 0.12, 0.6, 1.2],
  ['gifts', 'tree', 3, 1, 0.02, -0.2, 0.9],
  ['gifts', 'tree', 9, 1, 0.1, 0.2, 1.1],
  ['snowman', 'tree', 14, -1, 0.2, -0.5, 1.2],
  ['hay', 'tree', 17.5, -1, 0.1, 0.9, 1],
  ['hay', 'tree', 18.4, -1, 0.05, 1.2, 1],
  // The lake: the wide line pays with a heap of snow or a row of ice.
  ['icicles', 'gate', 5.6, -1, 0.1, 0, 1.2],
  ['icicles', 'gate', 5.6, 1, 0.1, 0, 1.2],
  ['snowman', 'lake', 20, 1, 0.35, 0.4, 1.25],
  ['snow', 'lake', 34, -1, 0.3, 0, 1.4],
  ['icicles', 'lake', 47, 1, 0.3, 0.1, 1.3],
  ['icicles', 'lake', 48, 1, 0.24, 0.1, 1.1],
  ['snow', 'lake', 62, 1, 0.3, 0, 1.4],
  ['icicles', 'lake', 73, 1, 0.3, 0.1, 1.3],
  ['snowman', 'lake', 87, -1, 0.3, -0.5, 1.25],
  // Up the hill and down through the wood.
  ['snowman', 'climb', 6, 1, 0.14, 0.4, 1.1],
  ['snow', 'climb', 15, -1, 0.2, 0, 1.2],
  ['crate', 'climb', 25, 1, 0.12, 0.3, 1],
  ['crate', 'climb', 25.7, 1, 0.1, -0.2, 0.9],
  ['snowman', 'top', 5, 1, 0.15, 0.5, 1.15],
  ['snow', 'landing', 6, -1, 0.18, 0, 1.3],
  ['snowman', 'landing', 13, 1, 0.14, 0.5, 1.1],
  ['hay', 'wood', 9.5, -1, 0.08, 0.2, 1],
  ['hay', 'wood', 10.4, -1, 0.06, -0.1, 1],
  // The narrow streets.
  ['parcels', 'town', 3, 1, 0.08, 0.2, 1],
  ['fruit', 'town', 11, -1, 0.08, 0, 1],
  ['snowman', 'town', 15.5, 1, 0.12, 0.6, 1],
  ['gifts', 'town', 27, -1, 0.08, 0.1, 1],
  ['crate', 'town', 36, 1, 0.1, 0.5, 1],
  ['fruit', 'town', 43, -1, 0.1, 0.1, 1.1],
  ['snowman', 'town', 47, 1, 0.16, 0.4, 1.1],
]

/** One value of the uniform cubic spline between points k and k + 1. */
function spline(k, t, channel) {
  const n = POINTS.length
  const [a, b, c, d] = [-1, 0, 1, 2].map(i => POINTS[around(k + i, n)][channel])
  const r = 1 - t
  return (
    (a * r * r * r +
      b * (4 - 6 * t * t + 3 * t * t * t) +
      c * (4 - 6 * r * r + 3 * r * r * r) +
      d * t * t * t) /
    6
  )
}

function centreLine() {
  const fine = []
  let s = 0
  for (let k = 0; k < POINTS.length; k++)
    for (let q = 0; q < 80; q++) {
      const t = q / 80
      const p = { x: spline(k, t, 0), z: -spline(k, t, 1), u: k + t }
      const last = fine.at(-1)
      if (last) s += Math.hypot(p.x - last.x, p.z - last.z)
      fine.push({ ...p, s })
    }
  const first = fine[0]
  const end = fine.at(-1)
  const length = s + Math.hypot(first.x - end.x, first.z - end.z)
  fine.push({ ...first, u: POINTS.length, s: length })
  const count = Math.ceil(length / STEP)
  const step = length / count
  let f = 1
  const nodes = Array.from({ length: count }, (_, k) => {
    const at = k * step
    while (fine[f].s < at) f++
    const a = fine[f - 1]
    const b = fine[f]
    const t = (at - a.s) / (b.s - a.s)
    return { s: at, x: mix(a.x, b.x, t), z: mix(a.z, b.z, t), u: mix(a.u, b.u, t) }
  })
  const near = k => nodes[around(k, count)]
  for (let k = 0; k < count; k++)
    nodes[k].yaw = Math.atan2(near(k + 1).x - near(k - 1).x, near(k - 1).z - near(k + 1).z)
  for (let k = 0; k < count; k++)
    nodes[k].curve = turn(near(k + 2).yaw - near(k - 2).yaw) / (4 * step)
  return { length, step, nodes }
}

let made = null

/** The circuit. The same object every time: the game keeps data by identity. */
export function winter() {
  if (made) return made
  const line = centreLine()
  const { length, step, nodes } = line
  const count = nodes.length
  const spot = name => {
    const k = POINTS.findIndex(p => p[4] === name)
    return nodes.find(n => n.u >= k).s
  }
  const marks = Object.fromEntries(POINTS.filter(p => p[4]).map(p => [p[4], spot(p[4])]))
  const within = (s, a, b, soft) => smooth((s - a) / soft) * smooth((b - s) / soft)

  // The kicker is a ramp of packed snow in the left half of the road. The right
  // half stays flat: safe, but without the flight.
  const jump = { type: 'jump', s: marks.run + 7, d: -1.15, length: 4.7, width: 2.7, side: -1 }
  const features = [jump]

  for (const node of nodes) {
    const k = Math.floor(node.u)
    const t = node.u - k
    node.floor = spline(k, t, 2)
    node.width = Math.min(spline(k, t, 3), 0.8 / Math.max(0.01, Math.abs(node.curve)))
    node.slope =
      clamp(-node.curve * 0.42, -0.06, 0.06) * (1 - within(node.s, marks.lake, marks.shore, 9))
    node.feature = Math.abs(node.s - jump.s) < jump.length / 2 ? jump : null
  }
  for (let pass = 0; pass < 3; pass++) {
    const slope = nodes.map(n => n.slope)
    for (let k = 0; k < count; k++) {
      const n = nodes[k]
      n.slope = (slope[around(k - 3, count)] + slope[around(k + 3, count)] + slope[k] * 2) * 0.25
      for (const side of [-1, 1])
        n.width = Math.min(n.width, nodes[around(k + side, count)].width + 0.17 * step)
    }
    for (let k = count - 1; k >= 0; k--)
      nodes[k].width = Math.min(nodes[k].width, nodes[(k + 1) % count].width + 0.17 * step)
  }

  // A road of planks lies on the ice along the outside of the long bend: more
  // metres than the ice, but it holds the wheels.
  const planks = { from: marks.lake + 33, to: marks.shore - 7, inner: 2.35, outer: 0.55 }
  const wave = (s, a, b) => Math.sin(s * a + b)
  /** What lies on the road: swept stone in town, ice on the lake, else snow. */
  function matter(node, d) {
    const { s, width } = node
    if (s > marks.lake + 1.5 && s < marks.shore + 3) {
      // Swept ice from bank to bank, with the planks and a little drifted snow.
      if (
        s > planks.from &&
        s < planks.to &&
        -d < width - planks.outer &&
        -d > width - planks.inner
      )
        return WOOD
      if (Math.abs(d) > width - 0.34 + 0.14 * wave(s, 0.31, d) + 0.1 * wave(s, 0.83, 2)) return SNOW
      const edge = Math.min(s - marks.lake - 1.5, marks.shore + 3 - s)
      if (edge < 1.6 + 1.3 * wave(d, 1.3, s * 0.02) + 0.5 * wave(d, 3.1, 0)) return SNOW
      return ICE
    }
    const town = s > marks.town - 6 || s < marks.tree + 14
    if (town) {
      const swept = width - 0.85 + 0.27 * wave(s, 0.42, 0) + 0.2 * wave(s, 1.13, d > 0 ? 2 : 4)
      if (Math.abs(d) < swept) {
        const drift = wave(s, 0.21, 1.2) + 0.7 * wave(s + d * 1.7, 0.57, 0) + 0.3 * wave(d, 1.9, s)
        return drift > 1.12 ? SNOW : STONE
      }
    }
    return SNOW
  }
  const ROUGH = { [SNOW]: 0.008, [ICE]: 0.0012, [STONE]: 0.004, [WOOD]: 0.0026 }

  function ground(node, d) {
    let surface = matter(node, d)
    let y = node.floor + node.slope * d
    const f = node.feature
    if (f) {
      const run = node.s - f.s + f.length / 2
      const side = smooth((f.width / 2 - Math.abs(d - f.d)) / 0.26)
      const rise = clamp(run / 2.47)
      const fall = 1 - smooth((run - 2.47) / 0.32)
      y += (0.065 * rise + 0.275 * rise * rise) * fall * side
      if (side > 0.5) surface = WOOD
    }
    const { s } = node
    y +=
      ROUGH[surface] *
      (Math.sin(7.23 * s + 1.3 * d) * 0.51 +
        Math.sin(16.78 * s - 4 * d) * 0.35 +
        Math.cos(5.5 * s + 5.721 * d) * 0.48)
    if (surface === SNOW) {
      const rut = d + 0.141 * Math.sin(0.52 * s + 50)
      y += 0.03 * Math.min(1, Math.abs(rut) * 0.4)
    }
    return { y, surface }
  }

  for (const node of nodes) {
    const at = ground(node, 0)
    node.y = at.y
    node.surface = at.surface
    node.bank = (ground(node, 0.04).y - ground(node, -0.04).y) / 0.08
  }
  for (let k = 0; k < count; k++)
    nodes[k].grade = (nodes[(k + 1) % count].y - nodes[around(k - 1, count)].y) / (2 * step)

  function sample(s, d = 0) {
    s = around(s, length)
    const k = Math.min(count - 1, Math.floor(s / step))
    const a = nodes[k]
    const b = nodes[(k + 1) % count]
    const t = clamp((s - a.s) / step)
    const yaw = a.yaw + turn(b.yaw - a.yaw) * t
    const p = d === 0 ? a : ground(a, d)
    const q = d === 0 ? b : ground(b, d)
    const n = t < 0.5 ? a : b
    return {
      x: mix(a.x, b.x, t) + Math.cos(yaw) * d,
      y: mix(p.y, q.y, t),
      z: mix(a.z, b.z, t) + Math.sin(yaw) * d,
      yaw,
      s,
      bank:
        d === 0 ? mix(a.bank, b.bank, t) : (ground(n, d + 0.04).y - ground(n, d - 0.04).y) / 0.08,
      grade: d === 0 ? mix(a.grade, b.grade, t) : (q.y - p.y) / step,
      width: mix(a.width, b.width, t),
      surface: t < 0.5 ? p.surface : q.surface,
      curve: mix(a.curve, b.curve, t),
    }
  }

  const boosts = []
  /** Where a rover flies that leaves the kicker at a good pace. */
  function flight(s) {
    const lip = jump.s + 0.1
    const from = sample(lip, jump.d)
    const x = s - lip
    const at = sample(s, jump.d)
    const y = from.y + 0.2 * x - 4.9 * (x / 8.6) ** 2
    return { s, d: jump.d, up: x < 0 ? 0 : Math.max(0, y - at.y) }
  }
  const goods = [
    ...ROWS.flatMap(([mark, after, size, d, change], row) =>
      Array.from({ length: size }, (_, step) => {
        // In the arc over the jump the place in the middle is for a big one.
        const hole = d === 'jump' && step > 2 ? GAP : 0
        const s = around(marks[mark] + after + step * GAP + hole, length)
        if (d === 'jump') return { kind: 'cell', ...flight(s), row, step, size }
        const way =
          d === 'planks'
            ? (planks.inner + planks.outer) / 2 - sample(s).width
            : d === 'weave'
              ? change * Math.sin(step * 0.95)
              : d + change * step
        return { kind: 'cell', s, d: way, up: 0, row, step, size }
      }),
    ),
    ...BIG.map(([mark, after, side, inset], index) => {
      if (!side) return { kind: 'nut', index, ...flight(marks[mark] + after) }
      const s = around(marks[mark] + after, length)
      return { kind: 'nut', index, s, d: side * (sample(s).width - inset), up: 0 }
    }),
  ]
  const props = THINGS.map(([kind, mark, after, side, inset, turn, scale]) => {
    const s = around(marks[mark] + after, length)
    return { kind, s, d: side * (sample(s).width - inset), turn, scale }
  })
  // How snow lies: thin and wet between the houses, deep and white outside. The
  // wind comes over the lake, so drifts lie on the side of the wood.
  const paved = s =>
    Math.max(within(s, marks.town - 6, length + 40, 8), within(s, -40, marks.tree + 14, 8))
  const snow = { depth: 1.1, wind: 0.9, thaw: 0, town: s => 0.85 * paved(around(s, length)) }
  // The list above is all: no cones and barriers of a building site here.
  const autoProps = false
  const things = { features, boosts, goods, props, autoProps }
  made = { ...WINTER, ...line, ...things, marks, planks, snow, sample }
  return made
}
