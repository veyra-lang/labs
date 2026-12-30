// Fuel tanks and air intakes: what feeds the turbines.
import {
  ALLOY,
  BLACK,
  BRAID,
  BRASS,
  CARBON,
  CHROME,
  DARK,
  GOLD,
  RED,
  RUBBER,
  SOOT,
  STEEL,
  WHITE,
} from './metal.mjs'
import { stuff } from './forge.mjs'
import { plateMoves, scoopTop } from './engines.mjs'

const BACK = Math.PI / 2
const BLUE = stuff('#1457c8', 0.3, 0.45)
const BOTTLE = stuff('#c9ced2', 0.24, 0.75)

/** A gas bottle along +y from 0 to `h`, its valve at the top. */
function bottle(f, r, h, s = BLUE, band = WHITE) {
  f.lathe(
    [
      [0, 0],
      [r * 0.12, r * 0.6],
      [r * 0.5, r * 0.92],
      [r * 0.9, r],
      [h - r * 1.2, r],
      [h - r * 0.7, r * 0.93],
      [h - r * 0.2, r * 0.6],
      [h, r * 0.3],
    ],
    s,
    20,
    { open: true },
  )
  f.hoop(h * 0.52, r * 1.012, h * 0.13, r * 0.05, band, 20)
  f.drum(h + r * 0.16, r * 0.34, r * 0.4, BRASS, 10, r * 0.05)
  f.box(0, h + r * 0.6, 0, r * 1.05, r * 0.22, r * 0.22, RED, r * 0.08)
}
/** A strap around a lying thing: a hoop with a buckle. */
function strap(f, y, r, w = 0.011) {
  f.hoop(y, r * 1.05, w, r * 0.06, BLACK, 20)
  f.box(r * 1.04, y, 0, r * 0.18, w * 1.25, r * 0.5, STEEL, 0.001)
}
/** A small round instrument looking along +y. */
function gauge(f, r = 0.012) {
  f.drum(0, r, 0.008, CHROME, 16, 0.0015)
  f.drum(0.0045, r * 0.82, 0.001, WHITE, 16)
  f.at(0, 0.0055, 0, 0, 0.7, 0, () => f.box(0, 0, r * 0.3, r * 0.12, 0.0006, r * 0.8, RED))
}

const own = { line: 'tank', where: 'top' }
export function tanks(body, lid, build) {
  const n = build.tank
  if (!n || !build.turbine) return
  const { lid: l, roof, hull } = lid.places
  // Bottles lie across the back of the lid, in front of the number plate. Beside
  // a big engine they lie along both sides.
  const engine = build.engine !== 'electric' || build.stage >= 3 || build.intake >= 4
  const z = l.z1 - (plateMoves(build) ? 0.084 : 0.072) * roof
  if (n < 4 && !(engine && n > 1)) {
    const list = n === 1 ? [0] : plateMoves(build) ? [-0.054, 0] : [-0.03, 0.024]
    list.forEach((dz, k) =>
      lid.part('bottle-' + (k + 1), { ...own, title: 'Fuel bottle', mass: 1.1, breaks: 5 }, () =>
        lid.onLid(
          z + dz * roof,
          () => {
            const r = n === 1 ? 0.0265 : 0.0235
            const long = 0.285
            lid.at(-long / 2, r + 0.004, 0, 0, 0, -BACK, () => {
              bottle(lid, r, long, k ? BOTTLE : BLUE)
              for (const t of [0.24, 0.78]) strap(lid, long * t, r)
            })
            lid.both(s => {
              lid.box(s * 0.078, 0.004, 0, 0.022, 0.01, r * 2.5, DARK, 0.002)
            })
            lid.hose(
              [
                [long / 2 + 0.008, r + 0.004, 0],
                [long / 2 + 0.022, r + 0.008, 0.012],
                [long / 2 + 0.018, r - 0.006, 0.04 - dz],
                [0.12, -0.004, 0.07 - dz],
              ],
              0.0046,
              BRAID,
              7,
              5,
            )
          },
          roof,
        ),
      ),
    )
  } else
    lid.both(s =>
      lid.part(
        (n < 4 ? 'bottle-' : 'rack-') + (s < 0 ? 'left' : 'right'),
        n < 4
          ? { ...own, title: 'Fuel bottle', mass: 1.2, breaks: 5 }
          : { ...own, title: 'Pressure rack', mass: 2.4, breaks: 6 },
        () => rack(lid, s, n < 4 ? 1 : 3),
      ),
    )
  if (n >= 3)
    body.both(s =>
      body.part(
        s < 0 ? 'saddle-left' : 'saddle-right',
        { ...own, title: 'Saddle tank', mass: 1.8, breaks: 5, where: s < 0 ? 'left' : 'right' },
        () => saddle(body, s, hull),
      ),
    )
}
// Three bottles on each side of the lid, valves to the back.
function rack(f, s, count) {
  let from = []
  const { lid: l, roof } = f.places
  const long = 0.235
  f.onLid(
    l.z1 - 0.036 - (long / 2) * roof,
    () => {
      const x = Math.min(0.163, (l.w - 0.03) / roof)
      const r = count > 1 ? 0.0215 : 0.0245
      const spots =
        count > 1
          ? [
              [x - r * 1.03, r + 0.008],
              [x + r * 1.03, r + 0.008],
              [x, r * 2.8 + 0.008],
            ]
          : [[x, r + 0.008]]
      const end = long / 2 + 0.015
      from = [
        f.point(s * (x - r), r + 0.008, end + 0.004),
        f.point(s * (x - r * 1.2), 0.016, end + 0.02),
      ]
      if (count === 1) {
        f.at(s * x, r + 0.008, -long / 2, BACK, 0, 0, () => {
          bottle(f, r, long, s < 0 ? BLUE : BOTTLE)
          for (const t of [0.22, 0.76]) strap(f, long * t, r)
        })
        for (const q of [-0.28, 0.26])
          f.box(s * x, 0.004, long * q, r * 2.5, 0.01, 0.02, DARK, 0.002)
        return
      }
      spots.forEach(([a, b], k) =>
        f.at(s * a, b, -long / 2, BACK, 0, 0, () => bottle(f, r, long, k === 2 ? BOTTLE : BLUE)),
      )
      // Two frames hold them.
      for (const z of [-long * 0.32, long * 0.26]) {
        f.box(s * x, 0.004, z, r * 4.6, 0.008, 0.012, STEEL, 0.002)
        f.both(k =>
          f.rod(
            [s * x + k * r * 2.25, 0.004, z],
            [s * x + k * r * 1.18, r * 4, z],
            0.0032,
            STEEL,
            6,
          ),
        )
        f.box(s * x, r * 4 + 0.001, z, r * 2.6, 0.006, 0.012, STEEL, 0.002)
      }
      // Valves joined by a pipe, with a gauge one can read from behind.
      f.hose(
        [...spots, spots[0]].map(([a, b]) => [s * a, b, end + 0.004]),
        0.0032,
        BRASS,
        6,
        3,
      )
      f.at(s * x, r * 1.7, end + 0.01, BACK, 0, 0, () => gauge(f, 0.0125))
    },
    roof,
  )
  // A braided hose over the tail, beside the brake light, to the turbines.
  const { brake, rear, tail } = f.places
  const out = s * (brake.w + 0.009)
  f.hose(
    [
      ...from,
      [out, f.places.edge + 0.012, l.z1 - 0.002],
      [out, brake.y1 - 0.004, tail(brake.y1) + 0.012],
      [out, brake.y0 - 0.02, rear.z + 0.013],
      [s * rear.w * 0.7, rear.y1 - 0.045, rear.z + 0.016],
      [s * rear.w * 0.6, rear.y1 - 0.07, rear.z + 0.002],
    ],
    0.0048,
    BRAID,
    7,
    4,
  )
}
// A long tank along the side, over the wheels and under the number.
function saddle(f, s, hull) {
  const { arch, number } = f.places
  const r = 0.0275
  const y = Math.max(arch.y + r * 0.5, Math.min(number.y0 + 0.004, arch.y + r + 0.01))
  const x = s * (hull.w + r * 0.9)
  const z0 = hull.z0 + (hull.z1 - hull.z0) * 0.26
  const z1 = hull.z1 - 0.045
  const long = z1 - z0
  f.at(x, y, z0, BACK, 0, 0, () => {
    f.lathe(
      [
        [0, 0],
        [0.004, r * 0.55],
        [0.012, r * 0.86],
        [0.026, r],
        [long - 0.026, r],
        [long - 0.012, r * 0.86],
        [long - 0.004, r * 0.55],
        [long, 0],
      ],
      BOTTLE,
      22,
      { open: true },
    )
    for (const t of [0.2, 0.5, 0.8]) strap(f, long * t, r, 0.013)
    f.drum(long + 0.004, 0.009, 0.012, GOLD, 8, 0.002)
  })
  // The filler cap on top, and a braided line to the turbines.
  f.at(x, y + r * 0.9, z0 + long * 0.33, 0, 0, 0, () => {
    f.drum(0.004, 0.013, 0.012, CHROME, 16, 0.002)
    f.box(0, 0.012, 0, 0.02, 0.004, 0.005, RED, 0.001)
  })
  f.hose(
    [
      [x, y, z1 + 0.008],
      [x - s * 0.004, y + 0.002, z1 + 0.03],
      [s * (hull.w - 0.03), y + 0.012, hull.z1 + 0.012],
      [s * 0.17, y + 0.03, hull.z1 + 0.012],
    ],
    0.0052,
    BRAID,
    7,
    5,
  )
}

const air = { line: 'intake', where: 'top' }
export function intakes(body, lid, build, engineTop) {
  const n = build.intake
  if (!n || !build.turbine) return
  const { lid: l, roof, hull, free } = lid.places
  // The scoop stands behind the mast, in front of everything else on the lid.
  const room = free
  if (n < 4)
    lid.part('scoop', { ...air, title: 'Air scoop', mass: 0.7, breaks: 6 }, () =>
      lid.onLid(room + 0.062 * roof, () => scoop(lid), roof),
    )
  else
    lid.part('blower', { ...air, title: 'Blower', mass: 2.6, breaks: 8 }, () => {
      const place = make =>
        engineTop
          ? lid.grown(0, engineTop.y, engineTop.z, engineTop.k, make)
          : lid.onLid(l.z0 + (l.z1 - l.z0) * 0.55, make, roof)
      place(() => blower(lid, engineTop ? 0.86 : 1))
    })
  if (n >= 2)
    body.both(s =>
      body.part(
        s < 0 ? 'duct-left' : 'duct-right',
        { ...air, title: 'Side duct', mass: 0.6, breaks: 4.5, where: s < 0 ? 'left' : 'right' },
        () => duct(body, s, hull),
      ),
    )
  if (n >= 3)
    body.both(s =>
      body.part(
        s < 0 ? 'ram-left' : 'ram-right',
        { ...air, title: 'Ram pipe', mass: 1.2, breaks: 5, where: s < 0 ? 'left' : 'right' },
        () => ram(body, s),
      ),
    )
}
// A low, smooth scoop that looks forward.
function scoop(f) {
  const w = 0.062
  const n = [4, 6, 10, 12][f.detail]
  const long = 0.12
  const rows = [3, 4, 7, 9][f.detail]
  const at = (u, v) => {
    // u across -1..1, v along 0 (mouth) .. 1 (tail)
    const h = 0.04 * Math.cos(v * 1.5) ** 1.1 + 0.001
    const wide = w * (1 - 0.35 * v * v)
    const up = Math.max(0, 1 - Math.abs(u) ** 3.2)
    return [u * wide, h * up, -long / 2 + v * long]
  }
  for (let q = 0; q < rows; q++)
    for (let k = 0; k < n; k++) {
      const u0 = (k / n) * 2 - 1
      const u1 = ((k + 1) / n) * 2 - 1
      const [v0, v1] = [q / rows, (q + 1) / rows]
      const quad = [at(u0, v0), at(u0, v1), at(u1, v1), at(u1, v0)]
      f.face(quad, CARBON)
    }
  // Lip, dark mouth and mesh.
  const lip = Array.from({ length: n + 1 }, (_, k) => {
    const p = at((k / n) * 2 - 1, 0)
    return [p[0] * 1.01, p[1] + 0.001, p[2]]
  })
  f.tube(lip, 0.0028, ALLOY, 6)
  f.at(0, 0, -long / 2 + 0.014, 0, 0, 0, () =>
    f.cap(
      [...lip].reverse().map(p => [p[0] * 0.97, p[1]]),
      0,
      -1,
      SOOT,
    ),
  )
  if (f.detail > 1)
    for (let k = -3; k <= 3; k++)
      f.rod(
        [k * 0.015, 0, -long / 2 + 0.008],
        [k * 0.015, 0.035, -long / 2 + 0.008],
        0.0011,
        STEEL,
        4,
      )
}
// A flared box on the side of the nose with a mesh in its mouth.
function duct(f, s, hull) {
  const { arch, number, axles } = f.places
  const y0 = Math.max(arch.y + 0.03, hull.y0 + 0.1)
  const y1 = Math.max(y0 + 0.1, Math.min(number.y1 - 0.02, hull.y1 - 0.06))
  const h = y1 - y0
  const z = Math.max(hull.z0 + 0.085, axles[0] - 0.02)
  f.at(s * hull.w, (y0 + y1) / 2, z, 0, 0, 0, () => {
    const out = s * 0.036
    const long = 0.105
    // The outer skin: open to the front, runs into the body at the back.
    const skin = [
      [out, h * 0.5, -long * 0.42],
      [out, -h * 0.5, -long * 0.55],
      [0, -h * 0.42, long * 0.5],
      [0, h * 0.42, long * 0.62],
    ]
    const back = p => [p[0] - s * 0.003, p[1], p[2]]
    f.face(s > 0 ? skin : [...skin].reverse(), CARBON)
    f.face((s > 0 ? [...skin].reverse() : skin).map(back), SOOT)
    for (const [a, b, up] of [
      [skin[0], skin[3], 1],
      [skin[1], skin[2], -1],
    ]) {
      const q = [a, b, [-s * 0.002, b[1], b[2]], [-s * 0.002, a[1], a[2]]]
      f.face(s * up > 0 ? [...q].reverse() : q, CARBON)
      f.face(s * up > 0 ? q : [...q].reverse(), SOOT)
    }
    f.tube(
      [[0, h * 0.5, -long * 0.42], skin[0], skin[1], [0, -h * 0.5, -long * 0.55]],
      0.003,
      ALLOY,
      6,
    )
    // Mesh.
    f.box(s * 0.017, 0, -long * 0.36, 0.034, h * 0.94, 0.002, SOOT)
    if (f.detail > 1)
      for (let k = -4; k <= 4; k++)
        f.box(s * 0.017, (k * h) / 9.6, -long * 0.39, 0.034, 0.0022, 0.0022, STEEL)
  })
}
// Two round mouths at the nose and a fat pipe along each shoulder to the tail.
function ram(f, s) {
  const { hull, rear, back } = f.places
  const r = 0.0275
  const x = s * (hull.w + r * 0.72)
  // The mouth stands off the body, so that all of it is open.
  const out = s * (hull.w + r * 1.3)
  const y = hull.y1 + 0.016
  const z = hull.z0 + 0.03
  const lead = t => (t < 0.08 ? CHROME : t > 0.9 ? RUBBER : ALLOY)
  const tail = f.places.tail(y)
  f.at(out, y, z, BACK, 0, 0, () => {
    f.lathe(
      [
        [0.03, r * 0.95],
        [-0.012, r * 1.3],
        [-0.018, r * 1.44],
        [-0.016, r * 1.49],
        [-0.012, r * 1.42],
        [0.02, r * 1.16],
        [0.05, r],
      ],
      ALLOY,
      24,
      { open: true },
    )
    f.lathe(
      [
        [0.027, 0.0005],
        [0.026, r],
      ],
      SOOT,
      16,
      { open: true },
    )
    if (f.detail > 1)
      for (let k = -2; k <= 2; k++) {
        const w = Math.sqrt(Math.max(0, 1.02 - (k * 0.42) ** 2)) * r
        f.rod([-w, 0.012, k * r * 0.42], [w, 0.012, k * r * 0.42], 0.0012, STEEL, 4)
        f.rod([k * r * 0.42, 0.0105, -w], [k * r * 0.42, 0.0105, w], 0.0012, STEEL, 4)
      }
  })
  f.hose(
    [
      [out, y, z + 0.04],
      [out, y, z + 0.06],
      [x, y, z + 0.2],
      [x, y - 0.002, hull.z1 - 0.2],
      [x, y - 0.012, tail - 0.06],
      [x - s * 0.006, y - 0.045, tail + 0.012],
      [s * (rear.w + 0.004), rear.y1 - 0.05 * back, rear.z + 0.026],
      [s * rear.w * 0.82, rear.y1 - 0.075 * back, rear.z + 0.004],
    ],
    r,
    lead,
    14,
    6,
  )
  for (const t of [0.3, 0.5, 0.7])
    f.at(x, y, z + (tail - z) * t, BACK, 0, 0, () => f.hoop(0, r * 1.09, 0.01, 0.003, BLACK, 18))
}
// The big one: a ribbed case, three butterflies in a scoop, and a belt that runs.
function blower(f, tall) {
  const h = 0.058 * tall
  f.box(0, 0.005, 0, 0.13, 0.012, 0.19, ALLOY, 0.003)
  // Case: round shoulders and ribs.
  f.at(0, 0.01 + h / 2, 0, BACK, 0, 0, () => {
    f.both(s => f.at(s * 0.026, 0, 0, 0, 0, 0, () => f.drum(0, h * 0.56, 0.17, ALLOY, 20, 0.004)))
    f.box(0, 0, 0, 0.055, 0.168, h * 1.1, ALLOY, 0.004)
    const n = f.detail > 1 ? 9 : 5
    for (let k = 0; k < n; k++)
      f.both(s =>
        f.at(s * 0.026, (k / (n - 1) - 0.5) * 0.15, 0, 0, 0, 0, () =>
          f.hoop(0, h * 0.62, 0.004, 0.006, CHROME, 20),
        ),
      )
  })
  // The drive at the front.
  const z = -0.106
  f.box(0, 0.01 + h / 2, -0.09, 0.1, h * 1.1, 0.012, BLACK, 0.004)
  const pull = (x, y, r) =>
    f.at(x, y, z, BACK, 0, 0, () =>
      f.spin('engine', 'y', () => {
        f.drum(0, r, 0.02, CHROME, 18, 0.002)
        for (let k = 0; k < 5; k++)
          f.at(0, 0, 0, 0, (k * Math.PI * 2) / 5, 0, () =>
            f.box(r * 0.55, -0.0105, 0, r * 0.34, 0.002, r * 0.28, BLACK, 0),
          )
      }),
    )
  pull(0, 0.01 + h / 2, 0.024)
  pull(0.02, -0.036, 0.018)
  f.both(s =>
    f.at((s > 0 ? 0.033 : -0.012) + 0.0, 0, z, 0, 0, s > 0 ? 0.13 : 0.32, () =>
      f.box(0, -0.002, 0, 0.0028, 0.085, 0.018, RUBBER),
    ),
  )
  // Teeth of the belt run over the wheel.
  f.at(0, 0.01 + h / 2, z, BACK, 0, 0, () =>
    f.spin('engine', 'y', () => {
      const n = f.detail > 1 ? 16 : 8
      for (let k = 0; k < n; k++)
        f.at(0, 0, 0, 0, (k * Math.PI * 2) / n, 0, () =>
          f.box(0.0252, 0, 0, 0.0026, 0.018, 0.0045, RUBBER),
        )
    }),
  )
  // Scoop with three butterflies that look forward.
  f.at(0, 0.014 + h * 1.08, 0.006, 0, 0, 0, () => {
    f.box(0, 0.004, 0, 0.085, 0.01, 0.13, ALLOY, 0.002)
    f.at(0, 0.004, 0, 0, 0, 0, () => scoopTop(f, 0.09, 0.05 * tall, 0.12, RED, 3))
  })
}
