// The curve tools of the circuit editor: from a few points to a road.
//
// Points are what the player wants, the road is what a rover can drive. The
// way from one to the other is always the same and uses only + - * / and
// square roots, so every browser and Node build the same road from a link.
//
//   points -> smooth closed curve -> limits (corner radius, room beside
//   another part of the road) -> heights with a limited slope -> bridges
//
// `road()` never throws for finite points. It says what is wrong in
// `road.wrong`, and the editor simply does not accept such a step.

export const LIMITS = {
  step: 0.5, // metres between the nodes of the line
  radius: 3.4, // the tightest corner of the middle line
  slope: 0.2, // the steepest climb
  clear: 1.8, // between two roads that cross
  gap: 1.55, // between the edges of two parts of the road
  half: 3, // half of the usual width
  min: 70, // metres of a lap
  max: 520,
  size: 80, // coordinates stay between -size and size
  top: 6, // the highest point
  fewest: 4,
  most: 48,
  bridges: 4,
  flat: 6.5, // metres before and after the start line that stay level
}

// The two sides of one hairpin may be closer: so many widths of the road along the lap.
const HAIRPIN = 2.5

const { abs, sqrt, min, max, floor, ceil, round } = Math
export const clamp = (v, a, b) => max(a, min(b, v))
export const mod = (a, n) => ((a % n) + n) % n

/** A closed curve through all points without kinks in its bend (periodic cubic spline). */
function spline(points) {
  const n = points.length
  const h = points.map((p, i) => {
    const q = points[(i + 1) % n]
    return max(0.6, sqrt(sqrt((q.x - p.x) ** 2 + (q.z - p.z) ** 2)))
  })
  const solve = key => {
    const a = new Float64Array(n)
    const b = new Float64Array(n)
    const c = new Float64Array(n)
    const r = new Float64Array(n)
    for (let i = 0; i < n; i++) {
      const before = h[(i + n - 1) % n]
      a[i] = before
      b[i] = 2 * (before + h[i])
      c[i] = h[i]
      r[i] =
        6 *
        ((points[(i + 1) % n][key] - points[i][key]) / h[i] -
          (points[i][key] - points[(i + n - 1) % n][key]) / before)
    }
    // Sherman and Morrison: one matrix with three diagonals, two right sides.
    const g = -b[0]
    const d = Float64Array.from(b)
    d[0] = b[0] - g
    d[n - 1] = b[n - 1] - (a[0] * c[n - 1]) / g
    const line = right => {
      const x = new Float64Array(n)
      const e = new Float64Array(n)
      let q = d[0]
      x[0] = right[0] / q
      for (let i = 1; i < n; i++) {
        e[i] = c[i - 1] / q
        q = d[i] - a[i] * e[i]
        x[i] = (right[i] - a[i] * x[i - 1]) / q
      }
      for (let i = n - 2; i >= 0; i--) x[i] -= e[i + 1] * x[i + 1]
      return x
    }
    const u = new Float64Array(n)
    u[0] = g
    u[n - 1] = c[n - 1]
    const x = line(r)
    const z = line(u)
    const f = (x[0] + (a[0] * x[n - 1]) / g) / (1 + z[0] + (a[0] * z[n - 1]) / g)
    return x.map((v, i) => v - f * z[i])
  }
  const mx = solve('x')
  const mz = solve('z')
  return (i, t) => {
    const j = (i + 1) % n
    const s = 1 - t
    const w = (h[i] * h[i]) / 6
    const at = (key, m) =>
      points[i][key] * s +
      points[j][key] * t +
      w * ((s * s * s - s) * m[i] + (t * t * t - t) * m[j])
    return { x: at('x', mx), z: at('z', mz) }
  }
}

/** Spread nodes evenly along a closed line. `u` counts points: 2.5 is half way from point 2 to 3. */
function even(raw, span) {
  const n = raw.x.length
  const s = new Float64Array(n + 1)
  for (let i = 1; i <= n; i++) {
    const a = i - 1
    const b = i % n
    s[i] = s[i - 1] + sqrt((raw.x[b] - raw.x[a]) ** 2 + (raw.z[b] - raw.z[a]) ** 2)
  }
  const length = s[n]
  const count = max(24, ceil(length / LIMITS.step))
  const step = length / count
  const x = new Float64Array(count)
  const z = new Float64Array(count)
  const u = new Float64Array(count)
  for (let k = 0, i = 1; k < count; k++) {
    const at = k * step
    while (i < n && s[i] < at) i++
    const t = s[i] > s[i - 1] ? (at - s[i - 1]) / (s[i] - s[i - 1]) : 0
    const b = i % n
    x[k] = raw.x[i - 1] + (raw.x[b] - raw.x[i - 1]) * t
    z[k] = raw.z[i - 1] + (raw.z[b] - raw.z[i - 1]) * t
    u[k] = raw.u[i - 1] + (raw.u[b] + (b ? 0 : span) - raw.u[i - 1]) * t
  }
  return { x, z, u, length, step, count, span }
}

const apart = (a, b, n) => {
  const d = abs(a - b) % n
  return min(d, n - d)
}

/**
 * Node numbers by square of the map, for questions about neighbours.
 * near(a, b) fills `found` with the nodes in the nine squares around a place
 * and returns how many there are.
 */
function squares(x, z, size, every = 1) {
  const n = x.length
  let [x0, z0, x1, z1] = [x[0], z[0], x[0], z[0]]
  for (let i = 1; i < n; i++) {
    x0 = min(x0, x[i])
    x1 = max(x1, x[i])
    z0 = min(z0, z[i])
    z1 = max(z1, z[i])
  }
  const across = floor((x1 - x0) / size) + 3
  const down = floor((z1 - z0) / size) + 3
  const head = new Int32Array(across * down).fill(-1)
  const next = new Int32Array(n)
  const cell = (a, b) => (floor((b - z0) / size) + 1) * across + floor((a - x0) / size) + 1
  for (let i = floor((n - 1) / every) * every; i >= 0; i -= every) {
    const k = cell(x[i], z[i])
    next[i] = head[k]
    head[k] = i
  }
  const found = new Int32Array(n)
  const near = (a, b) => {
    const k = cell(a, b)
    let m = 0
    for (let q = -across; q <= across; q += across)
      for (let p = -1; p <= 1; p++)
        for (let i = head[k + q + p]; i >= 0; i = next[i]) found[m++] = i
    return m
  }
  return { near, found }
}

/** Places where the line crosses itself: node numbers with a fraction, the angle as a sine. */
function crossings({ x, z, count: n }) {
  const { near, found } = squares(x, z, 1.5)
  const out = []
  for (let i = 0; i < n; i++) {
    const i2 = (i + 1) % n
    const bx = x[i2] - x[i]
    const bz = z[i2] - z[i]
    for (let m = near(x[i], z[i]); m--;) {
      const j = found[m]
      if (i - j < 2 || j + n - i < 2) continue
      const j2 = (j + 1) % n
      const dx = x[j2] - x[j]
      const dz = z[j2] - z[j]
      const det = bx * dz - bz * dx
      if (abs(det) < 1e-9) continue
      const ex = x[j] - x[i]
      const ez = z[j] - z[i]
      const t = (ex * dz - ez * dx) / det
      const v = (ex * bz - ez * bx) / det
      if (t < 0 || t >= 1 || v < 0 || v >= 1) continue
      const sine = abs(det) / max(1e-9, sqrt((bx * bx + bz * bz) * (dx * dx + dz * dz)))
      out.push({ a: j + v, b: i + t, sine, x: x[i] + bx * t, z: z[i] + bz * t })
    }
  }
  return out.sort((p, q) => p.a - q.a || p.b - q.b)
}

/** True if two nodes are close because the road crosses itself there. */
const bridged = (cross, i, j, n, step, both) =>
  cross.some(c => {
    const room = ((both + LIMITS.gap) / max(0.35, c.sine) + 2.5) / step
    return (
      (apart(i, c.a, n) < room && apart(j, c.b, n) < room) ||
      (apart(j, c.a, n) < room && apart(i, c.b, n) < room)
    )
  })

/**
 * Push the line until every corner is wide enough and no part touches another.
 * wide(u) = half of the width at a place.
 */
function settle(line, wide) {
  const L = LIMITS
  let now = line
  for (let lap = 0; lap < 3; lap++) {
    const { x, z, count: n, step } = now
    const cross = crossings(now)
    const k = 2
    // The middle of an arc stands this far from its chord.
    const bow = (k * step) ** 2 / (2 * L.radius * 1.06)
    const half = Float64Array.from(now.u, wide)
    const most2 = 2 * half.reduce((a, b) => max(a, b), 0)
    const beside = ceil((most2 * HAIRPIN) / step)
    const reach = most2 + L.gap + 0.12
    let moved = 0
    let stuck = false
    for (let turn = 0; turn < 70 && !stuck; turn++) {
      let most = 0
      for (let i = 0; i < n; i++) {
        const a = (i + n - k) % n
        const c = (i + k) % n
        const ex = (x[a] + x[c]) / 2 - x[i]
        const ez = (z[a] + z[c]) / 2 - z[i]
        const e = sqrt(ex * ex + ez * ez)
        if (e <= bow) continue
        const f = ((e - bow) / e) * 0.5
        most = max(most, e - bow)
        x[i] += ex * f
        z[i] += ez * f
        x[a] -= ex * f * 0.5
        z[a] -= ez * f * 0.5
        x[c] -= ex * f * 0.5
        z[c] -= ez * f * 0.5
      }
      if (turn % 2 === 0) {
        const { near, found } = squares(x, z, reach, 2)
        for (let i = 0; i < n; i += 2)
          for (let m = near(x[i], z[i]); m--;) {
            const j = found[m]
            if (j <= i || apart(i, j, n) < beside) continue
            const both = half[i] + half[j]
            const need = both + L.gap + 0.12
            const dx = x[j] - x[i]
            const dz = z[j] - z[i]
            const d = sqrt(dx * dx + dz * dz)
            if (d >= need || d < 1e-6 || bridged(cross, i, j, n, step, both)) continue
            const f = ((need - d) / d) * 0.32
            most = max(most, need - d)
            for (let w = -4; w <= 4; w++) {
              const g = f * (1 - (w * w) / 25) * 0.5
              const i2 = mod(i + w, n)
              const j2 = mod(j + w, n)
              x[i2] -= dx * g
              z[i2] -= dz * g
              x[j2] += dx * g
              z[j2] += dz * g
            }
          }
      }
      moved = max(moved, most)
      if (most < 0.004) break
      // What is still far off by now never fits: a softer line has to.
      if (turn === 11) stuck = most > 0.1
    }
    now = even(now, line.span)
    if (moved < 0.02 || stuck) break
  }
  return now
}

/** The closest heights that never climb faster than `slope`, softened a little. */
function gentle(list, step, slope, turns = 4) {
  const n = list.length
  const most = slope * step
  const low = Float64Array.from(list)
  const high = Float64Array.from(list)
  for (let lap = 0; lap < 2; lap++) {
    for (let i = 0; i < n; i++) {
      const b = (i + n - 1) % n
      low[i] = min(low[i], low[b] + most)
      high[i] = max(high[i], high[b] - most)
    }
    for (let i = n - 1; i >= 0; i--) {
      const b = (i + 1) % n
      low[i] = min(low[i], low[b] + most)
      high[i] = max(high[i], high[b] - most)
    }
  }
  let out = low.map((v, i) => (v + high[i]) / 2)
  for (let t = 0; t < turns; t++) {
    const old = out
    out = old.map((v, i) => (old[(i + n - 1) % n] + 2 * v + old[(i + 1) % n]) / 4)
  }
  return out
}

const ease = t => {
  t = clamp(t, 0, 1)
  return t * t * (3 - 2 * t)
}

/** Heights between the points: smooth, never higher or lower than the points themselves. */
function heights(points) {
  const n = points.length
  const h = points.map(p => p.h || 0)
  const d = h.map((v, i) => h[(i + 1) % n] - v)
  const m = d.map((v, i) => {
    const b = d[(i + n - 1) % n]
    return b * v <= 0 ? 0 : (2 * b * v) / (b + v)
  })
  return u => {
    u = mod(u, n)
    const i = floor(u) % n
    const j = (i + 1) % n
    const t = u - floor(u)
    const q = t * t
    const c = q * t
    return (
      h[i] * (2 * c - 3 * q + 1) + m[i] * (c - 2 * q + t) + h[j] * (3 * q - 2 * c) + m[j] * (c - q)
    )
  }
}

/** Begin the lap at the node closest to the place `u`. */
function turnTo(line, u) {
  const n = line.count
  let k = 0
  let far = 1e9
  for (let i = 0; i < n; i++) {
    const d = apart(line.u[i], u, line.span)
    if (d < far) {
      far = d
      k = i
    }
  }
  const turn = list => Float64Array.from(list, (_, i) => list[(i + k) % n])
  return { ...line, x: turn(line.x), z: turn(line.z), u: turn(line.u) }
}

/** A node that stands too close to another part of the road, or -1. */
function touching(line, cross, wide) {
  const { x, z, count: n, step } = line
  const half = Float64Array.from(line.u, wide)
  const most = 2 * half.reduce((a, b) => max(a, b), 0)
  const beside = ceil((most * HAIRPIN) / step)
  const { near, found } = squares(x, z, most + LIMITS.gap)
  for (let i = 0; i < n; i++)
    for (let m = near(x[i], z[i]); m--;) {
      const j = found[m]
      if (j <= i || apart(i, j, n) < beside) continue
      const both = half[i] + half[j]
      const need = both + LIMITS.gap - 0.04
      if ((x[i] - x[j]) ** 2 + (z[i] - z[j]) ** 2 >= need * need) continue
      if (!bridged(cross, i, j, n, step, both)) return i
    }
  return -1
}

/**
 * The road of a circuit.
 *
 * points  [{ x, z, h }]
 * start   where the lap begins, counted in points
 * over    bit k set: at crossing k the earlier part of the lap goes over
 * wide    half of the width: a number, or a function of the place in points
 */
export function road(points, { start = 0, over = 0, wide: given = LIMITS.half } = {}) {
  const L = LIMITS
  const wide = typeof given === 'function' ? given : () => given
  const span = points.length
  const at = spline(points)
  const each = 14
  const raw = { x: [], z: [], u: [] }
  for (let i = 0; i < span; i++)
    for (let k = 0; k < each; k++) {
      const p = at(i, k / each)
      raw.x.push(p.x)
      raw.z.push(p.z)
      raw.u.push(i + k / each)
    }
  let line = even(raw, span)
  const wrong = []
  const say = (kind, i = 0) => {
    const k = mod(round(i), line.count)
    wrong.push({ kind, s: k * line.step, x: line.x[k], z: line.z[k] })
  }
  const zero = () => new Float64Array(line.count)
  if (!(line.length < L.max * 1.6 && line.length > 20)) {
    say(line.length > 20 ? 'long' : 'short')
    return { ...line, y: zero(), bend: zero(), bridges: [], steep: 0, wrong }
  }
  line = turnTo(settle(line, wide), start)
  const { x, z, step, count } = line
  // Radius of the circle through three nodes, with a sign: right is positive.
  const bend = zero()
  for (let i = 0; i < count; i++) {
    const a = (i + count - 2) % count
    const c = (i + 2) % count
    const ux = x[i] - x[a]
    const uz = z[i] - z[a]
    const vx = x[c] - x[i]
    const vz = z[c] - z[i]
    const wx = x[c] - x[a]
    const wz = z[c] - z[a]
    const all = sqrt((ux * ux + uz * uz) * (vx * vx + vz * vz) * (wx * wx + wz * wz))
    bend[i] = all > 0 ? (2 * (ux * vz - uz * vx)) / all : 0
  }
  const cross = crossings(line)
  if (line.length < L.min) say('short')
  if (line.length > L.max) say('long')
  let tight = 0
  let outside = -1
  for (let i = 0; i < count; i++) {
    if (abs(bend[i]) > abs(bend[tight])) tight = i
    if (abs(x[i]) > L.size + 6 || abs(z[i]) > L.size + 6) outside = i
  }
  if (outside >= 0) say('outside', outside)
  if (abs(bend[tight]) > 1 / (L.radius * 0.94)) say('tight', tight)
  if (cross.length > L.bridges) say('bridges', cross.at(-1).b)
  for (const c of cross) {
    if (c.sine < 0.5) say('angle', c.b)
    // The start line stays on the ground, away from a bridge.
    for (const i of [c.a, c.b])
      if (apart(i, 0, count) * step < L.flat + wide(line.u[0])) say('start', i)
  }
  const touch = touching(line, cross, wide)
  if (touch >= 0) say('touch', touch)

  // Heights: through the heights of the points, level at the start line.
  const own = heights(points)
  const level = list => {
    const h = list[0]
    for (let i = 0; i < count; i++)
      list[i] = h + (list[i] - h) * ease((min(i, count - i) * step - L.flat) / 8)
    return list
  }
  let y = Float64Array.from(line.u, u => clamp(own(u), 0, L.top))
  y = gentle(level(y), step, L.slope * 0.92)
  const bridges = cross.map((c, k) => {
    const [low, high] = (over >> k) & 1 ? [c.b, c.a] : [c.a, c.b]
    return { low: low * step, high: high * step, x: c.x, z: c.z, sine: c.sine, k }
  })
  /**
   * How much a bridge is too low, and how far from its middle: a rover fits below, and
   * beside it there is room for a wall.
   */
  const missing = b => {
    const [low, high] = [round(b.low / step), round(b.high / step)]
    const reach = round(16 / step)
    let most = L.clear + 0.06 - (y[high % count] - y[low % count])
    let deck = wide(line.u[low % count]) / b.sine + 0.9
    for (let p = -reach; p <= reach; p++) {
      const i = mod(high + p, count)
      const half = wide(line.u[i])
      for (let q = -reach; q <= reach; q++) {
        const j = mod(low + q, count)
        const far = sqrt((x[i] - x[j]) ** 2 + (z[i] - z[j]) ** 2) - half - wide(line.u[j])
        if (far > L.gap + 0.1) continue
        const more = (far < 0.95 ? 1.8 : 1.02) - (y[i] - y[j])
        most = max(most, more)
        if (more > 0.01) deck = max(deck, abs(p) * step + 0.5)
      }
    }
    return { most, deck }
  }
  for (let turn = 0; turn < 5 && bridges.length && !wrong.length; turn++) {
    const next = Float64Array.from(y)
    let short = 0
    for (const b of bridges) {
      const { most, deck } = missing(b)
      if (most <= 0.005) continue
      const lift = most + 0.02
      short = max(short, lift)
      const ramp = 1.75 * (lift / L.slope) + 1
      for (let i = 0; i < count; i++) {
        const d = apart(i * step, b.high, line.length)
        if (d < deck + ramp) next[i] = max(next[i], y[i] + lift * ease(1 - (d - deck) / ramp))
      }
    }
    if (!short) break
    y = gentle(level(next), step, L.slope, 3)
  }
  if (!wrong.length) for (const b of bridges) if (missing(b).most > 0.05) say('low', b.high / step)
  let steep = 0
  for (let i = 0; i < count; i++) steep = max(steep, abs(y[(i + 1) % count] - y[i]) / step)
  if (steep > L.slope * 1.12) say('steep')
  return { ...line, y, bend, bridges, steep, wrong }
}

// ---- reading a road ----

/** Position on the road: metres along the lap and metres to the right of the middle. */
export function pose(road, s, d = 0) {
  const n = road.count
  const f = mod(s, road.length) / road.step
  const i = min(n - 1, floor(f))
  const j = (i + 1) % n
  const t = f - i
  const a = (i + n - 1) % n
  const b = (j + 1) % n
  // The heading runs smoothly between two nodes.
  const fx = (road.x[j] - road.x[a]) * (1 - t) + (road.x[b] - road.x[i]) * t
  const fz = (road.z[j] - road.z[a]) * (1 - t) + (road.z[b] - road.z[i]) * t
  const l = sqrt(fx * fx + fz * fz) || 1
  const mix = list => list[i] + (list[j] - list[i]) * t
  return {
    x: mix(road.x) - (fz / l) * d,
    z: mix(road.z) + (fx / l) * d,
    y: mix(road.y),
    fx: fx / l,
    fz: fz / l,
    bend: mix(road.bend),
  }
}

/** The place on the road that is closest to a point of the map. */
export function nearest(road, x, z, heading) {
  let best = 0
  let far = 1e18
  for (let i = 0; i < road.count; i++) {
    let e = (road.x[i] - x) ** 2 + (road.z[i] - z) ** 2
    if (heading) {
      // Where two parts cross, stay on the one that runs the same way.
      const j = (i + 1) % road.count
      const same =
        ((road.x[j] - road.x[i]) * heading.fx + (road.z[j] - road.z[i]) * heading.fz) / road.step
      e += (1 - same) * 8
    }
    if (e < far) {
      far = e
      best = i
    }
  }
  let s = best * road.step
  let p = pose(road, s)
  s = mod(s + clamp((x - p.x) * p.fx + (z - p.z) * p.fz, -road.step, road.step), road.length)
  p = pose(road, s)
  const d = -(x - p.x) * p.fz + (z - p.z) * p.fx
  return { s, d, off: sqrt((x - p.x) ** 2 + (z - p.z) ** 2), u: placeOf(road, s) }
}

/** From metres along the lap to a place counted in points, and back. */
export function placeOf(road, s) {
  const n = road.count
  const f = mod(s, road.length) / road.step
  const i = min(n - 1, floor(f))
  const a = road.u[i]
  let b = road.u[(i + 1) % n]
  if (b < a - road.span / 2) b += road.span
  return mod(a + (b - a) * (f - i), road.span)
}
export function metresOf(road, u) {
  const n = road.count
  const from = i => mod(road.u[i] - road.u[0], road.span)
  const key = mod(u - road.u[0], road.span)
  let a = 0
  let b = n
  while (b - a > 1) {
    const m = (a + b) >> 1
    if (from(m) <= key) a = m
    else b = m
  }
  const ua = from(a)
  const ub = a + 1 < n ? from(a + 1) : road.span
  return mod((a + (ub > ua ? clamp((key - ua) / (ub - ua), 0, 1) : 0)) * road.step, road.length)
}

// ---- from a drawn line to points ----

const gapOf = (a, b) => sqrt((a.x - b.x) ** 2 + (a.z - b.z) ** 2)
/** Length of an open line. */
export const lengthOf = line => {
  let l = 0
  for (let i = 1; i < line.length; i++) l += gapOf(line[i], line[i - 1])
  return l
}

function spread(line, step, closed) {
  const all = closed ? [...line, line[0]] : line
  const total = lengthOf(all)
  const count = max(closed ? 12 : 2, round(total / step))
  const out = []
  let i = 1
  let run = 0
  let part = gapOf(all[0], all[1])
  for (let k = 0; k < count + (closed ? 0 : 1); k++) {
    const at = (k / count) * total
    while (i < all.length - 1 && run + part < at) {
      run += part
      i++
      part = gapOf(all[i], all[i - 1])
    }
    const t = part > 0 ? clamp((at - run) / part, 0, 1) : 0
    out.push({
      x: all[i - 1].x + (all[i].x - all[i - 1].x) * t,
      z: all[i - 1].z + (all[i].z - all[i - 1].z) * t,
    })
  }
  return out
}

function soften(line, turns, closed) {
  const n = line.length
  let now = line
  for (let k = 0; k < turns; k++) {
    const old = now
    now = old.map((p, i) => {
      if (!closed && (i === 0 || i === n - 1)) return p
      const a = old[(i + n - 1) % n]
      const b = old[(i + 1) % n]
      return { x: (a.x + 2 * p.x + b.x) / 4, z: (a.z + 2 * p.z + b.z) / 4 }
    })
  }
  return now
}

/** Few points that keep the shape: more of them where the line bends. */
function thin(line, closed, room = 12) {
  const n = line.length
  const step = gapOf(line[1], line[0]) || 1
  const weight = line.map((p, i) => {
    if (!closed && (i < 2 || i > n - 3)) return step / room
    const a = line[(i + n - 2) % n]
    const b = line[(i + 2) % n]
    const turn =
      abs((p.x - a.x) * (b.z - p.z) - (p.z - a.z) * (b.x - p.x)) /
      max(1e-6, gapOf(p, a) * gapOf(b, p))
    return step / room + turn * 0.26
  })
  const total = weight.reduce((a, b) => a + b, 0)
  const count = clamp(round(total), closed ? 5 : 1, LIMITS.most - 2)
  const out = []
  let run = closed ? 0 : total / count / 2
  for (let i = 0; i < n && out.length < count; i++) {
    if (run + 1e-9 >= ((out.length + (closed ? 0 : 1)) * total) / count) out.push(line[i])
    run += weight[i]
  }
  return out
}

/** Points sit on a grid of a quarter of a metre, heights on one of ten centimetres. */
export const tidy = p => ({
  // Adding zero turns -0 into 0.
  x: clamp(round(p.x * 4) / 4, -LIMITS.size, LIMITS.size) + 0,
  z: clamp(round(p.z * 4) / 4, -LIMITS.size, LIMITS.size) + 0,
  h: clamp(round((p.h ?? 0) * 10) / 10, 0, LIMITS.top) + 0,
})
/** Places along the lap sit on a grid of 1/64 of the way between two points. */
export const notch = (u, n) => mod(round(u * 64) / 64, n)

/** A whole circuit from one stroke of a finger, or null if the stroke is too small. */
export function fromStroke(stroke, options = {}) {
  if (stroke.length < 3 || stroke.length > 8000 || lengthOf(stroke) > 1800) return null
  const line = spread(stroke, 1, true)
  if (lengthOf([...line, line[0]]) < 12) return null
  const box = list => {
    const xs = list.map(p => p.x)
    const zs = list.map(p => p.z)
    return [min(...xs), max(...xs), min(...zs), max(...zs)]
  }
  const room = LIMITS.size - 2
  // First as it was drawn, then softer and larger until a road fits in.
  const tries = [
    [5, 1],
    [12, 1.08],
    [16, 1.25],
    [26, 1.4],
    [45, 1.6],
    [90, 1.8],
    [180, 1.8],
    [400, 1.8],
    [1400, 2],
  ]
  for (const [turns, grow] of tries) {
    let now = soften(line, turns + (options.smooth || 0), true)
    // A small doodle grows, a huge one shrinks and moves into the frame.
    const length = lengthOf([...now, now[0]])
    const [a, b, c, d] = box(now)
    const f = min(
      clamp(length * grow, LIMITS.min + 20, LIMITS.max - 30) / length,
      (2 * room) / max(b - a, d - c),
    )
    const middle = (p, q) => {
      const half = ((q - p) / 2) * f
      return clamp((p + q) / 2, half - room, room - half)
    }
    const mx = middle(a, b)
    const mz = middle(c, d)
    now = now.map(p => ({ x: mx + (p.x - (a + b) / 2) * f, z: mz + (p.z - (c + d) / 2) * f }))
    // Few points are easier to move, more of them follow a tight line better.
    for (const room of turns < 100 ? [20, 12] : [12]) {
      const made = startOf(thin(spread(now, 1, true), true, room).map(tidy), options)
      if (made) return made
    }
  }
  return null
}

/** Points for a line that is a road already, close to it: for copies of built circuits. */
export function trace(line, wide) {
  const row = spread(line, 1, true)
  for (const turns of [0, 2, 5, 12, 30, 80]) {
    const made = startOf(thin(soften(row, turns, true), true, 9).map(tidy), { wide })
    if (made) return made
  }
  return null
}

/** Put the start line on the longest calm part. Null if the road does not work at all. */
export function startOf(points, options = {}) {
  const trial = road(points, options)
  if (trial.wrong.some(w => !['start', 'low', 'steep'].includes(w.kind))) {
    return null
  }
  const calm = i => {
    let worst = 0
    for (let k = -14; k <= 16; k++) worst = max(worst, abs(trial.bend[mod(i + k, trial.count)]))
    let room = 26
    for (const b of trial.bridges)
      for (const s of [b.low, b.high]) room = min(room, apart(i * trial.step, s, trial.length))
    return worst + (26 - room) * 0.05
  }
  const list = Array.from({ length: floor(trial.count / 3) }, (_, k) => ({
    i: k * 3,
    c: calm(k * 3),
  }))
  list.sort((a, b) => a.c - b.c || a.i - b.i)
  for (const { i } of list.slice(0, 12)) {
    const start = notch(trial.u[i], points.length)
    const made = road(points, { ...options, start })
    if (!made.wrong.length) return { points, start, road: made }
  }
  return null
}

/** Replace a part of the road with a stroke that begins and ends on it. */
export function patch(now, points, stroke, options = {}) {
  const from = nearest(now, stroke[0].x, stroke[0].z)
  const to = nearest(now, stroke.at(-1).x, stroke.at(-1).z)
  if (from.off > 7 || to.off > 7) return null
  const ahead = mod(to.s - from.s, now.length)
  // The stroke may run against the lap.
  const back = ahead > now.length / 2
  const [a, b] = back ? [to, from] : [from, to]
  const span = back ? now.length - ahead : ahead
  let line = spread(back ? [...stroke].reverse() : stroke, 1, false)
  if (line.length < 6) return null
  const n = points.length
  const kept = []
  for (let k = 0, first = ceil(b.u); k < n; k++) {
    const i = mod(first + k, n)
    const s = metresOf(now, i)
    const inside = mod(s - a.s, now.length) < span
    const beside = min(apart(s, a.s, now.length), apart(s, b.s, now.length)) < 4.5
    if (!inside && !beside) kept.push(points[i])
  }
  const ha = pose(now, a.s).y
  const hb = pose(now, b.s).y
  const home = pose(now, 0)
  for (const turns of [4, 12, 30, 80]) {
    line = soften(line, turns, false)
    const fresh = thin(line, false, 10).map((p, i, all) => ({
      ...p,
      h: ha + ((hb - ha) * (i + 0.5)) / all.length,
    }))
    const list = [...kept, ...fresh].map(tidy)
    if (list.length < LIMITS.fewest || list.length > LIMITS.most) continue
    const trial = road(list, options)
    const start = notch(nearest(trial, home.x, home.z, home).u, list.length)
    const made = road(list, { ...options, start })
    if (!made.wrong.length) return { points: list, start, road: made }
    const other = startOf(list, options)
    if (other) return other
  }
  return null
}
