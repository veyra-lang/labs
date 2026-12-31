// Twelve tires, their rims, and the hubs of the gear line. One wheel is one
// geometry that the game draws at every axle. The wheel turns around y and its
// outer side looks along +y. Sizes are those of the courier, 0.103 m to the
// carcass and 0.105 m to the top of the tread; other kinds scale them.
import {
  ALLOY,
  BLACK,
  BRASS,
  CAST,
  CHROME,
  DARK,
  GOLD,
  IRON,
  RED,
  SOOT,
  STEEL,
  WHITE,
  YELLOW,
} from './metal.mjs'
import { Forge, stuff } from './forge.mjs'

const TAU = Math.PI * 2
const TOP = 0.105
const RUBBER = stuff('#232326', 0.57)
const TREAD = stuff('#373632', 0.54)
const GROOVE = stuff('#121214', 0.8)
const BROWN = stuff('#6b4c33', 0.7)
const TAN = stuff('#a98a63', 0.68)
const BLUE = stuff('#2b7fd6', 0.42)
const SOFT = stuff('#2d2d31', 0.44)

/**
 * A block of rubber that follows a line across the tread.
 * path: [y, along, depth] with `along` and `depth` in metres around the wheel.
 * `r0` is where the block starts; a function of y follows the shoulder of the
 * casing, so that nobody looks under the block from the side.
 */
function lug(f, a, path, r0, h, s = TREAD, { slim = 0.86, side = RUBBER } = {}) {
  const spot = (along, r, y) => {
    const q = a + along / TOP
    return [r * Math.sin(q), y, r * Math.cos(q)]
  }
  const foot = typeof r0 === 'number' ? () => r0 : r0
  const rows = path.map(([y, along, d, up = 1]) => {
    const r = foot(0) + h * up
    const k = (d * slim) / 2
    return [
      spot(along - d / 2, foot(y), y),
      spot(along - k, r, y),
      spot(along + k, r, y),
      spot(along + d / 2, foot(y), y),
    ]
  })
  for (let k = 0; k + 1 < rows.length; k++) {
    const [p, q] = [rows[k], rows[k + 1]]
    f.face([p[1], p[2], q[2], q[1]], s)
    f.face([p[0], p[1], q[1], q[0]], side, 0.8)
    f.face([p[2], p[3], q[3], q[2]], side, 0.8)
  }
  const [p, q] = [rows[0], rows.at(-1)]
  f.face([p[3], p[2], p[1], p[0]], side, 0.85)
  f.face([q[0], q[1], q[2], q[3]], side, 0.95)
}
/** The start of a block on a casing of these sizes: `r0` in the middle, inside the rubber at the edge. */
const root =
  (r0, { r = 0.092, w = 0.036, belly = 0.084 } = {}) =>
  y => {
    const at = Math.abs(y) / w
    const top =
      at < 0.68
        ? r
        : at < 0.86
          ? r - (0.0035 * (at - 0.68)) / 0.18
          : at < 1
            ? r - 0.0035 + ((belly - r + 0.0035) * (at - 0.86)) / 0.14
            : belly
    return Math.min(r0, top - 0.0015)
  }
/** The casing: rows of [y, radius] from the inner bead to the outer one. */
function casing(
  f,
  { r = 0.092, w = 0.036, belly = 0.084, out = 0, crown = 0, side = RUBBER, tread = RUBBER },
) {
  const i = -w - out * 0.4
  const o = w + out
  // Far away: fewer steps from side to side, but still a round wheel.
  const far = !f.detail
  f.lathe(
    [
      ...(far ? [] : [[-0.033, 0.061, GROOVE]]),
      [i, 0.072, side],
      ...(far
        ? []
        : [
            [i, belly, side],
            [-w * 0.86, r - 0.0035, side],
          ]),
      [-w * 0.68, r, tread],
      ...(crown && f.detail > 1 ? [[0, r + crown, tread]] : []),
      [w * 0.68, r, tread],
      ...(far ? [] : [[w * 0.86, r - 0.0035, side]]),
      [o, belly, side],
      ...(far ? [] : [[o + 0.0008, 0.0765, side]]),
      [w - 0.0005, 0.069, side],
      [w - 0.003, 0.0645, GROOVE],
    ],
    RUBBER,
    [73, 52, 60, 62][f.detail],
    { open: true },
  )
}
const ring = (f, y, r, w, s) =>
  f.lathe(
    [
      [y, r - w / 2],
      [y + 0.0006, r - w * 0.3],
      [y + 0.0006, r + w * 0.3],
      [y, r + w / 2],
    ].reverse(),
    s,
    [73, 52, 60, 62][f.detail],
    { open: true },
  )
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
  X: [
    [0, 0, 3, 5],
    [0, 5, 3, 0],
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

// How many lugs go around, by detail.
const some = (f, n) => (f.detail > 1 ? n : f.detail ? Math.round(n * 0.7) : Math.round(n * 0.45))
const around = (n, make) => {
  for (let k = 0; k < n; k++) make((k * TAU) / n, k)
}

const MODELS = {
  // Three straight grooves and short notches in the shoulders.
  road(f) {
    const [g, t] = [0.0985, TOP]
    const lands = [
      [-0.0335, -0.0195],
      [-0.0165, -0.0015],
      [0.0015, 0.0165],
      [0.0195, 0.0335],
    ]
    if (!f.detail) return casing(f, { r: t - 0.001, belly: 0.086 })
    casing(f, { r: g, belly: 0.086, tread: GROOVE })
    for (const [k, [a, b]] of lands.entries()) {
      // The outer ones go round the shoulder and end in the side of the casing.
      const inner = [
        [a, g - 0.001],
        [a, t - 0.0008],
        [a + 0.002, t],
      ]
      const outer = [
        [b - 0.002, t],
        [b, t - 0.0008],
        [b, g - 0.001],
      ]
      const e = 0.0335
      const shoulder = [
        [e - 0.004, t],
        [e - 0.0004, t - 0.0022],
        [e + 0.0016, t - 0.0075],
        [e + 0.0026, 0.0905],
        [e + 0.0016, 0.0845],
      ]
      const over = shoulder.map(([y, r]) => [-y, r]).reverse()
      f.lathe([...(k === 0 ? over : inner), ...(k === 3 ? shoulder : outer)], TREAD, 60, {
        open: true,
        sharp: f.detail > 2,
      })
    }
    if (f.detail > 1)
      around(26, a =>
        f.both(s => {
          lug(
            f,
            a,
            [
              [s * 0.0215, 0, 0.0016],
              [s * 0.0302, s * 0.003, 0.002],
              [s * 0.0344, s * 0.0044, 0.0022, 0.35],
            ].sort((p, q) => p[0] - q[0]),
            t - 0.004,
            0.0043,
            GROOVE,
            { slim: 1, side: GROOVE },
          )
        }),
      )
  },
  // Tall open lugs in a V.
  mud(f) {
    casing(f, { r: 0.0885, side: BROWN, belly: 0.082 })
    const mud = root(0.0875, { r: 0.0885, belly: 0.082 })
    around(some(f, 11), a => {
      const half = Math.PI / some(f, 11)
      f.both(s => {
        const path = [
          [s * 0.001, -0.006, 0.014],
          [s * 0.02, 0.008, 0.0165],
          [s * 0.0365, 0.013, 0.021, 0.86],
        ]
        lug(f, a + (s > 0 ? half : 0), s > 0 ? path : path.reverse(), mud, 0.0175)
        // The end of the lug hangs over the shoulder.
        if (f.detail)
          lug(
            f,
            a + (s > 0 ? half : 0),
            s > 0
              ? [
                  [0.036, 0.013, 0.02, 1],
                  [0.0405, 0.0135, 0.018, 0.35],
                ]
              : [
                  [-0.0395, 0.0135, 0.018, 0.35],
                  [-0.036, 0.013, 0.02, 1],
                ],
            0.079,
            0.0225,
          )
      })
    })
  },
  // Curved channels from the middle to the edges, a blue ring.
  rain(f) {
    casing(f, { r: 0.0965, belly: 0.085, tread: GROOVE })
    const foot = root(0.0958, { r: 0.0965, belly: 0.085 })
    f.lathe(
      [
        [-0.0045, 0.096],
        [-0.004, TOP],
        [0.004, TOP],
        [0.0045, 0.096],
      ],
      TREAD,
      60,
      { open: true, sharp: f.detail > 2 },
    )
    around(some(f, 18), a =>
      f.both(s => {
        const path = [
          [s * 0.0068, -0.006, 0.0255],
          [s * 0.017, 0.0035, 0.0275],
          [s * 0.027, 0.0195, 0.0285, 0.94],
          [s * 0.0355, 0.036, 0.0285, 0.55],
        ]
        lug(f, a + s * 0.09, s > 0 ? path : path.reverse(), foot, 0.0092, TREAD, { slim: 0.95 })
      }),
    )
    ring(f, 0.0374, 0.0805, 0.0055, BLUE)
  },
  // Medium blocks with rows of bright studs.
  studs(f) {
    casing(f, { r: 0.0925 })
    const n = some(f, 18)
    around(n, (a, k) => {
      const half = Math.PI / n
      const rows = [
        [-0.0275, 0, 0.0145],
        [-0.0095, half, 0.0145],
        [0.0095, 0, 0.0145],
        [0.0275, half, 0.0145],
      ]
      for (const [q, [y, b, w]] of rows.entries()) {
        if (!f.detail && q % 3) continue
        lug(
          f,
          a + b,
          [
            [y - w / 2, -0.002, 0.022, q === 0 ? 0.85 : 1],
            [y + w / 2, 0.002, 0.022, q === 3 ? 0.85 : 1],
          ],
          root(0.0915, { r: 0.0925 }),
          0.0125,
        )
        if (f.detail && (k + q) % 2 === 0)
          f.at(0, y, 0, 0, a + b, 0, () =>
            f.at(0, 0, 0.1038 - (q % 3 ? 0 : 0.0009), Math.PI / 2, 0, 0, () => {
              if (f.detail > 1) f.disc(0.0004, 0.0034, STEEL, 9)
              f.drum(0.0012, 0.0016, 0.0032, CHROME, 7)
            }),
          )
      }
    })
  },
  // Soft square blocks close together, a tan sidewall.
  cobble(f) {
    casing(f, { r: 0.0955, side: TAN, w: 0.037, out: 0.0012, tread: GROOVE })
    const n = some(f, 24)
    around(n, a => {
      const half = Math.PI / n
      for (const [y, b, w, up] of [
        [-0.026, 0, 0.0205, [0.6, 1]],
        [0, half, 0.0265, [1, 1]],
        [0.026, 0, 0.0205, [1, 0.6]],
      ])
        lug(
          f,
          a + b,
          [
            [y - w / 2, 0, 0.0245, up[0]],
            ...(up[0] < 1 ? [[y - w / 2 + 0.005, 0, 0.0245, 1]] : []),
            ...(up[1] < 1 ? [[y + w / 2 - 0.005, 0, 0.0245, 1]] : []),
            [y + w / 2, 0, 0.0245, up[1]],
          ],
          root(0.0945, { r: 0.0955, w: 0.037 }),
          0.0105,
          TREAD,
          { slim: 0.93 },
        )
    })
  },
  // Chunky blocks that climb over the shoulder, white letters.
  terrain(f) {
    const sizes = { r: 0.0905 }
    casing(f, sizes)
    const n = some(f, 15)
    around(n, (a, k) => {
      const half = Math.PI / n
      f.both(s => {
        const p = [
          [s * 0.0015, 0.004 * s, 0.017],
          [s * 0.0165, 0.007 * s, 0.021],
        ]
        lug(f, a + (s > 0 ? half * 0.8 : 0), s > 0 ? p : p.reverse(), root(0.0895, sizes), 0.015)
        const long = k % 2 ? 0.0405 : 0.0385
        const q = [
          [s * 0.0195, 0, 0.024],
          [s * 0.0345, 0, 0.0245],
          [s * long, 0, 0.023, 0.2],
        ]
        lug(f, a + (s > 0 ? 0 : half), s > 0 ? q : q.reverse(), root(0.0865, sizes), 0.018)
      })
    })
    if (f.detail > 1)
      for (const [k, text] of ['TRAIL', 'TRAIL'].entries())
        f.at(0, 0.0383, 0, 0, k * Math.PI, 0, () => word(f, 0, 0.0762, text, 0.0094, WHITE))
    else ring(f, 0.0374, 0.0755, 0.003, WHITE)
  },
  // The wheel under a rubber belt: holes, and a smooth band.
  tracks(f) {
    f.lathe(
      [
        [-0.034, 0.064],
        [-0.036, 0.088],
        [-0.03, 0.093],
        [-0.007, 0.093],
        [-0.006, 0.086],
        [0.006, 0.086],
        [0.007, 0.093],
        [0.03, 0.093],
        [0.036, 0.088],
        [0.0365, 0.07],
        [0.034, 0.064],
      ],
      RUBBER,
      54,
      { open: true, sharp: f.detail > 2 },
    )
  },
  // Small blocks full of fine cuts, with steel pins that stand out of them.
  winter(f) {
    casing(f, { r: 0.0955, tread: GROOVE })
    const n = some(f, 24)
    around(n, (a, k) => {
      const half = Math.PI / n
      for (const [q, [y, b]] of [
        [-0.0285, 0],
        [-0.0095, half],
        [0.0095, 0],
        [0.0285, half],
      ].entries()) {
        if (f.detail < 1 && q % 3) continue
        const w = 0.0155
        lug(
          f,
          a + b,
          [
            [y - w / 2, -0.0035, 0.0205, q === 0 ? 0.72 : 1],
            [y + w / 2, 0.0035, 0.0205, q === 3 ? 0.72 : 1],
          ],
          root(0.095, { r: 0.0955 }),
          0.01,
          TREAD,
          { slim: 0.94 },
        )
        // A steel pin with a wide foot in every second block.
        if (f.detail && (k + q) % 2 === 0)
          f.at(0, y, 0, 0, a + b, 0, () =>
            f.at(0, 0, q % 3 ? 0.105 : 0.1035, Math.PI / 2, 0, 0, () => {
              f.drum(0.0004, 0.0036, 0.0016, STEEL, 9)
              f.lathe(
                [
                  [0.0008, 0.0023],
                  [0.0034, 0.0019],
                  [0.0052, 0.0006],
                ],
                CHROME,
                7,
              )
            }),
          )
        if (f.detail > 1)
          // Two fine cuts in a zigzag; they lie on top of the block.
          for (const d of [-0.0035, 0.0035]) {
            const spot = (along, yy) => {
              const c = a + b + along / TOP
              const r =
                0.10515 -
                (q === 0 ? (y + w / 2 - yy) * 0.18 : q === 3 ? (yy - y + w / 2) * 0.18 : 0)
              return [r * Math.sin(c), yy, r * Math.cos(c)]
            }
            const l = w * 0.42
            f.face(
              [
                spot(d - 0.0028, y - l),
                spot(d - 0.0017, y - l),
                spot(d + 0.0028, y + l),
                spot(d + 0.0017, y + l),
              ],
              GROOVE,
            )
          }
      }
    })
    ring(f, 0.0374, 0.0705, 0.0016, WHITE)
  },
  // Smooth, a little wider, a yellow ring.
  slick(f) {
    f.lathe(
      [
        [-0.033, 0.061, GROOVE],
        [-0.039, 0.074],
        [-0.0395, 0.089],
        [-0.0365, 0.1],
        [-0.031, 0.1043],
        [0, TOP],
        [0.031, 0.1043],
        [0.0375, 0.1],
        [0.0408, 0.089],
        [0.0402, 0.074],
        [0.036, 0.068],
        [0.034, 0.0645, GROOVE],
      ],
      SOFT,
      62,
      { open: true },
    )
    ring(f, 0.0407, 0.0835, 0.0042, YELLOW)
  },
  // Fat and round, hardly any tread.
  balloon(f) {
    f.lathe(
      [
        [-0.031, 0.058, GROOVE],
        [-0.038, 0.066],
        [-0.0415, 0.078],
        [-0.0375, 0.0925],
        [-0.025, 0.101],
        [-0.0085, 0.1045],
        [0.0105, 0.1045],
        [0.031, 0.101],
        [0.0475, 0.0915],
        [0.0535, 0.078],
        [0.0495, 0.0665],
        [0.0395, 0.0605],
        [0.034, 0.0585, GROOVE],
      ],
      RUBBER,
      62,
      { open: true },
    )
    const n = some(f, 20)
    if (f.detail)
      around(n, a =>
        f.both(s => {
          const p = [
            [s * 0.004 + 0.001, 0, 0.0065, 1],
            [s * 0.0215 + 0.0015, 0.011, 0.0065, 0.42],
          ]
          lug(f, a + (s > 0 ? 0 : Math.PI / n), s > 0 ? p : p.reverse(), 0.1, 0.0062, TREAD)
        }),
      )
  },
  // Tall scoops across a smooth tire.
  paddle(f) {
    casing(f, { r: 0.0835, belly: 0.08, w: 0.036 })
    const foot = root(0.0825, { r: 0.0835, belly: 0.08 })
    const n = f.detail ? 10 : 8
    around(n, a => {
      // Each scoop is a curved wall: the ends run ahead, so it holds the sand.
      const rows = [-0.039, -0.024, 0, 0.024, 0.039].map(y => {
        const u = Math.abs(y) / 0.039
        return [y, -0.013 * u * u, 0.0085, 1 - 0.1 * u * u]
      })
      lug(f, a, f.detail ? rows : [rows[0], rows[2], rows[4]], foot, 0.023, TREAD, { slim: 0.55 })
      if (f.detail)
        // A rib behind it.
        lug(
          f,
          a,
          [
            [-0.0035, 0.012, 0.022, 0.62],
            [0.0035, 0.012, 0.022, 0.62],
          ],
          0.083,
          0.0205,
          RUBBER,
          { slim: 0.35 },
        )
    })
  },
  // A thin tire with long steel spikes.
  spikes(f) {
    casing(f, { r: 0.0915, w: 0.0255, belly: 0.082, crown: 0.001 })
    const n = some(f, 20)
    around(n, a => {
      for (const [y, b, out] of [
        [-0.0165, 0, -0.22],
        [0, Math.PI / n, 0],
        [0.0165, 0, 0.22],
      ]) {
        if (!f.detail && y) continue
        f.at(0, 0, 0, 0, a + b, 0, () =>
          f.at(0, y, 0.0905, Math.PI / 2 - out, 0, 0, () => {
            if (f.detail > 1) f.drum(0.0014, 0.0044, 0.0028, IRON, 9)
            f.lathe(
              [
                [0.001, 0.0027],
                [0.0065, 0.0021],
                [0.0162, 0.0002],
              ],
              CHROME,
              f.detail > 1 ? 9 : 5,
              { open: true },
            )
          }),
        )
      }
    })
  },
}

// ---- rims ----
const LIP = 0.0635
/** The barrel: what one sees between the spokes. */
function barrel(f, lip, narrow = 0) {
  const o = 0.0365 - narrow
  f.lathe(
    [
      ...(f.detail ? [[o - 0.002, LIP + 0.0025, lip]] : []),
      [o + 0.0012, LIP + 0.0012, lip],
      [o + 0.0012, LIP - 0.0022, lip],
      ...(f.detail ? [[o - 0.004, LIP - 0.0042, lip]] : []),
      [o - 0.007, 0.0565, DARK],
      ...(f.detail ? [[0.004, 0.0535, BLACK]] : []),
      [0.003, 0.018, SOOT],
    ],
    DARK,
    [73, 46, 56, 60][f.detail],
    { open: true },
  )
}
/** The side that looks at the body: a brake disc in a dark bowl. */
function inside(f, narrow = 0) {
  const i = -0.0345 + narrow
  f.lathe(
    f.detail
      ? [
          [-0.0265, 0.0005, IRON],
          [-0.0265, 0.0165, IRON],
          [-0.0185, 0.0215, IRON],
          [-0.0185, 0.024, STEEL],
          [-0.019, 0.047, STEEL],
          [-0.0125, 0.0495, SOOT],
          [i, 0.0625, DARK],
        ]
      : [
          [-0.02, 0.0005, IRON],
          [i, 0.0625, DARK],
        ],
    DARK,
    [30, 40, 50, 46][f.detail],
    { open: true, sharp: f.detail > 2 },
  )
}
/** A spoke from the hub to the lip; it falls towards the lip. */
function spoke(f, a, { w0, w1, y0 = 0.032, y1 = 0.0275, r0 = 0.012, r1 = 0.0588, d = 0.007, s }) {
  f.at(0, 0, 0, 0, a, 0, () => {
    const top = [
      [-w0 / 2, y0, r0],
      [w0 / 2, y0, r0],
      [w1 / 2, y1, r1],
      [-w1 / 2, y1, r1],
    ]
    f.face([top[0], top[3], top[2], top[1]], s)
    for (const [i, j] of [
      [1, 2],
      [3, 0],
    ]) {
      const low = [top[i], top[j]].map(([x, y, z]) => [x * 1.15, y - d, z])
      f.face([top[j], low[1], low[0], top[i]], s, 0.6)
    }
  })
}
const FORGED = stuff('#a9aeb3', 0.33, 0.8)
const PAINTED = stuff('#2f3237', 0.42, 0.45)
const RIMS = {
  // What every rover comes with: a closed black cover with a thin bright edge.
  cap(f) {
    f.lathe(
      [
        [0.034, 0.0655],
        [0.0385, 0.0645],
        [0.0398, 0.0615],
        [0.0392, 0.046],
        [0.0372, 0.043],
        [0.0372, 0.0005],
      ],
      BLACK,
      56,
      { open: true },
    )
    f.lathe(
      [
        [0.0372, 0.0405],
        [0.0425, 0.0395],
        [0.0442, 0.0365],
        [0.0446, 0.0005],
      ],
      DARK,
      40,
      { open: true },
    )
    if (f.detail) f.hoop(0.0398, 0.0428, 0.0016, 0.0012, ALLOY, 40)
  },
  // Five double spokes.
  sport(f, accent) {
    barrel(f, FORGED)
    for (let k = 0; k < 5; k++)
      f.both(s => spoke(f, (k * TAU) / 5 + s * 0.155, { w0: 0.0075, w1: 0.0085, s: FORGED }))
    mark(f, accent)
  },
  // A steel wheel with a ring of bolts that clamps the tire.
  beadlock(f, accent) {
    barrel(f, PAINTED)
    f.lathe(
      [
        [0.0372, 0.0672],
        [0.0405, 0.0662],
        [0.0405, 0.0578],
        [0.0372, 0.0565],
      ],
      FORGED,
      56,
      { open: true, sharp: f.detail > 2 },
    )
    if (f.detail)
      around(f.detail > 1 ? 12 : 8, a =>
        f.at(0.062 * Math.sin(a), 0.0408, 0.062 * Math.cos(a), 0, a, 0, () =>
          f.drum(0.0008, 0.0027, 0.0026, DARK, 7),
        ),
      )
    for (let k = 0; k < 6; k++)
      spoke(f, (k * TAU) / 6, { w0: 0.0125, w1: 0.02, y1: 0.03, s: PAINTED })
    mark(f, accent)
  },
  // Five wide spokes.
  star(f, accent) {
    barrel(f, FORGED)
    for (let k = 0; k < 5; k++) {
      spoke(f, (k * TAU) / 5, { w0: 0.014, w1: 0.026, s: CAST })
      if (f.detail > 1)
        spoke(f, (k * TAU) / 5, {
          w0: 0.004,
          w1: 0.013,
          y0: 0.0322,
          y1: 0.0279,
          r0: 0.024,
          r1: 0.054,
          d: 0.001,
          s: PAINTED,
        })
    }
    mark(f, accent)
  },
  // Thin spokes, twelve of them.
  mesh(f, accent) {
    barrel(f, GOLDEN)
    for (let k = 0; k < 6; k++)
      f.both(s => {
        f.at(0, 0, 0, 0, (k * TAU) / 6, 0, () => {
          const r = 0.0585
          const b = s * 0.42
          f.rod(
            [s * 0.005, 0.0315, 0.012],
            [r * Math.sin(b), 0.028, r * Math.cos(b)],
            0.0031,
            GOLDEN,
            6,
          )
        })
      })
    mark(f, accent)
  },
  // A disc with round holes.
  disc(f, accent) {
    barrel(f, FORGED)
    f.lathe(
      [
        [0.0275, 0.0585],
        [0.031, 0.045],
        [0.032, 0.012],
      ],
      CAST,
      50,
      { open: true },
    )
    for (let k = 0; k < 8; k++)
      f.at(
        0.0425 * Math.sin((k * TAU) / 8),
        0.0313,
        0.0425 * Math.cos((k * TAU) / 8),
        0,
        0,
        0,
        () => {
          f.disc(0.0006, 0.0098, SOOT, 16)
          if (f.detail > 1) f.hoop(0.0003, 0.0112, 0.0022, 0.0016, FORGED, 16)
        },
      )
    mark(f, accent)
  },
}
const GOLDEN = stuff('#b98b3a', 0.32, 0.8)
/** Three stripes in the colour of the rover, so that one sees the wheel turn. */
function mark(f, accent) {
  if (!accent) return
  const n = f.detail > 1 ? 5 : 3
  const at = (a, r, y) => [r * Math.sin(a), y, r * Math.cos(a)]
  for (let q = 0; q < 3; q++)
    for (let k = 0; k < n; k++) {
      const [a, b] = [k, k + 1].map(v => (q * TAU) / 3 + 0.6 * (v / n - 0.5))
      f.face(
        [
          at(a, LIP + 0.0012, 0.0381),
          at(b, LIP + 0.0012, 0.0381),
          at(b, LIP - 0.0035, 0.0379),
          at(a, LIP - 0.0035, 0.0379),
        ],
        accent,
      )
    }
}
const RIM = {
  road: 'cap',
  slick: 'mesh',
  rain: 'mesh',
  mud: 'beadlock',
  terrain: 'beadlock',
  paddle: 'beadlock',
  studs: 'star',
  winter: 'star',
  cobble: 'sport',
  spikes: 'star',
  balloon: 'disc',
  tracks: 'disc',
}

// ---- hubs: the line of gears ----
function hub(f, gears, accent) {
  if (!gears) {
    f.lathe(
      [
        [0.026, 0.017],
        [0.0335, 0.016],
        [0.0355, 0.0125],
        [0.0355, 0.0005],
      ],
      PAINTED,
      20,
      { open: true },
    )
    if (f.detail > 1)
      around(5, a =>
        f.at(0.0105 * Math.sin(a), 0.0357, 0.0105 * Math.cos(a), 0, 0, 0, () =>
          f.drum(0.0008, 0.0018, 0.002, STEEL, 7),
        ),
      )
    return
  }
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
  if (gears >= 3) shaft(f)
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

/**
 * One wheel. detail 0..3. `rim` false leaves the middle free for the rim of
 * another kind of rover; `accent` marks the lip.
 */
export function wheel(
  detail,
  { tire = 'road', gears = 0 } = {},
  { rim = true, accent = null } = {},
) {
  const f = new Forge(detail)
  f.region = 4
  ;(MODELS[tire] ?? MODELS.road)(f)
  inside(f, tire === 'spikes' ? 0.0105 : 0)
  // The thin tire has its rim farther in.
  if (rim)
    f.at(0, tire === 'spikes' ? -0.0105 : 0, 0, 0, 0, 0, () =>
      RIMS[RIM[tire] ?? 'sport'](f, accent),
    )
  if (gears || (rim && RIM[tire] !== 'cap')) hub(f, gears, accent)
  return f
}
