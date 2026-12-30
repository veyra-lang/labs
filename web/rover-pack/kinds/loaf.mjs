// Loaf: a white bowl, a dark band with cameras around the front, a lid that
// climbs to a hump with the lidar on it. After the second delivery robot of
// Yandex (2020), by a picture that shows its front and left side.
import { climb } from '../kinds.mjs'

const O = { bow: [0.01, 0.012, 0.005] }
const SPLIT = 0.098
const RISE = [0.42, 0.478]
const up = z => 0.112 * climb(z, -0.33, 0.14)
const SIDE = [
  [0.135, 0.15, -0.286, 0.288, 0.075, 0.075, 0.72],
  [0.152, 0.17, -0.304, 0.306, 0.084, 0.084, 0.92],
  [0.185, 0.187, -0.32, 0.321, 0.09, 0.092],
  [0.235, 0.2055, -0.335, 0.335, 0.094, 0.1],
  [0.28, 0.217, -0.3445, 0.343, 0.096, 0.104],
  [0.34, 0.2235, -0.35, 0.348, 0.098, 0.107],
  [0.408, 0.225, -0.352, 0.35, 0.098, 0.108],
]
const HOOD = [
  [0.01, 0.0025],
  [0.024, 0.0105],
  [0.038, 0.0255],
  [0.049, 0.047],
  [0.0555, 0.073],
  [0.0585, 0.105],
  [0.0595, 0.14],
]

export const tub = (b, m, t) => {
  const { INK, wall } = t
  b.region = 0
  wall(
    b,
    [
      [0.108, 0.1, -0.23, 0.235, 0.05, 0.05, 0.5],
      [0.113, 0.128, -0.262, 0.265, 0.062, 0.062, 0.7],
      [0.136, 0.149, -0.285, 0.287, 0.074, 0.074],
    ],
    INK.black,
    { ...O, caps: 1 },
  )
  b.region = 1
  wall(
    b,
    [
      [0.1335, 0.144, -0.28, 0.282, 0.07, 0.07, 0.5],
      ...SIDE,
      t.inset(SIDE.at(-1), 0.003, 0.0015, 0.85),
    ],
    INK.shell,
    O,
  )
  // The dark band with its slanted end.
  b.region = 0
  const x = t.skinOf(SIDE, O.bow)
  const band = (y, w, f, r, end, d = 0.0022, shade = 1) => [y, w + d, f - d, end, r, 0.004, shade]
  const around = { bow: [0.01, 0.001, 0.0042] }
  wall(
    b,
    [
      band(0.2545, 0.2105, -0.339, 0.0945, -0.15, -0.002, 0.8),
      band(0.2565, 0.211, -0.3395, 0.0946, -0.149),
      band(0.28, 0.217, -0.3445, 0.096, -0.139),
      band(0.34, 0.2235, -0.35, 0.098, -0.113),
      band(0.388, 0.2247, -0.3516, 0.098, -0.092),
      band(0.3905, 0.2247, -0.3516, 0.098, -0.091, -0.002, 0.8),
    ],
    INK.grey,
    around,
  )
  for (const s of [-1, 1]) {
    t.patch(
      b,
      s,
      [
        [0.306, 0.262],
        [0.328, 0.262],
        [0.342, 0.382],
        [0.325, 0.382],
      ],
      x,
      INK.flag,
    )
    t.flank(b, s, 0.2275, 0.335, -0.165, () => {
      b.box(0, 0, 0, 0.026, 0.005, 0.026, 0.006, INK.black, 0.0015)
      t.lens(b, 0, 0.0015, 0, 0.0095)
    })
  }
  // The cameras stand on the front as in the picture: two high, two in the middle.
  const face = (sx, y, r) =>
    t.front(b, sx, y, -0.3622 + (0.36 - y) * 0.09, -0.07, () => t.lens(b, 0, 0, 0, r))
  face(0, 0.342, 0.0145)
  face(0, 0.296, 0.0095)
  for (const s of [-1, 1]) {
    b.at(s * 0.166, 0.362, -0.332, -Math.PI / 2, 0, 0, () =>
      b.at(0, 0, 0, 0, 0, -s * 0.62, () => t.lens(b, 0, -0.002, 0, 0.0125)),
    )
    t.front(b, s * m.lamps[0] * 0.78, m.lamps[1], -0.3605, -0.07, () =>
      b.at(0, 0, 0, 0, 0, s * 0.045, () => t.slot(b, 0.058, 0.0145)),
    )
  }
  t.mouth(b, [0.4105, 0.2225, -0.3495, SPLIT - 0.004, 0.0955, 0.007], 0.17, {
    bow: [0.01, 0, 0.003],
  })
  // The hump behind the lid.
  const start = b.count
  const bow = [0, 0.012, 0.003]
  const cut = r => [r[0], r[1], SPLIT, r[3], 0.006, r[5], r[6]]
  const row = [0.42, 0.2255, SPLIT, 0.3505, 0.006, 0.1085]
  b.region = 1
  wall(
    b,
    [cut(t.inset(row, -0.0095, 0.001, 0.9)), row, ...t.crown(row, HOOD).map(cut)],
    INK.shell,
    { bow, caps: 2 },
  )
  t.swell(b, start, RISE, up)
  // The neck and the lidar.
  const n = [12, 22, 32, 44][b.detail]
  b.region = 1
  b.at(0, m.mast.y, m.mast.z, 0, 0, 0, () => {
    b.lathe(
      [
        [-0.059, 0.069],
        [-0.043, 0.0595],
        [-0.02, 0.0545],
        [0.02, 0.05],
        [0.036, 0.0465],
        [0.041, 0.0435],
      ],
      INK.shell,
      n,
    )
    b.region = 0
    b.lathe(
      [
        [0.039, 0.042],
        [0.0415, 0.0435],
        [0.049, 0.0435],
        [0.051, 0.0405],
      ],
      INK.black,
      n,
    )
    b.lathe(
      [
        [0.05, 0.0365],
        [0.079, 0.0365],
      ],
      INK.smoke,
      n,
    )
    b.lathe(
      [
        [0.078, 0.0375],
        [0.0795, 0.0395],
        [0.09, 0.0395],
        [0.0935, 0.036],
      ],
      INK.black,
      n,
    )
  })
  b.region = 0
  t.brake(b, m, { z: 0.3655 })
  t.back(b, 0, 0.35, 0.3625, -0.05, () => {
    b.box(0, 0, 0, 0.05, 0.006, 0.024, 0.0115, INK.black, 0.002)
    t.lens(b, 0, 0.001, 0, 0.0085)
  })
  t.back(b, 0, 0.176, 0.3285, -0.42, () => {
    b.box(0, 0, 0, 0.15, 0.007, 0.034, 0.012, INK.grey, 0.002)
    if (b.detail)
      for (let i = -3; i <= 3; i++) b.box(i * 0.018, 0.004, 0, 0.006, 0.002, 0.02, 0.0025, INK.deep)
  })
  for (const s of [-1, 1]) {
    b.box(s * 0.176, 0.135, 0, 0.024, 0.032, 0.54, 0.011, INK.grey, 0.006)
    if (b.detail)
      for (const z of [-0.124, 0.124])
        t.flank(b, s, 0.188, 0.135, z, () => t.bolt(b, 0, 0.001, 0, 0.0075))
  }
  t.foot(b, m.pennant)
}

export const lid = (b, m, t) => {
  const { INK, wall } = t
  const start = b.count
  const bow = [0.01, 0, 0.003]
  const end = SPLIT - 0.0035
  const cut = r => [r[0], r[1], r[2], end, r[4], 0.006, r[6]]
  const row = [0.42, 0.2255, -0.3525, end, 0.0985, 0.006]
  b.region = 2
  wall(
    b,
    [
      cut(t.inset(row, -0.0065, 0.003, 0.7)),
      cut(t.inset(row, -0.004, 0.0004, 0.92)),
      row,
      ...t.crown(row, HOOD).map(cut),
    ],
    INK.shell,
    { bow, caps: 2 },
  )
  t.liner(b, cut(t.inset(row, -0.0065, 0.003)), 0.03, { bow })
  t.swell(b, start, RISE, up)
  return t.plate(b, m.lid.y + up(-0.04) - 0.001, -0.04)
}

export const rim = (b, m, t) => t.cap(b, m)
export const leg = (b, m, t) => t.trail(b, m, { from: 0.17, up: -0.035, motor: 0.028 })
