import { circle, ellipse, glow, line, rect, shape, tau } from '../paint.mjs'

const ink = '#1c3440',
  charcoal = '#18303a',
  steel = '#668386',
  cream = '#fff0c1'
const paint = '#cf422b',
  shade = '#992d23',
  brass = '#efaa42'

function wheel(g, x, r, angle) {
  g.save()
  g.translate(x, 0)
  circle(g, 0, 0, r, charcoal)
  circle(g, 0, 0, r - 2, steel, cream, 1)
  circle(g, 0, 0, r - 4, ink)
  g.rotate(angle)
  for (let i = 0; i < 8; i++) {
    line(
      g,
      [
        [3, 0],
        [r - 4, 0],
      ],
      steel,
      1.9,
    )
    g.rotate(tau / 8)
  }
  circle(g, 0, 0, 4, brass, ink, 0.9)
  g.restore()
}

function locomotive(g, number, lit, blue) {
  const paint = blue ? '#2185bd' : '#cf422b',
    shade = blue ? '#174b8b' : '#992d23'
  shape(
    g,
    [
      [-53, -17],
      [-53, -49],
      [-49, -62],
      [-10, -62],
      [-10, -15],
    ],
    paint,
    ink,
    1.8,
  )
  shape(
    g,
    [
      [-52, -17],
      [-52, -57],
      [-49, -62],
      [-45, -59],
      [-45, -16],
    ],
    shade,
  )
  rect(g, -46, -57, 29, 25, cream, 3, ink, 1.5)
  rect(g, -43, -54, 23, 19, lit ? '#ffc458' : '#366276', 2)
  shape(
    g,
    [
      [-43, -52],
      [-30, -53],
      [-41, -37],
    ],
    '#fee7b993',
  )
  line(
    g,
    [
      [-31, -56],
      [-31, -34],
    ],
    cream,
    2.1,
  )
  shape(
    g,
    [
      [-58, -61],
      [-53, -68],
      [-9, -68],
      [-4, -61],
    ],
    ink,
  )
  rect(g, -57, -63, 52, 3, steel, 1)
  rect(g, -45, -27, 25, 6, shade, 1)
  rect(g, -13, -45, 51, 31, paint, 5, ink, 2.1)
  rect(g, -12, -29, 49, 13, shade, 4)
  rect(g, -8, -42, 43, 5, blue ? '#8fdbed' : '#ff8360', 2)
  for (const x of [-6, 21]) rect(g, x, -46, 3.8, 31, brass, 1, ink, 0.7)
  rect(g, 32, -45, 8, 31, charcoal, 2)
  rect(g, 9, -50, 8, 6, brass)
  circle(g, 13, -50, 4, brass, ink, 0.7)
  shape(
    g,
    [
      [23, -45],
      [23, -55],
      [17, -66],
      [38, -66],
      [32, -55],
      [32, -45],
    ],
    ink,
  )
  rect(g, 18, -67, 19, 4, steel, 1)
  rect(g, 20, -63, 15, 2, brass)
  rect(g, 37, -40, 9, 13, brass, 2, ink, 1)
  rect(g, 43, -38, 3, 9, cream, 1)
  if (lit) {
    shape(
      g,
      [
        [46, -38],
        [104, -54],
        [104, -8],
        [46, -29],
      ],
      '#fff5a943',
    )
    glow(g, 46, -34, 18, '#fff6b185')
  }
  shape(
    g,
    [
      [40, -16],
      [59, 5],
      [42, 5],
      [35, -8],
    ],
    paint,
    ink,
    1.6,
  )
  line(
    g,
    [
      [45, -6],
      [49, 2],
    ],
    cream,
    1.6,
  )
  circle(g, 6, -29, 10.5, cream, shade, 1.2)
  g.fillStyle = shade
  g.font = '800 14px Manrope'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  if (blue) {
    g.save()
    g.scale(-1, 1)
    g.fillText('B', -6, -28)
    g.restore()
  } else g.fillText(String(number), 6, -28)
}

function mail(g) {
  rect(g, -45, -50, 90, 35, '#157774', 3, ink, 2)
  rect(g, -44, -29, 88, 13, '#0c585b')
  rect(g, -48, -54, 96, 7, ink, 3)
  for (let x = -42; x < 43; x += 13) rect(g, x, -48, 2, 31, '#feeabd44')
  for (const x of [-41, 32]) rect(g, x, -49, 7, 32, brass, 1, ink, 1)
  g.save()
  g.translate(0, -33)
  g.rotate(-0.07)
  rect(g, -19, -12, 38, 24, cream, 1, ink, 1)
  line(
    g,
    [
      [-18, 11],
      [0, -5],
      [18, 11],
    ],
    '#a16b4b',
    1.8,
  )
  shape(
    g,
    [
      [-18, -11],
      [0, 4],
      [18, -11],
    ],
    '#f7dfb3',
    '#9e5a46',
    1.8,
  )
  circle(g, 0, 2, 4, paint)
  g.restore()
}

function body(g, front, rear, u, spin, number, cargo, night, blue = false) {
  g.save()
  const x = (front[0] + rear[0]) * 0.5,
    y = (front[1] + rear[1]) * 0.5
  g.translate(x, y)
  g.rotate(Math.atan2(front[1] - rear[1], front[0] - rear[0]))
  g.scale(u / 100, u / 100)
  rect(g, -50, -15, 100, 14, ink, 3)
  rect(g, -55, -19, 107, 6, brass, 1, ink, 1.5)
  if (cargo) mail(g)
  else locomotive(g, number, night, blue)
  for (let j = 0; j < 8; j++) circle(g, -44 + j * 12, -16, 1.05, ink)
  for (const d of [-1, 1]) wheel(g, d * 31.5, 15.5, spin)
  if (!cargo) {
    wheel(g, 0, 10.8, spin * 1.42)
    const offset = Math.cos(spin) * 6,
      y = Math.sin(spin) * 6
    line(
      g,
      [
        [-31.5 + offset, y],
        [31.5 + offset, y],
      ],
      ink,
      5.7,
    )
    line(
      g,
      [
        [-31.5 + offset, y],
        [31.5 + offset, y],
      ],
      cream,
      3,
    )
    for (const d of [-1, 1]) circle(g, d * 31.5 + offset, y, 2.4, paint)
  }
  g.restore()
}

export function train(g, points, units, phase, level, t, rolling, fallen, blue = false) {
  const u = units
  const front = points[0],
    back = points[1]
  if (!fallen) {
    for (let i = 0; i < 5; i++) {
      const progress = (i / 5 + t * 0.46) % 1
      const radius = u * (0.037 + progress * 0.105)
      const x =
        front[0] -
        u * (0.04 + progress * (rolling ? 1.52 : 0.48)) +
        0.048 * u * Math.sin(i + progress * 4)
      const y = front[1] - u * (0.75 + progress * 0.84)
      g.save()
      g.globalAlpha = (1 - progress) * 0.85
      ellipse(g, x, y, radius * 1.2, radius, '#fffbe8')
      circle(g, x + radius * 0.64, y - radius * 0.36, radius * 0.81, '#fffbe8')
      g.restore()
    }
  }
  if (points.length === 4) {
    line(
      g,
      [
        [back[0], back[1] - u * 0.09],
        [points[2][0], points[2][1] - u * 0.09],
      ],
      ink,
      0.05 * u,
    )
    body(g, points[2], points[3], u, phase, 0, true, level === 4)
  }
  body(g, front, back, u, phase, level + 1, false, level === 4, blue)
}
