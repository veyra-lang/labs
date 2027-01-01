// Five rims, from a plain cover to a monster, and the hubs of the gear line.
// Like the tires they turn around y and look along +y. A rim gets the radius
// `R` where the tire sits on it and the height `o` of its outer face, so one
// rim fits a narrow ice tire and a balloon.
import { ALLOY, BLACK, BRASS, CAST, CHROME, DARK, GOLD, IRON, RED, SOOT, STEEL } from './metal.mjs'
import { stuff } from './forge.mjs'

const TAU = Math.PI * 2
const CREAM = stuff('#d8d4c6', 0.42, 0.1)
const CUT = stuff('#e3e6e8', 0.24, 0.7)
const GRAPHITE = stuff('#33363b', 0.42, 0.45)
const BRONZE = stuff('#a8773a', 0.34, 0.72)
const GOLDEN = stuff('#d9a757', 0.26, 0.85)
const SATIN = stuff('#1c1d20', 0.4, 0.4)
const ROTOR = stuff('#495259', 0.57, 0.61)
const MIRROR = stuff('#d9dde0', 0.17, 0.9)
// Forge.seg scales these to 20, 20, 36 and 68 segments. Rubber and
// brake bowl use the same vertices around the shared bead.
export const ROUND = [91, 48, 60, 62]

const around = (n, make) => {
  for (let k = 0; k < n; k++) make((k * TAU) / n, k)
}
const spot = (a, r, y) => [r * Math.sin(a), y, r * Math.cos(a)]
/** Bolts on a ring. Far away there are none. */
function bolts(f, n, r, y, size, s, from = 0) {
  if (f.detail < 1) return
  around(f.detail > 1 ? n : Math.ceil(n / 2), a =>
    f.at(r * Math.sin(a + from), y, r * Math.cos(a + from), 0, a, 0, () =>
      f.drum(size * 0.35, size, size * 0.9, s, 7),
    ),
  )
}
/** The bowl between the lip and the hub, drawn from the lip inwards. */
const bowl = (f, rows, sharp = false) =>
  f.lathe(rows, DARK, ROUND[f.detail], { open: true, sharp: sharp && f.detail > 1 })

/**
 * A spoke through stations [r, y, width, x]. It has a face, two flanks and, near
 * by, a narrow edge of another stuff between them.
 */
function beam(f, a, stations, { d = 0.007, s, side = s, edge = null, e = 0.0011 }) {
  if (!edge || f.detail < 2) e = 0
  f.at(0, 0, 0, 0, a, 0, () => {
    const rows = stations.map(([r, y, w, x = 0]) => ({
      l: [x - w / 2 + e, y, r],
      r: [x + w / 2 - e, y, r],
      ll: [x - w / 2, y - e, r],
      rr: [x + w / 2, y - e, r],
      lb: [x - w * 0.56, y - d, r],
      rb: [x + w * 0.56, y - d, r],
    }))
    for (let k = 0; k + 1 < rows.length; k++) {
      const [p, q] = [rows[k], rows[k + 1]]
      f.face([p.l, q.l, q.r, p.r], s)
      if (e) {
        f.face([q.r, q.rr, p.rr, p.r], edge)
        f.face([p.l, p.ll, q.ll, q.l], edge)
      }
      if (!f.detail) continue
      f.face([q.rr, q.rb, p.rb, p.rr], side, 0.75)
      f.face([p.ll, p.lb, q.lb, q.ll], side, 0.75)
    }
  })
}
/** Three stripes in the colour of the rover, so that one sees the wheel turn. */
function mark(f, accent, r0, r1, y, long = 0.55, count = 3) {
  if (!accent) return
  const n = f.detail > 1 ? 4 : 2
  for (let q = 0; q < count; q++)
    for (let k = 0; k < n; k++) {
      const [a, b] = [k, k + 1].map(v => ((q + 0.5) * TAU) / count + long * (v / n - 0.5))
      f.face([spot(a, r1, y), spot(b, r1, y), spot(b, r0, y), spot(a, r0, y)], accent)
    }
}
/** The ring of bolts that clamps the bead of the tire. */
function clamp(f, { R, o, up, r0, r1, s, bolt, n }) {
  f.lathe(
    [
      [o - 0.002, r1],
      [o + up * 0.7, r1 - 0.0004],
      [o + up, r1 - 0.0018],
      [o + up, r0 + 0.0012],
      [o + up * 0.6, r0],
      [o - 0.004, r0 - 0.0006],
    ],
    s,
    ROUND[f.detail],
    { open: true, sharp: f.detail > 2 },
  )
  bolts(f, n, (r0 + r1) / 2, o + up, R * 0.036, bolt)
}

/** Each returns how much higher or lower than usual the hub sits. */
const RIMS = [
  // What every rover comes with: a closed black cover with a thin bright edge.
  (f, { R, o }) => {
    const k = R / 0.0635
    const y = o - 0.0365
    f.lathe(
      [
        [y + 0.034, 0.0655 * k],
        [y + 0.0385, 0.0645 * k],
        [y + 0.0398, 0.0615 * k],
        [y + 0.0392, 0.046 * k],
        [y + 0.0372, 0.043 * k],
        [y + 0.0372, 0.0005],
      ],
      BLACK,
      ROUND[f.detail],
      { open: true },
    )
    f.lathe(
      [
        [y + 0.0372, 0.0405 * k],
        [y + 0.0425, 0.0395 * k],
        [y + 0.0442, 0.0365 * k],
        [y + 0.0446, 0.0005],
      ],
      DARK,
      [73, 48, 46, 42][f.detail],
      { open: true },
    )
    if (f.detail) f.hoop(y + 0.0398, 0.0428 * k, 0.0016, 0.0012, ALLOY, 40)
    return y
  },
  // Painted steel: a pressed disc with slots, a small cap and big nuts.
  (f, { R, o, accent, gears }) => {
    const face = [
      [o - 0.013, R - 0.0085],
      [o - 0.0055, R * 0.6],
      [o - 0.0055, R * 0.5],
      [o - 0.0115, R * 0.43],
      [o - 0.0115, 0.0005],
    ]
    bowl(f, [
      [o - 0.001, R + 0.0025, CREAM],
      [o + 0.0016, R + 0.001, CREAM],
      [o + 0.0014, R - 0.0025, CREAM],
      ...(f.detail ? [[o - 0.003, R - 0.0045, CREAM]] : []),
      ...face.map((r, k) => [...r, k < 3 ? CREAM : GRAPHITE]).filter((_, k) => f.detail || k !== 2),
    ])
    // A slot is a dark window that lies on the slope of the disc.
    const [[y0, r0], [y1, r1]] = face
    const at = (a, r) => spot(a, r, y0 + ((y1 - y0) * (r - r0)) / (r1 - r0) + 0.0009)
    const [lo, hi] = [r1 + 0.0015, r0 - 0.0015]
    around(8, a => {
      const half = 0.235
      const list = f.detail
        ? [
            [-0.62, hi - 0.0004],
            [0.62, hi - 0.0004],
            [1, hi - 0.0035],
            [0.92, lo + 0.003],
            [0.5, lo],
            [-0.5, lo],
            [-0.92, lo + 0.003],
            [-1, hi - 0.0035],
          ]
        : [
            [-0.9, hi],
            [0.9, hi],
            [0.7, lo],
            [-0.7, lo],
          ]
      f.face(
        list.map(([u, r]) => at(a + u * half, r)),
        SOOT,
      )
    })
    if (!gears) {
      f.lathe(
        [
          [o - 0.0115, 0.0135],
          [o - 0.0035, 0.0128],
          [o - 0.0015, 0.0108],
          [o - 0.0015, 0.0005],
        ],
        CHROME,
        20,
        { open: true },
      )
      if (accent) f.disc(o - 0.0009, 0.0082, accent, 18)
      bolts(f, 6, 0.0202, o - 0.0108, 0.0036, CHROME)
    }
    return o - 0.0455
  },
  // Machined alloy: five spokes that split in two, dark behind, a wide bright lip.
  (f, { R, o, gears }) => {
    bowl(f, [
      [o - 0.001, R + 0.003, CUT],
      [o + 0.002, R + 0.0014, CUT],
      [o + 0.002, R - 0.0032, CUT],
      ...(f.detail ? [[o - 0.0045, R - 0.0055, CUT]] : []),
      [o - 0.012, R - 0.007, GRAPHITE],
      ...(f.detail ? [[0.004, R - 0.012, BLACK]] : []),
      ...(f.detail > 1
        ? [
            [0.004, R * 0.7, STEEL],
            [0.005, R * 0.4, STEEL],
          ]
        : []),
      [0.003, 0.016, SOOT],
    ])
    const [y0, y1] = [o - 0.0015, o - 0.0065]
    const split = R * 0.5
    const end = R - 0.0045
    const look = { s: CUT, side: GRAPHITE, d: 0.009 }
    around(5, a => {
      beam(
        f,
        a,
        [
          [0.012, y0 - 0.002, 0.0135],
          [split, y0 - 0.001, 0.0125],
        ],
        look,
      )
      f.both(s =>
        beam(
          f,
          a,
          [
            [split - 0.001, y0 - 0.0011, 0.0064, s * 0.003],
            [end, y1, 0.0076, s * end * 0.27],
          ],
          look,
        ),
      )
    })
    if (!gears) plainHub(f, o - 0.0365 + 0.001, 0.0175)
    return o - 0.0345
  },
  // Forged: a deep bowl, bronze twin spokes, a brake behind them, a ring of bolts.
  (f, { R, o, accent, gears }) => {
    bowl(f, [
      [o + 0.002, R - 0.0065, MIRROR],
      ...(f.detail ? [[o - 0.0095, R - 0.0085, MIRROR]] : []),
      [o - 0.021, R - 0.0098, MIRROR],
      ...(f.detail ? [[o - 0.0235, R - 0.014, GRAPHITE]] : []),
      [o - 0.0425, R - 0.0145, BLACK],
      ...(f.detail
        ? [
            [o - 0.041, R * 0.72, STEEL],
            [o - 0.041, R * 0.42, STEEL],
          ]
        : []),
      [o - 0.0425, 0.014, SOOT],
    ])
    clamp(f, {
      R,
      o,
      up: 0.0042,
      r0: R - 0.0068,
      r1: R + 0.0042,
      s: SATIN,
      bolt: CHROME,
      n: 16,
    })
    mark(f, accent, R + 0.0016, R + 0.0036, o + 0.0044, 0.7)
    // The caliper: a block that holds the disc.
    if (accent && f.detail)
      f.lathe(
        [
          [o - 0.041, R * 0.8],
          [o - 0.0365, R * 0.79],
          [o - 0.0355, R * 0.72],
          [o - 0.0355, R * 0.57],
          [o - 0.041, R * 0.55],
        ],
        accent,
        ROUND[f.detail],
        { open: true, from: 0.12, arc: 0.95, sharp: true },
      )
    around(6, a =>
      f.both(s =>
        beam(
          f,
          a,
          [
            [0.013, o - 0.0125, 0.0068, s * 0.0036],
            [R * 0.52, o - 0.0165, 0.0062, s * 0.0052],
            [R - 0.0105, o - 0.0195, 0.0076, s * 0.0092],
          ].filter((_, k) => f.detail > 1 || k !== 1),
          { s: BRONZE, d: 0.0115, edge: GOLDEN },
        ),
      ),
    )
    if (!gears) plainHub(f, o - 0.0465, 0.019)
    return o - 0.0435
  },
  // The monster: a mirror bowl one can lose a hand in, eight forged spokes, a
  // portal hub under a golden cover, and a ring of bolts as thick as a thumb.
  (f, { R, o, accent, gears }) => {
    const edge = R - 0.0055
    bowl(f, [
      [o + 0.004, edge, MIRROR],
      ...(f.detail > 1 ? [[o - 0.006, edge - 0.001, MIRROR]] : []),
      ...(f.detail
        ? [
            [o - 0.0065, edge - 0.0032, MIRROR],
            [o - 0.0275, edge - 0.0052, MIRROR],
          ]
        : []),
      [o - 0.029, edge - 0.0085, SATIN],
      [o - 0.038, edge - 0.011, BLACK],
      [o - 0.038, 0.016, SOOT],
    ])
    clamp(f, { R, o, up: 0.0062, r0: edge, r1: R + 0.0075, s: MIRROR, bolt: SATIN, n: 20 })
    mark(f, accent, edge - 0.0001, edge + 0.0028, o + 0.0065, 0.46, f.detail ? 6 : 3)
    around(8, a =>
      beam(
        f,
        a,
        [
          [0.015, o - 0.0075, 0.0135],
          [R * 0.5, o - 0.0105, 0.0125],
          [R * 0.72, o - 0.0175, 0.0145],
          [edge - 0.004, o - 0.0205, 0.0245],
        ].filter((_, k) => f.detail > 1 || k % 3 === 0 || (f.detail && k === 2)),
        { s: SATIN, d: 0.0125, edge: accent ?? CUT, e: 0.0016 },
      ),
    )
    // A milled face on every spoke.
    if (f.detail)
      around(8, a =>
        f.at(0, 0, 0, 0, a, 0, () => {
          const row = (r, y, w) => [
            [-w / 2, y, r],
            [w / 2, y, r],
          ]
          const list = [
            row(R * 0.52, o - 0.0104, 0.0068),
            row(R * 0.72, o - 0.0168, 0.0082),
            row(edge - 0.0055, o - 0.0196, 0.0165),
          ]
          for (let k = 0; k < 2; k++) {
            const [p, q] = [list[k], list[k + 1]]
            f.face([p[0], q[0], q[1], p[1]], CUT)
          }
        }),
      )
    const wide = gears > 1 ? 0.0295 : gears ? 0.0235 : 0.0265
    // The drum of the portal axle.
    f.lathe(
      [
        [o - 0.026, wide + 0.001],
        [o - 0.0085, wide],
        [o - 0.0065, wide - 0.0015],
        [o - 0.0065, 0.004],
      ],
      gears ? GOLD : SATIN,
      36,
      { open: true, sharp: f.detail > 2 },
    )
    if (gears) return o - 0.0325
    f.lathe(
      [
        [o - 0.0065, 0.0215],
        [o - 0.001, 0.0212],
        ...(f.detail
          ? [
              [o + 0.0008, 0.0195],
              [o + 0.0008, 0.0145],
              [o + 0.0062, 0.0128],
            ]
          : []),
        [o + 0.0085, 0.0105],
        [o + 0.0085, 0.0005],
      ],
      GOLD,
      36,
      { open: true, sharp: f.detail > 2 },
    )
    bolts(f, 8, 0.0172, o + 0.0008, 0.0022, DARK)
    bolts(f, 8, 0.0241, o - 0.0065, 0.0017, CHROME, 0.39)
    if (f.detail) f.drum(o + 0.0098, 0.0062, 0.0034, accent ?? BRASS, 6, 0.0006)
    return o - 0.0325
  },
]
/** Without gears: a dark cap with five nuts. */
function plainHub(f, y, r) {
  f.lathe(
    [
      [y + 0.024, r],
      [y + 0.0355, r * 0.94],
      [y + 0.0375, r * 0.74],
      [y + 0.0375, 0.0005],
    ],
    GRAPHITE,
    22,
    { open: true },
  )
  bolts(f, 5, r * 0.6, y + 0.0375, 0.0021, CHROME)
}

/** The side that looks at the body: a brake disc in a dark bowl. */
export function inside(f, { R, i, bead = i + 0.0035 }) {
  const k = R / 0.0635
  const y = i + 0.0345
  const high = f.detail > 0
  const axis = y - (high ? 0.0265 : 0.02)
  const cap = high ? 0.0165 * k : R
  const join = high ? axis : bead
  const steps = ROUND[f.detail]
  // A fan closes the hub without the sub-millimetre hole left by
  // revolving an open, almost-zero ring. The inboard side faces -y.
  const n = f.seg(steps),
    start = f.count
  f.vertex(0, axis, 0, 0, -1, 0, IRON)
  for (let j = 0; j < n; j++) {
    const angle = (j * TAU) / n
    const x = Math.sin(angle),
      z = Math.cos(angle)
    f.vertex(cap * x, join, cap * z, x * (join - axis), -cap, z * (join - axis), high ? IRON : DARK)
    f.tri(start, start + 1 + ((j + 1) % n), start + 1 + j)
  }
  if (!high) return
  f.lathe(
    [
      [axis, cap, IRON],
      [y - 0.0185, 0.0215 * k, IRON],
      [y - 0.0185, 0.024 * k, ROTOR],
      [y - 0.019, 0.047 * k, ROTOR],
      ...(f.detail > 1 ? [[y - 0.0185, 0.048 * k, CAST]] : []),
      [y - 0.0125, 0.0495 * k, SOOT],
      [bead, R, DARK],
    ],
    DARK,
    steps,
    { open: true, sharp: f.detail > 2 },
  )
  // Recessed cooling pockets on the inboard plate. They rotate with
  // the hub. Keep the face behind them solid even at grazing angles.
  if (f.detail > 1) {
    around(f.detail === 2 ? 12 : 16, a => {
      const [x, h, z] = spot(a, 0.039 * k, y - 0.01935)
      f.at(x, h, z, Math.PI, 0, 0, () => f.disc(0, 0.00205 * k, SOOT, 8))
    })
  }
}
const SMALLER = [1, 0.96, 0.9, 0.86, 0.8]
/** The rim of a step with the hub of the gears in it. */
export function rim(f, step, seat, { gears = 0, accent = null } = {}) {
  const y = (RIMS[step] ?? RIMS[0])(f, { ...seat, gears, accent })
  // On a big wheel the hub grows less than the wheel does.
  if (gears) hub(f, gears, accent, y, SMALLER[step])
}

// ---- hubs: the line of gears ----
/** `y`: how much higher than usual the wheel carries it. */
export function hub(f, gears, accent, y = 0, k = 1) {
  if (!gears) return
  f.grown(0, y + 0.026 * (1 - k), 0, k, () => cover(f, gears, accent))
  if (gears >= 3) shaft(f)
}
function cover(f, gears, accent) {
  if (gears === 1) {
    // A machined cap with fine rings.
    f.lathe(
      [
        [0.026, 0.023],
        [0.036, 0.0222],
        [0.0385, 0.019],
        [0.0385, 0.0165],
        [0.0375, 0.0155],
        [0.0375, 0.0125],
        [0.042, 0.0115],
        [0.0435, 0.0085],
        [0.0435, 0.0005],
      ],
      CHROME,
      28,
      { open: true, sharp: f.detail > 2 },
    )
    around(f.detail ? 6 : 3, a =>
      f.at(0.0178 * Math.sin(a), 0.0388, 0.0178 * Math.cos(a), 0, 0, 0, () =>
        f.drum(0.0006, 0.0017, 0.002, DARK, 7),
      ),
    )
    if (accent) f.disc(0.0438, 0.0062, accent, 14)
    return
  }
  if (gears < 4) {
    // A round gearbox sticks out of the wheel.
    f.lathe(
      [
        [0.024, 0.0335],
        [0.039, 0.0325],
        [0.0425, 0.03],
        [0.0425, 0.0255],
        [0.0475, 0.0235],
        [0.0525, 0.019],
        [0.0525, 0.0105],
        [0.056, 0.0095],
        [0.056, 0.0005],
      ],
      ALLOY,
      30,
      { open: true, sharp: f.detail > 2 },
    )
    around(f.detail > 1 ? 9 : f.detail ? 6 : 0, a =>
      f.at(0.0282 * Math.sin(a), 0.0425, 0.0282 * Math.cos(a), 0, a, 0, () =>
        f.drum(0.0015, 0.0024, 0.0035, DARK, 7),
      ),
    )
    if (f.detail)
      // Ribs, and a red plug for the oil.
      around(6, a =>
        f.at(0.0215 * Math.sin(a), 0.048, 0.0215 * Math.cos(a), 0, a, 0, () =>
          f.box(0, 0, 0, 0.0022, 0.0055, 0.0095, CAST),
        ),
      )
    // With the shafts comes a red band.
    if (gears > 2 && f.detail) f.hoop(0.0488, 0.0232, 0.0062, 0.0014, RED, 30)
    f.at(0.0145, 0.0528, 0, 0, 0, 0, () => f.drum(0.0008, 0.0027, 0.003, RED, 7))
  } else {
    // An open planetary gear in gold: a ring with teeth, three planets, a sun.
    f.lathe(
      [
        [0.024, 0.0395],
        [0.043, 0.039],
        [0.0455, 0.037],
        [0.0455, 0.0312],
        [0.0405, 0.0306],
        [0.038, 0.0005],
      ],
      GOLD,
      36,
      { open: true, sharp: f.detail > 2 },
    )
    const teeth = f.detail > 1 ? 22 : f.detail ? 11 : 0
    around(teeth, a =>
      f.at(0.0302 * Math.sin(a), 0.0425, 0.0302 * Math.cos(a), 0, a, 0, () =>
        f.box(0, 0, 0, 0.0035, 0.005, 0.0032, GOLD),
      ),
    )
    around(3, a =>
      f.at(0.0192 * Math.sin(a), 0.0425, 0.0192 * Math.cos(a), 0, a, 0, () => {
        gear(f, 0.0088, 0.0055, STEEL)
        f.drum(0.0045, 0.0036, 0.005, DARK, 8)
      }),
    )
    gear(f, 0.0092, 0.006, CHROME, 0.044)
    f.drum(0.0485, 0.0052, 0.007, BRASS, 6, 0.001)
    if (f.detail > 1)
      around(9, a =>
        f.at(0.0342 * Math.sin(a), 0.0455, 0.0342 * Math.cos(a), 0, a, 0, () =>
          f.drum(0.001, 0.0021, 0.003, DARK, 7),
        ),
      )
  }
}
function gear(f, r, h, s, y = 0) {
  f.drum(y, r * 0.88, h, s, 14)
  if (f.detail > 1)
    around(10, a =>
      f.at(r * 0.95 * Math.sin(a), y, r * 0.95 * Math.cos(a), 0, a, 0, () =>
        f.box(0, 0, 0, r * 0.26, h, r * 0.3, s),
      ),
    )
}
/** The drive shaft to the body. It turns with the wheel, and one can see it. */
function shaft(f) {
  f.lathe(
    [
      [-0.128, 0.0005],
      [-0.128, 0.0175],
      [-0.121, 0.0175],
      [-0.117, 0.012],
      [-0.107, 0.0092],
      [-0.052, 0.0092],
      [-0.043, 0.0145],
      [-0.036, 0.0225],
      [-0.03, 0.0225],
    ],
    STEEL,
    18,
    { open: true },
  )
  f.both(s => f.box(0, -0.079, s * 0.0092, 0.0052, 0.05, 0.0026, RED))
  if (f.detail > 1)
    around(5, a =>
      f.at(0.0178 * Math.sin(a), -0.0355, 0.0178 * Math.cos(a), 0, 0, 0, () =>
        f.drum(0, 0.0025, 0.006, DARK, 6),
      ),
    )
}
