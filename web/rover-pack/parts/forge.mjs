// A small modelling kit: it collects points, normals, colours and finishes for
// one mesh of a rover. The attributes are those of the original game, so all
// parts share the material of the rover and are drawn in one go.
//
// Axes: x right, y up, z back. Metres. The middle of the rover stands at 0.
const TAU = Math.PI * 2

const linear = v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
/** Paint, steel or rubber: colour, roughness, metal, light. */
export function stuff(hex, rough = 0.5, metal = 0, light = 0, region = 8) {
  const n = parseInt(hex.slice(1), 16)
  return {
    c: [linear((n >> 16) / 255), linear(((n >> 8) & 255) / 255), linear((n & 255) / 255)],
    f: [rough, metal, light],
    region,
  }
}
/** The same thing with another light: see `LIGHT`. */
export const lit = (m, light) => ({ ...m, f: [m.f[0], m.f[1], light] })
export const blend = (a, b, k) => ({
  c: a.c.map((v, i) => v + (b.c[i] - v) * k),
  f: a.f.map((v, i) => (i < 2 ? v + (b.f[i] - v) * k : v)),
  region: a.region,
})

// Lights that follow the rover. The fraction is how strong the point glows.
export const LIGHT = {
  heat: k => -6 - Math.min(0.98, k) * 0.98, // the nozzles of the turbines
  coil: k => -7 - Math.min(0.98, k) * 0.98, // the coils of the motor
  pipe: k => -8 - Math.min(0.98, k) * 0.98, // the exhaust of an engine
}
// Things that turn: the shader turns them around their own middle.
export const TURN = { turbine: 0, fan: 1, engine: 2 }
const SHAKE = -10

const one = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]
// a times b, both as three columns and an offset
function times(a, b) {
  const o = new Array(12)
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 3; r++)
      o[c * 3 + r] =
        a[r] * b[c * 3] +
        a[3 + r] * b[c * 3 + 1] +
        a[6 + r] * b[c * 3 + 2] +
        (c === 3 ? a[9 + r] : 0)
  return o
}
function turned(x, y, z, rx, ry, rz) {
  const [a, b] = [Math.cos(rx), Math.sin(rx)]
  const [c, d] = [Math.cos(ry), Math.sin(ry)]
  const [e, f] = [Math.cos(rz), Math.sin(rz)]
  // the order of three.js: turn around z, then y, then x
  return [
    c * e,
    a * f + b * e * d,
    b * f - a * e * d,
    -c * f,
    a * e - b * f * d,
    b * e + a * f * d,
    d,
    -b * c,
    a * c,
    x,
    y,
    z,
  ]
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]
const unit = a => {
  const l = Math.hypot(...a) || 1
  return [a[0] / l, a[1] / l, a[2] / l]
}

/** Points on a smooth line through `points`. */
export function curve(points, steps) {
  if (points.length < 3) return points
  const out = []
  const n = points.length - 1
  for (let k = 0; k < n; k++) {
    const [a, b, c, d] = [
      points[Math.max(0, k - 1)],
      points[k],
      points[k + 1],
      points[Math.min(n, k + 2)],
    ]
    for (let q = 0; q < steps; q++) {
      const t = q / steps
      out.push(
        [0, 1, 2].map(
          i =>
            0.5 *
            (2 * b[i] +
              (c[i] - a[i]) * t +
              (2 * a[i] - 5 * b[i] + 4 * c[i] - d[i]) * t * t +
              (3 * b[i] - a[i] - 3 * c[i] + d[i]) * t * t * t),
        ),
      )
    }
  }
  out.push(points[n])
  return out
}

export class Forge {
  /** detail: 0 far away, 1 a rival, 2 and 3 the player and the garage. */
  constructor(detail, places = null) {
    this.detail = detail
    this.places = places
    this.p = []
    this.n = []
    this.c = []
    this.f = []
    this.uv = []
    this.i = []
    this.m = one
    this.region = null
    this.centre = null
    this.warp = null
    this.parts = []
    this.nozzles = []
    this.pipes = []
  }
  get count() {
    return this.p.length / 3
  }
  /** Sides of something round. */
  seg(n) {
    return Math.max(this.detail ? 5 : 4, Math.round(n * [0.22, 0.42, 0.6, 1.1][this.detail]))
  }
  /** What to ask for when a circle has to look round: some 32 sides near by, 11 far away. */
  get round() {
    return [50, 77, 52, 32][this.detail]
  }
  /** Too small to see from as far away as this model is made for. */
  tiny(size, wide = 1) {
    if (this.detail > 1) return false
    const { m } = this
    const k = Math.hypot(m[0], m[1], m[2])
    return size * k * wide < (this.detail ? 0.0075 : 0.024)
  }
  at(x, y, z, rx, ry, rz, make) {
    const old = this.m
    this.m = times(old, turned(x, y, z, rx, ry, rz))
    make()
    this.m = old
  }
  /** The same, and everything in it is `k` times as big. */
  grown(x, y, z, k, make) {
    const old = this.m
    this.m = times(old, [k, 0, 0, 0, k, 0, 0, 0, k, x, y, z])
    make()
    this.m = old
  }
  /** On the lid at depth z, square to it. y is the height above the lid. */
  onLid(z, make, k = 1) {
    const p = this.places.onLid(z)
    this.at(0, p.y, p.z, p.lean, 0, 0, () => this.grown(0, 0, 0, k, make))
  }
  /** Things that follow the bend of the lid. */
  bent(make) {
    this.warp = (x, y, z) => [x, ...this.places.bend(y, z)]
    make()
    this.warp = null
  }
  /** A point of the current frame in the frame of the rover. */
  point(x, y, z) {
    const { m } = this
    return [0, 1, 2].map(r => m[r] * x + m[3 + r] * y + m[6 + r] * z + m[9 + r])
  }
  /** Where a flame comes out, straight backwards. */
  mouth(x, y, z, r, power = 1) {
    const at = this.point(x, y, z)
    this.nozzles.push({
      x: at[0],
      y: at[1],
      z: at[2],
      r: r * Math.hypot(...this.m.slice(0, 3)),
      power,
    })
  }
  /** Where exhaust gas comes out, in the direction d. */
  outlet(x, y, z, d, r) {
    const at = this.point(x, y, z)
    const to = this.point(x + d[0], y + d[1], z + d[2])
    const n = unit(sub(to, at))
    this.pipes.push({ x: at[0], y: at[1], z: at[2], dx: n[0], dy: n[1], dz: n[2], r })
  }
  /** The same thing left (-1) and right (1). */
  both(make) {
    make(-1)
    make(1)
  }
  /** A part with a name. Its triangles stay together, so it can come off. */
  part(name, info, make) {
    const from = this.i.length
    const first = this.count
    const holes = [this.nozzles.length, this.pipes.length]
    make()
    // A hole goes with its part.
    for (const h of [...this.nozzles.slice(holes[0]), ...this.pipes.slice(holes[1])]) h.part = name
    if (this.i.length > from)
      this.parts.push({ name, ...info, start: from, end: this.i.length, first, last: this.count })
  }
  /** Things that turn around the local axis `axis` through the local origin. */
  spin(kind, axis, make) {
    const { m } = this
    const a = { x: 0, y: 1, z: 2 }[axis]
    const col = m.slice(a * 3, a * 3 + 3).map(Math.abs)
    const world = col.indexOf(Math.max(...col))
    const other = [
      [1, 2],
      [0, 2],
      [0, 1],
    ][world]
    this.region = -1 - world - 3 * TURN[kind]
    this.centre = other.map(k => m[9 + k])
    make()
    this.region = this.centre = null
  }
  /** Things that shake with the engine. */
  shake(make) {
    this.region = SHAKE
    make()
    this.region = null
  }
  vertex(x, y, z, nx, ny, nz, s, shade = 1) {
    const { m } = this
    let px = m[0] * x + m[3] * y + m[6] * z + m[9]
    let py = m[1] * x + m[4] * y + m[7] * z + m[10]
    let pz = m[2] * x + m[5] * y + m[8] * z + m[11]
    const n = unit([
      m[0] * nx + m[3] * ny + m[6] * nz,
      m[1] * nx + m[4] * ny + m[7] * nz,
      m[2] * nx + m[5] * ny + m[8] * nz,
    ])
    if (this.warp) [px, py, pz] = this.warp(px, py, pz)
    this.p.push(px, py, pz)
    this.n.push(n[0], n[1], n[2])
    this.c.push(s.c[0] * shade, s.c[1] * shade, s.c[2] * shade)
    this.f.push(s.f[0], s.f[1], s.f[2], this.region ?? s.region)
    this.uv.push(this.centre ? this.centre[0] : -1, this.centre ? this.centre[1] : -1)
    return this.count - 1
  }
  tri(a, b, c) {
    this.i.push(a, b, c)
  }
  quad(a, b, c, d) {
    this.i.push(a, b, c, a, c, d)
  }
  /** A flat face. The points turn left when one looks at it. */
  face(points, s, shade = 1) {
    let n = [0, 0, 0]
    for (let k = 1; k + 1 < points.length; k++) {
      const c = cross(sub(points[k], points[0]), sub(points[k + 1], points[0]))
      n = [n[0] + c[0], n[1] + c[1], n[2] + c[2]]
    }
    n = unit(n)
    const first = this.count
    for (const q of points) this.vertex(...q, ...n, s, shade)
    for (let k = 1; k + 1 < points.length; k++) this.tri(first, first + k, first + k + 1)
  }
  /**
   * A shape turned around the y axis. rows: [y, radius, shade or stuff].
   * open: no caps. sharp: a hard edge at every row. arc: only a part of the turn.
   */
  lathe(rows, s, sides = 16, { open = false, sharp = false, from = 0, arc = TAU } = {}) {
    const n = this.seg(sides)
    const whole = arc > TAU - 1e-6
    const m = whole ? n : n + 1
    const look = row => (row[2]?.c ? row[2] : s)
    const shade = row => (typeof row[2] === 'number' ? row[2] : 1)
    const ring = (row, ny, nr) => {
      const at = this.count
      for (let k = 0; k < m; k++) {
        const a = from + (arc * k) / n
        const [sn, cs] = [Math.sin(a), Math.cos(a)]
        this.vertex(row[1] * sn, row[0], row[1] * cs, nr * sn, ny, nr * cs, look(row), shade(row))
      }
      return at
    }
    const band = (a, b) => {
      for (let k = 0; k < n; k++) {
        const q = (k + 1) % m
        this.quad(a + k, a + q, b + q, b + k)
      }
    }
    const slope = (a, b) => unit([b[0] - a[0], b[1] - a[1], 0])
    if (sharp) {
      for (let k = 0; k + 1 < rows.length; k++) {
        const [dy, dr] = slope(rows[k], rows[k + 1])
        band(ring(rows[k], -dr, dy), ring(rows[k + 1], -dr, dy))
      }
    } else {
      let before = -1
      for (let k = 0; k < rows.length; k++) {
        const a = k ? slope(rows[k - 1], rows[k]) : null
        const b = k + 1 < rows.length ? slope(rows[k], rows[k + 1]) : null
        const dy = (a?.[0] ?? 0) + (b?.[0] ?? 0)
        const dr = (a?.[1] ?? 0) + (b?.[1] ?? 0)
        const now = ring(rows[k], -dr, dy)
        if (k) band(before, now)
        before = now
      }
    }
    if (open || !whole) return
    for (const [row, up] of [
      [rows[0], -1],
      [rows.at(-1), 1],
    ]) {
      if (row[1] < 1e-5) continue
      const at = ring(row, up, 0)
      for (let k = 1; k + 1 < n; k++)
        if (up > 0) this.tri(at, at + k, at + k + 1)
        else this.tri(at, at + k + 1, at + k)
    }
  }
  /** A flat disc that looks along +y. */
  disc(y, r, s, sides = 14) {
    if (this.tiny(r * 2)) return
    const n = this.seg(sides)
    const at = this.count
    for (let k = 0; k < n; k++) {
      const a = (TAU * k) / n
      this.vertex(r * Math.sin(a), y, r * Math.cos(a), 0, 1, 0, s)
    }
    for (let k = 1; k + 1 < n; k++) this.tri(at, at + k, at + k + 1)
  }
  /** A cylinder around the y axis with small bevels. */
  drum(y, r, h, s, sides = 16, bevel = 0) {
    if (this.tiny(Math.max(r * 2, h))) return
    const a = y - h / 2
    const b = y + h / 2
    const e = this.detail > 1 ? Math.min(bevel, h / 2, r) : 0
    this.lathe(
      e
        ? [
            [a, r - e],
            [a + e, r],
            [b - e, r],
            [b, r - e],
          ]
        : [
            [a, r],
            [b, r],
          ],
      s,
      sides,
      { sharp: !e },
    )
  }
  /** A flat ring around the y axis, open in the middle. */
  hoop(y, r, h, thick, s, sides = 24) {
    if (this.tiny(h, this.detail ? 2.5 : 1.2)) return
    const [a, b, in2] = [y - h / 2, y + h / 2, r - thick]
    const e = Math.min(h, thick) * 0.25
    if (this.detail < 3) {
      const rows = [
        [a, in2],
        [a, r],
        [b, r],
        [b, in2],
      ]
      return this.lathe(this.detail ? rows : rows.slice(1, 3), s, sides, {
        open: true,
        sharp: true,
      })
    }
    this.lathe(
      [
        [a, in2],
        [a, r - e],
        [a + e, r],
        [b - e, r],
        [b, r - e],
        [b, in2],
      ],
      s,
      sides,
      { open: true, sharp: this.detail > 1 },
    )
  }
  /** A round pipe from a to b. */
  rod(a, b, r, s, sides = 8, r2 = r, caps = true) {
    this.tube([a, b], [r, r2], s, sides, caps)
  }
  /** A pipe along points. r: one radius, or a function of 0..1, or [start, end]. */
  tube(points, r, s, sides = 8, caps = true) {
    if (typeof r === 'number' && this.tiny(r, this.detail ? 2.4 : 4.4)) return
    if (!this.detail) caps = false
    const n = Math.max(
      this.detail > 1 ? 4 : 3,
      Math.round(sides * [0.4, 0.55, 0.7, 1.1][this.detail]),
    )
    const last = points.length - 1
    const size = Array.isArray(r)
      ? t => r[0] + (r[1] - r[0]) * t
      : typeof r === 'function'
        ? r
        : () => r
    const look = typeof s === 'function' ? s : () => s
    let u = null
    let before = -1
    for (let k = 0; k <= last; k++) {
      const d = unit(sub(points[Math.min(last, k + 1)], points[Math.max(0, k - 1)]))
      if (!u) u = unit(cross(d, Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]))
      const w = unit(cross(d, u))
      u = unit(cross(w, d))
      const t = k / last
      const rr = size(t)
      const mat = look(t)
      const at = this.count
      for (let q = 0; q < n; q++) {
        const a = (q * TAU) / n
        const [cs, sn] = [Math.cos(a), Math.sin(a)]
        const v = [0, 1, 2].map(i => u[i] * cs + w[i] * sn)
        this.vertex(
          points[k][0] + v[0] * rr,
          points[k][1] + v[1] * rr,
          points[k][2] + v[2] * rr,
          v[0],
          v[1],
          v[2],
          mat,
        )
      }
      if (k)
        for (let q = 0; q < n; q++) {
          const e = (q + 1) % n
          this.quad(before + q, before + e, at + e, at + q)
        }
      if (caps && (k === 0 || k === last)) {
        const c = this.count
        const g = k ? 1 : -1
        for (let q = 0; q < n; q++) {
          const a = (q * TAU) / n
          const v = [0, 1, 2].map(i => u[i] * Math.cos(a) + w[i] * Math.sin(a))
          this.vertex(
            points[k][0] + v[0] * rr,
            points[k][1] + v[1] * rr,
            points[k][2] + v[2] * rr,
            d[0] * g,
            d[1] * g,
            d[2] * g,
            mat,
          )
        }
        for (let q = 1; q + 1 < n; q++)
          if (g > 0) this.tri(c, c + q, c + q + 1)
          else this.tri(c, c + q + 1, c + q)
        if (!k) {
          // the ring of the pipe itself starts before the cap
        }
      }
      before = at
    }
  }
  /** A bent pipe through a few points. */
  hose(points, r, s, sides = 8, steps = 5) {
    this.tube(
      curve(points, Math.max(2, Math.round(steps * [0.2, 0.42, 0.75, 1.2][this.detail]))),
      r,
      s,
      sides,
    )
  }
  /** A coil spring around the y axis. */
  coil(y0, y1, r, wire, turns, s, sides = 6) {
    const n = Math.round(turns * [6, 8, 13, 16][this.detail])
    this.tube(
      Array.from({ length: n + 1 }, (_, k) => {
        const a = (TAU * turns * k) / n
        return [Math.sin(a) * r, y0 + ((y1 - y0) * k) / n, Math.cos(a) * r]
      }),
      wire,
      s,
      sides,
    )
  }
  /** A box with bevels. */
  box(x, y, z, w, h, d, s, bevel = 0) {
    if (this.tiny(Math.max(w, h, d))) return
    const e = this.detail > 1 ? Math.min(bevel, w / 2.01, h / 2.01, d / 2.01) : 0
    const half = [w / 2, h / 2, d / 2]
    const c = [x, y, z]
    const put = (axis, dir, inset) => {
      const u = (axis + 1) % 3
      const v = (axis + 2) % 3
      const q = []
      for (const [a, b] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ]) {
        const o = [0, 0, 0]
        o[axis] = c[axis] + dir * half[axis]
        o[u] = c[u] + a * dir * (half[u] - inset)
        o[v] = c[v] + b * (half[v] - inset)
        q.push(o)
      }
      return q
    }
    const faces = []
    for (let a = 0; a < 3; a++)
      for (const dir of [-1, 1]) {
        const q = put(a, dir, e)
        faces.push(q)
        this.face(q, s)
      }
    if (!e) return
    // edges and corners
    const corner = (sx, sy, sz, axis) => {
      const o = [c[0] + sx * (half[0] - e), c[1] + sy * (half[1] - e), c[2] + sz * (half[2] - e)]
      o[axis] = c[axis] + [sx, sy, sz][axis] * half[axis]
      return o
    }
    const strip = (a, b, q, r, want) => {
      const n = cross(sub(b, a), sub(q, a))
      this.face(
        n[0] * want[0] + n[1] * want[1] + n[2] * want[2] > 0 ? [a, b, q, r] : [r, q, b, a],
        s,
      )
    }
    for (const [a, b] of [
      [0, 1],
      [0, 2],
      [1, 2],
    ]) {
      const free = 3 - a - b
      for (const sa of [-1, 1])
        for (const sb of [-1, 1]) {
          const k = [0, 0, 0]
          k[a] = sa
          k[b] = sb
          const lo = [...k]
          const hi = [...k]
          lo[free] = -1
          hi[free] = 1
          strip(corner(...lo, a), corner(...hi, a), corner(...hi, b), corner(...lo, b), k)
        }
    }
    for (const sx of [-1, 1])
      for (const sy of [-1, 1])
        for (const sz of [-1, 1]) {
          const t = [0, 1, 2].map(a => corner(sx, sy, sz, a))
          this.face(sx * sy * sz > 0 ? t : t.reverse(), s)
        }
  }
  /**
   * A plate: an outline [u, v] in the plane of x and y (z is the thickness),
   * with a bevel on the front edge.
   */
  plate(outline, thick, s, bevel = 0, edge = s) {
    let area = 0
    outline.forEach((a, k) => {
      const b = outline[(k + 1) % outline.length]
      area += a[0] * b[1] - a[1] * b[0]
    })
    const list = area > 0 ? outline : [...outline].reverse()
    const n = list.length
    const e = this.detail ? Math.min(bevel, thick * 0.9) : 0
    const inner = e
      ? list.map((b, k) => {
          const a = list[(k + n - 1) % n]
          const c = list[(k + 1) % n]
          const u = unit([b[0] - a[0], b[1] - a[1], 0])
          const v = unit([c[0] - b[0], c[1] - b[1], 0])
          const m = [-(u[1] + v[1]), u[0] + v[0]]
          const l = 1 + u[0] * v[0] + u[1] * v[1]
          return [b[0] + (m[0] * e) / l, b[1] + (m[1] * e) / l]
        })
      : list
    const h = thick / 2
    this.cap(inner, h, 1, s)
    this.cap(list, -h, -1, s)
    for (let k = 0; k < n; k++) {
      const q = (k + 1) % n
      this.face(
        [
          [...list[k], -h],
          [...list[q], -h],
          [...list[q], h - e],
          [...list[k], h - e],
        ],
        edge,
      )
      if (e)
        this.face(
          [
            [...list[k], h - e],
            [...list[q], h - e],
            [...inner[q], h],
            [...inner[k], h],
          ],
          edge,
        )
    }
  }
  /** Fills an outline that may have hollows. */
  cap(list, z, dir, s) {
    const at = this.count
    for (const q of list) this.vertex(q[0], q[1], z, 0, 0, dir, s)
    const left = list.map((_, k) => k)
    const turn = (a, b, c) =>
      (list[b][0] - list[a][0]) * (list[c][1] - list[a][1]) -
      (list[b][1] - list[a][1]) * (list[c][0] - list[a][0])
    let guard = 400
    while (left.length > 2 && guard--)
      for (let k = 0; k < left.length; k++) {
        const [a, b, c] = [
          left[(k + left.length - 1) % left.length],
          left[k],
          left[(k + 1) % left.length],
        ]
        if (turn(a, b, c) <= 1e-12) {
          if (guard < 200) {
            left.splice(k, 1)
            break
          }
          continue
        }
        if (
          left.some(
            q =>
              q !== a &&
              q !== b &&
              q !== c &&
              turn(a, b, q) >= 0 &&
              turn(b, c, q) >= 0 &&
              turn(c, a, q) >= 0,
          )
        )
          continue
        if (dir > 0) this.tri(at + a, at + b, at + c)
        else this.tri(at + a, at + c, at + b)
        left.splice(k, 1)
        break
      }
  }
  /** A ring with a round section around the y axis. */
  torus(y, r, thin, s, sides = 20, small = 6) {
    const k = this.detail > 1 ? small : this.detail ? Math.min(5, small) : 3
    this.lathe(
      Array.from({ length: k + 1 }, (_, q) => {
        const a = (TAU * q) / k
        return [y - Math.cos(a) * thin, r + Math.sin(a) * thin]
      }),
      s,
      sides,
      { open: true },
    )
  }
  /** Bolts in a circle around the y axis. Only where one can see them. */
  bolts(y, r, n, size, s, from = 0) {
    if (this.detail < 2) return
    if (this.detail < 3) n = Math.ceil(n / 2)
    for (let k = 0; k < n; k++) {
      const a = from + (TAU * k) / n
      this.at(Math.sin(a) * r, y, Math.cos(a) * r, 0, a, 0, () =>
        this.lathe(
          [
            [0, size],
            [size * 0.7, size],
            [size * 0.9, size * 0.7],
          ],
          s,
          4.5,
        ),
      )
    }
  }
  /** Blades of a wheel around the y axis, from radius a to b. */
  blades(n, a, b, chord, pitch, s, thick = 0) {
    for (let k = 0; k < n; k++)
      this.at(0, 0, 0, 0, (TAU * k) / n, 0, () => {
        const c = Math.cos(pitch) * chord
        const h = Math.sin(pitch) * chord
        const c2 = Math.cos(pitch * 0.72) * chord * 1.15
        const h2 = Math.sin(pitch * 0.72) * chord * 1.15
        const q = [
          [-c / 2, -h / 2, a],
          [c / 2, h / 2, a],
          [c2 / 2, h2 / 2, b],
          [-c2 / 2, -h2 / 2, b],
        ]
        this.face(q, s)
        this.face(q.map(v => [v[0], v[1] - thick, v[2]]).reverse(), s, 0.8)
      })
  }
}
