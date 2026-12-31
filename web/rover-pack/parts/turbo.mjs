// Turbines, fuel and air: what makes the fire.
import {
  BLACK,
  BRAID,
  BURNT,
  CHROME,
  DARK,
  GOLD,
  IRON,
  SOOT,
  STEEL,
  bell,
  glowing,
} from './metal.mjs'
import { stuff } from './forge.mjs'

const BACK = Math.PI / 2
// Rings and cans behind the mouth; the mouth itself is rounder.
const SIDES = 28

// The wheel that spins behind the flame.
const BLADE = stuff('#3b3b3f', 0.42, 0.75)
function wheel(f, y, r, n, s = BLADE) {
  f.lathe(
    [
      [y - 0.012, r * 1.02],
      [y - 0.011, 0.001],
    ],
    SOOT,
    20,
    { open: true },
  )
  f.at(0, y, 0, 0, 0, 0, () =>
    f.spin('turbine', 'y', () => {
      f.blades(n, r * 0.26, r * 0.95, r * 0.4, 0.75, s)
      f.lathe(
        [
          [-0.006, r * 0.32],
          [0.006, r * 0.3],
          [0.016, r * 0.2],
          [0.024, r * 0.05],
        ],
        glowing(BURNT, 0.4),
        12,
      )
      // One dark mark on the nose, so that the eye can see it turn.
      f.box(r * 0.17, 0.012, 0, r * 0.1, 0.012, r * 0.09, BLACK)
    }),
  )
}

/** A can with ribs, bolts and a throat: the body of a turbine along +y. */
function can(f, r, long, { shell = BURNT, ribs = 3, crowd = false } = {}) {
  f.drum(0.004, r * 1.14, 0.008, IRON, SIDES, 0.002)
  // Between four of them nobody sees the bolts.
  if (!crowd) f.bolts(0.008, r * 1.06, 8, 0.0042, STEEL)
  f.lathe(
    [
      [0.006, r * 0.97],
      [long * 0.62, r],
      [long * 0.8, r * 0.93],
      [long * 0.94, r * 0.72],
      [long * 1.02, r * 0.66],
    ],
    shell,
    SIDES,
    { open: true },
  )
  for (let k = 0; k < ribs; k++)
    f.drum(
      long * (0.2 + (0.42 * k) / Math.max(1, ribs - 1)),
      r * 1.045,
      long * 0.05,
      STEEL,
      SIDES,
      0.0012,
    )
}

/** A small turbo: a snail of cast metal around a short bell. */
function snail(f, side, r) {
  const n = [8, 12, 18, 30][f.detail]
  const points = []
  for (let k = 0; k <= n; k++) {
    const t = k / n
    const a = side * (0.9 + t * 5.1)
    const q = r * (0.98 + 0.16 * t)
    points.push([Math.sin(a) * q, 0.03 + 0.004 * t, Math.cos(a) * q])
  }
  // It leaves the circle and goes back into the body.
  const end = points.at(-1)
  const a = side * 6
  for (const [q, y] of [
    [0.4, 0.028],
    [0.72, 0.012],
    [0.8, -0.012],
  ])
    points.push([end[0] + Math.cos(a) * side * r * q, y, end[2] - Math.sin(a) * side * r * q])
  f.tube(points, t => r * (0.2 + 0.3 * Math.min(1, t * 1.1)), BURNT, 11)
  f.drum(0.004, r * 1.1, 0.009, IRON, SIDES, 0.002)
  f.lathe(
    [
      [0.004, r * 0.98],
      [0.05, r * 0.94],
      [0.058, r * 0.84],
      [0.062, r * 0.7],
    ],
    BURNT,
    SIDES,
    { open: true },
  )
  f.drum(0.053, r * 0.99, 0.007, STEEL, SIDES, 0.0015)
  f.bolts(0.056, r * 0.9, 7, 0.0038, GOLD)
}

/** One turbine on the tail. Its mouth goes to `f.nozzles`. */
function turbine(
  f,
  x,
  y,
  { r, long, lip, throat = r * 0.62, reach, kind = 'can', ring, crowd, power = 1 },
) {
  f.at(x, y, 0, BACK, 0, 0, () => {
    if (kind === 'snail') snail(f, x > 0.001 ? -1 : 1, r)
    else can(f, r, long, crowd ? { crowd, ribs: 1 } : {})
    const bellLong = reach - long * 0.9
    f.at(0, long * 0.9, 0, 0, 0, 0, () => {
      bell(f, { throat, lip, long: bellLong, from: 0.1 })
      if (ring) {
        // Ring burner: a hoop of small jets on three arms.
        const y2 = bellLong * 0.62
        f.torus(y2, lip * 0.56, 0.0042, glowing(DARK, 0.95), 18, 5)
        for (let k = 0; k < 3; k++) {
          const a = 0.5 + (k * Math.PI * 2) / 3
          const p = q => [Math.sin(a) * q, y2, Math.cos(a) * q]
          f.rod(p(lip * 0.56), p(lip * 0.93), 0.0026, STEEL, 5)
        }
      }
    })
    wheel(f, long * 0.96, throat * 0.98, 9)
    // Two hoops hold the big bells.
    if (ring)
      for (const t of [0.35, 0.72])
        f.hoop(
          long * 0.9 + bellLong * t,
          throat + (lip - throat) * Math.sqrt(t) + 0.0066,
          0.0055,
          0.005,
          STEEL,
        )
  })
  f.mouth(x, y, reach, lip * 0.92, power)
}

/** A jet engine on a short arm beside the body. */
function pod(f, side) {
  const { hull, back, middle } = f.places
  f.grown(side * hull.w, middle + 0.017, hull.z1 - 0.122, back, () => podAt(f, side))
}
function podAt(f, side) {
  const x = side * 0.067
  const [y, z] = [0, 0]
  const r = 0.047
  const shell = stuff('#2b2e33', 0.34, 0.25)
  f.at(side * 0.011, y, z + 0.1, 0, 0, 0, () => {
    f.box(0, 0.004, 0, 0.044, 0.016, 0.1, DARK, 0.004)
    f.box(side * -0.012, 0, 0, 0.008, 0.05, 0.13, IRON, 0.003)
  })
  f.at(x, y, z, BACK, 0, 0, () => {
    const turn = (rows, s, sides = SIDES) => f.lathe(rows, s, sides, { open: true })
    turn(
      [
        [0.014, r * 0.76],
        [0.004, r * 0.8],
        [0, r * 0.88],
        [0.003, r * 0.97],
        [0.013, r * 1.03],
      ],
      CHROME,
    )
    turn(
      [
        [0.013, r * 1.03],
        [0.045, r * 1.13],
        [0.1, r * 1.13],
        [0.145, r],
        [0.165, r * 0.86],
      ],
      shell,
    )
    f.drum(0.108, r * 1.15, 0.006, GOLD, SIDES, 0.001)
    turn(
      [
        [0.05, r * 0.72],
        [0.014, r * 0.76],
      ],
      SOOT,
      22,
    )
    f.at(0, 0.03, 0, 0, 0, 0, () =>
      f.spin('turbine', 'y', () => {
        f.blades(13, r * 0.2, r * 0.74, r * 0.36, -0.8, STEEL)
        f.lathe(
          [
            [-0.024, 0.0006],
            [-0.016, r * 0.12],
            [0, r * 0.24],
          ],
          BLACK,
          12,
        )
        f.box(r * 0.1, -0.012, 0, 0.004, 0.012, 0.003, GOLD)
      }),
    )
    turn(
      [
        [0.046, r * 0.76],
        [0.047, 0.001],
      ],
      SOOT,
      14,
    )
    f.at(0, 0.158, 0, 0, 0, 0, () =>
      bell(f, { throat: r * 0.66, lip: r * 0.96, long: 0.082, from: 0.15 }),
    )
    wheel(f, 0.17, r * 0.64, 7)
  })
  f.mouth(x, y, z + 0.24, r * 0.86, 0.75)
}

/** Fuel line with braid from the body to a turbine. */
export function line(f, points, r = 0.0052) {
  f.hose(points, r, BRAID, 7, 5)
  f.at(...points.at(-1), 0, 0, 0, () => f.drum(0, r * 1.7, r * 2.2, GOLD, 6))
}

function cradle(f, w, y0, y1, z, r) {
  const c = [
    [-w, y0, z],
    [w, y0, z],
    [w, y1, z],
    [-w, y1, z],
  ]
  for (let k = 0; k < 4; k++) f.rod(c[k], c[(k + 1) % 4], r, STEEL, 8)
  for (const [x, y] of c) f.rod([x, y, z], [x, y, -0.006], r * 0.9, STEEL, 8)
}

const own = { line: 'turbine', where: 'back' }
export function turbines(f, level) {
  const { back, middle, rear } = f.places
  // The models are drawn for a plate whose middle is 0.335 m high.
  f.grown(0, middle - 0.335 * back, rear.z - 0.003, back, () => tail(f, level))
  if (level < 5) return
  f.both(s =>
    f.part(
      s < 0 ? 'pod-left' : 'pod-right',
      { ...own, title: 'Pod turbine', mass: 1.7, breaks: 5.2, where: s < 0 ? 'left' : 'right' },
      () => pod(f, s),
    ),
  )
}
function tail(f, level) {
  const one = (name, title, mass, make) => f.part(name, { ...own, title, mass, breaks: 5.2 }, make)
  const fuel = (s, points) =>
    line(
      f,
      points.map(([x, y, z]) => [s * x, y, z]),
    )
  if (level === 1)
    one('turbine-1', 'Turbine', 1.1, () => {
      turbine(f, 0, 0.352, {
        r: 0.056,
        long: 0.062,
        lip: 0.052,
        throat: 0.036,
        reach: 0.118,
        kind: 'snail',
      })
      fuel(-1, [
        [0.105, 0.43, -0.004],
        [0.1, 0.436, 0.03],
        [0.062, 0.422, 0.046],
        [0.032, 0.4, 0.04],
      ])
    })
  if (level === 2)
    f.both(s =>
      one(s < 0 ? 'turbine-1' : 'turbine-2', 'Turbine', 1, () => {
        turbine(f, s * 0.096, 0.348, {
          r: 0.055,
          long: 0.062,
          lip: 0.053,
          throat: 0.037,
          reach: 0.124,
          kind: 'snail',
        })
        fuel(s, [
          [0.014, 0.424, -0.004],
          [0.016, 0.432, 0.03],
          [0.042, 0.422, 0.045],
          [0.066, 0.4, 0.04],
        ])
      }),
    )
  if (level === 3)
    f.both(s =>
      one(s < 0 ? 'turbine-1' : 'turbine-2', 'Big turbine', 2.1, () => {
        turbine(f, s * 0.103, 0.336, {
          r: 0.068,
          long: 0.085,
          lip: 0.086,
          throat: 0.046,
          reach: 0.182,
        })
        fuel(s, [
          [0.012, 0.42, -0.004],
          [0.014, 0.43, 0.034],
          [0.05, 0.43, 0.052],
          [0.074, 0.4, 0.05],
        ])
        fuel(s, [
          [0.012, 0.25, -0.004],
          [0.014, 0.244, 0.034],
          [0.05, 0.246, 0.052],
          [0.072, 0.27, 0.05],
        ])
      }),
    )
  if (level < 4) return
  const big = level > 4
  const [dx, dy, mid] = big ? [0.077, 0.0715, 0.32] : [0.073, 0.068, 0.322]
  const w = big ? 0.158 : 0.147
  f.part('turbine-frame', { ...own, title: 'Turbine frame', mass: 1.2, breaks: 7 }, () => {
    const z = 0.05
    const [a, b] = [mid - dy * 2.02, mid + dy * 2]
    cradle(f, w, a, b, z, big ? 0.0082 : 0.007)
    f.rod([0, a, z], [0, b, z], 0.005, STEEL, 6)
    f.rod([-w, mid, z], [w, mid, z], 0.005, STEEL, 6)
    f.box(0, mid, 0.003, w * 1.9, dy * 3.7, 0.008, DARK, 0.002)
    // The fuel cross in the middle feeds all four.
    f.at(0, mid, z + 0.006, BACK, 0, 0, () => {
      f.drum(0, 0.017, 0.022, GOLD, 12, 0.002)
      f.bolts(0.011, 0.011, 6, 0.0026, STEEL)
    })
    f.both(s => {
      for (const v of [-1, 1])
        f.hose(
          [
            [s * 0.01, mid + v * 0.01, z + 0.01],
            [s * 0.022, mid + v * 0.019, z + 0.016],
            [s * dx * 0.55, mid + v * dy * 0.5, z + 0.008],
          ],
          0.0045,
          BRAID,
          6,
          4,
        )
    })
  })
  let k = 0
  for (const v of [1, -1])
    f.both(s =>
      one('turbine-' + ++k, big ? 'Afterburner' : 'Turbine', big ? 1.6 : 1.2, () =>
        turbine(f, s * dx, mid + v * dy, {
          r: big ? 0.06 : 0.055,
          long: big ? 0.082 : 0.07,
          lip: big ? 0.0675 : 0.058,
          throat: big ? 0.043 : 0.037,
          reach: big ? 0.19 : 0.142,
          ring: big,
          crowd: true,
        }),
      ),
    )
}
