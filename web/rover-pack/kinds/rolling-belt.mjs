// Per-side loop around up to three sprung wheels and one fixed return.
// Work in metres in the rover frame. Wheel travel has already been scaled by
// the suspension. Only pad thickness and sprocket radius scale with the rim.
import { MOUNTS } from '../kinds.mjs'

const TURN = 2 * Math.PI
const EPS = 1e-9
export const movement = w => (w?.travel ?? 0) + (w?.rest ?? 0)

export function rollingBelt() {
  const wheels = Array.from({ length: 4 }, () => ({ z: 0, y: 0, r: 0 }))
  const edges = Array.from({ length: 12 }, () => ({}))
  let count = 0,
    cursor = 0
  const path = { wheels, count: 0, length: 0, z: 0, y: 0, nz: 0, ny: 0, fit, point }

  // A directed common tangent is exterior iff every other circle lies
  // on its inside. On a flat run keep just the two furthest endpoints.
  function tangent(a, b, n) {
    const z = b.z - a.z,
      y = b.y - a.y,
      r = a.r - b.r
    const d = z * z + y * y
    if (d <= r * r) return
    const len = Math.sqrt(d - r * r)
    const nz = (z * r + y * len) / d,
      ny = (y * r - z * len) / d
    for (let k = 0; k < n; k++) {
      const c = wheels[k]
      if (c === a || c === b) continue
      const dz = c.z - a.z,
        dy = c.y - a.y
      const side = dz * nz + dy * ny + c.r - a.r
      if (side > EPS) return
      if (side >= -EPS) {
        const along = dy * nz - dz * ny
        if (along < -EPS || along > len + EPS) return
      }
    }
    let angle = Math.atan2(ny, nz)
    if (angle < 0) angle += TURN
    const edge = edges[count]
    let i = count++
    while (i && edges[i - 1].angle > angle) {
      edges[i] = edges[i - 1]
      i--
    }
    edges[i] = edge
    edge.a = a
    edge.nz = nz
    edge.ny = ny
    edge.angle = angle
    edge.len = len
  }

  function fit(m, axles, side, high = m.up ?? 0, lean = 0, roll = 0) {
    let n = m.axles.length
    const goose = m.track
    const radius = goose ? goose[0][2] : (m.wheel.r * 0.097) / 0.103
    const center = goose ? goose[0][1] : m.wheel.y + (m.up ?? 0)
    for (let i = 0; i < n; i++) {
      const c = wheels[i]
      c.z = m.axles[i]
      c.y = center + movement(axles?.[side + 2 * i])
      c.r = radius
    }
    if (goose) {
      // The high return is in the tub. Move it by the very same body
      // transform, not by interpolating the two lower axles.
      const top = goose[goose.length - 1],
        c = wheels[n++]
      const x = (side ? 1 : -1) * MOUNTS[m.id].wheel.x
      const y = top[1] * Math.cos(roll) + x * Math.sin(roll)
      const sn = Math.sin(lean),
        cs = Math.cos(lean)
      c.z = top[0] * cs + y * sn
      c.y = high - 0.12 * lean + y * cs - top[0] * sn
      c.r = top[2]
    }
    count = cursor = 0
    path.count = n
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) if (i !== j) tangent(wheels[i], wheels[j], n)
    // Start on the rear-most point. An axle can leave the outline
    // without shifting all the pad positions around the chain.
    let s = 0,
      start = 0
    for (let i = 0; i < count; i++) {
      const edge = edges[i]
      edge.s = s
      edge.start = start
      edge.run = s + (edge.angle - start) * edge.a.r
      edge.end = edge.run + edge.len
      s = edge.end
      start = edge.angle
    }
    const tail = edges[count]
    tail.a = edges[0].a
    tail.start = start
    tail.s = s
    path.length = tail.end = tail.run = s + (TURN - start) * tail.a.r
    return path
  }

  // The caller samples successive links. Keep a cursor and return the
  // same object so no per-wheel or per-pad allocations enter a frame.
  function point(distance) {
    if (distance >= path.length) distance %= path.length
    if (distance < edges[cursor].s) cursor = 0
    while (cursor < count && distance >= edges[cursor].end) cursor++
    const edge = edges[cursor],
      a = edge.a
    let nz = edge.nz,
      ny = edge.ny,
      u = distance - edge.run
    if (u < 0 || cursor === count) {
      const angle = edge.start + (distance - edge.s) / a.r
      nz = Math.cos(angle)
      ny = Math.sin(angle)
      u = 0
    }
    path.z = a.z + a.r * nz - u * ny
    path.y = a.y + a.r * ny + u * nz
    path.nz = nz
    path.ny = ny
    return path
  }
  return path
}

// Animate the original two meshes in place, including the return rollers.
export function beltInstances({ root, belt, links, pitch, rollers, matrix }) {
  const path = rollingBelt()
  const goose = !!root.userData.mounts.track
  let follow = false,
    last = null,
    teeth = 0
  function pose(car, high, lean, roll) {
    const m = root.userData.mounts
    const wheel = m.wheel
    // Wheel angles wrap at one turn. An integer tooth count based
    // on *rest* pitch avoids a jump at that seam and when the belt flexes.
    if (last !== m) {
      last = m
      const drive = goose ? m.track[0][2] : (wheel.r * 0.097) / 0.103
      teeth = Math.round((2 * Math.PI * drive * links) / path.fit(m, null, 0).length)
    }
    const wide = goose ? wheel.w / 0.036 : wheel.x / 0.235
    const thick = goose ? 1 : -wheel.r / 0.103
    for (let side = 0; side < 2; side++) {
      const sign = side ? 1 : -1
      path.fit(m, car.wheels, side, high, lean, roll)
      const distance = path.length / links
      // Ordinary pads are modelled with Y inward, Goose with Y outward.
      const length = ((goose ? 1 : -1) * distance) / pitch
      const spin = car.wheels?.[2 + side]?.spin ?? 0
      const phase = (((spin * teeth) / (2 * Math.PI)) % 1) + 1
      for (let i = 0; i < links; i++) {
        const { z, y, nz, ny } = path.point(((i + phase) % links) * distance)
        matrix.set(
          wide,
          0,
          0,
          sign * wheel.x,
          0,
          ny * thick,
          -nz * length,
          y,
          0,
          nz * thick,
          ny * length,
          z,
          0,
          0,
          0,
          1,
        )
        belt.setMatrixAt(i + links * side, matrix)
      }
      if (goose) continue
      // No phantom middle axle on four-wheel chassis. Interpolate the
      // real hubs to place each return roller under the upper run.
      const c = Math.cos(-3 * spin) * -thick,
        s = Math.sin(-3 * spin) * -thick
      const bars = m.axles.length - 1
      for (let k = 0; k < 2; k++) {
        const t = (k + 0.5) * 0.5 * bars,
          i = Math.floor(t)
        const a = path.wheels[i],
          b = path.wheels[i + 1]
        const y = a.y + (t - i) * (b.y - a.y) - 0.062 * thick
        const z = a.z + (t - i) * (b.z - a.z)
        matrix.set(
          0,
          sign * wide,
          0,
          sign * 0.238 * wide,
          -sign * c,
          0,
          -s,
          y,
          -sign * s,
          0,
          c,
          z,
          0,
          0,
          0,
          1,
        )
        rollers.setMatrixAt(2 * side + k, matrix)
      }
    }
    belt.instanceMatrix.needsUpdate = true
    if (rollers) rollers.instanceMatrix.needsUpdate = true
  }
  return {
    links,
    belt,
    // A fixed return lives on the tub. Wait for the current body pose
    // in that case, including the spring transition in the garage.
    afterBody() {
      follow = true
      return pose
    },
    update(car) {
      if (!follow) pose(car)
    },
  }
}
