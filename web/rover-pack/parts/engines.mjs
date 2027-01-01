// The engines. Combustion units stand level in a cut-out of the lid; the
// electric motor stays under it until it is tuned. In here y = 0 is the lid
// under the middle of the engine, the crankshaft lies along z, its front at -z.
import {
  ALLOY,
  BLACK,
  BRASS,
  CAST,
  CHROME,
  CLOTH,
  COPPER,
  DARK,
  GOLD,
  IRON,
  ORANGE,
  RED,
  RUBBER,
  SOOT,
  STEEL,
  YELLOW,
  glowing,
  temper,
} from './metal.mjs'
import { stuff } from './forge.mjs'
import { vee } from './vee.mjs'

const BACK = Math.PI / 2
const MAGNESIUM = stuff('#8d8674', 0.5, 0.6)
const GREY = stuff('#5c6468', 0.55, 0.3)
const LAMP = stuff('#35ff6a', 0.4, 0, 1.6)

/** Pipes get their colours near the engine and stay plain farther away. */
const hot = (from, to) => t => glowing(temper(from + (to - from) * t), 0.75 * (1 - t), 'pipe')

/** The hole in the lid with a frame and bolts. */
function well(f, w, d, h = 0.02) {
  const { lean } = f.places.onLid(f.zc)
  f.at(0, 0, 0, lean, 0, 0, () => {
    f.box(0, 0.001, 0, w, 0.007, d, BLACK, 0.002)
    const t = 0.009
    f.both(s => f.box((s * w) / 2, 0.004, 0, t, 0.009, d + t, STEEL, 0.002))
    for (const s of [-1, 1]) f.box(0, 0.004, (s * d) / 2, w, 0.009, t, STEEL, 0.002)
    if (f.detail > 1)
      f.both(s => {
        for (let k = -2; k <= 2; k++)
          f.at((s * w) / 2, 0.008, (k * d) / 4.4, 0, 0, 0, () =>
            f.drum(0.001, 0.0026, 0.002, DARK, 6),
          )
      })
  })
  void h
}

/** A pulley with a dark groove, turning with the crank. */
function pulley(f, x, y, z, r, s = STEEL, kind = 'engine') {
  f.at(x, y, z, BACK, 0, 0, () => {
    f.spin(kind, 'y', () => {
      f.lathe(
        [
          [-0.005, r * 0.4],
          [-0.005, r],
          [-0.003, r],
          [0, r * 0.88],
          [0.003, r],
          [0.005, r],
          [0.005, r * 0.4],
        ],
        s,
        14,
        { sharp: true },
      )
      if (f.detail)
        for (let k = 0; k < 3; k++)
          f.at(0, 0, 0, 0, (k * Math.PI * 2) / 3, 0, () =>
            f.box(r * 0.55, -0.0055, 0, r * 0.3, 0.002, r * 0.3, BLACK),
          )
    })
  })
}
/** A belt around pulleys [x, y, r] that stand in one plane. The order turns left. */
function belt(f, z, wheels, wide = 0.007) {
  const n = wheels.length
  const path = []
  for (let k = 0; k < n; k++) {
    const [x, y, r] = wheels[k]
    const [px, py] = wheels[(k + n - 1) % n]
    const [qx, qy] = wheels[(k + 1) % n]
    const a = Math.atan2(y - py, x - px) - Math.PI / 2
    let b = Math.atan2(qy - y, qx - x) - Math.PI / 2
    while (b < a) b += Math.PI * 2
    const steps = Math.max(2, Math.round((b - a) * (f.detail + 1.2)))
    for (let q = 0; q <= steps; q++) {
      const t = a + ((b - a) * q) / steps
      path.push([x + Math.cos(t) * r, y + Math.sin(t) * r])
    }
  }
  const thin = 0.0022
  for (let k = 0; k < path.length; k++) {
    const a = path[k]
    const b = path[(k + 1) % path.length]
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
    const o = [((b[1] - a[1]) / l) * thin, (-(b[0] - a[0]) / l) * thin]
    const w = wide / 2
    f.face(
      [
        [a[0] + o[0], a[1] + o[1], z + w],
        [a[0] + o[0], a[1] + o[1], z - w],
        [b[0] + o[0], b[1] + o[1], z - w],
        [b[0] + o[0], b[1] + o[1], z + w],
      ].reverse(),
      RUBBER,
    )
    f.face(
      [
        [a[0] - o[0], a[1] - o[1], z - w],
        [a[0] + o[0], a[1] + o[1], z - w],
        [b[0] + o[0], b[1] + o[1], z - w],
        [b[0] - o[0], b[1] - o[1], z - w],
      ].reverse(),
      RUBBER,
    )
    f.face(
      [
        [a[0] + o[0], a[1] + o[1], z + w],
        [a[0] - o[0], a[1] - o[1], z + w],
        [b[0] - o[0], b[1] - o[1], z + w],
        [b[0] + o[0], b[1] + o[1], z + w],
      ].reverse(),
      RUBBER,
    )
  }
}
function fan(f, x, y, z, r, n = 6, s = DARK) {
  f.at(x, y, z, BACK, 0, 0, () =>
    f.spin('engine', 'y', () => {
      f.blades(n, r * 0.2, r, r * 0.42, 0.55, s, 0.0012)
      f.drum(0, r * 0.24, 0.012, STEEL, 12, 0.002)
    }),
  )
}
/** An open intake trumpet around y. */
export function trumpet(f, h, r, s = BRASS) {
  f.lathe(
    [
      [0, r * 0.62],
      [h * 0.45, r * 0.64],
      [h * 0.8, r * 0.82],
      [h * 0.95, r * 1.06],
      [h, r * 1.16],
      [h * 1.01, r * 1.1],
      [h * 0.92, r * 0.86],
      [h * 0.6, r * 0.55],
    ],
    s,
    14,
    { open: true },
  )
  f.lathe(
    [
      [h * 0.62, r * 0.56],
      [h * 0.61, 0.0005],
    ],
    SOOT,
    14,
    { open: true },
  )
}
/** The end of an exhaust pipe: a lip and a black hole, along +y. */
function mouth(f, r, s = CHROME) {
  f.lathe(
    [
      ...(f.detail ? [[-0.03, r * 1.02]] : []),
      [-0.028, r * 1.16],
      [0, r * 1.18],
      ...(f.detail ? [[0.0015, r * 1.08]] : []),
      [0, r * 0.9],
      ...(f.detail ? [[-0.012, r * 0.86]] : []),
    ],
    s,
    14,
    { open: true },
  )
  f.lathe(
    [
      [-0.012, r * 0.87],
      [-0.0125, 0.0004],
    ],
    SOOT,
    12,
    { open: true },
  )
}
/** Pipe through points with a lip at its end, where the gas comes out. */
function exhaust(f, points, r, look, lip = CHROME) {
  f.hose(points, r, look, 9, 5)
  const b = points.at(-1)
  const a = points.at(-2)
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
  const l = Math.hypot(...d) || 1
  const n = d.map(v => v / l)
  // Turn +y into the direction of the pipe.
  const rx = Math.acos(Math.max(-1, Math.min(1, n[1])))
  const ry = Math.atan2(n[0], n[2])
  f.at(b[0] + n[0] * 0.014, b[1] + n[1] * 0.014, b[2] + n[2] * 0.014, 0, ry, 0, () =>
    f.at(0, 0, 0, rx, 0, 0, () => mouth(f, r, lip)),
  )
  f.outlet(b[0] + n[0] * 0.02, b[1] + n[1] * 0.02, b[2] + n[2] * 0.02, n, r)
}
/** A clamp where a pipe touches the body. */
const clamp = (f, x, y, z, r) => f.box(x, y - r * 0.6, z, r * 2.7, r * 1.6, 0.008, IRON, 0.002)

// ---- petrol: four small cylinders in line ----
function petrol(f, stage, own) {
  const red = stage >= 2
  f.part('engine', { ...own, title: 'Petrol engine', mass: 2.6, breaks: 9 }, () => {
    well(f, 0.17, 0.25)
    f.shake(() => {
      f.box(0, 0.014, 0, 0.082, 0.07, 0.19, CAST, 0.006)
      f.box(0, 0.054, 0, 0.09, 0.02, 0.2, ALLOY, 0.003)
      for (let k = 0; k < 5; k++) f.box(0, 0.026 + k * 0.0062, 0, 0.096, 0.0022, 0.196, CAST)
      // Cam covers: two long humps with ribs.
      f.both(s => {
        f.box(s * 0.022, 0.072, 0, 0.036, 0.02, 0.192, red ? RED : BLACK, 0.008)
        if (f.detail > 1)
          for (let k = -3; k <= 3; k++)
            f.box(s * 0.022, 0.083, k * 0.024, 0.026, 0.002, 0.005, red ? CHROME : IRON)
      })
      for (let k = 0; k < 4; k++) {
        const z = -0.069 + k * 0.046
        f.at(0, 0.078, z, 0, 0, 0, () => f.drum(0.004, 0.0062, 0.018, RUBBER, 8, 0.002))
        f.hose(
          [
            [0, 0.09, z],
            [-0.012, 0.102, z + 0.006],
            [-0.03, 0.094, z + 0.012],
            [-0.047, 0.062, z + 0.014],
          ],
          0.0026,
          red ? YELLOW : RED,
          5,
          3,
        )
      }
      f.at(0.03, 0.084, 0.07, 0, 0, 0, () =>
        f.drum(0.003, 0.009, 0.01, red ? GOLD : STEEL, 10, 0.002),
      )
      f.box(0, 0.045, -0.102, 0.074, 0.075, 0.012, BLACK, 0.004)
    })
    pulley(f, 0, 0.022, -0.114, 0.02)
    pulley(f, -0.036, 0.062, -0.114, 0.014, ALLOY)
    pulley(f, 0.034, 0.066, -0.114, 0.012, ALLOY)
    belt(f, -0.114, [
      [0, 0.022, 0.0185],
      [0.034, 0.066, 0.011],
      [-0.036, 0.062, 0.013],
    ])
    if (!f.plan.blown) fan(f, 0, 0.03, -0.124, 0.034, 5)
  })
  // The carburettors on the left, with trumpets as soon as they are bought.
  f.part('carburettors', { ...own, title: 'Carburettors', mass: 0.6, breaks: 6 }, () =>
    f.shake(() => {
      const list = stage >= 3 ? [-0.069, -0.023, 0.023, 0.069] : [-0.046, 0.046]
      f.rod([-0.05, 0.052, -0.075], [-0.05, 0.052, 0.075], 0.007, ALLOY, 8)
      for (const z of list) {
        f.box(-0.066, 0.056, z, 0.028, 0.026, 0.028, ALLOY, 0.003)
        f.at(-0.075, 0.066, z, 0, 0, 0.5, () => {
          if (stage) {
            f.drum(0.004, 0.012, 0.01, BRASS, 12, 0.002)
            f.at(0, 0.008, 0, 0, 0, 0, () => trumpet(f, stage >= 3 ? 0.062 : 0.052, 0.0165))
          } else {
            f.drum(0.014, 0.021, 0.02, STEEL, 16, 0.004)
            f.drum(0.016, 0.0215, 0.012, CLOTH, 16)
          }
        })
      }
    }),
  )
  const { hull } = f.places
  const back = (hull.z1 - f.zc) / f.k
  if (f.plan.up) return risers(f, stage, own)
  const edge = f.plan.edge / f.k
  const fall = z => (f.places.onLid(f.zc + z * f.k).y - f.places.onLid(f.zc).y) / f.k
  const fat = stage >= 3 ? 0.0165 : stage >= 2 ? 0.0135 : 0.0115
  f.both(s =>
    f.part(
      s < 0 ? 'exhaust-left' : 'exhaust-right',
      { ...own, title: 'Exhaust pipe', mass: 0.7, breaks: 4.5 },
      () => {
        const look = hot(0.95, stage >= 3 ? 0.35 : 0.1)
        const run = z => [s * edge, fall(z) + fat + 0.004, z]
        if (s > 0) {
          // Headers of the four cylinders into one pipe.
          for (let k = 0; k < 4; k++) {
            const z = -0.069 + k * 0.046
            f.hose(
              [
                [0.044, 0.05, z],
                [0.075, 0.056 - k * 0.002, z + 0.004],
                [0.115, 0.04, z + 0.02],
                [edge - 0.012, fall(z + 0.05) + fat + 0.008, Math.min(0.11, z + 0.055)],
              ],
              stage >= 2 ? 0.0078 : 0.0062,
              stage >= 2 ? t => glowing(temper(0.9 - 0.75 * t), 0.7 * (1 - t), 'pipe') : IRON,
              7,
              4,
            )
          }
        } else
          f.hose(
            [
              [-0.03, 0.02, 0.09],
              [-0.07, 0.022, 0.112],
              [-0.13, fall(0.1) + 0.02, 0.1],
              [-edge, fall(0.09) + fat + 0.004, 0.09],
            ],
            fat * 0.85,
            hot(0.95, 0.7),
            8,
            4,
          )
        const start = s > 0 ? -0.02 : 0.07
        if (stage >= 3)
          exhaust(
            f,
            [
              run(start),
              run(0.12),
              run(back - 0.07),
              [s * edge, fall(back - 0.05) + 0.03, back - 0.03],
              [s * (edge + 0.006), fall(back) + 0.072, back + 0.004],
            ],
            fat,
            look,
          )
        else
          exhaust(
            f,
            [
              run(start),
              run(0.1),
              run(back - 0.06),
              [s * edge, fall(back) + fat - 0.002, back + 0.03],
            ],
            fat,
            look,
          )
        clamp(f, s * edge, fall(0.13) + fat, 0.13, fat)
      },
    ),
  )
}

/** Pipes of the petrol engine when bottles lie beside it: up between the two. */
function risers(f, stage, own) {
  const fat = stage >= 3 ? 0.0165 : stage >= 2 ? 0.0135 : 0.0115
  const look = hot(0.95, stage >= 3 ? 0.35 : 0.1)
  const x = 0.103
  const top = 0.142 + stage * 0.006
  // They end in front of the wing.
  const z = Math.min(0.103, (f.plan.wingNose - 0.056 - f.zc) / f.k)
  const info = { ...own, title: 'Exhaust pipe', mass: 0.7, breaks: 4.5 }
  f.part('exhaust-left', info, () => {
    exhaust(
      f,
      [
        [-0.03, 0.02, 0.092],
        [-0.072, 0.024, 0.1],
        [-0.097, 0.05, Math.min(0.1, z + 0.005)],
        [-x, 0.09, z + 0.002],
        [-x, top - 0.02, z - 0.001],
        [-x, top, z],
      ],
      fat,
      look,
    )
  })
  f.part('exhaust-right', info, () => {
    const line = [
      [x, 0.036, -0.05],
      [x, 0.044, 0],
      [x, 0.06, 0.05],
      [x, 0.09, z - 0.015],
      [x, top - 0.02, z - 0.001],
      [x, top, z],
    ]
    for (let k = 0; k < 4; k++) {
      const z = -0.069 + k * 0.046
      f.hose(
        [
          [0.044, 0.05, z],
          [0.066, 0.055, z + 0.002],
          [0.084, 0.05 + 0.007 * k, z + 0.012],
          [x - 0.004, [0.038, 0.045, 0.06, 0.089][k], z + 0.026],
        ],
        stage >= 2 ? 0.0078 : 0.0062,
        stage >= 2 ? t => glowing(temper(0.9 - 0.75 * t), 0.7 * (1 - t), 'pipe') : IRON,
        7,
        4,
      )
    }
    exhaust(f, line, fat, look)
  })
}

// ---- diesel: a square block that never hurries ----
function diesel(f, stage, own) {
  f.part('engine', { ...own, title: 'Diesel engine', mass: 3.6, breaks: 10 }, () => {
    well(f, 0.2, 0.26)
    f.shake(() => {
      f.box(0, 0.024, 0, 0.13, 0.09, 0.21, GREY, 0.005)
      // Ribs of a casting.
      f.both(s => {
        for (let k = -3; k <= 3; k++)
          f.box(s * 0.066, 0.026, k * 0.029, 0.008, 0.07, 0.006, GREY, 0.002)
        f.box(s * 0.066, 0.06, 0, 0.01, 0.008, 0.2, GREY, 0.002)
      })
      f.box(0, 0.078, 0, 0.122, 0.02, 0.204, CAST, 0.004)
      f.box(0, 0.098, 0, 0.084, 0.024, 0.186, stage >= 2 ? YELLOW : IRON, 0.007)
      if (f.detail > 1)
        for (let k = -2; k <= 2; k++) f.box(0, 0.111, k * 0.034, 0.06, 0.003, 0.006, DARK)
      f.at(-0.02, 0.112, -0.07, 0, 0, 0, () => f.drum(0.004, 0.011, 0.012, BLACK, 10, 0.002))
      f.box(0, 0.05, -0.108, 0.11, 0.1, 0.012, IRON, 0.003)
      f.bolts(0, 0, 0, 0, STEEL)
    })
    pulley(f, 0, 0.018, -0.121, 0.026, IRON)
    pulley(f, 0.042, 0.074, -0.121, 0.015)
    belt(f, -0.121, [
      [0, 0.018, 0.0245],
      [0.042, 0.074, 0.014],
      [-0.03, 0.07, 0.014],
    ])
    pulley(f, -0.03, 0.07, -0.121, 0.015)
    if (!f.plan.blown) fan(f, 0, 0.05, -0.131, 0.045, 6, YELLOW)
  })
  f.part('pump', { ...own, title: 'Fuel pump', mass: 0.9, breaks: 7 }, () =>
    f.shake(() => {
      const big = stage >= 1
      const n = big ? 6 : 4
      const long = big ? 0.13 : 0.09
      f.box(-0.088, 0.03, 0.01, 0.034, big ? 0.044 : 0.03, long, ALLOY, 0.004)
      f.at(-0.088, 0.03, 0.01 + long / 2, BACK, 0, 0, () =>
        f.drum(0.008, 0.015, 0.018, IRON, 12, 0.003),
      )
      for (let k = 0; k < n; k++) {
        const z = 0.01 + (k - (n - 1) / 2) * (long / n)
        const to = (k - (n - 1) / 2) * (0.17 / n)
        f.at(-0.088, big ? 0.054 : 0.046, z, 0, 0, 0, () => f.drum(0.004, 0.0052, 0.01, BRASS, 6))
        f.hose(
          [
            [-0.088, big ? 0.06 : 0.05, z],
            [-0.09, 0.09, (z + to) / 2],
            [-0.07, 0.108, to],
            [-0.044, 0.094, to],
          ],
          0.0023,
          STEEL,
          5,
          4,
        )
      }
    }),
  )
  // Beside bottles there is less room.
  const [out, lift] = f.plan.beside ? [0.086, 0.012] : [0.094, 0]
  // In front of a wing the stacks stand closer to the engine.
  const last = Math.min(
    f.plan.caged ? 0.076 : 0.1,
    (f.plan.wingNose - (f.plan.canards ? 0.044 : 0.02) - f.zc) / f.k - 0.036,
  )
  const charger = (s, z) => {
    // A snail beside the block.
    f.at(s * out, 0.066 + lift, z, BACK, 0, 0, () => {
      const points = []
      const n = [9, 14, 22, 30][f.detail]
      for (let k = 0; k <= n; k++) {
        const t = k / n
        const a = s * (0.6 + t * 5.3)
        points.push([Math.sin(a) * 0.025, 0, Math.cos(a) * 0.025])
      }
      f.tube(points, t => 0.0085 + 0.0065 * t, ALLOY, 9)
      f.drum(0, 0.022, 0.026, CAST, 16, 0.003)
      f.drum(-0.02, 0.016, 0.016, IRON, 14, 0.002)
      f.lathe(
        [
          [0.012, 0.0145],
          [0.03, 0.0165],
          [0.031, 0.0135],
          [0.016, 0.0125],
        ],
        STEEL,
        16,
        { open: true },
      )
      f.at(0, 0.022, 0, 0, 0, 0, () =>
        f.spin('fan', 'y', () => f.blades(7, 0.002, 0.012, 0.008, 0.7, STEEL)),
      )
    })
    f.rod([s * 0.06, 0.066, z - 0.012], [s * out, 0.066 + lift, z - 0.012], 0.01, IRON, 8)
  }
  if (stage >= 2)
    f.part('charger-right', { ...own, title: 'Turbo charger', mass: 0.9, breaks: 7 }, () =>
      charger(1, 0.052),
    )
  if (stage >= 3)
    f.part('charger-left', { ...own, title: 'Turbo charger', mass: 0.9, breaks: 7 }, () =>
      charger(-1, last - 0.006),
    )
  const stack = (s, z, r, h, shiny) => {
    const base = 0.05
    const x = s * (stage >= 3 && !f.plan.beside ? 0.128 : 0.115)
    exhaust(
      f,
      [
        [s * 0.064, base, z - (stage >= 2 ? 0 : 0.02)],
        [s * 0.092, base + 0.004, z],
        [x, base + 0.03, z + 0.008],
        [x, base + 0.07, z + 0.01],
        [x, h - 0.02, z + 0.01],
        [x + s * 0.002, h, z + 0.016],
      ],
      r,
      shiny ? t => (t < 0.35 ? hot(0.9, 0.2)(t / 0.35) : CHROME) : t => (t < 0.35 ? IRON : BLACK),
      shiny ? CHROME : IRON,
    )
    // A shield full of holes around the hot part.
    f.at(x, base + 0.066, z + 0.01, 0, 0, 0, () => {
      f.hoop(0.012, r * 1.5, 0.05, 0.002, shiny ? CHROME : STEEL, 14)
      if (f.detail > 1)
        for (let k = 0; k < 6; k++)
          for (const y of [0, 0.012, 0.024])
            f.at(0, y, 0, 0, (k * Math.PI) / 3 + y * 40, 0, () =>
              f.box(0, 0, r * 1.5, 0.006, 0.0034, 0.001, SOOT),
            )
    })
    if (!shiny)
      f.at(x + s * 0.002, h + 0.017, z + 0.016 - r, -0.75, 0, 0, () =>
        f.at(0, 0, r, 0, 0, 0, () => f.drum(0, r * 1.2, 0.003, STEEL, 12)),
      )
  }
  if (stage < 3)
    f.part('stack-right', { ...own, title: 'Chimney', mass: 0.8, breaks: 5 }, () =>
      stack(
        1,
        Math.min(0.06, last),
        stage >= 1 ? 0.0165 : 0.0125,
        stage >= 1 ? 0.205 : 0.19,
        false,
      ),
    )
  else
    f.both(s =>
      f.part(
        s < 0 ? 'stack-left' : 'stack-right',
        { ...own, title: 'Chimney', mass: 0.8, breaks: 5 },
        () => stack(s, last, 0.0165, 0.215, true),
      ),
    )
}
/** The cooler of the turbo diesel in the nose. It hangs on the body. */
export function cooler(f, own) {
  const { nose, lamps, hull } = f.places
  f.part('cooler', { ...own, title: 'Cooler', mass: 1, breaks: 5, where: 'front' }, () => {
    const h = (nose.y1 - nose.y0) * 0.62
    const y = nose.y0 + h * 0.62
    // Low headlights stay free: it hangs between them, or in two halves beside them.
    const low = lamps && lamps[1] - lamps[3] < y + h * 0.6 && nose.y0 < lamps[1]
    if (low && lamps[0] - lamps[3] < 0.05) {
      const from = lamps[0] + lamps[3] + 0.022
      const w = Math.max(0.03, f.places.inner - 0.04 - from)
      f.both(s =>
        f.at(s * (from + w / 2), 0, 0, 0, 0, 0, () => core(w, h, hull.y0 - 0.02, hull.z0 - 0.012)),
      )
    } else if (low) core(2 * (lamps[0] - lamps[3]) - 0.05, h * 0.8, y + 0.014, nose.z - 0.012)
    else core(nose.w * 1.35, h, y, nose.z - 0.012)
  })
  function core(w, h, y, z) {
    f.box(0, y, z, w, h, 0.022, BLACK, 0.003)
    const n = f.detail > 1 ? 9 : 5
    for (let k = 0; k < n; k++)
      f.box(0, y - h * 0.42 + (k * h * 0.84) / (n - 1), z - 0.0115, w * 0.93, 0.0024, 0.004, ALLOY)
    f.both(s => {
      f.box(s * w * 0.5, y, z, 0.026, h * 1.06, 0.028, ALLOY, 0.006)
      f.hose(
        [
          [s * w * 0.5, y + h * 0.3, z],
          [s * (w * 0.5 + 0.016), y + h * 0.75, z + 0.006],
          [s * (w * 0.5 + 0.012), y + h * 1.15, z + 0.03],
        ],
        0.011,
        RUBBER,
        8,
        4,
      )
    })
  }
}

// ---- V8: two banks of four, open to the sky ----
function v8(f, stage, own, blown) {
  const big = stage >= 2
  const race = stage >= 3
  const cover = race ? MAGNESIUM : big ? CHROME : RED
  const up = big ? 0.012 : 0
  const N = [-0.066, -0.022, 0.022, 0.066]
  f.part('engine', { ...own, title: 'V8', mass: 4.6, breaks: 10 }, () => {
    well(f, 0.235, 0.27)
    f.shake(() => {
      f.box(0, 0.006, 0, 0.1, 0.05, 0.2, IRON, 0.006)
      f.both(s =>
        f.at(s * 0.046, 0.032 + up, 0, 0, 0, -s * 0.76, () => {
          // One bank: block, head, valve cover.
          f.box(0, -0.004, 0, 0.056, 0.05 + up, 0.2, IRON, 0.004)
          f.box(0, 0.028 + up / 2, 0, 0.064, 0.022, 0.204, big ? ALLOY : CAST, 0.003)
          f.box(0, 0.049 + up / 2, 0, 0.05, 0.024, 0.194, cover, 0.009)
          if (f.detail) {
            for (let k = -3; k <= 3; k++)
              f.box(0, 0.0615 + up / 2, k * 0.023, 0.034, 0.0026, 0.006, big ? cover : CHROME)
            for (const z of [-0.085, 0.085])
              f.at(0, 0.0615 + up / 2, z, 0, 0, 0, () =>
                f.drum(0.002, 0.005, 0.005, CHROME, 8, 0.001),
              )
          }
          // Plugs with their leads.
          for (const z of N) {
            f.at(s * 0.034, 0.03 + up / 2, z + 0.008, 0, 0, -s * 1.2, () =>
              f.drum(0.006, 0.0046, 0.014, stuff('#e8e4da', 0.4), 7),
            )
            f.hose(
              [
                [s * 0.044, 0.034 + up / 2, z + 0.008],
                [s * 0.05, 0.054 + up / 2, z + 0.012],
                [s * 0.03, 0.07 + up / 2, z * 0.75 + 0.03],
                [-s * 0.012, 0.064 + up / 2, z * 0.4 + 0.06],
              ],
              0.0024,
              race ? YELLOW : ORANGE,
              5,
              4,
            )
          }
        }),
      )
      // The valley: manifold and distributor.
      f.box(0, 0.05 + up, 0.004, 0.05, 0.024, 0.176, ALLOY, 0.006)
      f.at(0, 0.066 + up, 0.092, 0, 0, 0, () => {
        f.drum(0.008, 0.013, 0.03, BLACK, 12, 0.002)
        for (let k = 0; k < (f.detail > 1 ? 8 : 0); k++)
          f.at(Math.sin(k * 0.785) * 0.0085, 0.026, Math.cos(k * 0.785) * 0.0085, 0, 0, 0, () =>
            f.drum(0, 0.0024, 0.01, RED, 5),
          )
      })
      f.box(0, 0.024, -0.106, 0.1, 0.07, 0.014, ALLOY, 0.004)
    })
    const front = -0.12
    pulley(f, 0, 0, front, 0.026, big ? CHROME : STEEL)
    pulley(f, 0, 0.052 + up, front, 0.018, ALLOY)
    pulley(f, 0.058, 0.036, front, 0.014, ALLOY)
    pulley(f, -0.056, 0.03, front, 0.014, ALLOY)
    belt(f, front, [
      [0, 0, 0.0245],
      [0.058, 0.036, 0.013],
      [0, 0.052 + up, 0.0165],
      [-0.056, 0.03, 0.013],
    ])
    f.at(0.07, 0.036, -0.1, BACK, 0, 0, () => f.drum(0, 0.019, 0.03, ALLOY, 14, 0.004))
    if (!race && !blown) fan(f, 0, 0.052 + up, front - 0.012, 0.042, 7, big ? CHROME : DARK)
  })
  // What stands on top. The blower of the air line takes this place.
  const top = 0.062 + up
  if (!blown)
    f.part(
      'engine-top',
      {
        ...own,
        title: race ? 'Trumpets' : big ? 'Hood scoop' : 'Air filter',
        mass: 0.6,
        breaks: 6,
      },
      () =>
        f.shake(() => {
          if (race) {
            f.box(0, top, 0, 0.075, 0.012, 0.18, ALLOY, 0.003)
            for (const z of N)
              f.both(s =>
                f.at(s * 0.021, top + 0.004, z, 0, 0, -s * 0.2, () => {
                  f.drum(0.006, 0.0165, 0.012, ALLOY, 12, 0.002)
                  f.at(0, 0.01, 0, 0, 0, 0, () => trumpet(f, 0.062, 0.0178, CHROME))
                }),
              )
          } else if (big) {
            f.at(0, top, 0, 0, 0, 0, () => scoopTop(f, 0.062, 0.05, 0.13))
          } else {
            f.at(0, top, -0.004, 0, 0, 0, () => {
              f.drum(0.004, 0.02, 0.02, ALLOY, 14, 0.002)
              f.drum(0.017, 0.062, 0.006, CHROME, 28, 0.002)
              f.drum(0.028, 0.058, 0.016, CLOTH, 28)
              f.lathe(
                [
                  [0.036, 0.064],
                  [0.041, 0.064],
                  [0.047, 0.05],
                  [0.049, 0.012],
                  [0.05, 0],
                ],
                CHROME,
                28,
                { open: true },
              )
              f.at(0, 0.05, 0, 0, 0, 0, () => {
                f.drum(0.004, 0.006, 0.01, STEEL, 6)
                f.box(0, 0.009, 0, 0.022, 0.003, 0.005, STEEL, 0.001)
              })
            })
          }
        }),
    )
  // Pipes: short ones, headers with side pipes, or eight that point at the sky.
  const { lid, hull } = f.places
  const fall = z => (f.places.onLid(f.zc + z * f.k).y - f.places.onLid(f.zc).y) / f.k
  const edge = Math.max(0.185, (hull.w + 0.014) / f.k)
  const back = (hull.z1 - f.zc) / f.k
  void lid
  f.both(s =>
    f.part(
      s < 0 ? 'exhaust-left' : 'exhaust-right',
      { ...own, title: race ? 'Open pipes' : 'Exhaust pipes', mass: 1.1, breaks: 4.5 },
      () => {
        const port = z => [s * 0.096, 0.032 + up, z]
        const rise = f.plan.up
        // In front of a wide wing they lean back only as far as there is room.
        const lean = Math.min(0.036, (f.plan.wingNose - 0.046 - f.zc) / f.k - 0.066)
        if (race && f.plan.steep)
          for (const z of N)
            exhaust(
              f,
              [
                [s * 0.092, 0.036 + up, z],
                [s * 0.108, 0.056 + up, z + lean * 0.1],
                [s * 0.121, 0.086 + up, z + lean * 0.45],
                [s * 0.129, 0.12 + up, z + lean * 0.85],
                [s * 0.133, 0.146 + up, z + lean],
              ],
              0.0125,
              hot(1, 0.35),
              temper(0.7),
            )
        else if (!race && rise) {
          const r = big ? 0.0195 : stage ? 0.0175 : 0.0125
          const [x, y] = [s * 0.124, 0.076 + up * 0.5]
          for (const z of N)
            f.hose(
              [
                port(z),
                [s * 0.112, 0.052 + up, z + 0.003],
                [s * 0.12, 0.068 + up / 2, z + 0.012],
                [x, y, z + 0.022],
              ],
              stage ? (big ? 0.0115 : 0.0098) : 0.0085,
              stage
                ? t =>
                    glowing(
                      temper(big ? 0.35 + 0.65 * (1 - t) : 0.75 * (1 - t)),
                      0.8 * (1 - t),
                      'pipe',
                    )
                : IRON,
              7,
              4,
            )
          // One fat pipe on each side, or two thin ones, and all of them look up.
          for (const z of stage ? [0.03] : [-0.034, 0.05])
            exhaust(
              f,
              [
                [x, y, z - (stage ? 0.085 : 0.05)],
                [x, y + 0.002, z],
                [s * 0.127, y + 0.024, z + 0.034],
                [s * 0.131, y + 0.056, z + 0.046],
                [s * 0.133, y + 0.076, z + 0.05],
              ],
              r,
              big ? CHROME : hot(0.8, 0.1),
            )
        } else if (race)
          for (const z of N)
            exhaust(
              f,
              [
                port(z),
                [s * 0.126, 0.03 + up, z + 0.004],
                [s * 0.15, 0.05 + up, z + 0.02],
                [s * 0.166, 0.09 + up, z + 0.045],
                [s * 0.178, 0.124 + up, z + 0.07],
              ],
              0.0125,
              hot(1, 0.35),
              temper(0.7),
            )
        else if (!stage) {
          for (const z of N)
            f.hose(
              [
                port(z),
                [s * 0.118, 0.026, z + 0.006],
                [s * 0.126, 0.012, z + (z < 0 ? 0.02 : 0.01)],
                [s * 0.13, 0.008, z < 0 ? -0.02 : 0.066],
              ],
              0.0085,
              IRON,
              7,
              4,
            )
          for (const [q, z] of [
            [0, 0.0],
            [1, 0.075],
          ])
            exhaust(
              f,
              [
                [s * 0.13, 0.008, z - 0.03],
                [s * 0.14, fall(z) + 0.018, z + 0.02],
                [s * 0.172, fall(z + 0.05) + 0.022, z + 0.055],
                [s * (0.21 + q * 0.004), fall(z + 0.07) + 0.022, z + 0.09],
              ],
              0.0135,
              hot(0.8, 0.1),
            )
        } else {
          const y = fall(0) + 0.0 - 0.022
          for (let k = 0; k < 4; k++) {
            const z = N[k]
            f.hose(
              [
                port(z),
                [s * 0.128, 0.044 + up, z + 0.002],
                [s * (0.165 + 0.004 * k), 0.036, z + 0.016],
                [s * edge, 0.012, z + 0.034],
                [s * edge, y - 0.012, Math.min(0.13, z + 0.07)],
              ],
              big ? 0.0115 : 0.0098,
              t =>
                glowing(
                  temper(big ? 0.35 + 0.65 * (1 - t) : 0.75 * (1 - t)),
                  0.8 * (1 - t),
                  'pipe',
                ),
              8,
              5,
            )
          }
          const r = big ? 0.021 : 0.0175
          exhaust(
            f,
            [
              [s * edge, y - 0.014, -0.02],
              [s * edge, y - 0.018, 0.1],
              [s * edge, y - 0.03, back - 0.07],
              [s * (edge + 0.004), y - 0.032, back + 0.03],
            ],
            r,
            big ? CHROME : hot(0.4, 0.05),
          )
          f.at(s * edge, y - 0.02, 0.14, BACK, 0, 0, () =>
            f.hoop(0, r * 1.22, 0.07, 0.002, big ? CHROME : STEEL, 14),
          )
        }
      },
    ),
  )
}
/** A scoop with two flaps, its mouth looks to the front. */
export function scoopTop(f, w, h, d, s = BLACK, flaps = 2) {
  f.box(0, 0.006, 0, w * 1.1, 0.012, d * 0.9, ALLOY, 0.003)
  // Sides as one curved plate, open in front.
  const side = [
    [-d * 0.5, 0.01],
    [d * 0.5, 0.01],
    [d * 0.46, h * 0.62],
    [d * 0.2, h * 1.05],
    [-d * 0.38, h * 1.18],
    [-d * 0.55, h * 1.12],
  ]
  f.both(k => f.at(k * w * 0.56, 0, 0, 0, -BACK, 0, () => f.plate(side, 0.004, s, 0)))
  const roof = side.slice(1).map(([z, y]) => [z, y])
  for (let k = 0; k + 1 < roof.length; k++) {
    const [a, b] = [roof[k], roof[k + 1]]
    const q = [
      [w * 0.58, a[1], a[0]],
      [w * 0.58, b[1], b[0]],
      [-w * 0.58, b[1], b[0]],
      [-w * 0.58, a[1], a[0]],
    ]
    f.face(q, s)
    f.face(q.map(v => [v[0], v[1] - 0.004, v[2]]).reverse(), SOOT)
  }
  for (let k = 0; k < flaps; k++) {
    const r = (w * 0.5) / flaps
    f.at((k - (flaps - 1) / 2) * r * 2.15, h * 0.62, -d * 0.44, BACK, 0, 0, () => {
      f.drum(0, r * 0.86, 0.004, ALLOY, 14)
      f.hoop(0, r * 1.03, 0.012, 0.004, CHROME, 16)
    })
  }
  f.rod([-w * 0.56, h * 0.62, -d * 0.45], [w * 0.56, h * 0.62, -d * 0.45], 0.0022, STEEL, 6)
  f.box(0, h * 0.62, -d * 0.4, w * 1.1, h * 1.0, 0.002, SOOT)
}

// ---- electric ----
const CELL = stuff('#1c1f24', 0.4, 0.2)
/** Batteries along the shoulder of the body, above the number. */
function battery(f, side, stage) {
  const { hull, number } = f.places
  const y1 = hull.y1 - 0.004
  const y0 = Math.max(number.y1 + 0.004, y1 - 0.05)
  const h = y1 - y0
  let z0 = Math.max(hull.z0 + 0.26, -0.13)
  let z1 = hull.z1 - 0.1
  // The mast of the pennant stands on one side: the batteries keep to its longer half.
  const { pole } = f.plan
  if (pole?.side === side && pole.y > y0 - 0.2 && pole.z > z0 - 0.012 && pole.z < z1 + 0.045) {
    if (pole.z - z0 > z1 - pole.z) z1 = pole.z - (stage >= 2 ? 0.05 : 0.016)
    else z0 = pole.z + 0.016
  }
  const deep = stage >= 3 ? 0.046 : 0.03
  const x = side * (hull.w + deep / 2 - 0.002)
  const n = Math.max(
    2,
    Math.round((stage >= 3 ? 5 : stage >= 2 ? 4 : 3) * Math.min(1, (z1 - z0) / 0.36)),
  )
  const one = (z1 - z0) / n
  f.box(
    side * (hull.w + 0.002),
    y0 + h / 2,
    (z0 + z1) / 2,
    0.008,
    h * 1.02,
    z1 - z0 + 0.012,
    DARK,
    0.002,
  )
  for (let k = 0; k < n; k++) {
    const z = z0 + one * (k + 0.5)
    f.box(x, y0 + h / 2, z, deep, h * 0.92, one * 0.88, CELL, 0.004)
    f.box(x + side * deep * 0.5, y0 + h * 0.72, z, 0.0016, h * 0.14, one * 0.62, ORANGE)
    f.box(x + side * deep * 0.5, y0 + h * 0.34, z + one * 0.28, 0.0016, h * 0.12, 0.008, LAMP)
    if (stage >= 3) f.box(x, y0 + h * 0.98, z, deep * 0.5, 0.004, one * 0.5, ALLOY, 0.001)
  }
  // A thick orange cable goes over the shoulder into the lid.
  if (stage >= 2)
    f.hose(
      [
        [x, y0 + h * 0.6, z1],
        [x + side * 0.004, y0 + h * 0.9, z1 + 0.026],
        f.plan.ram
          ? [side * (hull.w - 0.006), hull.y1 - 0.006, z1 + 0.036]
          : [side * (hull.w - 0.004), hull.y1 + 0.012, z1 + 0.034],
      ],
      0.0056,
      ORANGE,
      7,
      5,
    )
}
/** A round motor lying across, with fins and copper at both ends. */
export function motor(f, r, w, glow) {
  f.at(0, r, 0, 0, 0, BACK, () => {
    f.drum(0, r * 0.9, w * 0.66, ALLOY, 24, 0.002)
    const n = f.detail > 1 ? 9 : 5
    for (let k = 0; k < n; k++)
      f.hoop(((k / (n - 1)) * 2 - 1) * w * 0.27, r, 0.0032, r * 0.2, STEEL, 24)
    f.both(s => {
      f.torus(s * w * 0.375, r * 0.68, r * 0.24, glowing(COPPER, glow, 'coil'), 26, 8)
      f.drum(s * w * 0.45, r * 0.94, w * 0.05, DARK, 24, 0.002)
      f.drum(s * w * 0.485, r * 0.4, w * 0.04, STEEL, 16, 0.002)
      f.at(0, s * w * 0.475, 0, s < 0 ? Math.PI : 0, 0, 0, () =>
        f.bolts(0, r * 0.78, 8, 0.0036, STEEL),
      )
    })
  })
  f.box(0, r * 0.16, 0, w * 0.7, r * 0.34, r * 1.9, DARK, 0.004)
  f.box(0, r * 2, 0, w * 0.3, r * 0.3, r * 0.8, BLACK, 0.004)
}
/** Three orange cables side by side. points: [height, depth]. */
function phases(f, apart, r, points) {
  for (let k = -1; k < 2; k++)
    f.hose(
      points.map(([y, z]) => [k * apart, y, z]),
      r,
      ORANGE,
      8,
      5,
    )
}
function electric(body, lid, deck, stage) {
  if (!stage) return
  const own = { line: 'engine', where: 'top' }
  const side = s => ({
    ...own,
    where: s < 0 ? 'left' : 'right',
    title: 'Battery',
    mass: 1.1,
    breaks: 5,
  })
  body.part('battery-left', side(-1), () => battery(body, -1, stage))
  if (stage >= 2) body.part('battery-right', side(1), () => battery(body, 1, stage))
  const f = lid
  const { lid: l, roof, free } = f.places
  const how = f.plan
  // Two windows in the lid with the windings behind bars. They lie outside of the
  // scoop; when bottles lie there, they lie behind it.
  const wide = 0.036 * roof
  const x = how.beside
    ? Math.min(0.07 * roof, how.inner - wide - 0.006)
    : Math.min((how.blown ? 0.141 : 0.125) * roof, l.w - 0.019 - wide)
  const from = (how.beside && how.scoop ? free + 0.13 * roof : Math.max(l.z0, free - 0.02)) + 0.034
  const long = Math.min(0.2 * roof, how.clear - from - 0.02 * roof)
  const longest = long
  const hidden = (stage === 2 && how.beside) || (how.blown && x - wide < 0.1 * roof)
  if (stage < 3 && !hidden && long > 0.04)
    f.part('coils', { ...own, title: 'Coils', mass: 0.8, breaks: 8 }, () =>
      f.both(s =>
        f.onLid(
          Math.min(l.z0 + (l.z1 - l.z0) * 0.61, how.clear - 0.012 * roof - long / 2),
          () =>
            f.at((s * x) / roof, 0, 0, 0, 0, 0, () => {
              const long = longest / roof
              f.box(0, 0.001, 0, 0.07, 0.006, long + 0.02, DARK, 0.002)
              f.box(0, 0.0035, 0, 0.056, 0.004, long + 0.004, SOOT)
              const n = f.detail > 1 ? 9 : 5
              for (let k = 0; k < n; k++)
                f.at(0, -0.003, (k / (n - 1) - 0.5) * long * 0.9, 0, 0, BACK, () =>
                  f.drum(0, 0.0115, 0.05, glowing(COPPER, 0.5, 'coil'), 9),
                )
              for (let k = 0; k < 3; k++) f.box((k - 1) * 0.02, 0.0095, 0, 0.004, 0.003, long, DARK)
            }),
          roof,
        ),
      ),
    )
  if (stage === 2)
    for (const [name, z] of [
      ['motor-front', -0.5],
      ['motor-back', 0.5],
    ])
      deck.part(name, { ...own, title: 'Motor', mass: 1.8, breaks: 8 }, () =>
        deck.onLid(
          how.engine + z * how.apart,
          () => {
            motor(deck, 0.031, 0.15, 0.6)
            phases(deck, 0.018, 0.0046, [
              [0.067, 0.008],
              [0.064, 0.026],
              [0.036, 0.042],
              [0.003, 0.05],
            ])
          },
          roof,
        ),
      )
  if (stage === 3)
    deck.part('motor', { ...own, title: 'Race motor', mass: 3.4, breaks: 9 }, () =>
      deck.onLid(
        how.engine,
        () => {
          const narrow = how.beside ? 0.222 : 0.25
          deck.box(0, 0.002, 0.024, narrow, 0.01, 0.205, BLACK, 0.003)
          motor(deck, 0.056, 0.21, 0.95)
          // The controller behind it: a finned box, three fat cables in, one out to
          // the batteries on each side.
          deck.box(0, 0.02, 0.095, 0.15, 0.03, 0.05, DARK, 0.004)
          const n = deck.detail > 1 ? 11 : 6
          for (let k = 0; k < n; k++)
            deck.box((k / (n - 1) - 0.5) * 0.138, 0.04, 0.1, 0.0032, 0.014, 0.036, ALLOY)
          phases(deck, 0.026, 0.0072, [
            [0.12, 0.014],
            [0.12, 0.044],
            [0.085, 0.07],
            [0.036, 0.078],
          ])
          deck.both(s => {
            deck.hose(
              [
                [s * 0.074, 0.02, 0.095],
                [s * 0.1, 0.018, 0.094],
                [s * (narrow / 2 - 0.004), 0.012, 0.076],
                [s * (narrow / 2 - 0.004), -0.004, 0.05],
              ],
              0.0072,
              ORANGE,
              8,
              5,
            )
            deck.at(s * 0.076, 0.02, 0.095, 0, 0, BACK, () => deck.drum(0, 0.0105, 0.01, BLACK, 10))
          })
        },
        roof,
      ),
    )
}

/** The engine of a build. `lid` collects what stands on the lid. */
/** top: what stands above the lid on the frame of the rover. */
export function engines(body, lid, top, build) {
  const own = { line: 'engine', where: 'top' }
  if (build.engine === 'electric') return electric(body, lid, top, build.stage)
  const { roof } = top.places
  // The middle of the engine, and its size.
  top.zc = top.plan.engine
  top.k = roof
  const { y, z } = top.places.onLid(top.zc)
  const make = { petrol, diesel, v8 }[build.engine]
  const capped = top.plan.blown || top.plan.perched
  top.grown(0, y, z, roof, () => {
    if (make) make(top, build.stage, own, capped)
    else vee(top, build, own, capped, { well, pulley, belt, fan, trumpet, scoopTop, exhaust, hot })
  })
  if (top.plan.cooler) cooler(body, own)
}
