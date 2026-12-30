// Cupid: a soft box that is nearly all face, with hearts for eyes and small
// white wheels far out. After Pinkbot, by two photos of its front and side.
const O = { bow: [0, 0.008, 0.006] }
const LEAN = 0.2

export const tub = (b, m, t) => {
  const { INK, wall } = t
  b.region = 1
  // The front leans back over its whole height.
  const nose = y => -0.348 + (y - 0.2) * Math.tan(LEAN)
  wall(
    b,
    [
      [0.176, 0.178, -0.294, 0.29, 0.05, 0.04, 0.5],
      [0.1785, 0.2, -0.32, 0.31, 0.062, 0.05, 0.66],
      [0.19, 0.216, -0.34, 0.324, 0.072, 0.058, 0.88],
      [0.208, 0.2215, nose(0.208) - 0.0015, 0.328, 0.078, 0.06],
      [0.235, 0.2205, nose(0.235), 0.3255, 0.08, 0.06],
      [0.36, 0.2195, nose(0.36), 0.3185, 0.082, 0.06],
      [0.506, 0.219, nose(0.506), 0.3165, 0.084, 0.06],
      [0.51, 0.2175, nose(0.51) + 0.0015, 0.315, 0.0825, 0.0585, 0.86],
    ],
    INK.shell,
    { ...O, caps: 1 },
  )
  // The forehead: over the face and a hand's width back; the lid begins behind it.
  const brow = [0.514, 0.219, nose(0.514), -0.122, 0.084, 0.008]
  const at = (dy, d) => [
    0.514 + dy,
    0.219 - d,
    nose(0.514 + dy) + 0.075 * (dy / 0.0925) ** 3,
    -0.122,
    Math.max(0.03, 0.084 - d * 0.4),
    0.008,
  ]
  wall(
    b,
    [
      [0.5105, 0.2178, nose(0.5105) + 0.001, -0.123, 0.083, 0.007, 0.8],
      brow,
      at(0.025, 0.0015),
      at(0.046, 0.0065),
      at(0.064, 0.0155),
      at(0.078, 0.029),
      at(0.0865, 0.0455),
      at(0.091, 0.066),
      at(0.0925, 0.095),
    ],
    INK.shell,
    { bow: [0, 0, 0.003], caps: 2 },
  )
  t.mouth(b, [0.51, 0.2165, -0.118, 0.314, 0.01, 0.0575], 0.27, { bow: [0, 0.008, 0.004] })
  b.region = 0
  // The face.
  t.front(b, 0, 0.386, nose(0.386) + 0.0015, LEAN, () => {
    const round = [4, 6, 9, 12][b.detail]
    b.box(0, 0, 0, 0.386, 0.016, 0.346, 0.075, INK.black, 0.006, round)
    b.box(0, 0.0025, 0, 0.352, 0.016, 0.312, 0.06, INK.glass, 0.002, round)
    b.at(0, 0.0095, 0, 0, 0, 0, () => t.face(b, 0.332, 0.292, 0.05, 5))
    b.region = 0
    t.lens(b, 0, 0.0088, 0.161, 0.0062)
  })
  // Below: the frame, a bar in front with the headlights.
  wall(
    b,
    [
      [0.1, 0.08, -0.25, 0.25, 0.03, 0.03, 0.5],
      [0.106, 0.104, -0.276, 0.27, 0.034, 0.034, 0.75],
      [0.13, 0.112, -0.286, 0.278, 0.036, 0.036],
      [0.18, 0.12, -0.288, 0.28, 0.036, 0.036],
    ],
    INK.black,
    { caps: 1 },
  )
  b.box(0, 0.148, -0.309, 0.256, 0.034, 0.026, 0.0125, INK.black, 0.006)
  for (const s of [-1, 1])
    t.front(b, s * m.lamps[0], 0.148, -0.323, 0, () => t.slot(b, 0.066, 0.013))
  if (b.detail)
    for (const s of [-1, 1])
      t.front(b, s * 0.012, 0.148, -0.322, 0, () => b.disk(0, 0, 0, 0.0055, 0.004, INK.iron, 10))
  t.back(b, 0, 0.146, 0.281, 0, () => {
    b.box(0, 0, 0, 0.16, 0.007, 0.034, 0.012, INK.grey, 0.002)
    for (const s of [-1, 1]) t.lens(b, s * 0.05, 0.002, 0, 0.0095)
  })
  t.back(b, 0, 0.4, 0.3265, 0, () => {
    b.box(0, 0, 0, 0.044, 0.006, 0.026, 0.0125, INK.black, 0.002)
    t.lens(b, 0, 0.001, 0, 0.0095)
  })
  t.brake(b, m, { z: 0.3255 })
  for (const s of [-1, 1])
    for (const z of m.axles) b.box(s * 0.116, 0.152, z, 0.036, 0.05, 0.07, 0.01, INK.dark, 0.005)
  t.foot(b, m.pennant)
}

export const lid = (b, m, t) => {
  const { INK, wall } = t
  const bow = [0, 0.008, 0.004]
  const cut = r => [r[0], r[1], -0.119, r[3], 0.008, r[5], r[6]]
  const row = [0.53, 0.22, -0.119, 0.317, 0.008, 0.061]
  b.region = 2
  wall(
    b,
    [
      [0.5125, 0.217, -0.119, 0.314, 0.008, 0.058, 0.7],
      [0.515, 0.2195, -0.119, 0.3165, 0.008, 0.0605, 0.93],
      row,
      ...t
        .crown(row, [
          [0.0185, 0.0035],
          [0.036, 0.0115],
          [0.051, 0.0235],
          [0.062, 0.0385],
          [0.069, 0.056],
          [0.0725, 0.08],
          [0.0737, 0.115],
        ])
        .map(cut),
    ],
    INK.shell,
    { bow, caps: 2 },
  )
  t.liner(b, [0.5125, 0.217, -0.118, 0.314, 0.009, 0.058], 0.035, { bow })
  return t.plate(b, m.lid.y - 0.0005, 0.02)
}

export const rim = (b, m, t) => {
  const { INK } = t
  const k = m.wheel.r / 0.103
  const w = m.wheel.w / 0.037
  const n = [16, 30, 44, 60][b.detail]
  const ring = (rows, ink, caps) =>
    b.lathe(
      rows.map(([y, r]) => [y * w, r * k]),
      ink,
      n,
      caps,
    )
  ring(
    [
      [0.034, 0.0755],
      [0.0385, 0.0745],
      [0.0398, 0.071],
      [0.0402, 0.0445],
      [0.0392, 0.0432],
    ],
    INK.shell,
    0,
  )
  ring(
    [
      [0.0392, 0.0435],
      [0.0432, 0.0415],
      [0.0445, 0.036],
      [0.0448, 0.01],
    ],
    INK.shell,
    2,
  )
}

export const leg = (b, m, t) =>
  t.trail(b, m, { from: 0.125, up: -0.02, motor: 0.03, colour: t.INK.black, spring: t.INK.steel })
