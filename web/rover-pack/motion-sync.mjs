// Presentation-only corrections. Keep the two deterministic worlds and the
// input log unmodified. A long disconnect can put the server on another piece
// of road. Never draw the route between two incompatible positions.
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))

// Fraction of the correction before a nearby barrier. The boxes are in the
// same frame as the collision solver, including moving barriers and islands.
function clearFraction(c, dx, dz, boxes) {
  if (!boxes || dx * dx + dz * dz < 0.0004) return 1
  let limit = 1
  const reach = Math.abs(dx) + Math.abs(dz) + 0.27
  for (let i = 0; i < boxes.count[0]; i++) {
    if (c.y + 0.54 < boxes.y0[i] || c.y + 0.05 > boxes.y1[i]) continue
    const x = c.x - boxes.x[i],
      z = c.z - boxes.z[i]
    const max = reach + boxes.hx[i] + boxes.hz[i]
    if (Math.abs(x) > max || Math.abs(z) > max) continue
    const sn = Math.sin(boxes.yaw[i]),
      cs = Math.cos(boxes.yaw[i])
    const u = x * cs + z * sn,
      v = z * cs - x * sn
    const du = dx * cs + dz * sn,
      dv = dz * cs - dx * sn
    const w = boxes.hx[i] + 0.24,
      h = boxes.hz[i] + 0.24
    if (Math.abs(u) <= w && Math.abs(v) <= h) {
      // Already touching: free to move along the face or away from it.
      if (w - Math.abs(u) < h - Math.abs(v) ? u * du < -0.0001 : v * dv < -0.0001) return 0
      continue
    }
    if ((Math.abs(du) < 1e-7 && Math.abs(u) > w) || (Math.abs(dv) < 1e-7 && Math.abs(v) > h))
      continue
    const enterU = Math.abs(du) < 1e-7 ? -Infinity : ((du > 0 ? -w : w) - u) / du
    const exitU = Math.abs(du) < 1e-7 ? Infinity : ((du > 0 ? w : -w) - u) / du
    const enterV = Math.abs(dv) < 1e-7 ? -Infinity : ((dv > 0 ? -h : h) - v) / dv
    const exitV = Math.abs(dv) < 1e-7 ? Infinity : ((dv > 0 ? h : -h) - v) / dv
    const enter = Math.max(enterU, enterV, 0)
    if (enter <= Math.min(exitU, exitV, limit)) limit = enter
  }
  return limit
}

function orient(c, yaw, pitch, roll) {
  c.yaw += yaw
  c.pitch += pitch
  c.roll += roll
  if (c.qw === undefined) return
  // Reconstruct the visible body's yaw-pitch-roll frame. Wheels, body and
  // camera must agree even when the physics snapshot uses quaternions.
  const cy = Math.cos(c.yaw * 0.5),
    sy = -Math.sin(c.yaw * 0.5)
  const cp = Math.cos(c.pitch * 0.5),
    sp = Math.sin(c.pitch * 0.5)
  const cr = Math.cos(c.roll * 0.5),
    sr = Math.sin(c.roll * 0.5)
  c.qw = cy * cp * cr + sy * sp * sr
  c.qx = cy * sp * cr + sy * cp * sr
  c.qy = sy * cp * cr - cy * sp * sr
  c.qz = cy * cp * sr - sy * sp * cr
}

export function motionSync({ me, count, track, gap, view, ahead }) {
  const fading = new Float64Array(count)
  let waiting = false,
    reset = false,
    curtain = 0
  function cut(j) {
    gap[j].fill(0)
    if (j === me || (me < 0 && j === 0)) {
      reset = true
      curtain = 0.29
    } else fading[j] = 0.17
  }
  function prepare(j) {
    const e = gap[j]
    const distance = Math.hypot(e[0], e[1], e[2])
    if (distance > (j === me ? 3.4 : 2.4) || Math.abs(e[1]) > 0.9 || Math.abs(e[3]) > 1.45)
      return cut(j)
    // Keep the impact itself: do not keep driving with the old velocity
    // after braking or contact. Retain only the small continuity term.
    for (let k = 0; k < 6; k++) {
      const max = Math.min(k < 3 ? 0.6 : 1.4, Math.abs(e[k]) * 2)
      e[k + 6] = clamp(e[k + 6], -max, max)
    }
  }
  function state(dt, blocked, wasAway) {
    reset = false
    waiting = blocked
    if (waiting) curtain = Math.min(0.29, curtain + dt * 1.7)
    else curtain = Math.max(0, curtain - dt)
    if (wasAway) cut(me < 0 ? 0 : me)
    for (let j = 0; j < count; j++) fading[j] = Math.max(0, fading[j] - dt)
  }
  function show(c, j) {
    c.netFade = Math.min(1, fading[j] / 0.13)
    c.netReset = reset && j === (me < 0 ? 0 : me)
    const e = gap[j]
    if (c.heading !== undefined) c.heading += e[12]
    if (!e[0] && !e[1] && !e[2] && !e[3] && !e[4] && !e[5]) return
    const dx = e[0],
      dz = e[2]
    // Work in the road's frame when moving a visible rover along a bend.
    // Clip sideways motion at the real shoulder. Use the new ground height.
    if (track?.sample && Math.abs(dx) + Math.abs(dz) > 0.015) {
      const p = track.sample(c.s, c.d)
      const sn = Math.sin(p.yaw),
        cs = Math.cos(p.yaw)
      const s = c.s + dx * sn - dz * cs
      const angle = c.yaw + e[3] - p.yaw
      const support = 0.275 * Math.abs(Math.cos(angle)) + 0.395 * Math.abs(Math.sin(angle))
      const edge = Math.max(Math.abs(c.d), p.width - support)
      const d = clamp(c.d + dx * cs + dz * sn, -edge, edge)
      const q = track.sample(s, d)
      // Projection onto an outer lane must not amplify a correction on
      // every frame of a bend.
      const size = Math.hypot(q.x - p.x, q.z - p.z)
      const fraction = Math.min(
        size > 0.001 ? Math.hypot(dx, dz) / size : 1,
        clearFraction(c, q.x - p.x, q.z - p.z, ahead.data?.solid),
      )
      e[0] = (q.x - p.x) * fraction
      e[2] = (q.z - p.z) * fraction
      if (c.grounded && !c.tipped) e[1] = fraction * (q.y - p.y)
      c.s = (c.s + (s - c.s) * fraction + track.length) % track.length
      c.d += (d - c.d) * fraction
    }
    c.x += e[0]
    c.y += e[1]
    c.z += e[2]
    if (e[3] || e[4] || e[5]) orient(c, e[3], e[4], e[5])
  }
  function finish() {
    view.resyncFade = Math.min(1, curtain / 0.22)
    view.resyncKind = waiting ? 'waiting' : curtain > 0 ? 'returning' : ''
  }
  return { prepare, state, show, cut, finish }
}
