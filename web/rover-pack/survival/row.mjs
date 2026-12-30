// Where the barriers of a circuit stand after each step: numbers only, no
// browser. One barrier belongs to one place of the road and one side. It stands
// at half[step] exactly, because that is the edge in the simulation.
import { LONG } from './barrier.mjs'
import { delay } from './rule.mjs'

export const CELL = 25 // metres of the road in one mesh
const GAP = 0.03
const MOVES = 0.12 // a place that closes by less than this needs no barrier
export const POSE = 16 // the matrix
export const REST = 8 // go, mood

/**
 * { cells: [{ count, poses: [Float32Array], more: [Float32Array], centre, radius }], steps }
 * poses[k] and more[k] belong to the closing k, from 0 = nothing has moved yet.
 */
export function rows(track, plan) {
  const { steps, nodes, half, step, length } = plan
  const at = (k, s) => {
    const u = (((s % length) + length) % length) / step
    const i = Math.min(nodes - 1, Math.floor(u))
    const a = half[k * nodes + i]
    return a + (half[k * nodes + ((i + 1) % nodes)] - a) * (u - i)
  }
  const spot = (k, s, side) => track.sample(s, side * at(k, s))
  const list = []
  for (const side of [-1, 1]) {
    let gone = LONG // metres since the last one
    let p = spot(steps, 0, side)
    const fine = 0.1
    for (let s = fine; s < length - LONG * 0.4; s += fine) {
      const q = spot(steps, s, side)
      gone += Math.hypot(q.x - p.x, q.z - p.z)
      p = q
      if (at(0, s) - at(steps, s) < MOVES) continue
      if (gone < LONG + GAP) continue
      gone = 0
      list.push({ s, side })
    }
  }
  /** Which way the edge goes at a place: a unit vector along it, and out of it. */
  function frame(k, { s, side }) {
    const a = spot(k, s - 0.45, side)
    const b = spot(k, s + 0.45, side)
    const c = spot(k, s, side)
    let x = [b.x - a.x, b.y - a.y, b.z - a.z]
    const l = Math.hypot(...x) || 1
    x = x.map(v => v / l)
    // Out of the road, level: the frame of the board stands upright.
    const m = track.sample(s, 0)
    let out = [c.x - m.x, 0, c.z - m.z]
    const along = out[0] * x[0] + out[2] * x[2]
    out = [out[0] - along * x[0], -along * x[1], out[2] - along * x[2]]
    const r = Math.hypot(...out) || 1
    out = out.map(v => v / r)
    return { p: c, x, out, yaw: Math.atan2(x[2], x[0]) }
  }
  const frames = Array.from({ length: steps + 1 }, (_, k) => list.map(u => frame(k, u)))

  const cells = []
  const count = Math.max(1, Math.round(length / CELL))
  for (let c = 0; c < count; c++) {
    const mine = list.flatMap((u, i) =>
      Math.min(count - 1, Math.floor((u.s / length) * count)) === c ? [i] : [],
    )
    if (!mine.length) continue
    const poses = []
    const more = []
    for (let k = 0; k <= steps; k++) {
      const pose = new Float32Array(mine.length * POSE)
      const rest = new Float32Array(mine.length * REST)
      mine.forEach((i, n) => {
        const { s, side } = list[i]
        // From where it stands to where this closing takes it.
        const a = frames[Math.max(0, k - 1)][i]
        const b = frames[k][i]
        // Right-handed: x along the road on one side, against it on the other.
        const x = side > 0 ? a.x : a.x.map(v => -v)
        const { out } = a
        const up = [
          out[1] * x[2] - out[2] * x[1],
          out[2] * x[0] - out[0] * x[2],
          out[0] * x[1] - out[1] * x[0],
        ]
        // prettier-ignore
        pose.set([...x, 0, ...up, 0, ...out, 0, a.p.x, a.p.y, a.p.z, 1], n * POSE)
        const way = [b.p.x - a.p.x, b.p.y - a.p.y, b.p.z - a.p.z]
        const far = Math.hypot(...way)
        const turn = Math.atan2(Math.sin(b.yaw - a.yaw), Math.cos(b.yaw - a.yaw))
        const before = k ? Math.min(1, Math.max(0, (at(0, s) - at(k - 1, s)) / 0.1)) : 0
        rest.set([...way, delay(s, length)], n * REST)
        rest.set([-turn, s / 9, before, far > 0.02 ? 1 : 0], n * REST + 4)
      })
      poses.push(pose)
      more.push(rest)
    }
    let [x, y, z] = [0, 0, 0]
    for (const i of mine) {
      const { p } = frames[0][i]
      x += p.x / mine.length
      y += p.y / mine.length
      z += p.z / mine.length
    }
    let radius = 0
    for (const row of [frames[0], frames[steps]])
      for (const i of mine)
        radius = Math.max(radius, Math.hypot(row[i].p.x - x, row[i].p.y - y, row[i].p.z - z))
    cells.push({ count: mine.length, poses, more, centre: { x, y, z }, radius: radius + 1.4 })
  }
  return { cells, steps, count: list.length }
}
