// The shapes of the pennant as triangles. Numbers in, numbers out: no browser code.
//
// A pennant lies flat in its own frame: `out` metres away from the mast (the mast is
// at 0), `up` metres above the top of the mast. The shader bends it. Every point
// carries what the light has to know:
//   uv      out, up
//   color   r: how far from the lamp, 0..1   g: how far inside the rim, 0..1   b: STUFF / 8
//   finish  roughness, softness, 1 = a body and not a sheet, region 30
export const REGION = 30
export const STUFF = { main: 0, checks: 1, pale: 2, black: 3, beak: 4, strip: 5 }
const RIM = 0.02 // a rim glows this deep

// ---- outlines ----
/** Round the corners of a polygon: [x, y, radius]. */
export function rounded(corners, fine = 6) {
  const out = []
  const n = corners.length
  for (let i = 0; i < n; i++) {
    const [x, y, r = 0] = corners[i]
    if (!r) {
      out.push([x, y])
      continue
    }
    const toward = ([a, b]) => {
      const long = Math.hypot(a - x, b - y)
      const k = Math.min(r, long / 2) / long
      return [x + (a - x) * k, y + (b - y) * k]
    }
    const a = toward(corners[(i + n - 1) % n])
    const b = toward(corners[(i + 1) % n])
    for (let k = 0; k <= fine; k++) {
      const t = k / fine
      const u = 1 - t
      out.push([
        u * u * a[0] + 2 * u * t * x + t * t * b[0],
        u * u * a[1] + 2 * u * t * y + t * t * b[1],
      ])
    }
  }
  return out
}
const ring = (n, fn) => Array.from({ length: n }, (_, i) => fn((i / n) * Math.PI * 2))
const LEAF = rounded([
  [0.004, 0.03, 0.02],
  [0.088, 0.075, 0.026],
  [0.088, 0.19, 0.022],
  [-0.004, 0.146, 0.026],
])
const DART = rounded([
  [0, 0.016, 0.016],
  [0.05, 0.022, 0.03],
  [0.182, 0.092, 0.022],
  [0.182, 0.118, 0.022],
  [0.05, 0.172, 0.03],
  [0, 0.172, 0.016],
])
const DISC = ring(48, a => [0.074 - 0.072 * Math.cos(a), 0.1 + 0.072 * Math.sin(a)])
const HEART = ring(64, a => {
  const s = Math.sin(a)
  const y = 13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)
  return [0.076 - 0.0051 * 16 * s * s * s, 0.104 + 0.0051 * y]
})
const BOLT = [
  [0.012, 0.012],
  [0.112, 0.128],
  [0.066, 0.132],
  [0.104, 0.236],
  [0.012, 0.106],
  [0.058, 0.1],
]
const KITE = rounded([
  [0, 0.105, 0.01],
  [0.05, 0.034, 0.008],
  [0.15, 0.105, 0.008],
  [0.05, 0.176, 0.008],
])

/** Distance from a point to an outline. */
function inside(list, x, y) {
  let least = Infinity
  for (let i = 0; i < list.length; i++) {
    const [ax, ay] = list[i]
    const [bx, by] = list[(i + 1) % list.length]
    const [dx, dy] = [bx - ax, by - ay]
    const t = Math.max(
      0,
      Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1e-12)),
    )
    least = Math.min(least, Math.hypot(x - ax - dx * t, y - ay - dy * t))
  }
  return least
}
/** Lowest and highest point of an outline on the line where coordinate `axis` is `v`. */
function span(list, axis, v) {
  let [low, high] = [Infinity, -Infinity]
  for (let i = 0; i < list.length; i++) {
    const a = list[i]
    const b = list[(i + 1) % list.length]
    if ((a[axis] - v) * (b[axis] - v) > 0) continue
    const d = b[axis] - a[axis]
    const at = Math.abs(d) < 1e-9 ? [a, b] : [a.map((q, k) => q + ((b[k] - q) * (v - a[axis])) / d)]
    for (const p of at) {
      low = Math.min(low, p[1 - axis])
      high = Math.max(high, p[1 - axis])
    }
  }
  return [low, high]
}

// ---- meshes ----
/** Steps from 0 to 1 that stand closer at both ends, where the rim is. */
const steps = (n, rim = 0.07) =>
  n < 4
    ? Array.from({ length: n + 1 }, (_, i) => i / n)
    : [
        0,
        rim,
        ...Array.from({ length: n - 3 }, (_, i) => rim + ((i + 1) / (n - 2)) * (1 - 2 * rim)),
        1 - rim,
        1,
      ]

class Mesh {
  constructor() {
    Object.assign(this, { position: [], normal: [], color: [], finish: [], uv: [], index: [] })
  }
  get count() {
    return this.position.length / 3
  }
  point(p, n, c, f) {
    this.position.push(-p[0], p[1], p[2])
    this.normal.push(-n[0], n[1], n[2])
    this.color.push(...c)
    this.finish.push(...f)
    this.uv.push(p[0], p[1])
    return this.count - 1
  }
  tri(a, b, c) {
    this.index.push(a, b, c)
  }
  quad(a, b, c, d) {
    this.tri(a, b, c)
    this.tri(a, c, d)
  }
  /** A sheet: at(s, t) -> [out, up] over a square. */
  sheet({ at, outline, s, t, thick, rough, soft, stuff = 0, far }) {
    const f = [rough, soft, 0, REGION]
    const h = thick / 2
    const colour = (x, y, i, j) => {
      const edge = i === 0 || j === 0 || i === s.length - 1 || j === t.length - 1
      const deep = edge ? 0 : outline ? inside(outline, x, y) : RIM
      return [far(x, y), Math.min(1, deep / RIM), stuff / 8]
    }
    const [w, k] = [s.length, t.length]
    const spots = t.map((v, j) => s.map((u, i) => [...at(u, v), i, j]))
    for (const side of [1, -1]) {
      const from = this.count
      for (const row of spots)
        for (const [x, y, i, j] of row)
          this.point([x, y, side * h], [0, 0, side], colour(x, y, i, j), f)
      for (let j = 1; j < k; j++)
        for (let i = 1; i < w; i++) {
          const a = from + (j - 1) * w + i - 1
          // The mesh is mirrored: out goes to the left.
          if (side > 0) this.quad(a, a + w, a + w + 1, a + 1)
          else this.quad(a, a + 1, a + w + 1, a + w)
        }
    }
    // The rim all around.
    const loop = [
      ...spots[0],
      ...spots.slice(1).map(r => r[w - 1]),
      ...spots[k - 1].slice(0, -1).reverse(),
      ...spots
        .slice(1, -1)
        .map(r => r[0])
        .reverse(),
    ]
    const n = loop.length
    const from = this.count
    for (let i = 0; i < n; i++) {
      const [x, y, a, b] = loop[i]
      const p = loop[(i + n - 1) % n]
      const q = loop[(i + 1) % n]
      const long = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1
      const normal = [(q[1] - p[1]) / long, (p[0] - q[0]) / long, 0]
      const c = colour(x, y, a, b)
      this.point([x, y, h], normal, c, f)
      this.point([x, y, -h], normal, c, f)
    }
    for (let i = 0; i < n; i++) {
      const a = from + i * 2
      const b = from + ((i + 1) % n) * 2
      this.quad(a, b, b + 1, a + 1)
    }
  }
  /** A sheet with this outline, cut into columns (axis 0) or rows (axis 1). */
  plate(outline, { axis = 0, columns, rows, cuts, ...more }) {
    const low = Math.min(...outline.map(p => p[axis])) + 1e-5
    const high = Math.max(...outline.map(p => p[axis])) - 1e-5
    const along = (cuts ?? steps(columns)).map(u => low + (high - low) * u)
    const spans = new Map(along.map(v => [v, span(outline, axis, v)]))
    this.sheet({
      ...more,
      outline,
      s: axis ? steps(rows) : along,
      t: axis ? along : steps(rows),
      at(s, t) {
        const [v, u] = axis ? [t, s] : [s, t]
        const [a, b] = spans.get(v)
        const other = a + (b - a) * u
        return axis ? [other, v] : [v, other]
      },
    })
  }
  /** An egg: middle, half axes, how it leans forward. */
  egg([x, y, z], [a, b, c], { fine, rough, stuff = 0, far, lean = 0, pinch = 0 }) {
    const f = [rough, 0, 1, REGION]
    const [cl, sl] = [Math.cos(lean), Math.sin(lean)]
    const [m, n] = [fine, Math.max(4, Math.round(fine * 0.6))]
    const from = this.count
    for (let j = 0; j <= n; j++)
      for (let i = 0; i <= m; i++) {
        const v = (j / n) * Math.PI
        const u = (i / m) * Math.PI * 2
        const d = [Math.sin(v) * Math.cos(u), Math.cos(v), Math.sin(v) * Math.sin(u)]
        const thin = 1 - pinch * Math.max(0, d[2])
        const p = [d[0] * a * thin, d[1] * b * thin, d[2] * c]
        const q = [d[0] / a, d[1] / b, d[2] / c]
        const long = Math.hypot(...q)
        const turn = ([e, g, h]) => [e, g * cl - h * sl, g * sl + h * cl]
        const at = turn(p)
        const spot = [x + at[0], y + at[1], z + at[2]]
        this.point(spot, turn(q.map(w => w / long)), [far(spot[0], spot[1]), 1, stuff / 8], f)
      }
    for (let j = 0; j < n; j++)
      for (let i = 0; i < m; i++) {
        const k = from + j * (m + 1) + i
        this.quad(k, k + m + 1, k + m + 2, k + 1)
      }
  }
  /** The mast goes on behind a flag of cloth: a thin rod with a round end. */
  rod(top, sides, r = 0.0034) {
    const f = [0.4, 0, 0, 6]
    const c = [0.011, 0.011, 0.012]
    const from = this.count
    const rings = [
      [0, r],
      [top, r],
      [top + 0.001, r * 1.9],
      [top + 0.007, r * 1.9],
      [top + 0.009, 0.0002],
    ]
    for (const [y, w] of rings)
      for (let i = 0; i < sides; i++) {
        const a = (i / sides) * Math.PI * 2
        this.point([Math.cos(a) * w, y, Math.sin(a) * w], [Math.cos(a), 0, Math.sin(a)], c, f)
        this.uv[this.uv.length - 2] = -1
      }
    for (let j = 1; j < rings.length; j++)
      for (let i = 0; i < sides; i++) {
        const a = from + (j - 1) * sides + i
        const b = from + (j - 1) * sides + ((i + 1) % sides)
        this.quad(a, b, b + sides, a + sides)
      }
  }
  /** The strip of the lamp along the mast. */
  strip(y0, y1, soft, wide = 0.012) {
    this.sheet({
      at: (s, t) => [-0.004 + wide * s, y0 + (y1 - y0) * t],
      s: [0, 0.25, 0.75, 1],
      t: [0, 0.03, 0.5, 0.97, 1],
      thick: 0.0074,
      rough: 0.24,
      soft,
      stuff: STUFF.strip,
      far: () => 0,
    })
  }
}

//          columns, rows, sides of a rod, fineness of a body
const FINE = [
  [3, 1, 3, 8],
  [8, 4, 5, 14],
  [18, 8, 10, 28],
]
const away = long => x => Math.max(0, Math.min(1, x / long))
/** The neck of a stiff flag: it is one piece with it and sits on the mast. */
const neck = (b, top, fine) =>
  b.sheet({
    at: (s, t) => [(s - 0.5) * (0.0125 + 0.008 * t * t), 0.004 + (top - 0.004) * t],
    s: steps(2),
    t: steps(fine ? 4 : 1),
    thick: 0.009,
    rough: 0.3,
    soft: 0,
    far: (_, y) => 0.75 - (0.6 * y) / top,
  })

// long, low, high: the box of the lamp, for the glow in the air around it.
const MAKE = {
  leaf(b, [n, m]) {
    neck(b, 0.05, m > 1)
    b.plate(LEAF, {
      columns: n,
      rows: m,
      thick: 0.006,
      rough: 0.22,
      soft: 0.16,
      far: x => 0.08 + Math.max(0, x) * 4.6,
    })
    return [0.088, 0.04, 0.18]
  },
  dart(b, [n, m]) {
    neck(b, 0.03, m > 1)
    b.strip(0.03, 0.164, 0)
    b.plate(DART, { columns: n, rows: m, thick: 0.0046, rough: 0.2, soft: 0.22, far: away(0.19) })
    return [0.17, 0.03, 0.17]
  },
  square(b, [n, m, k]) {
    b.rod(0.186, k)
    b.strip(0.05, 0.178, 0)
    cloth(b, n, m, 0.19, () => [0.05, 0.178])
    return [0.19, 0.05, 0.178]
  },
  swallow(b, [n, m, k]) {
    b.rod(0.186, k)
    b.strip(0.05, 0.178, 0)
    const y = t => 0.05 + 0.128 * t + 0
    const at = (s, t) => [s * (0.236 - 0.088 * (1 - Math.abs(2 * t - 1))), y(t)]
    const outline = [
      [0, 0.05],
      [0.236, 0.05],
      [0.148, 0.114],
      [0.236, 0.178],
      [0, 0.178],
    ]
    b.sheet({
      at,
      outline,
      s: steps(n),
      t: steps(Math.max(2, m)),
      thick: 0.0022,
      rough: 0.62,
      soft: 0.85,
      far: away(0.236),
    })
    return [0.22, 0.05, 0.178]
  },
  streamer(b, [n, m, k]) {
    b.rod(0.182, k)
    b.strip(0.092, 0.174, 0)
    cloth(b, Math.round(n * 1.6), m, 0.46, s => [0.092 + 0.03 * s, 0.174 - 0.034 * s], 1)
    return [0.44, 0.1, 0.166]
  },
  checks(b, [n, m, k]) {
    b.rod(0.19, k)
    b.strip(0.046, 0.182, 0)
    cloth(b, n, m, 0.204, () => [0.046, 0.182], 0.85, STUFF.checks)
    return [0.204, 0.046, 0.182]
  },
  disc(b, [n, m]) {
    neck(b, 0.05, m > 1)
    b.plate(
      DISC.map(([x, y]) => [x - 0.072, y]),
      {
        columns: n + 2,
        rows: m,
        thick: 0.007,
        rough: 0.2,
        soft: 0,
        far: (x, y) => Math.hypot(x - 0.002, y - 0.1) / 0.1,
      },
    )
    return [0.07, 0.03, 0.17, -0.07]
  },
  heart(b, [n, m]) {
    neck(b, 0.05, m > 1)
    b.plate(
      HEART.map(([x, y]) => [x - 0.076, y]),
      {
        columns: Math.max(6, n + 2),
        rows: m,
        thick: 0.009,
        rough: 0.2,
        soft: 0,
        far: (x, y) => Math.hypot(x, y - 0.11) / 0.13,
      },
    )
    return [0.07, 0.03, 0.16, -0.07]
  },
  bolt(b, [n, m]) {
    neck(b, 0.03, m > 1)
    const cut = v => (v - 0.012) / 0.224
    const own = [0, cut(0.1), cut(0.106), cut(0.128), cut(0.132), 1]
    const more = n > 4 ? [0.03, 0.2, 0.3, 0.7, 0.85, 0.97] : []
    b.plate(
      BOLT.map(([x, y]) => [x - 0.03, y]),
      {
        axis: 1,
        rows: Math.max(1, m),
        cuts: [...own, ...more].sort((p, q) => p - q),
        thick: 0.007,
        rough: 0.2,
        soft: 0.1,
        far: (_, y) => Math.abs(y - 0.11) / 0.14,
      },
    )
    return [0.07, 0.03, 0.22, -0.02]
  },
  kite(b, [n, m, k]) {
    b.rod(0.108, k)
    b.plate(KITE, { columns: n, rows: m, thick: 0.003, rough: 0.34, soft: 0.3, far: away(0.15) })
    if (m > 1) {
      // The two sticks of a kite.
      const stick = {
        s: steps(m > 4 ? 6 : 2),
        t: [0, 1],
        thick: 0.0052,
        rough: 0.4,
        stuff: STUFF.pale,
        far: () => 0.3,
      }
      b.sheet({ ...stick, soft: 0.3, at: (s, t) => [0.004 + 0.142 * s, 0.1036 + 0.0028 * t] })
      b.sheet({
        ...stick,
        s: stick.t,
        t: stick.s,
        soft: 0.3,
        at: (s, t) => [0.0486 + 0.0028 * s, 0.038 + 0.134 * t],
      })
    }
    // The tail hangs from the far end, and three bows on it.
    const line = u => 0.105 - 0.05 * u * u
    b.sheet({
      at: (s, t) => [0.148 + 0.19 * s, line(s) + (t - 0.5) * 0.004],
      s: steps(Math.max(3, n)),
      t: [0, 1],
      thick: 0.0016,
      rough: 0.6,
      soft: 1,
      stuff: STUFF.pale,
      far: () => 0.8,
    })
    for (const u of [0.3, 0.62, 0.95])
      b.sheet({
        at: (s, t) => [
          0.148 + 0.19 * u + (s - 0.5) * 0.034,
          line(u) + (t - 0.5) * (0.006 + 0.028 * Math.abs(2 * s - 1)),
        ],
        s: [0, 0.5, 1],
        t: [0, 1],
        thick: 0.0024,
        rough: 0.6,
        soft: 1,
        far: () => 0.35,
      })
    return [0.15, 0.05, 0.16]
  },
  ball(b, [, , , fine]) {
    neck(b, 0.028, fine > 8)
    b.egg([0, 0.076, 0], [0.052, 0.052, 0.052], { fine, rough: 0.16, far: () => 0.1 })
    return [0.03, 0.05, 0.105, -0.03]
  },
  // It looks where the rover goes: ahead is -z.
  duck(b, [, , , fine]) {
    neck(b, 0.026, fine > 8)
    const more = { fine, rough: 0.2, far: (_, y) => Math.abs(y - 0.09) * 5 }
    const small = { ...more, fine: Math.max(6, fine >> 1) }
    b.egg([0, 0.058, 0.006], [0.043, 0.036, 0.06], { ...more, lean: -0.1 })
    b.egg([0, 0.084, 0.058], [0.02, 0.013, 0.028], { ...small, lean: -0.75 })
    b.egg([0, 0.118, -0.026], [0.033, 0.033, 0.033], more)
    if (fine > 8)
      for (const m of [-1, 1]) {
        b.egg([m * 0.04, 0.064, 0.012], [0.01, 0.02, 0.036], { ...small, lean: -0.3 })
        b.egg([m * 0.0185, 0.127, -0.0515], [0.0052, 0.0062, 0.0046], {
          ...small,
          fine: 8,
          rough: 0.08,
          stuff: STUFF.black,
        })
      }
    b.egg([0, 0.112, -0.062], [0.018, 0.0055, 0.018], { ...small, stuff: STUFF.beak, lean: 0.1 })
    b.egg([0, 0.1055, -0.058], [0.014, 0.004, 0.013], { ...small, stuff: STUFF.beak, lean: -0.14 })
    return [0.03, 0.04, 0.13, -0.03]
  },
}
function cloth(b, n, m, long, ends, soft = 0.85, stuff = 0) {
  const at = (s, t) => {
    const [low, high] = ends(s)
    return [long * s, low + (high - low) * t]
  }
  const [a, c] = ends(0)
  const [d, e] = ends(1)
  const outline = [
    [0, a],
    [long, d],
    [long, e],
    [0, c],
  ]
  b.sheet({
    at,
    outline,
    s: steps(n, 0.05),
    t: steps(m),
    thick: 0.0022,
    rough: 0.62,
    soft,
    stuff,
    far: away(long),
  })
}

const kept = new Map()
/**
 * The mesh of a shape. detail: 0 far away, 1 the others in a race, 2 your own and the garage.
 * { position, normal, color, finish, uv, index, box: [from, to, low, high] } as typed arrays.
 */
export function shape(id, detail = 2) {
  const name = MAKE[id] ? id : 'leaf'
  const key = name + detail
  if (!kept.has(key)) {
    const b = new Mesh()
    const [long, low, high, from = 0] = MAKE[name](b, FINE[detail])
    const out = { box: [from, long, low, high] }
    for (const k of ['position', 'normal', 'color', 'finish', 'uv']) out[k] = new Float32Array(b[k])
    out.index = new Uint16Array(b.index)
    kept.set(key, out)
  }
  return kept.get(key)
}

/** The same outlines as a drawing for a button, 0..100 wide and high. */
const lines = (list, close = true) =>
  'M' +
  list.map(([x, y]) => `${(x * 100).toFixed(1)} ${(y * 100).toFixed(1)}`).join('L') +
  (close ? 'Z' : '')
export const outlines = { LEAF, DART, DISC, HEART, BOLT, KITE, lines }
