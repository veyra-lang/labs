// The centre line of a circuit: from corners with a radius, or from a drawn line,
// to evenly spaced nodes with a direction and a curvature.
import { around, atan2, cos, far, mix, sin, soften, tan, turn } from './math.mjs'

export const MOST = 1530 // nodes that the simulation holds, with a little room
const FINE = 0.12 // metres between the points of the first pass

/** Corners [[x, z, r], ...] of a closed polygon to a dense row of points. */
function fillet(path, spacing = FINE) {
  const n = path.length
  const p = k => path[around(k, n)]
  const corners = path.map((c, k) => {
    const a = [c[0] - p(k - 1)[0], c[1] - p(k - 1)[1]]
    const b = [p(k + 1)[0] - c[0], p(k + 1)[1] - c[1]]
    const la = far(a[0], a[1]) || 1e-6
    const lb = far(b[0], b[1]) || 1e-6
    const into = [a[0] / la, a[1] / la]
    const out = [b[0] / lb, b[1] / lb]
    const angle = atan2(into[0] * out[1] - into[1] * out[0], into[0] * out[0] + into[1] * out[1])
    const cut = Math.max(0.01, (c[2] ?? 6) * tan(Math.abs(angle) / 2))
    return { x: c[0], z: c[1], into, out, angle, cut, after: lb }
  })
  // Two corners share the edge between them: both give way when it is too short.
  for (let k = 0; k < n; k++) {
    const a = corners[k]
    const b = corners[(k + 1) % n]
    const need = a.cut + b.cut
    if (need > a.after - 0.02) {
      const f = (a.after - 0.02) / need
      a.fit = Math.min(a.fit ?? 1, f)
      b.fit = Math.min(b.fit ?? 1, f)
    }
  }
  for (const c of corners) c.cut *= c.fit ?? 1
  const points = []
  const curves = [] // where each corner begins and ends, for authors and tests
  let s = 0
  const put = (x, z) => {
    const l = points.at(-1)
    if (l) s += far(x - l[0], z - l[1])
    points.push([x, z])
  }
  for (let k = 0; k < n; k++) {
    const a = corners[around(k - 1, n)]
    const c = corners[k]
    const from = [a.x + a.out[0] * a.cut, a.z + a.out[1] * a.cut]
    const to = [c.x - c.into[0] * c.cut, c.z - c.into[1] * c.cut]
    const cells = Math.max(1, Math.round(far(to[0] - from[0], to[1] - from[1]) / spacing))
    for (let i = 0; i < cells; i++)
      put(mix(from[0], to[0], i / cells), mix(from[1], to[1], i / cells))
    put(to[0], to[1])
    const enter = s
    const r = c.cut / tan(Math.abs(c.angle) / 2 || 1e-6)
    const parts = Math.max(1, Math.round((Math.abs(c.angle) * r) / spacing))
    const side = Math.sign(c.angle) || 1
    // The middle of the arc lies to the right of the road in a right-hand corner.
    const cx = to[0] - c.into[1] * r * side
    const cz = to[1] + c.into[0] * r * side
    const dx = to[0] - cx
    const dz = to[1] - cz
    for (let i = 1; i < parts; i++) {
      const t = (c.angle * i) / parts
      put(cx + dx * cos(t) - dz * sin(t), cz + dx * sin(t) + dz * cos(t))
    }
    const last = points.at(-1)
    const end = [c.x + c.out[0] * c.cut, c.z + c.out[1] * c.cut]
    curves.push({
      enter,
      exit: s + far(end[0] - last[0], end[1] - last[1]),
      radius: r,
      wanted: c.cut && path[k][2],
      angle: c.angle,
    })
  }
  return { points, curves }
}

// Small map in the chooser. It follows the same arcs, without the cost
// of building the terrain, driving lines, and obstacles of a whole road.
export function outlineOf(note) {
  const points = note.path ? fillet(note.path, 0.55).points : note.line
  return { nodes: points.map(p => ({ x: p.x ?? p[0], z: p.z ?? p[1] })) }
}

function measure(points) {
  const at = [0]
  for (let k = 1; k <= points.length; k++) {
    const a = points[k - 1]
    const b = points[k % points.length]
    at.push(at[k - 1] + far(b[0] - a[0], b[1] - a[1]))
  }
  return at
}

/** Evenly spaced points on a closed line, the first one `start` metres along it. */
function even(points, count, start = 0) {
  const at = measure(points)
  const length = at.at(-1)
  let k = 0
  const list = []
  for (let i = 0; i < count; i++) {
    const s = around(start + (i * length) / count, length)
    if (s < at[k]) k = 0
    while (k + 1 < at.length - 1 && at[k + 1] <= s) k++
    const a = points[k]
    const b = points[(k + 1) % points.length]
    const t = at[k + 1] > at[k] ? (s - at[k]) / (at[k + 1] - at[k]) : 0
    list.push([mix(a[0], b[0], t), mix(a[1], b[1], t)])
  }
  return { list, length }
}

/**
 * The line of a plan: { length, step, nodes: [{ s, x, z, yaw, curve }], corners }.
 * Forward is (sin yaw, -cos yaw), right is (cos yaw, sin yaw), as in the game.
 * A positive curve is a right-hand bend.
 */
export function centre(plan) {
  let points
  let curves = []
  let start = plan.start ?? 0
  if (plan.path) {
    const f = fillet(plan.path)
    points = f.points
    curves = f.curves
  } else points = plan.line.map(p => [p[0] ?? p.x, p[1] ?? p.z])
  // The curvature of a corner grows over two metres instead of at once.
  const rough = measure(points).at(-1)
  const cells = Math.max(32, Math.round(rough / 0.2))
  const first = even(points, cells)
  const bell = (plan.path ? 0.9 : 0.35) / 0.2
  const xs = soften(
    first.list.map(p => p[0]),
    bell,
  )
  const zs = soften(
    first.list.map(p => p[1]),
    bell,
  )
  const soft = xs.map((x, k) => [x, zs[k]])
  const at = measure(soft)
  const total = at.at(-1)
  // Metres on the raw polygon to metres on the soft line.
  const soften1 = s => {
    const u = (around(s, rough) / rough) * cells
    const k = Math.min(cells - 1, Math.floor(u))
    return mix(at[k], at[k + 1], u - k)
  }
  start = soften1(start)
  const count = Math.ceil(total / Math.max(0.215, total / MOST) - 1e-6)
  const { list, length } = even(soft, count, start)
  const step = length / count
  const near = k => list[around(k, count)]
  const nodes = list.map(([x, z], k) => {
    const a = near(k - 1)
    const b = near(k + 1)
    return { s: k * step, x, z, yaw: atan2(b[0] - a[0], a[1] - b[1]) }
  })
  const span = Math.max(1, Math.round(0.43 / step))
  for (let k = 0; k < count; k++)
    nodes[k].curve =
      turn(nodes[(k + span) % count].yaw - nodes[around(k - span, count)].yaw) / (2 * span * step)
  const corners = curves.map(c => ({
    ...c,
    enter: around(soften1(c.enter) - start, length),
    exit: around(soften1(c.exit) - start, length),
  }))
  return { length, step, nodes, corners }
}
