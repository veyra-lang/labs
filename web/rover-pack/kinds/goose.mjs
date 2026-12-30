// Goose: a narrow box on two tracks with a head on a neck that looks where it
// steers. After Dax of Daxbot, by one photo from the side.
import { hull } from './belt.mjs'

const O = { bow: [0.004, 0.004, 0] }
// The head turns around the neck (region 18, see faces.mjs), so it has its own.
const HEAD = 18

export const tub = (b, m, t) => {
  const { INK, wall } = t
  // The black core, seen at the corners between the white panels.
  b.region = 0
  wall(
    b,
    [
      [0.108, 0.115, -0.2, 0.21, 0.03, 0.03, 0.5],
      [0.113, 0.14, -0.232, 0.238, 0.036, 0.036, 0.75],
      [0.18, 0.158, -0.262, 0.262, 0.04, 0.04],
      [0.215, 0.186, -0.288, 0.281, 0.045, 0.045],
      [0.556, 0.186, -0.282, 0.279, 0.045, 0.045],
    ],
    INK.black,
    { ...O, caps: 1 },
  )
  b.region = 1
  // White panels: both sides, the back and the front.
  const side = (s, z0, z1, y0, y1) =>
    t.flank(b, s, 0.1875, (y0 + y1) / 2, (z0 + z1) / 2, () =>
      b.box(
        0,
        0.0045,
        0,
        y1 - y0,
        0.021,
        z1 - z0,
        0.022,
        INK.shell,
        0.0075,
        [2, 4, 6, 8][b.detail],
      ),
    )
  for (const s of [-1, 1]) {
    side(s, -0.044, 0.246, 0.262, 0.549)
    side(s, -0.166, -0.056, 0.236, 0.549)
  }
  const round = [2, 4, 6, 8][b.detail]
  t.back(b, 0, 0.395, 0.281, 0, () =>
    b.box(0, 0.0045, 0, 0.3, 0.021, 0.336, 0.03, INK.shell, 0.0085, round),
  )
  t.front(b, 0, 0.392, -0.2865, 0.016, () =>
    b.box(0, 0.0045, 0, 0.292, 0.021, 0.33, 0.034, INK.shell, 0.0085, round),
  )
  b.region = 0
  // Two small leaves on the side, a mark of its own.
  for (const s of [-1, 1])
    t.flank(b, s, 0.2025, 0.294, -0.112, () => {
      b.box(-s * 0.0085, 0.0005, -0.003, 0.0125, 0.003, 0.038, 0.006, INK.stone, 0.001)
      b.box(s * 0.0085, 0.0005, 0.004, 0.0125, 0.003, 0.038, 0.006, INK.lime, 0.001)
    })
  t.mouth(b, [0.557, 0.184, -0.07, 0.277, 0.012, 0.043], 0.24, O)
  // The black shoulders with the bellows of the neck.
  b.region = 0
  wall(
    b,
    [
      [0.552, 0.186, -0.283, -0.074, 0.045, 0.008, 0.7],
      [0.556, 0.19, -0.287, -0.074, 0.048, 0.008],
      [0.572, 0.188, -0.284, -0.074, 0.05, 0.008],
      [0.5815, 0.178, -0.272, -0.074, 0.05, 0.008],
      [0.584, 0.16, -0.254, -0.076, 0.045, 0.008],
    ],
    INK.black,
    { caps: 2 },
  )
  const n = [12, 22, 32, 40][b.detail]
  b.at(0, 0.582, m.mast.z, 0, 0, 0, () => {
    const folds = Array.from({ length: 7 }, (_, i) => [
      i * 0.0135,
      (i % 2 ? 0.056 : 0.066) - i * 0.0015,
    ])
    b.lathe(b.detail ? folds : [folds[0], folds[6]], INK.matt, n)
  })
  head(b, m, t)
  // Lamps in the front panel, low.
  for (const s of [-1, 1])
    t.front(b, s * m.lamps[0], m.lamps[1], -0.302, 0.016, () => t.slot(b, 0.05, 0.0135))
  t.front(b, 0, m.lamps[1], -0.302, 0.016, () => t.lens(b, 0, 0, 0, 0.0095))
  t.brake(b, m, { z: 0.2965 })
  t.back(b, 0, 0.19, 0.2645, -0.3, () => {
    b.box(0, 0, 0, 0.14, 0.007, 0.036, 0.012, INK.grey, 0.002)
    for (const s of [-1, 1]) t.lens(b, s * 0.045, 0.002, 0, 0.0095)
  })
  // The frame of each track: a plate in the shape of the belt, a wheel on top.
  for (const s of [-1, 1]) {
    b.box(s * 0.186, 0.13, -0.05, 0.05, 0.06, 0.2, 0.014, INK.dark, 0.007)
    plate(b, s, m, t)
    const [z, y, r] = m.track.at(-1)
    b.at(s * m.wheel.x, y, z, 0, 0, (-s * Math.PI) / 2, () => {
      b.lathe(
        [
          [-0.03, r],
          [0.03, r],
          [0.031, r * 0.8],
          [0.026, r * 0.7],
          [0.026, r * 0.2],
        ],
        INK.grey,
        n,
      )
      b.disk(0, 0.028, 0, 0.011, 0.006, INK.steel, 8)
    })
  }
  t.foot(b, m.pennant)
}

/** The cover of a track: the belt line moved inwards, 1.2 cm thick. */
function plate(b, s, m, { INK }) {
  const line = hull(
    m.track.map(([z, y, r]) => [z, y, r - 0.022]),
    [10, 18, 30, 40][b.detail],
  )
  const x = s * (m.wheel.x + m.wheel.w - 0.004)
  const mid = [0, 1].map(k => line.reduce((a, p) => a + p[k], 0) / line.length)
  const rows = [
    [0, -0.012, 0.35, 1],
    [0, -0.001, 0.8, 1],
    [0.004, 0.0025, 1, 0.3],
    [0.012, 0.003, 1, 0],
  ]
  const from = b.count
  const size = line.length
  for (const [into, out, shade, side] of rows)
    for (const [z, y, nz, ny] of line)
      b.vertex(
        x + s * out,
        y - ny * into,
        z - nz * into,
        s * (1 - side),
        ny * side,
        nz * side,
        INK.black,
        shade,
      )
  for (let k = 0; k < rows.length - 1; k++)
    for (let i = 0; i < size; i++) {
      const j = (i + 1) % size
      const [p, q] = [from + k * size, from + (k + 1) * size]
      if (s > 0) b.quad(p + i, q + i, q + j, p + j)
      else b.quad(p + i, p + j, q + j, q + i)
    }
  const last = from + (rows.length - 1) * size
  const c = b.count
  b.vertex(x + s * 0.0045, mid[1], mid[0], s, 0, 0, INK.black, 1)
  for (let i = 0; i < size; i++) {
    const j = (i + 1) % size
    if (s > 0) b.indices.push(last + j, last + i, c)
    else b.indices.push(last + i, last + j, c)
  }
}

/** A flat head: a white hood over a black visor with two eyes. */
function head(b, m, t) {
  const { INK, wall } = t
  const z = m.mast.z
  b.at(0, 0.7, z, -0.1, 0, 0, () => {
    b.region = HEAD
    wall(
      b,
      [
        [-0.032, 0.05, -0.05, 0.05, 0.03, 0.03, 0.6],
        [-0.026, 0.086, -0.098, 0.088, 0.045, 0.04, 0.8],
        [-0.004, 0.121, -0.15, 0.125, 0.055, 0.045],
        [0.014, 0.125, -0.158, 0.13, 0.056, 0.046],
        [0.026, 0.12, -0.15, 0.124, 0.053, 0.044],
      ],
      INK.black,
      { bow: [0.012, 0.004, 0], caps: 3 },
    )
    wall(
      b,
      [
        [0.018, 0.1185, -0.126, 0.1235, 0.05, 0.042, 0.7],
        [0.021, 0.123, -0.13, 0.1285, 0.052, 0.045],
        [0.036, 0.1185, -0.118, 0.1235, 0.05, 0.043],
        [0.05, 0.107, -0.09, 0.109, 0.046, 0.038],
        [0.058, 0.09, -0.06, 0.09, 0.04, 0.032],
        [0.061, 0.06, -0.03, 0.06, 0.028, 0.024],
      ],
      INK.shell,
      { bow: [0.01, 0.003, 0], caps: 2 },
    )
    for (const s of [-1, 1])
      t.front(b, s * 0.052, 0.004, -0.1655, 0.1, () =>
        b.at(0, 0, 0, 0, 0, s * 0.1, () => {
          t.face(b, 0.044, 0.044, 0.022, 3, 0.002)
          b.region = HEAD
        }),
      )
    b.region = HEAD
    t.front(b, 0, 0.004, -0.168, 0.1, () => t.lens(b, 0, 0, 0, 0.0085))
  })
  b.region = 0
}

export const lid = (b, m, t) => {
  const { INK, wall } = t
  const row = [0.5665, 0.189, -0.069, 0.2825, 0.01, 0.047]
  const cut = r => [r[0], r[1], -0.069, r[3], 0.01, r[5], r[6]]
  b.region = 2
  wall(
    b,
    [
      [0.5595, 0.1845, -0.069, 0.278, 0.01, 0.0425, 0.7],
      [0.562, 0.188, -0.069, 0.2815, 0.01, 0.046, 0.93],
      row,
      ...t
        .crown(row, [
          [0.014, 0.003],
          [0.026, 0.012],
          [0.033, 0.026],
          [0.036, 0.05],
          [0.0375, 0.09],
        ])
        .map(cut),
    ],
    INK.shell,
    { bow: [0, 0.004, 0], caps: 2 },
  )
  t.liner(b, [0.5595, 0.1845, -0.068, 0.278, 0.011, 0.0425], 0.016, { bow: [0, 0.004, 0] })
  return t.plate(b, m.lid.y - 0.0008, 0.09)
}

export const rim = (b, m, t) => t.cap(b, m)
/** The wheels hang on the frame of the track: a short arm. */
export const leg = (b, m, t) => {
  const hub = m.wheel.y - m.leg.y
  b.region = 5
  b.rod(
    [0.17, 0.02, -0.04],
    [m.wheel.x - 0.02, hub, 0],
    b.detail ? 0.011 : 0.014,
    t.INK.dark,
    [4, 6, 8, 10][b.detail],
  )
}
