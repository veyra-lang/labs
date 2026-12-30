// Rookie: long, low and dark below, a white rim that climbs to the back, a black
// face around both corners and a pointed tower. After the first delivery robot of
// Yandex (2019), by a picture that shows its front and left side.
import { climb } from '../kinds.mjs'

const O = { bow: [0.012, 0.008, 0.004] }
// The line of the rim climbs by five centimetres.
const RISE = [0.25, 0.392]
const up = z => 0.052 * climb(z, -0.34, 0.2)
const SPLIT = 0.085
const SIDE = [
  [0.2345, 0.2, -0.331, 0.33, 0.085, 0.07, 0.7],
  [0.237, 0.205, -0.336, 0.335, 0.088, 0.073, 0.94],
  [0.262, 0.2115, -0.3435, 0.3415, 0.092, 0.076],
  [0.39, 0.219, -0.352, 0.35, 0.096, 0.08],
]

export const tub = (b, m, t) => {
  const { INK, wall } = t
  const start = b.count
  b.region = 0
  // The dark hull, narrow between the wheels.
  wall(
    b,
    [
      [0.104, 0.09, -0.235, 0.24, 0.05, 0.05, 0.5],
      [0.109, 0.122, -0.268, 0.272, 0.062, 0.06, 0.7],
      [0.128, 0.148, -0.292, 0.296, 0.072, 0.066, 0.9],
      [0.17, 0.168, -0.31, 0.313, 0.078, 0.07],
      [0.226, 0.2, -0.332, 0.331, 0.086, 0.071],
      [0.2345, 0.2045, -0.3355, 0.3345, 0.0875, 0.0725],
      [0.236, 0.2, -0.331, 0.33, 0.085, 0.07],
    ],
    INK.black,
    { ...O, caps: 1 },
  )
  b.region = 1
  wall(b, [...SIDE, t.inset(SIDE[3], 0.0025, 0.0015, 0.85)], INK.shell, O)
  // The black face: around the corners to a slanted end, a white line left below.
  b.region = 0
  const mask = (row, y, end) => [y, row[1] + 0.0022, row[2] - 0.0022, end, row[4], 0.004]
  wall(
    b,
    [
      [0.2595, 0.206, -0.338, -0.14, 0.09, 0.004, 0.8],
      mask([0, 0.2115, -0.3435, 0, 0.092], 0.2615, -0.139),
      mask([0, 0.2172, -0.3498, 0, 0.0948], 0.355, -0.1),
      mask([0, 0.2178, -0.3506, 0, 0.0952], 0.369, -0.094),
      [0.3705, 0.215, -0.348, -0.094, 0.0935, 0.004, 0.8],
    ],
    INK.glass,
    { bow: [0.012, 0.001, 0.0032] },
  )
  // At the back of each side a red panel with the same slant.
  const x = t.skinOf(SIDE, O.bow)
  for (const s of [-1, 1]) {
    t.patch(
      b,
      s,
      [
        [0.214, 0.262],
        [0.306, 0.262],
        [0.306, 0.372],
        [0.252, 0.372],
      ],
      x,
      INK.flag,
    )
    t.patch(
      b,
      s,
      [
        [0.194, 0.262],
        [0.208, 0.262],
        [0.246, 0.372],
        [0.232, 0.372],
      ],
      x,
      INK.black,
    )
  }
  // The deck behind the lid carries the tower.
  b.region = 1
  const cut = r => [r[0], r[1], SPLIT, r[3], 0.006, r[5], r[6]]
  const rim = [0.4, 0.2205, SPLIT, 0.3515, 0.006, 0.0815]
  const bow = [0, 0.008, 0.002]
  wall(
    b,
    [
      cut(t.inset(rim, -0.0065, 0.003, 0.75)),
      cut(t.inset(rim, -0.004, 0.0005, 0.93)),
      rim,
      ...t
        .crown(rim, [
          [0.009, 0.0035],
          [0.0225, 0.0165],
          [0.03, 0.028],
          [0.033, 0.037],
        ])
        .map(cut),
    ],
    INK.shell,
    { bow, caps: 2 },
  )
  b.region = 0
  const top = cut(t.inset(rim, 0.0325, 0.04))
  wall(b, [top, cut(t.inset(top, 0.0022, 0.0012)), cut(t.inset(top, 0.003, 0.004))], INK.black, {
    bow,
    caps: 2,
  })
  t.mouth(b, [0.392, 0.217, -0.35, SPLIT - 0.004, 0.0945, 0.007], 0.17, { bow: [0.012, 0, 0.002] })
  t.swell(b, start, RISE, up)
  b.region = 0
  // The tower: a fin that runs down to the back, a bright ring, a pointed cap.
  const y = m.mast.y - 0.002
  wall(
    b,
    [
      [y - 0.012, 0.062, 0.13, 0.312, 0.05, 0.03, 0.6],
      [y + 0.006, 0.0565, 0.134, 0.302, 0.05, 0.03],
      [y + 0.036, 0.049, 0.139, 0.275, 0.047, 0.03],
      [y + 0.07, 0.0445, 0.1445, 0.25, 0.043, 0.034],
      [y + 0.104, 0.0415, 0.1485, 0.233, 0.0405, 0.0385],
    ],
    INK.grey,
    { caps: 2 },
  )
  const n = [12, 22, 32, 44][b.detail]
  b.at(0, y + 0.102, 0.19, 0, 0, 0, () => {
    b.lathe(
      [
        [0, 0.0385],
        [0.004, 0.0395],
        [0.026, 0.0395],
        [0.03, 0.0385],
      ],
      INK.steel,
      n,
      0,
    )
    b.lathe(
      [
        [0.027, 0.036],
        [0.034, 0.036],
      ],
      INK.smoke,
      n,
      0,
    )
    b.lathe(
      [
        [0.033, 0.0415],
        [0.0355, 0.0455],
        [0.0395, 0.0455],
        [0.0665, 0.0165],
        [0.074, 0.0125],
        [0.082, 0.0115],
      ],
      INK.black,
      n,
    )
  })
  // Two slim lamps low in the face, cameras over them.
  for (const s of [-1, 1]) {
    t.front(b, s * m.lamps[0], m.lamps[1], -0.3622, -0.055, () =>
      b.at(0, 0, 0, 0, 0, s * 0.06, () => t.slot(b, 0.062, 0.013)),
    )
    t.front(b, s * 0.03, 0.352, -0.3645, -0.055, () => t.lens(b, 0, 0, 0, 0.0085))
    t.flank(b, s, 0.2195, 0.33, -0.165, () => t.lens(b, 0, -0.001, 0, 0.0095))
  }
  t.front(b, 0, 0.312, -0.3625, -0.055, () => t.lens(b, 0, 0, 0, 0.0125))
  t.brake(b, m, { z: 0.3585 })
  t.back(b, 0, 0.352, 0.3555, -0.05, () => {
    b.box(0, 0, 0, 0.05, 0.006, 0.024, 0.0115, INK.black, 0.002)
    t.lens(b, 0, 0.001, 0, 0.0085)
  })
  t.back(b, 0, 0.19, 0.3275, -0.36, () => {
    b.box(0, 0, 0, 0.15, 0.007, 0.034, 0.012, INK.grey, 0.002)
    if (b.detail)
      for (let i = -3; i <= 3; i++) b.box(i * 0.018, 0.004, 0, 0.006, 0.002, 0.02, 0.0025, INK.deep)
  })
  // The beams that carry the wheels.
  for (const s of [-1, 1]) {
    b.box(s * 0.172, 0.138, 0, 0.024, 0.032, 0.54, 0.011, INK.grey, 0.006)
    if (b.detail)
      for (const z of [-0.125, 0.125])
        t.flank(b, s, 0.184, 0.138, z, () => t.bolt(b, 0, 0.001, 0, 0.0075))
  }
  t.foot(b, m.pennant)
}

export const lid = (b, m, t) => {
  const { INK, wall } = t
  const start = b.count
  const bow = [0.012, 0, 0.002]
  const end = SPLIT - 0.004
  const cut = r => [r[0], r[1], r[2], end, r[4], 0.006, r[6]]
  const rim = [0.4, 0.2205, -0.3535, end, 0.0975, 0.006]
  b.region = 2
  wall(
    b,
    [
      cut(t.inset(rim, -0.0065, 0.003, 0.7)),
      cut(t.inset(rim, -0.004, 0.0005, 0.92)),
      rim,
      ...t
        .crown(rim, [
          [0.009, 0.0045],
          [0.0225, 0.0225],
          [0.03, 0.045],
          [0.0345, 0.075],
          [0.036, 0.11],
        ])
        .map(cut),
    ],
    INK.shell,
    { bow, caps: 2 },
  )
  t.liner(b, cut(t.inset(rim, -0.0065, 0.003)), 0.012, { bow })
  t.swell(b, start, RISE, up)
  return t.plate(b, m.lid.y + up(-0.03) - 0.002, -0.03)
}

export const rim = (b, m, t) => t.cap(b, m)
export const leg = (b, m, t) => t.trail(b, m, { from: 0.165, up: -0.035, motor: 0.028 })
