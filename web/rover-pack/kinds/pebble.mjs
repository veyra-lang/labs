// Pebble: six wheels under a small round box with a dark belt. After the robot of
// Starship: photos of the ones in Stockholm, a 3D model of the University of Tartu.
const O = { bow: [0.01, 0.01, 0.007] }

export const tub = (b, m, t) => {
  const { INK, wall } = t
  // A black bowl below, white above it.
  b.region = 0
  wall(
    b,
    [
      [0.108, 0.1, -0.205, 0.215, 0.08, 0.08, 0.5],
      [0.113, 0.135, -0.245, 0.25, 0.1, 0.1, 0.65],
      [0.13, 0.163, -0.278, 0.281, 0.112, 0.108, 0.85],
      [0.16, 0.182, -0.302, 0.303, 0.12, 0.112],
      [0.2, 0.197, -0.32, 0.32, 0.126, 0.115],
      [0.244, 0.2085, -0.333, 0.332, 0.13, 0.117],
      [0.2455, 0.2065, -0.331, 0.33, 0.128, 0.115],
    ],
    INK.black,
    { ...O, caps: 1 },
  )
  b.region = 1
  wall(
    b,
    [
      [0.2455, 0.2075, -0.332, 0.331, 0.129, 0.116, 0.75],
      [0.248, 0.21, -0.3345, 0.3335, 0.131, 0.118, 0.95],
      [0.28, 0.2165, -0.342, 0.34, 0.134, 0.12],
      [0.315, 0.2215, -0.3475, 0.345, 0.136, 0.121],
      [0.386, 0.2255, -0.352, 0.349, 0.138, 0.122],
      [0.39, 0.224, -0.3505, 0.3475, 0.1365, 0.1205, 0.85],
    ],
    INK.shell,
    O,
  )
  // The belt with the eyes: dark glass all around, a little further in.
  b.region = 0
  const belt = [0.389, 0.2185, -0.345, 0.342, 0.1315, 0.1155]
  wall(
    b,
    [
      t.inset(belt, 0.001, -0.007),
      t.inset(belt, 0.003, -0.001),
      t.inset(belt, 0.005, 0),
      t.inset(belt, 0.046, 0),
      t.inset(belt, 0.05, 0.003),
    ],
    INK.glass,
    O,
  )
  t.mouth(b, [0.439, 0.2155, -0.342, 0.339, 0.1285, 0.1125], 0.25, O)
  b.region = 0
  t.front(b, 0, 0.415, -0.3535, 0, () => {
    t.lens(b, 0, -0.002, 0, 0.0135)
    for (const s of [-1, 1]) t.lens(b, s * 0.045, -0.002, 0, 0.0095)
  })
  for (const s of [-1, 1]) {
    b.at(s * 0.159, 0.415, -0.3135, -Math.PI / 2, 0, 0, () =>
      b.at(0, 0, 0, 0, 0, -s * 0.72, () => t.lens(b, 0, -0.002, 0, 0.0105)),
    )
    b.at(s * 0.161, 0.415, 0.3135, Math.PI / 2, 0, 0, () =>
      b.at(0, 0, 0, 0, 0, -s * 0.72, () => t.lens(b, 0, -0.002, 0, 0.0115)),
    )
    t.flank(b, s, 0.2245, 0.415, 0.02, () => t.lens(b, 0, -0.002, 0, 0.0095))
  }
  // At the back a line of red and small dots of light under it.
  t.brake(b, m, { z: 0.352 })
  if (b.detail)
    for (let i = -4; i <= 4; i++)
      t.back(b, i * 0.0125, 0.401, 0.3515, 0, () => b.disk(0, 0, 0, 0.0032, 0.003, INK.pale, 8))
  // Two headlights in the white front.
  for (const s of [-1, 1])
    b.at(s * m.lamps[0], m.lamps[1], -0.3575, -Math.PI / 2 + 0.05, 0, 0, () =>
      b.at(0, 0, 0, 0, 0, -s * 0.13, () => t.lamp(b, m.lamps[3], INK.grey)),
    )
  // Sound and warmth leave at the back, low in the black.
  t.back(b, 0, 0.196, 0.331, -0.24, () => {
    b.box(0, 0, 0, 0.17, 0.008, 0.052, 0.018, INK.grey, 0.003)
    if (b.detail)
      for (let i = -3; i <= 3; i++) b.box(i * 0.02, 0.004, 0, 0.007, 0.003, 0.034, 0.003, INK.deep)
  })
  // The beams that carry the wheels.
  b.box(0, 0.118, -0.292, 0.372, 0.046, 0.05, 0.02, INK.grey, 0.01)
  if (b.detail)
    for (const s of [-1, 0, 1])
      t.front(b, s * 0.1, 0.12, -0.317, 0, () => {
        b.disk(0, 0, 0, 0.0115, 0.004, INK.black)
        b.disk(0, 0.002, 0, 0.008, 0.003, INK.iron)
      })
  for (const s of [-1, 1]) {
    b.box(s * 0.178, 0.142, 0.01, 0.026, 0.034, 0.5, 0.012, INK.grey, 0.006)
    if (b.detail)
      for (const z of [-0.118, 0.118])
        t.flank(b, s, 0.191, 0.142, z, () => {
          b.disk(0, 0, 0, 0.013, 0.006, INK.black)
          t.bolt(b, 0, 0.003, 0, 0.007)
        })
  }
  t.foot(b, m.pennant)
}

export const lid = (b, m, t) => {
  const { INK, wall } = t
  b.region = 2
  // The edge reaches out over the belt; from there it is one soft dome.
  const row = [0.452, 0.2325, -0.359, 0.356, 0.1455, 0.1295]
  wall(
    b,
    [
      [0.4405, 0.2235, -0.35, 0.347, 0.1365, 0.1205, 0.6],
      [0.4415, 0.2295, -0.356, 0.353, 0.1425, 0.1265, 0.8],
      [0.4445, 0.232, -0.3585, 0.3555, 0.145, 0.129, 0.97],
      row,
      ...t.crown(row, [
        [0.006, 0.0025],
        [0.0115, 0.008],
        [0.023, 0.0215],
        [0.0375, 0.043],
        [0.0495, 0.069],
        [0.0585, 0.098],
        [0.064, 0.13],
        [0.0665, 0.165],
      ]),
    ],
    INK.shell,
    { ...O, caps: 2 },
  )
  t.liner(b, [0.4405, 0.2235, -0.35, 0.347, 0.1365, 0.1205], 0.024, O)
  return t.plate(b, m.lid.y - 0.0015, -0.03)
}

export const rim = (b, m, t) => {
  const { INK } = t
  const k = m.wheel.r / 0.103
  const n = [14, 28, 40, 56][b.detail]
  const ring = (rows, ink, caps) =>
    b.lathe(
      rows.map(([y, r]) => [y, r * k]),
      ink,
      n,
      caps,
    )
  ring(
    [
      [0.034, 0.0735],
      [0.0385, 0.0725],
      [0.0395, 0.07],
    ],
    INK.black,
    0,
  )
  ring(
    [
      [0.0393, 0.0705],
      [0.0404, 0.0695],
      [0.0404, 0.0665],
      [0.0396, 0.0655],
    ],
    INK.lime,
    0,
  )
  ring(
    [
      [0.039, 0.067],
      [0.041, 0.064],
      [0.0425, 0.045],
      [0.0432, 0.012],
    ],
    INK.stone,
    2,
  )
  if (!b.detail) return
  b.disk(0, 0.0434, 0, 0.0085, 0.0016, INK.dark, 12)
}

export const leg = (b, m, t) => t.trail(b, m, { from: 0.17, up: -0.03, motor: 0.03 })
