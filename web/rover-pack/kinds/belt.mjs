// The line of a belt around wheels, and the belt itself. A wheel of the line is
// [z, y, radius]; the line goes around the outside of all of them.
const TURN = Math.PI * 2

/** Points on the line, evenly spaced: [z, y, nz, ny], the normal points outwards. */
export function hull(wheels, count, shift = 0) {
  const parts = pieces(wheels)
  const long = parts.at(-1).end
  return Array.from({ length: count }, (_, i) => at(parts, (((i + shift) / count) * long) % long))
}
/** The straight and the round pieces of the line. */
export function pieces(wheels) {
  // Walk around with a line that touches the outermost wheel in its direction.
  const steps = 720
  const order = []
  for (let k = 0; k < steps; k++) {
    const a = (k / steps) * TURN
    const [c, s] = [Math.cos(a), Math.sin(a)]
    let best = 0
    let far = -Infinity
    wheels.forEach(([z, y, r], i) => {
      const d = z * c + y * s + r
      if (d > far + 1e-9) [far, best] = [d, i]
    })
    if (order.at(-1) !== best) order.push(best)
  }
  if (order.length > 1 && order[0] === order.at(-1)) order.pop()
  // The angle at which the line leaves one wheel for the next.
  const leave = order.map((i, k) => {
    const [z, y, r] = wheels[i]
    const [zz, yy, rr] = wheels[order[(k + 1) % order.length]]
    const d = Math.hypot(zz - z, yy - y)
    return Math.atan2(yy - y, zz - z) - Math.acos((r - rr) / d)
  })
  const out = []
  let from = 0
  const add = (piece, long) => {
    out.push({ ...piece, start: from, end: from + long })
    from += long
  }
  order.forEach((i, k) => {
    const [z, y, r] = wheels[i]
    const first = leave[(k + order.length - 1) % order.length]
    const angle = (((leave[k] - first) % TURN) + TURN) % TURN
    add({ z, y, r, first }, angle * r)
    const next = wheels[order[(k + 1) % order.length]]
    const [c, s] = [Math.cos(leave[k]), Math.sin(leave[k])]
    const a = [z + c * r, y + s * r]
    const b = [next[0] + c * next[2], next[1] + s * next[2]]
    add({ a, b, c, s }, Math.hypot(b[0] - a[0], b[1] - a[1]))
  })
  return out
}
/** The point after `long` metres: [z, y, nz, ny]. */
export function at(parts, long) {
  const p = parts.find(q => long < q.end) ?? parts.at(-1)
  if (p.r !== undefined) {
    const a = p.first + (long - p.start) / p.r
    return [p.z + Math.cos(a) * p.r, p.y + Math.sin(a) * p.r, Math.cos(a), Math.sin(a)]
  }
  const t = (long - p.start) / (p.end - p.start)
  return [p.a[0] + (p.b[0] - p.a[0]) * t, p.a[1] + (p.b[1] - p.a[1]) * t, p.c, p.s]
}
