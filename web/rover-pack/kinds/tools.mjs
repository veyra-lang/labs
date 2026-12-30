// Tools for building the body of a rover, on top of the mesh builder of the game.
// Everything is in metres in the frame of the rover: x right, y up, z back.
const QUARTER = Math.PI / 2
export const TURN = Math.PI * 2
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))

export const REGION = { trim: 0, wall: 1, lid: 2, plate: 3, wheel: 4, leg: 5, inside: 8, face: 19 }

/** The height of the wheel arches over the point z, or -1. */
const arched = (arches, z) => {
  let y = -1
  for (const a of arches) {
    const d = (z - a.z) / a.r
    if (Math.abs(d) < 1) y = Math.max(y, a.y + a.r * Math.sqrt(1 - d * d))
  }
  return y
}
/** Where a wall needs edges for its arches. */
const cutsOf = (arches, steps) =>
  arches.flatMap(a => [
    a.z - a.r * 1.0001,
    ...Array.from(
      { length: steps + 1 },
      (_, i) => a.z - a.r * 0.9999 * Math.cos((Math.PI * i) / steps),
    ),
    a.z + a.r * 1.0001,
  ])

export function tools({ Build, ink, lens, bolt }) {
  const INK = {
    shell: ink(0xeeeae6, 0.32, 0.02),
    black: ink(0x171719, 0.45, 0.07),
    matt: ink(0x16161a, 0.77),
    deep: ink(0x080809, 0.75),
    grey: ink(0x28272a, 0.42, 0.12),
    stone: ink(0x5a5c60, 0.5, 0.1),
    pale: ink(0xb9bcc0, 0.4, 0.08),
    steel: ink(0xb9b5b1, 0.27, 0.86),
    iron: ink(0x78797e, 0.31, 0.75),
    dark: ink(0x36363b, 0.36, 0.64),
    bronze: ink(0xc08c4b, 0.32, 0.72),
    glass: ink(0x0a0c10, 0.09, 0.35),
    smoke: ink(0x1a2024, 0.13, 0.6),
    lamp: ink(0xfffcfa, 0.23, 0, 5.6),
    glow: ink(0xf4f8ff, 0.3, 0, 1.5),
    stop: ink(0x9a0904, 0.23, 0, -1),
    red: ink(0x8d0703, 0.18, 0.19),
    screen: ink(0x5f6a94, 0.2, 0.1, 0.5),
    mint: ink(0x54f0a8, 0.3, 0, 1.1),
    lime: ink(0xd8f03c, 0.45, 0, 0.25),
    flag: ink(0xe0120c, 0.36, 0.02, 0.06),
    amber: ink(0xe07a10, 0.3, 0.05, 0.12),
    lining: ink(0x363638, 0.8, 0.14),
    seal: ink(0x8c8278, 0.48),
    card: ink(0xb67848, 0.83),
    tape: ink(0x95623c, 0.42),
    strap: ink(0xed5207, 0.51),
    paper: ink(0xe4d8c6, 0.73),
    print: ink(0x503322, 0.78),
    plate: ink(0xfaf8f6, 0.64),
  }
  const FACE = style => [0.006, 0.007, 0.009, 0.1, 0.2, style]

  /**
   * A closed wall around the rover, from ring to ring.
   *   rows    [y, half width, front, back, radius in front, radius behind, shade]
   *   bow     how far the front, the back and the sides bulge
   *   arches  [{ z, y, r }] openings for the wheels
   *   reach   the arches cut from this part of the half width outwards
   *   caps    1: closed below, 2: closed above
   */
  function wall(b, rows, colour, o = {}) {
    let { n, flat } = o
    const { bow = [0, 0, 0], arches = [], reach = 0.5, caps = 0 } = o
    n ??= [2, 4, 6, 8][b.detail]
    flat ??= bow.some(Boolean) ? [2, 4, 6, 8][b.detail] : 1
    const cuts = arches.length ? cutsOf(arches, [6, 10, 16, 20][b.detail]) : []
    const cols = []
    const side = s => {
      const list = cuts.map(z => ({ z }))
      if (bow[2]) for (let i = 1; i < flat; i++) list.push({ t: i / flat })
      return { s, list }
    }
    for (let u = 0; u < 4; u++) {
      for (let i = 0; i <= n; i++) cols.push({ u, a: (u + i / n) * QUARTER })
      if (u === 0) cols.push(side(1))
      if (u === 2) cols.push(side(-1))
      if (u === 1) for (let i = 1; i < flat; i++) cols.push({ end: -1, t: 1 - (2 * i) / flat })
      if (u === 3) for (let i = 1; i < flat; i++) cols.push({ end: 1, t: (2 * i) / flat - 1 })
    }
    const rings = rows.map(([y, w, f, k, rf, rb = rf]) => {
      const mid = (f + k) / 2
      const half = (k - f) / 2
      const place = (x, z, hx, hz) => {
        const e = z < mid ? bow[0] : bow[1]
        const q = 1 + (e / half) * (1 - (x / w) ** 2)
        const s = 1 + (bow[2] / w) * (1 - ((z - mid) / half) ** 2)
        const xz = (-2 * x * bow[2] * (z - mid)) / (w * half * half)
        const zx = (-2 * (z - mid) * e * x) / (half * w * w)
        const a = q * hx - zx * hz
        const c = s * hz - xz * hx
        const l = Math.hypot(a, c) || 1
        const pz = mid + (z - mid) * q
        const up = Math.abs(x) > w * reach ? Math.max(y, arched(arches, pz)) : y
        return [x * s, up, pz, a / l, c / l]
      }
      const out = []
      for (const c of cols) {
        if (c.list) {
          const [a, e] = [f + rf, k - rb]
          const list = c.list
            .map(p => clamp(p.z ?? a + (e - a) * p.t, a, e))
            .sort((p, q) => (q - p) * c.s)
          for (const z of list) out.push(place(c.s * w, z, c.s, 0))
        } else if (c.end)
          out.push(place(c.t * (w - (c.end < 0 ? rf : rb)), c.end < 0 ? f : k, 0, c.end))
        else {
          const behind = c.u === 0 || c.u === 3
          const r = behind ? rb : rf
          const [s, o] = [Math.sin(c.a), Math.cos(c.a)]
          const x = (w - r) * (c.u < 2 ? 1 : -1) + r * s
          out.push(place(x, (behind ? k - r : f + r) + r * o, s, o))
        }
      }
      return out
    })
    const from = b.count
    const size = rings[0].length
    rings.forEach((ring, i) => {
      const near = [
        [i - 1, i],
        [i, i + 1],
      ].filter(([p, q]) => rings[p] && rings[q])
      ring.forEach(([x, y, z, hx, hz], j) => {
        let [h, v] = [0, 0]
        for (const [p, q] of near) {
          const dy = rows[q][0] - rows[p][0]
          const [a, c] = [rings[p][j], rings[q][j]]
          const out = (c[0] - a[0]) * hx + (c[2] - a[2]) * hz
          const l = Math.hypot(dy, out) || 1
          h += dy / l
          v -= out / l
        }
        b.vertex(x, y, z, hx * h, v, hz * h, colour, rows[i][6] ?? 1)
      })
      if (i) b.band(from + (i - 1) * size, from + i * size, size)
    })
    if (caps & 1) b.cap(from, size, -1, colour)
    if (caps & 2) b.cap(from + (rows.length - 1) * size, size, 1, colour)
  }

  /** The outside of a side wall over z, for a ring of wall(). */
  const sideOf =
    ([, w, f, k, rf, rb = rf], [, , bow] = [0, 0, 0]) =>
    z => {
      const into = Math.max(0, f + rf - z, z - k + rb)
      const r = z < (f + k) / 2 ? rf : rb
      const x = w - r + Math.sqrt(Math.max(0, r * r - into * into))
      return x * (1 + (bow / w) * (1 - ((2 * z - f - k) / (k - f)) ** 2))
    }
  /** The edge of an arch and the dark room behind it. x: a number or sideOf(). */
  function arch(b, side, { z, y, r }, { x, inner, floor, colour = INK.black, out = 0.007 }) {
    const wide = typeof x === 'function' ? x : () => x
    const steps = [8, 14, 22, 28][b.detail]
    const start = Math.asin(clamp((floor - y) / r, -0.9, 0.99))
    const profile = [
      [r + 0.013, -0.003, 1, 0.2],
      [r + 0.011, out * 0.7, 0.75, 0.7],
      [r + 0.004, out, 0.1, 1],
      [r - 0.002, out * 0.8, -0.6, 0.8],
      [r - 0.004, 0, -1, 0.05],
      [r - 0.004, null, -1, 0],
    ]
    const from = b.count
    const size = profile.length
    for (let i = 0; i <= steps; i++) {
      const a = start + ((Math.PI - 2 * start) * i) / steps
      const [c, s] = [Math.cos(a), Math.sin(a)]
      const px = wide(z + r * c)
      profile.forEach(([rr, dx, n, q], k) =>
        b.vertex(
          side * (dx === null ? inner : px + dx),
          y + rr * s,
          z + rr * c,
          side * q,
          n * s,
          n * c,
          colour,
          k > 4 ? 0.35 : 1,
        ),
      )
      if (i)
        for (let k = 0; k < size - 1; k++) {
          const [p, o] = [from + (i - 1) * size + k, from + i * size + k]
          if (side > 0) b.quad(p, o, o + 1, p + 1)
          else b.quad(p, p + 1, o + 1, o)
        }
    }
  }

  /** The points of a soft curve through the given ones, n per piece. */
  const curve = (points, n) => {
    const out = []
    const at = i => points[clamp(i, 0, points.length - 1)]
    for (let i = 0; i < points.length - 1; i++)
      for (let k = 0; k < n; k++) {
        const t = k / n
        const [a, p, q, c] = [at(i - 1), at(i), at(i + 1), at(i + 2)]
        out.push(
          p.map((v, j) => {
            const two = 2 * a[j] - 5 * v + 4 * q[j] - c[j]
            const three = 3 * (v - q[j]) + c[j] - a[j]
            return v + 0.5 * t * (q[j] - a[j] + t * (two + t * three))
          }),
        )
      }
    return [...out, points.at(-1)]
  }
  /** A bent tube. */
  function pipe(b, points, radius, colour, sides = [5, 7, 10, 12][b.detail]) {
    const sub = (p, q) => p.map((v, i) => v - q[i])
    const unit = v => {
      const l = Math.hypot(...v) || 1
      return v.map(x => x / l)
    }
    const cross = (p, q) => [
      p[1] * q[2] - p[2] * q[1],
      p[2] * q[0] - p[0] * q[2],
      p[0] * q[1] - p[1] * q[0],
    ]
    const from = b.count
    const last = points.length - 1
    let g = null
    points.forEach((p, i) => {
      const d = unit(sub(points[Math.min(last, i + 1)], points[Math.max(0, i - 1)]))
      g ??= Math.abs(d[0]) > 0.9 ? [0, 0, 1] : [1, 0, 0]
      const m = unit(cross(g, d))
      g = unit(cross(d, m))
      const r = typeof radius === 'function' ? radius(i / last) : radius
      for (let k = 0; k < sides; k++) {
        const [c, s] = [Math.cos((TURN * k) / sides), Math.sin((TURN * k) / sides)]
        const n = m.map((v, j) => v * c + g[j] * s)
        b.vertex(p[0] + n[0] * r, p[1] + n[1] * r, p[2] + n[2] * r, ...n, colour)
      }
      if (i) b.band(from + (i - 1) * sides, from + i * sides, sides)
    })
  }

  // Frames on the outside of the body. In all of them y points out of the wall.
  /** Looks forwards; z of the frame runs up. `lean` tips it back. */
  const front = (b, x, y, z, lean, build) => b.at(x, y, z, -QUARTER + lean, 0, 0, build)
  /** Looks back; z of the frame runs down. */
  const back = (b, x, y, z, lean, build) => b.at(x, y, z, QUARTER - lean, 0, 0, build)
  /** On a side; z of the frame runs back, x down on the right and up on the left. */
  const flank = (b, side, x, y, z, build) => b.at(side * x, y, z, 0, 0, -side * QUARTER, build)

  const inset = ([y, w, f, k, rf, rb = rf], dy, d, shade = 1) => [
    y + dy,
    w - d,
    f + d,
    k - d,
    Math.max(0.008, rf - d),
    Math.max(0.008, rb - d),
    shade,
  ]

  /** The opening of the box under the lid: edge, seal and the lined room. `row` as in wall(). */
  function mouth(b, row, floor, { edge = INK.black, ...o } = {}) {
    const ring = (dy, d, shade) => inset(row, dy, d, shade)
    b.region = REGION.trim
    wall(b, [ring(0, 0), ring(0.002, 0.006), ring(0.001, 0.02), ring(-0.004, 0.024)], edge, o)
    const seal = [ring(-0.004, 0.02), ring(0.006, 0.022), ring(0.007, 0.03), ring(-0.01, 0.034)]
    wall(b, seal, INK.deep, o)
    const deep = floor - row[0]
    wall(
      b,
      [
        ring(-0.008, 0.033, 0.8),
        ring(-0.03, 0.038, 0.9),
        ring(deep + 0.02, 0.055, 0.4),
        ring(deep, 0.075, 0.25),
      ],
      INK.lining,
      { ...o, caps: 2 },
    )
  }

  /** The underside of a lid: what one sees when it stands open. */
  function liner(b, row, deep, o = {}) {
    const ring = (dy, d) => inset(row, dy, d)
    b.region = REGION.inside
    const rows = [ring(deep, 0.075), ring(deep - 0.012, 0.055), ring(0.004, 0.04)]
    wall(b, [...rows, ring(-0.001, 0.03), ring(-0.001, 0.008), ring(0, 0)], INK.shell, o)
    const [y, w, f, k] = ring(deep, 0.075)
    b.block(0, y + 0.0005, (f + k) / 2, 2 * w - 0.01, 0.001, k - f - 0.01, INK.shell)
    if (b.detail)
      wall(
        b,
        [ring(0.002, 0.026), ring(-0.004, 0.023), ring(-0.004, 0.016), ring(0.002, 0.013)],
        INK.matt,
        o,
      )
  }

  /** The number plate that stands on the lid. Returns where its triangles begin. */
  function plate(b, y, z) {
    const start = b.indices.length
    b.region = REGION.inside
    b.box(0, y + 0.001, z, 0.13, 0.006, 0.039, 0.008, INK.black, 0.002)
    b.region = REGION.plate
    b.ink = (uv, p) => uv.push(p.x / 0.123 + 0.5, (y + 0.066 - p.y) / 0.067)
    b.loft(
      [
        [y + 0.003, 0.123, z - 0.013, z + 0.015, 0.004],
        [y + 0.057, 0.107, z - 0.015, z + 0.001, 0.004],
        [y + 0.065, 0.098, z - 0.015, z - 0.001, 0.004],
      ],
      INK.plate,
      3,
    )
    b.ink = null
    b.region = REGION.inside
    return start
  }

  /** The brake light on the back wall. */
  function brake(b, m, { lean = 0, z = m.rear.z } = {}) {
    const { y0, y1, w } = m.brake
    const h = Math.min(0.018, (y1 - y0) * 0.6)
    b.region = REGION.trim
    back(b, 0, (y0 + y1) / 2, z, lean, () => {
      b.box(0, 0.0005, 0, 2 * w, 0.008, h, h * 0.48, INK.deep, 0.002)
      b.box(0, 0.003, 0, 2 * w - 0.006, 0.007, h - 0.003, h * 0.4, INK.red, 0.002)
      b.box(0, 0.005, 0, 2 * w - 0.019, 0.005, h - 0.009, h * 0.22, INK.stop, 0.001)
    })
  }

  /** A round headlight. */
  function lamp(b, r, ring = INK.dark) {
    const n = [10, 18, 28, 36][b.detail]
    const rim = [
      [-0.004, r * 1.24],
      [r * 0.2, r * 1.22],
      [r * 0.28, r * 1.12],
      [r * 0.16, r * 1.02],
    ]
    b.lathe(rim, ring, n, 0)
    const bulb = [
      [r * 0.1, r * 1.04],
      [r * 0.24, r * 0.8],
      [r * 0.32, r * 0.4],
      [r * 0.34, r * 0.1],
    ]
    b.lathe(bulb, INK.lamp, n, 2)
  }
  /** A light like a pill. */
  function slot(b, w, h, colour = INK.lamp) {
    b.box(0, 0, 0, w + 0.012, 0.008, h + 0.012, (h + 0.012) * 0.49, INK.deep, 0.002)
    b.box(0, 0.003, 0, w, 0.007, h, h * 0.48, colour, 0.002)
  }
  /** Part of a face, drawn in the shader. Its u runs to the right of the rover, v up. */
  function face(b, w, h, r, style, dome = 0) {
    const inverse = b.matrix.clone().invert()
    b.region = REGION.face
    b.ink = (uv, p) => {
      const q = p.clone().applyMatrix4(inverse)
      uv.push((2 * q.x) / w, (2 * q.z) / h)
    }
    if (w === h && r >= w * 0.49) {
      const n = [14, 24, 36, 48][b.detail]
      const rows = [
        [0, w / 2],
        [dome * 0.5, w * 0.36],
        [dome * 0.87, w * 0.2],
        [dome, w * 0.05],
      ]
      b.lathe(dome ? rows : [rows[0], [0.0004, w * 0.1]], FACE(style), n, 2)
    } else b.box(0, 0.001, 0, w, 0.003, h, r, FACE(style), 0.0015, [3, 5, 8, 10][b.detail])
    b.ink = null
    b.region = REGION.trim
  }
  /** The socket of the pennant on the side of the box. */
  function foot(b, [x, y, z]) {
    const s = Math.sign(x)
    b.region = REGION.trim
    if (!s) return b.disk(0, y - 0.002, z, 0.0125, 0.012, INK.grey)
    b.at(x, y, z, 0, 0, -s * QUARTER, () => {
      b.box(0, -0.014, 0, 0.05, 0.016, 0.034, 0.012, INK.black, 0.003)
      b.disk(0, -0.004, 0, 0.0145, 0.014, INK.deep)
    })
    b.disk(x, y + 0.002, z, 0.0125, 0.03, INK.grey)
    b.disk(x, y + 0.018, z, 0.0105, 0.004, INK.iron)
  }
  /** A parcel with straps: its middle, width, length, bottom and top. */
  function parcel(b, { z, w, l, y0, y1 }) {
    b.region = 7
    const h = y1 - y0
    const y = (y0 + y1) / 2
    b.box(0, y, z, w, h, l, 0.008, INK.card, 0.005)
    b.box(0, y1 + 0.0004, z, 0.044, 0.002, l - 0.002, 0.001, INK.tape)
    if (b.detail) {
      b.box(w * 0.28, y1 + 0.001, z + 0.01, 0.075, 0.0007, 0.056, 0.002, INK.paper)
      for (let i = 0; i < 18; i++) {
        const bar = 0.0007 + ((i * 7) % 5) * 0.00033
        b.block(w * 0.28 - 0.026 + i * 0.003, y1 + 0.0017, z + 0.005, bar, 0.0002, 0.026, INK.print)
      }
    }
    for (const d of [-0.28 * l, 0.28 * l]) {
      b.box(0, y1 + 0.004, z + d, w + 0.024, 0.008, 0.026, 0.004, INK.strap, 0.002)
      for (const s of [-1, 1]) {
        b.box((s * (w + 0.018)) / 2, y, z + d, 0.008, h, 0.026, 0.003, INK.strap, 0.001)
        b.box(s * (w / 2 - 0.012), y1 + 0.004, z + d, 0.026, 0.015, 0.04, 0.006, INK.dark, 0.002)
      }
    }
  }
  /**
   * An arm from the body to a wheel with its damper, in the frame of a leg:
   * right side, y = 0 at m.leg.y, z = 0 at the axle.
   */
  function trail(b, m, { from, up, motor, colour = INK.dark, spring = INK.iron }) {
    const hub = m.wheel.y - m.leg.y
    const end = m.wheel.x - m.wheel.w
    const n = [8, 12, 18, 24][b.detail]
    b.region = REGION.leg
    b.at(end - 0.008, hub, 0, 0, 0, -QUARTER, () => {
      b.disk(0, 0, 0, motor, 0.034, INK.black, n)
      if (!b.detail) return
      b.disk(0, 0.006, 0, motor * 1.06, 0.006, INK.iron, n)
      b.disk(0, 0.018, 0, motor * 0.6, 0.02, INK.dark, n)
    })
    const root = [from, up, 0]
    const wide = b.detail ? [-0.034, 0.034] : [0]
    for (const z of wide)
      b.rod(
        [root[0], root[1], z],
        [end - 0.012, hub, z * 0.4],
        b.detail ? 0.0085 : 0.015,
        colour,
        [4, 6, 8, 10][b.detail],
      )
    if (!b.detail) return
    b.at(root[0], root[1], 0, QUARTER, 0, 0, () => b.disk(0, 0, 0, 0.0125, 0.09, INK.black, n))
    const [low, high] = [
      [end - 0.02, hub + motor * 0.9, 0],
      [from + 0.004, Math.max(up, 0) + 0.036, 0],
    ]
    const mid = low.map((v, i) => v + (high[i] - v) * 0.55)
    b.rod(low, high, 0.0055, INK.steel, 8)
    b.rod(mid, high, 0.0105, spring, 10)
  }
  /**
   * Moves up everything built since the vertex `from`: full(z) in metres at the
   * height y1 and above, nothing at y0 and below.
   */
  function swell(b, from, [y0, y1], full) {
    const { points: p, normals: n } = b
    const e = 1e-4
    const up = (y, z) => y + full(z) * clamp((y - y0) / (y1 - y0))
    for (let i = from * 3; i < p.length; i += 3) {
      const [y, z] = [p[i + 1], p[i + 2]]
      const yy = Math.max(0.2, (up(y + e, z) - up(y - e, z)) / (2 * e))
      const yz = (up(y, z + e) - up(y, z - e)) / (2 * e)
      const v = [n[i], n[i + 1] / yy, n[i + 2] - (yz / yy) * n[i + 1]]
      const l = Math.hypot(...v) || 1
      p[i + 1] = up(y, z)
      for (let k = 0; k < 3; k++) n[i + k] = v[k] / l
    }
  }
  /**
   * A thin patch on a side wall between four corners [z, y]: front low, back low,
   * back high, front high. `x(z, y)` is the outside of the wall.
   */
  function patch(b, side, corners, x, colour, out = 0.0015) {
    const n = [2, 4, 6, 8][b.detail]
    const [p, q, r, s] = corners
    const from = b.count
    const mix = (a, c, t) => a.map((v, i) => v + (c[i] - v) * t)
    for (let i = 0; i <= n; i++)
      for (let k = 0; k <= n; k++) {
        const [z, y] = mix(mix(p, q, k / n), mix(s, r, k / n), i / n)
        const e = 0.004
        const [dz, dy] = [
          (x(z + e, y) - x(z - e, y)) / (2 * e),
          (x(z, y + e) - x(z, y - e)) / (2 * e),
        ]
        const l = Math.hypot(1, dz, dy)
        b.vertex(side * (x(z, y) + out), y, z, side / l, -dy / l, -dz / l, colour)
      }
    for (let i = 0; i < n; i++)
      for (let k = 0; k < n; k++) {
        const a = from + i * (n + 1) + k
        const c = a + n + 1
        if (side > 0) b.quad(a, c, c + 1, a + 1)
        else b.quad(a, a + 1, c + 1, c)
      }
  }
  /** The outside of a wall between the rings of wall() over z and y, for patch(). */
  const skinOf = (rows, bow) => {
    const sides = rows.map(r => sideOf(r, bow))
    return (z, y) => {
      let i = 0
      while (i < rows.length - 2 && rows[i + 1][0] < y) i++
      const t = clamp((y - rows[i][0]) / (rows[i + 1][0] - rows[i][0]))
      return sides[i](z) * (1 - t) + sides[i + 1](z) * t
    }
  }
  /** A plain black wheel cover with a round hub. */
  function cap(b, m) {
    const [k, w] = [m.wheel.r / 0.103, m.wheel.w / 0.037]
    const n = [14, 28, 40, 56][b.detail]
    const ring = (rows, ink, caps) =>
      b.lathe(
        rows.map(([y, r]) => [y * w, r * k]),
        ink,
        n,
        caps,
      )
    ring(
      [
        [0.034, 0.0735],
        [0.0385, 0.0722],
        [0.0395, 0.069],
        [0.0385, 0.049],
      ],
      INK.matt,
      0,
    )
    ring(
      [
        [0.0385, 0.0495],
        [0.0435, 0.0475],
        [0.0455, 0.0435],
        [0.0462, 0.012],
      ],
      INK.grey,
      2,
    )
  }
  /** Rings in from a ring, for the crown of a lid: [[up, in, shade?], ...]. */
  const crown = (row, steps) =>
    steps.map(([dy, d, shade]) => {
      const [, , , , rf, rb = rf] = row
      const out = inset(row, dy, d, shade)
      out[4] = Math.max(0.012, rf - d * 0.6)
      out[5] = Math.max(0.012, rb - d * 0.6)
      return out
    })

  return {
    Build,
    ink,
    lens,
    bolt,
    INK,
    wall,
    sideOf,
    arch,
    curve,
    pipe,
    front,
    back,
    flank,
    inset,
    mouth,
    liner,
    plate,
    brake,
    lamp,
    slot,
    face,
    foot,
    parcel,
    crown,
    cap,
    swell,
    patch,
    skinOf,
    trail,
  }
}
