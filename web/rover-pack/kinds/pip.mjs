// Pip: a white box with a screen for a face, a brow of cameras and the knobbly
// wheels of a model truck on open arms. After the first robots of Kiwibot in
// Berkeley, by photos of the front and the back.
const O = { bow: [0, 0.005, 0.005] }
const LEAN = 0.1

export const tub = (b, m, t) => {
  const { INK, wall } = t
  // A black sole under the box.
  b.region = 0
  wall(
    b,
    [
      [0.183, 0.135, -0.24, 0.245, 0.03, 0.03, 0.5],
      [0.187, 0.166, -0.273, 0.272, 0.04, 0.035, 0.7],
      [0.203, 0.186, -0.296, 0.29, 0.048, 0.04],
      [0.226, 0.1945, -0.305, 0.298, 0.05, 0.042],
      [0.228, 0.1925, -0.303, 0.296, 0.049, 0.041],
    ],
    INK.black,
    { ...O, caps: 1 },
  )
  b.region = 1
  wall(
    b,
    [
      [0.2275, 0.193, -0.304, 0.297, 0.049, 0.041, 0.75],
      [0.23, 0.1955, -0.3065, 0.2995, 0.051, 0.043, 0.95],
      [0.262, 0.202, -0.312, 0.304, 0.054, 0.046],
      [0.4, 0.2055, -0.303, 0.306, 0.055, 0.046],
      [0.528, 0.2065, -0.289, 0.306, 0.055, 0.046],
      [0.532, 0.205, -0.287, 0.3045, 0.0535, 0.0445, 0.85],
    ],
    INK.shell,
    O,
  )
  t.mouth(b, [0.532, 0.2045, -0.232, 0.304, 0.012, 0.044], 0.3, { bow: [0, 0.005, 0.004] })
  b.region = 0
  // The black face with its screen.
  t.front(b, 0, 0.375, -0.3075, LEAN, () => {
    b.box(0, 0, 0, 0.306, 0.02, 0.242, 0.036, INK.black, 0.006, [3, 5, 8, 10][b.detail])
    b.box(0, 0.0105, 0.016, 0.222, 0.004, 0.148, 0.008, INK.deep, 0.001)
    b.at(0, 0.0115, 0.016, 0, 0, 0, () => t.face(b, 0.208, 0.134, 0.004, 1))
    b.region = 0
    b.box(0, 0.0095, -0.084, 0.232, 0.008, 0.026, 0.0125, INK.grey, 0.003)
    for (const d of [-0.085, 0, 0.085]) t.lens(b, d, 0.0125, -0.084, 0.0075)
  })
  // The brow: cameras forwards and around both corners.
  wall(
    b,
    [
      [0.518, 0.19, -0.297, -0.238, 0.03, 0.006, 0.7],
      [0.522, 0.204, -0.313, -0.238, 0.038, 0.006],
      [0.561, 0.203, -0.307, -0.238, 0.04, 0.006],
      [0.573, 0.196, -0.294, -0.238, 0.038, 0.006],
      [0.578, 0.181, -0.276, -0.238, 0.03, 0.006],
    ],
    INK.black,
    { caps: 3 },
  )
  t.front(b, 0, 0.541, -0.3105, 0.1, () => {
    for (const d of [-0.058, 0, 0.058]) t.lens(b, d, 0, 0, 0.0165)
  })
  for (const s of [-1, 1])
    b.at(s * 0.187, 0.541, -0.296, -Math.PI / 2, 0, 0, () =>
      b.at(0, 0, 0, 0, 0, -s * 0.8, () => t.lens(b, 0, -0.003, 0, 0.0145)),
    )
  // The back: a camera, and a step low down.
  t.back(b, 0, 0.42, 0.3115, 0, () => {
    b.box(0, 0, 0, 0.036, 0.008, 0.066, 0.0175, INK.black, 0.002)
    t.lens(b, 0, 0.003, -0.014, 0.0115)
    b.disk(0, 0.0045, 0.016, 0.004, 0.003, INK.deep)
  })
  t.brake(b, m, { z: 0.3115 })
  // Below: the open frame of the truck.
  b.box(0, 0.128, 0, 0.15, 0.05, 0.42, 0.014, INK.dark, 0.006)
  b.box(0, 0.168, 0, 0.21, 0.034, 0.3, 0.012, INK.black, 0.005)
  for (const s of [-1, 1]) {
    // Both ends look the same: a bumper with two round lamps.
    const look = s < 0 ? t.front : t.back
    b.box(0, 0.135, s * 0.262, 0.085, 0.022, 0.12, 0.008, INK.dark, 0.004)
    b.box(0, 0.135, s * 0.322, 0.176, 0.042, 0.022, 0.0105, INK.black, 0.005)
    look(b, 0, 0.142, s * 0.331, 0, () => {
      for (const d of [-1, 1])
        if (s < 0) b.at(d * m.lamps[0], 0.001, 0, 0, 0, 0, () => t.lamp(b, m.lamps[3], INK.dark))
        else t.lens(b, d * 0.026, 0.001, 0, 0.0145)
    })
    if (b.detail)
      for (const z of m.axles) {
        b.at(s * 0.086, 0.125, z, 0, 0, Math.PI / 2, () =>
          b.disk(0, 0, 0, 0.026, 0.05, INK.iron, 14),
        )
        b.rod([s * 0.1, 0.186, z - 0.05], [s * 0.1, 0.186, z + 0.05], 0.007, INK.dark, 8)
      }
  }
  t.foot(b, m.pennant)
}

export const lid = (b, m, t) => {
  const { INK, wall } = t
  const bow = [0, 0.005, 0.004]
  const cut = r => [r[0], r[1], -0.23, r[3], 0.008, r[5], r[6]]
  const row = [0.546, 0.208, -0.23, 0.3085, 0.008, 0.0485]
  b.region = 2
  wall(
    b,
    [
      [0.535, 0.2045, -0.23, 0.305, 0.008, 0.045, 0.7],
      [0.5375, 0.2075, -0.23, 0.308, 0.008, 0.048, 0.93],
      row,
      ...t
        .crown(row, [
          [0.01, 0.002],
          [0.019, 0.0085],
          [0.0245, 0.0185],
          [0.0265, 0.03],
          [0.0275, 0.07],
          [0.028, 0.12],
        ])
        .map(cut),
    ],
    INK.shell,
    { bow, caps: 2 },
  )
  t.liner(b, [0.535, 0.2045, -0.229, 0.305, 0.009, 0.045], 0.014, { bow })
  t.back(b, 0, 0.5455, 0.3125, 0, () => b.box(0, 0, 0, 0.1, 0.006, 0.012, 0.005, INK.black, 0.0015))
  return t.plate(b, m.lid.y - 0.0008, 0.04)
}

export const rim = (b, m, t) => {
  const { INK } = t
  const k = m.wheel.r / 0.103
  const w = m.wheel.w / 0.037
  const n = [14, 28, 40, 56][b.detail]
  const ring = (rows, ink, caps) =>
    b.lathe(
      rows.map(([y, r]) => [y * w, r * k]),
      ink,
      n,
      caps,
    )
  ring(
    [
      [0.034, 0.067],
      [0.0395, 0.0655],
      [0.0405, 0.0615],
      [0.0385, 0.0585],
    ],
    INK.grey,
    0,
  )
  ring(
    [
      [0.0385, 0.0595],
      [0.0398, 0.055],
      [0.0415, 0.02],
    ],
    INK.dark,
    2,
  )
  if (b.detail)
    for (let i = 0; i < 10; i++)
      b.at(0, 0, 0, 0, (i * Math.PI) / 5, 0, () =>
        b.disk(0, 0.0403 * w, 0.0425 * k, 0.0066, 0.0022, INK.deep, 8),
      )
  ring(
    [
      [0.041, 0.023],
      [0.0455, 0.0195],
      [0.047, 0.012],
    ],
    INK.grey,
    2,
  )
  b.disk(0, 0.0485 * w, 0, 0.0085, 0.005, INK.steel, 6)
}

/** Two flat arms and a long spring, as under a model truck. */
export const leg = (b, m, t) => {
  const { INK } = t
  const hub = m.wheel.y - m.leg.y
  const end = m.wheel.x - m.wheel.w
  b.region = 5
  b.at(end - 0.004, hub, 0, 0, 0, -Math.PI / 2, () =>
    b.disk(0, 0, 0, 0.026, 0.03, INK.dark, [8, 12, 18, 22][b.detail]),
  )
  for (const [y, z, thick] of [
    [-0.018, 0.045, 0.0075],
    [0.022, 0.03, 0.006],
  ])
    for (const s of b.detail ? [-1, 1] : [0])
      b.rod(
        [0.09, hub + y * 1.3, s * z],
        [end - 0.006, hub + y, s * 0.012],
        thick,
        INK.dark,
        [4, 6, 8, 8][b.detail],
      )
  if (!b.detail) return
  for (const z of [-0.02, 0.02]) {
    const [low, high] = [
      [end - 0.026, hub - 0.004, z],
      [0.1, -0.006, z],
    ]
    b.rod(low, high, 0.0048, INK.steel, 8)
    const turns = 6
    const steps = turns * [0, 7, 10, 12][b.detail]
    const [dx, dy] = [high[0] - low[0], high[1] - low[1]]
    const l = Math.hypot(dx, dy)
    const coil = Array.from({ length: steps + 1 }, (_, i) => {
      const a = (i / steps) * turns * Math.PI * 2
      const k = 0.18 + (0.72 * i) / steps
      return [
        low[0] + dx * k + (-dy / l) * Math.cos(a) * 0.011,
        low[1] + dy * k + (dx / l) * Math.cos(a) * 0.011,
        z + Math.sin(a) * 0.011,
      ]
    })
    t.pipe(b, coil, 0.0024, INK.red, [0, 4, 5, 6][b.detail])
  }
}
