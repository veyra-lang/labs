// Barrow: a tub on four big thin wheels, a grey face with two rings for eyes, a
// post with a screen and a turning eye at the back, and a handle behind it (shorter
// than the real one, so that the exhaust has room). After the robot of Serve Robotics, by a photo of its front and side.
const O = { bow: [0.004, 0.004, 0.004] }

export const tub = (b, m, t) => {
  const { INK, wall } = t
  b.region = 1
  wall(
    b,
    [
      [0.262, 0.172, -0.281, 0.271, 0.03, 0.03, 0.5],
      [0.265, 0.184, -0.294, 0.284, 0.038, 0.038, 0.7],
      [0.276, 0.1915, -0.302, 0.292, 0.044, 0.044, 0.92],
      [0.296, 0.1945, -0.3055, 0.2955, 0.046, 0.046],
      [0.562, 0.2105, -0.3255, 0.3155, 0.052, 0.052],
      [0.566, 0.2095, -0.3245, 0.3145, 0.051, 0.051, 0.88],
    ],
    INK.shell,
    { ...O, caps: 1 },
  )
  // Below it the dark body with the motors.
  b.region = 0
  wall(
    b,
    [
      [0.112, 0.085, -0.24, 0.24, 0.03, 0.03, 0.5],
      [0.118, 0.116, -0.272, 0.262, 0.036, 0.036, 0.75],
      [0.14, 0.13, -0.286, 0.276, 0.04, 0.04],
      [0.266, 0.152, -0.292, 0.28, 0.04, 0.04],
    ],
    INK.black,
    { caps: 1 },
  )
  const rim = [0.5655, 0.2095, -0.3245, 0.3145, 0.051, 0.051]
  wall(b, [rim, t.inset(rim, 0.0085, 0)], INK.deep, O)
  t.mouth(b, [0.574, 0.2085, -0.3235, 0.112, 0.05, 0.01], 0.33, { bow: [0.004, 0, 0.004] })
  // The deck behind the lid stays on the body.
  b.region = 1
  const deck = [0.59, 0.2185, 0.114, 0.3255, 0.008, 0.06]
  wall(
    b,
    [
      [0.5735, 0.2095, 0.114, 0.3155, 0.007, 0.051, 0.7],
      [0.576, 0.2175, 0.114, 0.3245, 0.008, 0.059, 0.9],
      deck,
      [0.5965, 0.2165, 0.115, 0.3235, 0.008, 0.058],
      [0.5985, 0.211, 0.12, 0.318, 0.008, 0.053],
    ],
    INK.shell,
    { bow: [0, 0.004, 0.003], caps: 2 },
  )
  b.region = 0
  // The face: a grey board from the rim down to the motors.
  t.front(b, 0, 0.4, -0.3175, -0.075, () => {
    const round = [3, 5, 8, 10][b.detail]
    b.box(0, 0, 0, 0.236, 0.016, 0.326, 0.04, INK.black, 0.004, round)
    b.box(0, 0.004, 0, 0.224, 0.016, 0.314, 0.035, INK.stone, 0.004, round)
    b.box(0, 0.0125, 0.122, 0.12, 0.004, 0.03, 0.0145, INK.black, 0.001)
    t.lens(b, 0, 0.0135, 0.122, 0.0085)
    for (const s of [-1, 1])
      b.at(s * m.lamps[0], 0.0122, 0.036, 0, 0, 0, () => t.face(b, 0.102, 0.102, 0.051, 2, 0.003))
    b.region = 0
    for (const s of [-1, 1]) {
      b.box(s * 0.0375, 0.0125, -0.052, 0.018, 0.004, 0.04, 0.0085, INK.black, 0.001)
      t.lens(b, s * 0.0375, 0.0135, -0.058, 0.0065)
    }
    for (const s of [-1, 1]) b.at(s * 0.062, 0.011, -0.118, 0, 0, 0, () => t.slot(b, 0.06, 0.015))
  })
  // Soft bumpers around the four corners, right under the rim.
  const [w, f, k, r] = [0.211, -0.326, 0.316, 0.052]
  for (const [sx, sz] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ]) {
    const z = sz < 0 ? f : k
    const points = [
      [sx * (w - 0.1), z + sz * 0.008],
      [sx * (w - r - 0.01), z + sz * 0.012],
      ...[0.25, 0.5, 0.75].map(a => [
        sx * (w - r + (r + 0.014) * Math.sin((a * Math.PI) / 2)),
        z - sz * r + sz * (r + 0.014) * Math.cos((a * Math.PI) / 2),
      ]),
      [sx * (w + 0.012), z - sz * (r + 0.01)],
      [sx * (w + 0.008), z - sz * 0.13],
    ].map(([x, d]) => [x, 0.546, d])
    if (sz > 0) points.splice(0, 1)
    b.at(0, 0, 0, 0, 0, 0, () =>
      t.pipe(b, t.curve(points, [1, 2, 3, 4][b.detail]), 0.0125, INK.pale),
    )
    for (const p of [points[0], points.at(-1)])
      b.at(...p, 0, 0, 0, () =>
        b.lathe(
          [
            [-0.0115, 0.003],
            [-0.008, 0.009],
            [0, 0.0125],
            [0.008, 0.009],
            [0.0115, 0.003],
          ],
          INK.pale,
          [6, 10, 12, 14][b.detail],
        ),
      )
  }
  // The post: a wedge whose screen looks forwards, the eye on its roof.
  const post = [
    [0.594, 0.1, 0.135, 0.285, 0.014, 0.02, 0.7],
    [0.6, 0.1025, 0.134, 0.288, 0.015, 0.022],
    [0.7, 0.0985, 0.192, 0.292, 0.012, 0.022],
    [0.706, 0.0965, 0.196, 0.29, 0.012, 0.02],
  ]
  wall(b, post, INK.dark, { caps: 2 })
  b.box(0, 0.709, 0.232, 0.212, 0.01, 0.124, 0.022, INK.stone, 0.003)
  t.front(b, 0, 0.651, 0.1605, 0.525, () => {
    b.box(0, 0.001, 0, 0.176, 0.006, 0.098, 0.009, INK.deep, 0.001)
    b.box(0, 0.003, 0.002, 0.16, 0.005, 0.082, 0.004, INK.screen, 0.001)
  })
  if (b.detail)
    for (const s of [-1, 1])
      for (let i = 0; i < 7; i++)
        t.flank(b, s, 0.1, 0.65, 0.252, () =>
          b.disk(
            0.013 * Math.cos((i * Math.PI) / 3) * +(i < 6),
            0,
            0.013 * Math.sin((i * Math.PI) / 3) * +(i < 6),
            0.0026,
            0.003,
            INK.deep,
            6,
          ),
        )
  b.at(0, 0.713, m.mast.z, 0, 0, 0, () => {
    const n = [12, 22, 32, 44][b.detail]
    b.lathe(
      [
        [0, 0.0405],
        [0.012, 0.0395],
        [0.018, 0.034],
        [0.03, 0.033],
      ],
      INK.stone,
      n,
    )
    b.lathe(
      [
        [0.029, 0.0335],
        [0.05, 0.0335],
      ],
      INK.smoke,
      n,
    )
    b.lathe(
      [
        [0.049, 0.036],
        [0.052, 0.0375],
        [0.062, 0.0375],
        [0.066, 0.034],
      ],
      INK.steel,
      n,
    )
    if (b.detail) b.disk(0, 0.0665, 0, 0.028, 0.0015, INK.pale, n)
  })
  // The handle: out of the post, over the back and down.
  for (const s of [-1, 1]) {
    const bar = [
      [s * 0.082, 0.68, 0.272],
      [s * 0.082, 0.703, 0.31],
      [s * 0.083, 0.7, 0.352],
      [s * 0.085, 0.679, 0.388],
      [s * 0.089, 0.632, 0.407],
      [s * 0.094, 0.572, 0.413],
    ]
    t.pipe(b, t.curve(bar, [1, 3, 4, 5][b.detail]), 0.0088, INK.steel)
    b.disk(s * 0.0945, 0.563, 0.4135, 0.0125, 0.04, INK.black)
  }
  b.at(0, 0.565, 0.4135, 0, 0, Math.PI / 2, () => b.disk(0, 0, 0, 0.0095, 0.19, INK.matt))
  t.brake(b, m, { z: 0.319, lean: -0.06 })
  t.back(b, 0, 0.2, 0.2815, -0.1, () => {
    b.box(0, 0, 0, 0.18, 0.007, 0.05, 0.014, INK.grey, 0.002)
    for (const s of [-1, 0, 1]) t.lens(b, s * 0.055, 0.002, 0, 0.0095)
  })
  for (const s of [-1, 1])
    for (const z of m.axles) b.box(s * 0.138, 0.17, z, 0.04, 0.08, 0.1, 0.014, INK.dark, 0.006)
  t.foot(b, m.pennant)
}

export const lid = (b, m, t) => {
  const { wall } = t
  const bow = [0.004, 0, 0.003]
  const cut = r => [r[0], r[1], r[2], 0.11, r[4], 0.007, r[6]]
  const row = [0.592, 0.2185, -0.3335, 0.11, 0.06, 0.007]
  b.region = 2
  wall(
    b,
    [
      [0.576, 0.2085, -0.3235, 0.11, 0.05, 0.007, 0.65],
      [0.5785, 0.2175, -0.3325, 0.11, 0.059, 0.007, 0.92],
      row,
      ...t
        .crown(row, [
          [0.006, 0.002],
          [0.0095, 0.007],
          [0.0105, 0.015],
          [0.0125, 0.06],
          [0.0135, 0.11],
        ])
        .map(cut),
    ],
    t.INK.shell,
    { bow, caps: 2 },
  )
  t.liner(b, [0.576, 0.2085, -0.3235, 0.109, 0.05, 0.008], 0.008, { bow })
  return t.plate(b, m.lid.y, -0.12)
}

export const rim = (b, m, t) => {
  const { INK } = t
  const k = m.wheel.r / 0.103
  const w = m.wheel.w / 0.037
  const n = [18, 32, 46, 64][b.detail]
  const ring = (rows, ink, caps) =>
    b.lathe(
      rows.map(([y, r]) => [y * w, r * k]),
      ink,
      n,
      caps,
    )
  ring(
    [
      [0.033, 0.0835],
      [0.0385, 0.082],
      [0.039, 0.078],
      [0.035, 0.0745],
      [0.034, 0.066],
    ],
    INK.black,
    0,
  )
  if (b.detail)
    for (let i = 0; i < 12; i++)
      b.at(0, 0, 0, 0, (i * Math.PI) / 6, 0, () =>
        b.box(0, 0.0355 * w, 0.0705 * k, 0.02, 0.002, 0.0062, 0.0025, INK.deep),
      )
  ring(
    [
      [0.034, 0.0675],
      [0.039, 0.0655],
      [0.0405, 0.062],
      [0.0402, 0.053],
    ],
    INK.grey,
    0,
  )
  ring(
    [
      [0.0395, 0.0535],
      [0.0415, 0.0515],
      [0.0425, 0.014],
    ],
    INK.glass,
    2,
  )
}

export const leg = (b, m, t) => t.trail(b, m, { from: 0.14, up: -0.03, motor: 0.046 })
