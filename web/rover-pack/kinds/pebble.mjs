// Pebble: six wheels under a small round box. After the robot of Starship, by a
// 3D model of the University of Tartu.
export const tub = (b, m, t) => {
  const { INK, wall } = t
  const bow = [0.01, 0.008, 0.006]
  const o = { bow }
  b.region = 1
  wall(
    b,
    [
      [0.17, 0.158, -0.262, 0.285, 0.1, 0.1, 0.5],
      [0.182, 0.178, -0.29, 0.306, 0.112, 0.108, 0.62],
      [0.205, 0.192, -0.314, 0.322, 0.122, 0.114, 0.8],
      [0.24, 0.206, -0.333, 0.334, 0.13, 0.118, 0.94],
      [0.275, 0.2165, -0.344, 0.342, 0.134, 0.12],
      [0.31, 0.2215, -0.3485, 0.3455, 0.136, 0.121],
      [0.424, 0.2255, -0.352, 0.348, 0.138, 0.122],
      [0.4275, 0.224, -0.3505, 0.3465, 0.1365, 0.1205, 0.9],
    ],
    INK.shell,
    { ...o, caps: 1 },
  )
  // The belt with the eyes: dark glass all around.
  b.region = 0
  const belt = [0.427, 0.221, -0.3475, 0.3435, 0.1335, 0.1175]
  wall(
    b,
    [
      t.inset(belt, 0, 0),
      t.inset(belt, 0.002, -0.001),
      t.inset(belt, 0.04, -0.0015),
      t.inset(belt, 0.044, 0.001),
      t.inset(belt, 0.045, 0.006),
    ],
    INK.glass,
    o,
  )
  t.mouth(b, [0.472, 0.215, -0.3415, 0.3375, 0.1275, 0.1115], 0.27, o)
  b.region = 0
  t.front(b, 0, 0.449, -0.356, 0, () => {
    t.lens(b, 0, -0.002, 0, 0.013)
    for (const s of [-1, 1]) t.lens(b, s * 0.045, -0.002, 0, 0.0095)
  })
  for (const s of [-1, 1]) {
    // Beside the nose the belt turns away.
    b.at(s * 0.161, 0.449, -0.316, -Math.PI / 2, 0, 0, () =>
      b.at(0, 0, 0, 0, 0, -s * 0.72, () => t.lens(b, 0, -0.002, 0, 0.0105)),
    )
    t.flank(b, s, 0.2275, 0.449, 0.02, () => t.lens(b, 0, -0.002, 0, 0.0095))
  }
  t.back(b, 0, 0.482 - 0.033, 0.3525, 0, () => {
    for (const s of [-1, 1]) t.lens(b, s * 0.142, -0.004, -0.001, 0.008)
  })
  t.brake(b, m, { z: 0.3535 })
  // Two headlights in the white front.
  for (const s of [-1, 1])
    b.at(s * m.lamps[0], m.lamps[1], -0.3565, -Math.PI / 2 + 0.03, 0, 0, () =>
      b.at(0, 0, 0, 0, 0, -s * 0.13, () => t.lamp(b, m.lamps[3], INK.grey)),
    )
  // Sound and warmth leave at the back.
  t.back(b, 0, 0.27, 0.3465, 0, () => {
    b.box(0, 0.002, 0, 0.19, 0.008, 0.06, 0.02, INK.black, 0.003)
    if (b.detail)
      for (let i = -3; i <= 3; i++) b.box(i * 0.0225, 0.0065, 0, 0.007, 0.003, 0.04, 0.003, INK.deep)
  })
  // The frame: a beam in front, one along each side, a box between the wheels.
  wall(
    b,
    [
      [0.066, 0.12, -0.255, 0.27, 0.05, 0.05, 0.6],
      [0.078, 0.142, -0.275, 0.29, 0.055, 0.055],
      [0.168, 0.158, -0.275, 0.292, 0.06, 0.06],
      [0.176, 0.15, -0.265, 0.285, 0.06, 0.06],
    ],
    INK.black,
    { n: 3, caps: 1 },
  )
  b.box(0, 0.128, -0.3, 0.372, 0.052, 0.058, 0.024, INK.stone, 0.012)
  if (b.detail)
    for (const s of [-1, 0, 1])
      t.front(b, s * 0.1, 0.13, -0.329, 0, () => {
        b.disk(0, 0, 0, 0.0125, 0.004, INK.black)
        b.disk(0, 0.002, 0, 0.009, 0.003, INK.iron)
      })
  for (const s of [-1, 1]) {
    b.box(s * 0.176, 0.138, 0, 0.026, 0.036, 0.52, 0.012, INK.dark, 0.006)
    if (b.detail)
      for (const z of [-0.118, 0.118])
        t.flank(b, s, 0.19, 0.138, z, () => {
          b.disk(0, 0, 0, 0.014, 0.006, INK.black)
          t.bolt(b, 0, 0.003, 0, 0.007)
        })
  }
  t.foot(b, m.pennant)
}

export const lid = (b, m, t) => {
  const { INK, wall } = t
  const o = { bow: [0.01, 0.008, 0.006] }
  const edge = [0.4745, 0.227, -0.3535, 0.3495, 0.1395, 0.1235]
  b.region = 0
  wall(b, [edge, t.inset(edge, 0.002, -0.002), t.inset(edge, 0.013, -0.002), t.inset(edge, 0.016, 0.001)], INK.black, o)
  b.region = 2
  const row = [0.4895, 0.226, -0.3525, 0.3485, 0.1385, 0.1225]
  wall(
    b,
    [
      [...row, 0.86],
      ...t.crown(row, [
        [0.012, 0.0035],
        [0.024, 0.013],
        [0.035, 0.03],
        [0.045, 0.056],
        [0.0535, 0.09],
        [0.0595, 0.13],
        [0.0625, 0.17],
      ]),
    ],
    INK.shell,
    { ...o, caps: 2 },
  )
  t.liner(b, [0.4745, 0.2255, -0.352, 0.348, 0.138, 0.122], 0.02, o)
  t.back(b, 0, 0.4825, 0.3585, 0, () => b.box(0, 0.001, 0, 0.09, 0.005, 0.008, 0.0035, INK.iron, 0.001))
  return t.plate(b, m.lid.y - 0.0015, -0.03)
}

export const rim = (b, m, t) => {
  const { INK } = t
  const k = m.wheel.r / 0.103
  const n = [14, 28, 40, 56][b.detail]
  b.lathe([[0.036, 0.062 * k], [0.0405, 0.0605 * k], [0.0415, 0.056 * k], [0.039, 0.05 * k]], INK.stone, n, 0)
  b.lathe([[0.0385, 0.053 * k], [0.0405, 0.034 * k], [0.0415, 0.03 * k]], INK.black, n, 2)
  const spokes = b.detail ? 6 : 0
  for (let i = 0; i < spokes; i++)
    b.at(0, 0, 0, 0, (i * Math.PI * 2) / 6, 0, () => b.box(0, 0.0405, 0.043 * k, 0.012, 0.005, 0.024 * k, 0.005, INK.stone, 0.002))
  b.lathe([[0.041, 0.024 * k], [0.046, 0.0225 * k], [0.0475, 0.018 * k]], INK.stone, n >> 1, 2)
  b.disk(0, 0.0478, 0, 0.0085, 0.003, INK.iron, 6)
}

export const leg = (b, m, t) => t.trail(b, m, { from: 0.17, up: -0.03, motor: 0.03 })
