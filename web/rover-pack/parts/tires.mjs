// Twelve tires. One wheel is one geometry that the game draws at every axle. It
// turns around y and its outer side looks along +y. Sizes are those of the
// courier, 0.105 m to the top of the tread; other kinds and bigger wheels scale
// them. Each tire has a section of its own, and its blocks follow that section
// over the shoulder. The rims are in rims.mjs.
import { BRASS, CHROME, IRON, ORANGE, RED, STEEL, WHITE, YELLOW } from './metal.mjs'
import { Forge, stuff } from './forge.mjs'
import { hub, inside, rim, ROUND } from './rims.mjs'

const TAU = Math.PI * 2
const TOP = 0.105
const RUBBER = stuff('#232326', 0.57)
const TREAD = stuff('#373632', 0.54)
const GROOVE = stuff('#121214', 0.8)
const BROWN = stuff('#6b4c33', 0.7)
const TAN = stuff('#b28f62', 0.62)
const BLUE = stuff('#2b7fd6', 0.42)
const DUST = stuff('#4d483f', 0.6)
const DEEP = stuff('#173a63', 0.4)
const SOFT = stuff('#26262a', 0.27)
const FAT = stuff('#3a3a3e', 0.66)
const BEAD = 0.0035

/**
 * The section of a tire from the middle of the tread out to the bead.
 * `i`, `o`: the two sides, `r`: where the shoulder ends, `sw`, `sh`: how wide
 * and how high the shoulder is, `crown`: how much higher the middle is, `b`: the
 * bead, `fat`: how far the wall bulges.
 */
function section({ i, o, r, b, sw = 0.01, sh = 0.012, crown = 0, fat = 0 }, steps) {
  const half = side => {
    const w = side > 0 ? o : i
    const rows = []
    const flat = w - sw
    if (crown && steps > 1)
      for (let k = 1; k < 3; k++) {
        const u = k / 3
        rows.push([flat * u, r + crown * (1 - u * u)])
      }
    for (let k = 0; k <= steps; k++) {
      const q = (k / steps) * (Math.PI / 2)
      rows.push([flat + sw * Math.sin(q), r - sh * (1 - Math.cos(q))])
    }
    rows.push([w + fat, b + (r - sh - b) * 0.5], [w - 0.0006, b + 0.0045], [w - BEAD, b])
    return rows.map(([y, q]) => [y * side, q])
  }
  return { out: half(1), in: half(-1), top: r + crown }
}
/**
 * A place on the section: `u` metres from the middle along the rubber, towards
 * the outside if positive. Returns the place and the direction away from it.
 */
function skin(s) {
  const lines = [s.in, s.out].map(rows => {
    const list = [[0, s.top], ...rows]
    let sum = 0
    return list.map(([y, r], k) => {
      if (k) sum += Math.hypot(y - list[k - 1][0], r - list[k - 1][1])
      return [sum, y, r]
    })
  })
  const place = u => {
    const line = lines[u < 0 ? 0 : 1]
    const v = Math.abs(u)
    let k = 1
    while (k < line.length - 1 && line[k][0] < v) k++
    const [a, b] = [line[k - 1], line[k]]
    const t = Math.min(1, (v - a[0]) / (b[0] - a[0]))
    return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
  }
  const e = 0.002
  const ends = lines.map(line => line.at(-1)[0] - e)
  const on = (far, h) => {
    const u = Math.max(-ends[0], Math.min(ends[1], far))
    const [y, r] = place(u)
    const [p, q] = [place(u - e), place(u + e)]
    const l = Math.hypot(q[0] - p[0], q[1] - p[1])
    return [y - (h * (q[1] - p[1])) / l, r + (h * (q[0] - p[0])) / l]
  }
  /** How long the rubber is up to a height on a side: where the shoulder is. */
  on.until = (r, side = 1) => {
    const line = lines[side < 0 ? 0 : 1]
    const k = line.findIndex(p => p[2] < r)
    const [a, b] = [line[k - 1], line[k]]
    return a[0] + ((b[0] - a[0]) * (a[2] - r)) / (a[2] - b[2])
  }
  return on
}
/** Draws the rubber itself. `look(y, r)` gives another stuff for a row. */
function casing(f, shape, { tread = RUBBER, side = RUBBER, look = null } = {}) {
  const steps = [1, 2, 3, 5][f.detail]
  const s = section(shape, steps)
  const { b, r, sh = 0.012 } = shape
  const pick = ([y, q]) => [y, q, look?.(y, q) ?? (q > r - sh * 0.45 ? tread : side)]
  const cut = f.detail ? rows => rows : rows => rows.filter((_, k) => k !== rows.length - 2)
  f.lathe(
    [
      ...cut(s.in).map(pick).reverse(),
      ...cut(s.out).map(pick),
      // Behind the bead, where a rim that is not as wide begins.
      ...(shape.o > 0.04 ? [[0.034, b - 0.001, GROOVE]] : []),
    ],
    RUBBER,
    ROUND[f.detail],
    { open: true },
  )
  return skin(section(shape, 8))
}
/** A band between two lines of points, smooth along its way: moulded rubber. */
function strip(f, rows, i, j, s, shade = 1) {
  const less = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
  const first = f.count
  rows.forEach((row, k) => {
    const [a, b] = [row[i], row[j]]
    const [p, q] = [rows[Math.max(0, k - 1)], rows[Math.min(rows.length - 1, k + 1)]]
    const u = less(b, a)
    const v = less(q[i], p[i])
    const w = less(q[j], p[j])
    const m = [v[0] + w[0], v[1] + w[1], v[2] + w[2]]
    const n = [u[1] * m[2] - u[2] * m[1], u[2] * m[0] - u[0] * m[2], u[0] * m[1] - u[1] * m[0]]
    const l = Math.hypot(...n) || 1
    for (const c of [a, b]) f.vertex(...c, n[0] / l, n[1] / l, n[2] / l, s, shade)
    if (k) f.quad(first + 2 * k - 2, first + 2 * k - 1, first + 2 * k + 1, first + 2 * k)
  })
}
/**
 * A block of rubber that follows the section. path: [u, along, long, height],
 * with `along` and `long` in metres around the wheel. It starts a little inside
 * of the rubber, so that nobody looks under it.
 */
function block(
  f,
  on,
  a,
  path,
  s = TREAD,
  { slim = 0.86, side = RUBBER, foot = 0.0024, most = 0.0425 } = {},
) {
  const rows = path.map(([u, along, d, h]) => {
    const spot = (v, [y, r]) => {
      const q = a + v / TOP
      return [r * Math.sin(q), Math.max(y, -most), r * Math.cos(q)]
    }
    const [low, top] = [on(u, -foot), on(u, h)]
    const k = (d * slim) / 2
    return [
      spot(along - d / 2, low),
      spot(along - k, top),
      spot(along + k, top),
      spot(along + d / 2, low),
    ]
  })
  if (path.at(-1)[0] < path[0][0]) rows.reverse()
  strip(f, rows, 1, 2, s)
  strip(f, rows, 0, 1, side, 0.8)
  strip(f, rows, 2, 3, side, 0.8)
  const [p, q] = [rows[0], rows.at(-1)]
  f.face([p[3], p[2], p[1], p[0]], side, 0.85)
  f.face([q[0], q[1], q[2], q[3]], side, 0.95)
}
/** A thin dark cut on top of a block. */
function cut(f, on, a, [u0, x0], [u1, x1], h, t = 0.0011, s = GROOVE) {
  const spot = (u, v) => {
    const [y, r] = on(u, h)
    const q = a + v / TOP
    return [r * Math.sin(q), y, r * Math.cos(q)]
  }
  const list = [
    spot(u0, x0 - t / 2),
    spot(u0, x0 + t / 2),
    spot(u1, x1 + t / 2),
    spot(u1, x1 - t / 2),
  ]
  f.face(u1 > u0 ? list : list.reverse(), s)
}
/** Something of steel on the rubber: +y looks away from it. */
function pin(f, on, a, u, h, make) {
  const [[y, r], [y1, r1]] = [on(u, h), on(u, h + 0.001)]
  f.at(0, 0, 0, 0, a, 0, () => f.at(0, y, r, Math.PI / 2 - Math.atan2(y1 - y, r1 - r), 0, 0, make))
}
/** Ribs down the outer wall: big wheels bite with their sides too. */
function biters(f, on, n, from, long, h, wide = 0.012, turn = 0) {
  if (!f.detail) return
  around(n, a =>
    block(
      f,
      on,
      a + turn,
      [
        [from, 0, wide, h],
        [from + long, 0, wide * 0.72, h * 0.55],
      ],
      TREAD,
      { slim: 0.7 },
    ),
  )
}
const ring = (f, y, r, w, s) =>
  f.lathe(
    [
      [y, r + w / 2],
      [y + 0.0006, r + w * 0.3],
      [y + 0.0006, r - w * 0.3],
      [y, r - w / 2],
    ],
    s,
    ROUND[f.detail],
    { open: true },
  )
/** A ring with gaps, as painted on a wall. */
function arcs(f, y, r, w, s, count, long) {
  // Match the tyre's curve even on a distant slick. Three long chords
  // used to turn the yellow sidewall stripe into a hexagon.
  const n = Math.max([3, 8, 10, 14][f.detail], Math.ceil((long * f.seg(ROUND[f.detail])) / TAU))
  const at = (a, q) => [q * Math.sin(a), y, q * Math.cos(a)]
  for (let q = 0; q < count; q++)
    for (let k = 0; k < n; k++) {
      const [a, b] = [k, k + 1].map(v => ((q + 0.5) * TAU) / count + long * (v / n - 0.5))
      f.face([at(a, r + w / 2), at(b, r + w / 2), at(b, r - w / 2), at(a, r - w / 2)], s)
    }
}
/** Flat strokes on the side: letters made of lines [x0, y0, x1, y1]. */
const LETTERS = {
  T: [
    [0, 5, 3, 5],
    [1.5, 5, 1.5, 0],
  ],
  R: [
    [0, 0, 0, 5],
    [0, 5, 3, 5],
    [3, 5, 3, 2.6],
    [3, 2.6, 0, 2.6],
    [1.4, 2.6, 3, 0],
  ],
  A: [
    [0, 0, 1.5, 5],
    [1.5, 5, 3, 0],
    [0.6, 1.8, 2.4, 1.8],
  ],
  I: [[1.5, 0, 1.5, 5]],
  L: [
    [0, 5, 0, 0],
    [0, 0, 3, 0],
  ],
  S: [
    [3, 5, 0, 5],
    [0, 5, 0, 2.6],
    [0, 2.6, 3, 2.6],
    [3, 2.6, 3, 0],
    [3, 0, 0, 0],
  ],
  C: [
    [3, 5, 0, 5],
    [0, 5, 0, 0],
    [0, 0, 3, 0],
  ],
  K: [
    [0, 0, 0, 5],
    [3, 5, 0, 2.3],
    [0.8, 3, 3, 0],
  ],
}
function stroke(f, y, [x0, y0, x1, y1], t, s) {
  const [dx, dy] = [x1 - x0, y1 - y0]
  const l = Math.hypot(dx, dy)
  const [nx, ny] = [(-dy / l) * t, (dx / l) * t]
  const [ex, ey] = [(dx / l) * t, (dy / l) * t]
  // Seen from +y with x to the right, z is down.
  f.face(
    [
      [x0 - ex - nx, y, -(y0 - ey - ny)],
      [x1 + ex - nx, y, -(y1 + ey - ny)],
      [x1 + ex + nx, y, -(y1 + ey + ny)],
      [x0 - ex + nx, y, -(y0 - ey + ny)],
    ],
    s,
  )
}
function word(f, y, r, text, size, s) {
  const step = (size * 4.3) / 5 / r
  text.split('').forEach((c, k) => {
    const a = -(k - (text.length - 1) / 2) * step
    f.at(r * Math.sin(a + Math.PI), y, r * Math.cos(a + Math.PI), 0, a, 0, () => {
      for (const l of LETTERS[c]) {
        const u = size / 5
        stroke(
          f,
          0,
          [(l[0] - 1.5) * u, (l[1] - 2.5) * u, (l[2] - 1.5) * u, (l[3] - 2.5) * u],
          size * 0.075,
          s,
        )
      }
    })
  })
}

// How many blocks go around: `c` is how much bigger they are on a big wheel.
const some = (f, n, c = 1) => Math.round((n / c) * (f.detail > 1 ? 1 : f.detail ? 0.75 : 0.5))
const around = (n, make) => {
  for (let k = 0; k < n; k++) make((k * TAU) / n, k)
}
const flip = (s, path) => path.map(([u, ...rest]) => [u * s, ...rest])

/**
 * Each draws the rubber on a rim of radius `b` and returns its section. `c` is
 * the size of the blocks, `big` tells that the wheel is a wide one, `lip` is where
 * the wall comes out from under the rim, `own` is false under the rim of another kind.
 */
const MODELS = {
  // Narrow and plain: three straight grooves and short notches in the shoulders.
  road(f, { b, big }) {
    const [g, t] = [0.099, TOP]
    const shape = { i: 0.0345, o: 0.0355, b, r: g, sw: 0.007, sh: 0.012, fat: 0.0012 }
    if (!f.detail) return (casing(f, { ...shape, r: t - 0.0008, sw: 0.006 }), shape)
    const on = casing(f, shape, { tread: GROOVE })
    const e = 0.0325
    const lands = [
      [-e, -0.0195],
      [-0.0165, -0.0015],
      [0.0015, 0.0165],
      [0.0195, e],
    ]
    for (const [k, [p, q]] of lands.entries()) {
      // The outer ones go round the shoulder and end in the wall.
      const inner = [
        [p, g - 0.001],
        [p, t - 0.0008],
        [p + 0.002, t],
      ]
      const outer = [
        [q - 0.002, t],
        [q, t - 0.0008],
        [q, g - 0.001],
      ]
      const shoulder = [
        [e - 0.004, t],
        [e + 0.0002, t - 0.0018],
        [e + 0.0026, t - 0.0065],
        [e + 0.0038, 0.0905],
        [e + 0.0024, 0.0855],
      ]
      const over = shoulder.map(([y, r]) => [-y, r]).reverse()
      f.lathe([...(k === 0 ? over : inner), ...(k === 3 ? shoulder : outer)], TREAD, 60, {
        open: true,
        sharp: f.detail > 2,
      })
    }
    if (f.detail > 1)
      around(24, a =>
        f.both(s =>
          cut(f, (u, up) => [u, t + up], a, [s * 0.0215, 0], [s * 0.0295, 0.003], 0.0002, 0.0018),
        ),
      )
    if (big) biters(f, on, some(f, 26), on.until(0.0905), 0.009, 0.0042, 0.009)
    return shape
  },
  // Wide and square with a low wall: nothing but shining rubber and yellow paint.
  slick(f, { b, own }) {
    const shape = {
      i: 0.0405,
      o: 0.0505,
      b: own ? b + 0.0075 : b,
      r: 0.1048,
      sw: 0.0055,
      sh: 0.0065,
    }
    const s = { ...shape, crown: 0.0002, fat: 0.0008 }
    casing(f, s, { tread: SOFT, side: SOFT })
    const r = (shape.b + shape.r - shape.sh) / 2 + 0.0012
    arcs(f, shape.o + 0.0013, r, 0.0036, YELLOW, 2, f.detail ? 1.75 : 2.3)
    if (f.detail)
      around(2, a =>
        f.at(0, shape.o + 0.0014, 0, 0, a, 0, () => word(f, 0, r, 'SLICK', 0.0125, YELLOW)),
      )
    return shape
  },
  // Round shoulders; long blades sweep from a rib in the middle, the water runs
  // out between them.
  rain(f, { b, lip }) {
    const h = 0.0092
    const shape = {
      i: 0.038,
      o: 0.0405,
      b,
      r: TOP - h - 0.0035,
      crown: 0.0035,
      sw: 0.022,
      sh: 0.024,
    }
    const on = casing(f, shape, { look: (y, r) => (r > 0.0845 ? DEEP : null) })
    if (f.detail)
      f.lathe(
        [
          [-0.0042, TOP - h],
          [-0.0036, TOP],
          [0.0036, TOP],
          [0.0042, TOP - h],
        ],
        TREAD,
        60,
        { open: true, sharp: f.detail > 2 },
      )
    const n = some(f, 14)
    const d = ((TAU * TOP) / n) * 0.74
    const path = [
      [0.0078, 0.028, d * 0.72, h],
      [0.017, 0.017, d * 0.92, h],
      [0.027, 0.0065, d, h * 0.98],
      [0.037, -0.0015, d, h * 0.86],
      // They end above the blue ring.
      [Math.min(0.0465, on.until(lip + 0.0105)), -0.0055, d * 0.94, h * 0.45],
    ].filter((_, k) => f.detail > 1 || k !== 1)
    around(n, a =>
      f.both(s => {
        const turn = a + (s > 0 ? Math.PI / n : 0)
        block(f, on, turn, flip(s, f.detail ? path : path.filter((_, k) => k !== 1)), TREAD, {
          slim: 0.95,
        })
        if (f.detail > 1)
          cut(f, on, turn, [s * 0.017, 0.017], [s * 0.034, 0.001], h * 1.02, 0.0018, DEEP)
      }),
    )
    ring(f, shape.o + 0.0006, lip + 0.0062, 0.0062, BLUE)
    return shape
  },
  // Fat pillows close together over a tall tan wall.
  cobble(f, { b, c, big }) {
    const h = 0.0085 * c
    const shape = { i: 0.0385, o: 0.0465, b, r: TOP - h, sw: 0.013, sh: 0.0155, fat: 0.0035 }
    const on = casing(f, shape, { side: TAN, look: (y, r) => (r > 0.089 ? GROOVE : TAN) })
    const n = some(f, 19, c)
    const d = ((TAU * TOP) / n) * 0.91
    const end = on.until(0.0905)
    const pillow = (u0, u1, last = 0.62) => [
      [u0, 0, d, h * 0.62],
      ...(f.detail ? [[u0 + 0.0042, 0, d, h]] : []),
      ...(f.detail ? [[u1 - 0.0042, 0, d, h]] : []),
      [u1, 0, d, h * last],
    ]
    around(n, a => {
      const half = Math.PI / n
      block(f, on, a + half, pillow(-0.0125, 0.0165), TREAD, { slim: 0.84 })
      block(f, on, a, pillow(0.0185, end + 0.001, 0.5), TREAD, { slim: 0.84 })
      block(f, on, a, pillow(-on.until(0.0905, -1), -0.0145), TREAD, { slim: 0.84 })
    })
    if (big) biters(f, on, some(f, 19, c), end + 0.0005, 0.006, 0.004, d * 0.6, Math.PI / n)
    return shape
  },
  // Very tall bars, far apart, that run from the middle down the wall.
  mud(f, { b, c }) {
    const h = 0.0215 * (0.6 + 0.4 * c)
    const shape = { i: 0.035, o: 0.0395, b, r: TOP - h, sw: 0.011, sh: 0.011 }
    const on = casing(f, shape, { tread: BROWN, side: BROWN })
    const n = Math.max(f.detail ? 6 : 4, some(f, 9, c))
    const d = 0.0195 * c
    const end = on.until(TOP - h - 0.006)
    around(n, a =>
      f.both(s =>
        block(
          f,
          on,
          a + (s > 0 ? Math.PI / n : 0),
          flip(s, [
            [-0.009, -0.0015, d * 0.72, h],
            [0.0135, 0.003, d * 0.8, h],
            [end - 0.008, 0.0125, d * 1.1, h * 0.93],
            [end + 0.004, 0.0145, d * 1.12, h * 0.6],
            [end + 0.0125 * c, 0.0145, d * 0.95, h * 0.24],
          ]).filter((_, k) => f.detail || k % 3 !== 1),
          TREAD,
          { slim: 0.78 },
        ),
      ),
    )
    return shape
  },
  // Chunky blocks that lock into each other and bite over the shoulder; white letters.
  terrain(f, { b, c, big, lip }) {
    const h = 0.0155 * (0.5 + 0.5 * c)
    const shape = { i: 0.0355, o: 0.041, b, r: TOP - h, sw: 0.0095, sh: 0.0105 }
    const on = casing(f, shape, { tread: GROOVE })
    const n = some(f, 13, c)
    const p = (TAU * TOP) / n
    const end = on.until(TOP - h - 0.006)
    around(n, (a, k) =>
      f.both(s => {
        const turn = a + (s > 0 ? Math.PI / n : 0)
        // The middle: a slanted block with a cut, close to its neighbour.
        block(
          f,
          on,
          turn + Math.PI / n,
          flip(s, [
            [0.0014, 0.004, p * 0.56, h],
            [0.0168, -0.003, p * 0.66, h],
          ]),
        )
        if (f.detail > 1)
          cut(f, on, turn + Math.PI / n, [s * 0.004, 0.006], [s * 0.016, -0.006], h + 0.0003, 0.002)
        // Long and short ends on the wall in turn; none where the letters stand.
        const free = s > 0 && Math.abs(Math.sin(turn)) < 0.42
        const long = free ? 0 : k % 2 ? 1 : 0.35
        block(
          f,
          on,
          turn,
          flip(s, [
            [0.0202, 0, p * 0.54, h],
            [end - 0.0015, 0, p * 0.62, h * 0.94],
            [end + (free ? 0.002 : 0.0045), 0, p * 0.62, h * 0.52],
            [end + (free ? 0.003 : 0.0055 + 0.0055 * long), 0, p * (0.3 + 0.25 * long), h * 0.26],
          ]).filter((_, q) => f.detail > 1 || q !== 2),
          TREAD,
          { slim: 0.84 },
        )
      }),
    )
    const room = on(end + 0.003, 0)[1] - lip
    const [r, size] = [lip + room * 0.5, Math.min(0.0094, room * 0.72)]
    if (f.detail)
      around(2, a =>
        f.at(0, shape.o + 0.0007, 0, 0, a, 0, () => word(f, 0, r, 'TRAIL', size, WHITE)),
      )
    else arcs(f, shape.o + 0.0006, r, 0.0045, WHITE, 2, 0.8)
    return shape
  },
  // The wheel under a rubber belt: two bands with a gap for the teeth, a low wall.
  tracks(f, { b, own }) {
    const r = own ? Math.min(b + 0.006, 0.0765) : b
    f.lathe(
      [
        [-0.034, r],
        [-0.036, 0.088],
        [-0.03, 0.093],
        [-0.007, 0.093],
        [-0.006, 0.084],
        [0.006, 0.084],
        [0.007, 0.093],
        [0.03, 0.093],
        [0.036, 0.088],
        [0.0365, r + 0.004],
        [0.034, r],
      ].filter((_, k) => f.detail || ![1, 4, 5, 6, 9].includes(k)),
      RUBBER,
      ROUND[f.detail],
      { open: true, sharp: f.detail > 2 },
    )
    return { i: 0.034, o: 0.0365, b: r, bead: -0.034 }
  },
  // Square knobs, far apart, with a big hexagon bolt in every one.
  studs(f, { b, c, big, lip }) {
    const h = 0.0135 * (0.5 + 0.5 * c)
    const shape = { i: 0.0335, o: 0.0365, b, r: TOP - 0.0006 - h, sw: 0.012, sh: 0.013 }
    const on = casing(f, shape, { tread: GROOVE })
    const n = some(f, 15, c)
    const d = ((TAU * TOP) / n) * 0.52
    const end = on.until(0.0865)
    around(n, a => {
      const half = Math.PI / n
      const rows = [
        [-end + 0.006, 0],
        [-0.0095, half],
        [0.0095, 0],
        [end - 0.006, half],
      ]
      for (const [q, [u, turn]] of rows.entries()) {
        const w = q % 3 ? 0.0075 : 0.0065
        block(
          f,
          on,
          a + turn,
          [
            [u - w, 0, d, q % 3 ? h : h * 0.93],
            [u + w, 0, d, q % 3 ? h : h * 0.93],
          ],
          TREAD,
          { slim: 0.8 },
        )
        if (f.detail)
          pin(f, on, a + turn, u, q % 3 ? h : h * 0.93, () => {
            f.lathe(
              [
                [0, 0.0046],
                [0.0024, 0.0042],
                [0.0031, 0.0032],
                [0.0031, 0.0002],
              ].filter((_, v) => f.detail > 1 || v !== 2),
              q % 3 ? CHROME : BRASS,
              [6, 14, 10, 6][f.detail],
              { open: true, sharp: true },
            )
          })
      }
    })
    if (big) biters(f, on, n, end + 0.002, 0.0055, 0.005, d * 0.8, Math.PI / n)
    ring(f, shape.o + 0.0006, lip + 0.0045, 0.0028, RED)
    return shape
  },
  // Many small blocks in an arrow, full of fine cuts, with thin steel pins, and a
  // white wall.
  winter(f, { b, c, big, lip }) {
    const h = 0.0085
    const shape = { i: 0.0345, o: 0.037, b, r: TOP - h - 0.001, crown: 0.001, sw: 0.013, sh: 0.016 }
    const on = casing(f, shape, { tread: GROOVE })
    const n = some(f, 24, c)
    const d = ((TAU * TOP) / n) * 0.8
    const end = on.until(0.0875)
    around(n, (a, k) =>
      f.both(s => {
        const turn = a + (s > 0 ? 0 : Math.PI / n)
        const [e0, e1] = [0.0145, 0.0168]
        if (!f.detail)
          return block(
            f,
            on,
            turn,
            flip(s, [
              [0.001, 0.0085, d, h],
              [end - 0.004, -0.0095, d, h * 0.8],
            ]),
          )
        block(
          f,
          on,
          turn,
          flip(s, [
            [0.0012, 0.0085, d, h],
            [e0, -0.0015, d, h],
          ]),
          TREAD,
          { slim: 0.93 },
        )
        block(
          f,
          on,
          turn,
          flip(s, [
            [e1, -0.0035, d, h],
            [end - 0.008, -0.0095, d, h * 0.92],
            [end + 0.001, -0.0115, d, h * 0.4],
          ]).filter((_, q) => f.detail || q !== 1),
          TREAD,
          { slim: 0.93 },
        )
        if (f.detail > 1)
          for (const v of [-d * 0.2, d * 0.2]) {
            cut(
              f,
              on,
              turn,
              [s * 0.0025, 0.0075 + v],
              [s * 0.0135, -0.0008 + v],
              h + 0.0002,
              0.0009,
            )
            cut(
              f,
              on,
              turn,
              [s * 0.018, -0.004 + v],
              [s * (end - 0.0085), -0.0092 + v],
              h * 0.96 + 0.0004,
              0.0009,
            )
          }
        // A steel pin with a foot, not in every block and not in one line.
        if (!f.detail) return
        const row = (k + (s > 0 ? 1 : 0)) % 3
        const at = [
          [0.0075, 0.0035],
          [0.0215, -0.0055],
          [0.028, -0.0078],
        ][row]
        pin(f, on, turn + at[1] / TOP, s * at[0], row === 2 ? h * 0.95 : h, () => {
          if (f.detail > 1) f.drum(0.0004, 0.0032, 0.0014, STEEL, 9)
          f.lathe(
            [
              [0.0006, 0.0021],
              [0.0042, 0.0016],
              [0.0068, 0.0004],
            ].filter((_, v) => f.detail > 1 || v !== 1),
            CHROME,
            f.detail > 1 ? 7 : 11,
            { open: true },
          )
        })
      }),
    )
    if (big) biters(f, on, n, end + 0.0005, 0.0035, 0.0035, d * 0.7)
    ring(f, shape.o + 0.0007, lip + 0.0062, 0.0085, WHITE)
    return shape
  },
  // Fat and round like a loaf, hardly any tread, a tiny rim.
  balloon(f, { b, own }) {
    const seat = own ? b * 0.76 : 0.0585
    const shape = { i: 0.0415, o: 0.0585, b: seat, r: 0.1042 }
    const mid = 0.0085
    const steps = [2, 4, 5, 8][f.detail]
    // An egg from bead to bead.
    const half = side => {
      const reach = side < 0 ? shape.i + mid : shape.o - mid
      const rows = Array.from({ length: steps }, (_, k) => {
        const q = ((k + 1) / steps) * Math.PI * 0.5
        return [side * reach * Math.sin(q) ** 0.9, 0.077 + (shape.r - 0.077) * Math.cos(q) ** 0.85]
      })
      if (f.detail) rows.push([side * (reach - 0.0035), seat + 0.007])
      return [...rows, [side * (reach - 0.0125), seat]]
    }
    const egg = { in: half(-1), out: half(1), top: shape.r }
    f.lathe(
      [
        ...[...egg.in].reverse().map(([y, r]) => [y + mid, r]),
        [mid, shape.r],
        ...egg.out.map(([y, r]) => [y + mid, r]),
        [0.034, seat - 0.002, GROOVE],
      ],
      FAT,
      ROUND[f.detail],
      { open: true },
    )
    const flat = skin(egg)
    const on = (u, h) => {
      const [y, r] = flat(u, h)
      return [y + mid, r]
    }
    // Low chevrons, more for the eye than for grip.
    if (f.detail)
      around(some(f, 16), a =>
        f.both(s =>
          block(
            f,
            on,
            a + (s > 0 ? 0 : TAU / 32),
            flip(s, [
              [0.003, 0.004, 0.0085, 0.0014],
              [0.017, -0.0015, 0.0085, 0.0016],
              [0.0335, -0.0105, 0.0075, 0.001],
            ]).filter((_, k) => f.detail > 1 || k !== 1),
            TREAD,
          ),
        ),
      )
    return { ...shape, o: shape.o - 0.0095, bead: egg.in.at(-1)[0] + mid }
  },
  // Seven great scoops on a smooth round tire.
  paddle(f, { b, c, lip }) {
    const h = 0.0245
    const shape = { i: 0.035, o: 0.042, b, r: TOP - h - 0.005, crown: 0.005, sw: 0.026, sh: 0.014 }
    const on = casing(f, shape)
    const list = f.detail ? [-1, -0.8, -0.45, 0, 0.45, 0.8, 1] : [-1, 0, 1]
    around(7, a => {
      // A curved wall: its ends run far ahead, so it holds the sand like a hand.
      block(
        f,
        on,
        a,
        list.map(v => [
          v * 0.042 + 0.004,
          -0.034 * v * v + 0.01,
          0.0125 * c,
          h * (1 - 0.3 * Math.abs(v) ** 3),
        ]),
        DUST,
        { slim: 0.42, side: DUST },
      )
      if (f.detail)
        // Two ribs hold it from behind.
        f.both(s =>
          block(
            f,
            on,
            a,
            [-0.002, 0.002].map(d => [0.004 + s * 0.013 + d, 0.021, 0.026, h * 0.6]),
            RUBBER,
            { slim: 0.3 },
          ),
        )
    })
    ring(f, shape.o + 0.0004, lip + 0.0032, 0.0032, ORANGE)
    return shape
  },
  // A thin ring of ice speedway: hardly any rubber, long needles of steel.
  spikes(f, { b, lip }) {
    const shape = { i: 0.0255, o: 0.0265, b, r: 0.0965, crown: 0.0025, sw: 0.014, sh: 0.017 }
    const on = casing(f, shape)
    const n = some(f, 17)
    around(n, a => {
      for (const [u, turn, long] of [
        [-0.0165, 0, 0.0185],
        [0, Math.PI / n, 0.0168],
        [0.0165, 0, 0.0185],
      ])
        pin(f, on, a + turn, u, 0, () => {
          if (f.detail > 1) f.drum(0.0012, 0.0047, 0.0026, IRON, 9)
          f.lathe(
            [
              [0, 0.0031],
              [long * 0.42, 0.0021],
              [long, 0.0002],
            ].filter((_, v) => f.detail > 1 || v !== 1),
            CHROME,
            [14, 10, 9, 8][f.detail],
            { open: true },
          )
        })
    })
    ring(f, shape.o + 0.0006, lip + 0.0062, 0.0034, RED)
    return shape
  },
}

// The radius on which the tire sits, for every step of the wheels: sport wheels
// have a low wall, the monster has a tall one again.
const SEAT = [0.0635, 0.0645, 0.0715, 0.069, 0.0655]
// Tires for soft ground have a taller wall.
const TALL = { mud: 0.005, terrain: 0.0055, paddle: 0.005, cobble: 0.002 }
/** How far each rim reaches over the wall. */
const LIP = [0.002, 0.0025, 0.003, 0.0045, 0.008]
const CHUNK = [1, 1, 1.05, 1.16, 1.3]

/**
 * One wheel. detail 0..3. `wheels` 0..4 is the step of the rim: a plain cover,
 * steel, alloy, forged, monster. `rim` false leaves the middle free for the rim
 * of another kind of rover, but only at step 0; `accent` marks the rim.
 */
export function wheel(
  detail,
  { tire = 'road', gears = 0, wheels = 0 } = {},
  { rim: own = true, accent = null } = {},
) {
  const f = new Forge(detail)
  f.region = 4
  const step = SEAT[wheels] ? wheels : 0
  if (step) own = true
  const b = SEAT[step] - (own ? (TALL[tire] ?? 0) : 0)
  const seat = (MODELS[tire] ?? MODELS.road)(f, {
    b,
    lip: b + LIP[step],
    c: CHUNK[step],
    big: step > 2,
    own,
  })
  const fit = { R: seat.b, i: -seat.i, o: seat.o, bead: seat.bead ?? -(seat.i - BEAD) }
  inside(f, fit)
  if (own) rim(f, step, fit, { gears, accent })
  else hub(f, gears, accent)
  return f
}
