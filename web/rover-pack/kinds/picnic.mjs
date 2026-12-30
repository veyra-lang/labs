// Picnic: a tall cooler on four thin wheels that stand free on arms. After the
// robot of Coco, by photos of its back, its side and its lid.
const O = { bow: [0.008, 0.007, 0.006] }

export const tub = (b, m, t) => {
  const { INK, wall } = t
  b.region = 1
  wall(
    b,
    [
      [0.212, 0.193, -0.301, 0.302, 0.045, 0.035, 0.5],
      [0.2145, 0.209, -0.318, 0.318, 0.055, 0.044, 0.66],
      [0.223, 0.2205, -0.329, 0.329, 0.062, 0.05, 0.86],
      [0.236, 0.2255, -0.335, 0.335, 0.066, 0.053],
      [0.255, 0.2275, -0.3375, 0.3375, 0.068, 0.054],
      [0.56, 0.234, -0.345, 0.345, 0.072, 0.056],
      [0.566, 0.234, -0.345, 0.345, 0.072, 0.056],
      [0.568, 0.232, -0.343, 0.343, 0.07, 0.054, 0.85],
    ],
    INK.shell,
    { ...O, caps: 1 },
  )
  // The black band under the lid; at the back and in front it hangs lower.
  const band = [0.567, 0.2335, -0.3445, 0.3445, 0.0715, 0.0555]
  b.region = 0
  wall(
    b,
    [
      t.inset(band, 0, 0.004),
      t.inset(band, 0, -0.002),
      t.inset(band, 0.018, -0.0025),
      t.inset(band, 0.021, 0.001),
    ],
    INK.black,
    O,
  )
  t.back(b, 0, 0.566, 0.35, 0, () =>
    b.box(0, 0.0005, 0, 0.352, 0.01, 0.034, 0.013, INK.black, 0.003),
  )
  t.brake(b, m, { z: 0.3565 })
  t.mouth(b, [0.588, 0.2295, -0.3405, 0.3405, 0.0675, 0.0515], 0.33, O)
  b.region = 0
  // The back: two reflectors, the grip and the lock.
  t.back(b, 0, 0.44, 0.3485, -0.012, () => {
    b.box(0, 0.001, 0, 0.124, 0.006, 0.024, 0.0115, INK.black, 0.002)
    b.box(0, 0.0025, 0.001, 0.114, 0.005, 0.016, 0.0075, INK.deep, 0.001)
    b.disk(0, 0.001, 0.047, 0.0095, 0.006, INK.black)
    b.disk(0, 0.003, 0.047, 0.006, 0.005, INK.iron)
  })
  for (const s of [-1, 1])
    t.back(b, s * 0.163, 0.522, 0.349, -0.012, () =>
      b.at(0, 0, 0, 0, 0, -s * 0.05, () => {
        b.box(0, -0.0005, 0, 0.058, 0.006, 0.026, 0.006, INK.black, 0.0015)
        b.box(0, 0.001, 0, 0.053, 0.006, 0.021, 0.005, INK.amber, 0.0015)
      }),
    )
  // The front: a dark window with the cameras, a headlight on each side.
  t.front(b, 0, 0.5, -0.3515, 0.012, () => {
    b.box(0, 0.0005, 0, 0.32, 0.009, 0.086, 0.036, INK.black, 0.003)
    b.box(0, 0.002, 0, 0.306, 0.009, 0.073, 0.031, INK.glass, 0.002)
    for (const s of [-1, 1])
      b.at(s * m.lamps[0], 0.004, 0, 0, 0, 0, () => t.lamp(b, m.lamps[3], INK.dark))
    t.lens(b, 0, 0.004, 0, 0.0145)
    for (const s of [-1, 1]) t.lens(b, s * 0.04, 0.004, 0, 0.0085)
  })
  for (const s of [-1, 1])
    t.flank(b, s, 0.2375, 0.51, -0.2, () => {
      b.box(0, 0, 0, 0.034, 0.006, 0.034, 0.0165, INK.black, 0.002)
      t.lens(b, 0, 0.002, 0, 0.0095)
    })
  // The black base, narrower than the box, with its sensors.
  wall(
    b,
    [
      [0.114, 0.122, -0.225, 0.235, 0.05, 0.05, 0.55],
      [0.118, 0.142, -0.25, 0.258, 0.055, 0.055, 0.8],
      [0.13, 0.158, -0.27, 0.275, 0.06, 0.055],
      [0.196, 0.18, -0.296, 0.298, 0.062, 0.05],
      [0.206, 0.19, -0.303, 0.303, 0.062, 0.05],
      [0.213, 0.198, -0.31, 0.31, 0.062, 0.05],
    ],
    INK.black,
    { caps: 1 },
  )
  t.back(b, 0, 0.165, 0.2885, 0.33, () => {
    b.box(0, 0.001, 0, 0.128, 0.006, 0.036, 0.007, INK.stone, 0.002)
    for (const s of [-1, 1]) {
      t.lens(b, s * 0.098, 0, 0.004, 0.0105)
      if (b.detail)
        for (const d of [0.12, 0.137]) b.disk(s * d, 0.001, 0.003, 0.0062, 0.004, INK.deep)
    }
  })
  t.front(b, 0, 0.165, -0.2855, 0.36, () => {
    b.box(0, 0.001, 0, 0.17, 0.006, 0.034, 0.012, INK.grey, 0.002)
    for (const s of [-1, 0, 1]) b.disk(s * 0.055, 0.003, 0, 0.0095, 0.004, INK.deep)
    for (const s of [-1, 1]) t.lens(b, s * 0.112, -0.001, 0, 0.0105)
  })
  for (const s of [-1, 1])
    for (const z of m.axles) {
      b.box(s * 0.155, 0.158, z, 0.05, 0.056, 0.092, 0.012, INK.dark, 0.006)
      if (b.detail) t.flank(b, s, 0.18, 0.168, z, () => t.bolt(b, 0, 0, 0, 0.0095))
    }
  t.foot(b, m.pennant)
}

export const lid = (b, m, t) => {
  const { INK, wall } = t
  b.region = 2
  const row = [0.5915, 0.2375, -0.349, 0.349, 0.0755, 0.0595]
  wall(
    b,
    [
      [...row.slice(0, 1), 0.2345, -0.346, 0.346, 0.0725, 0.0565, 0.7],
      [0.594, ...row.slice(1), 0.95],
      [0.61, 0.238, -0.3495, 0.3495, 0.076, 0.06],
      ...t.crown(
        [0.61, 0.238, -0.3495, 0.3495, 0.076, 0.06],
        [
          [0.011, 0.0025],
          [0.02, 0.0085],
          [0.0275, 0.0185],
          [0.032, 0.031],
          [0.0348, 0.05],
          [0.0365, 0.085],
          [0.0372, 0.14],
        ],
      ),
    ],
    INK.shell,
    { ...O, caps: 2 },
  )
  t.liner(b, [0.5915, 0.2345, -0.346, 0.346, 0.0725, 0.0565], 0.016, O)
  return t.plate(b, m.lid.y - 0.0008, -0.04)
}

export const rim = (b, m, t) => {
  const { INK } = t
  const k = m.wheel.r / 0.103
  const w = m.wheel.w / 0.037
  const n = [16, 30, 44, 60][b.detail]
  const ring = [
    [0.034, 0.0735],
    [0.0385, 0.0725],
    [0.0395, 0.069],
    [0.0375, 0.065],
    [0.0375, 0.056],
    [0.0405, 0.0535],
    [0.0415, 0.04],
    [0.0395, 0.0375],
    [0.0395, 0.03],
    [0.043, 0.028],
    [0.0455, 0.02],
    [0.0462, 0.008],
  ]
  b.lathe(
    ring.map(([y, r]) => [y * w, r * k]),
    INK.shell,
    n,
    2,
  )
  b.disk(0, 0.0462 * w, 0, 0.0085, 0.003, INK.iron, 6)
}

export const leg = (b, m, t) =>
  t.trail(b, m, { from: 0.165, up: -0.012, motor: 0.034, colour: t.INK.steel })
