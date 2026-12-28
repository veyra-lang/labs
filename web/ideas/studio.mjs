import { maskAt } from './frame.mjs'
import {
  tau,
  clamp,
  fmt,
  sum,
  linear,
  glow,
  path,
  box,
  orb,
  stroke,
  label,
  grain,
  tick,
} from './ink.mjs'

const polar = (x, y, r, a) => [x + r * Math.cos(a), y + r * Math.sin(a)]
function arc(c, x, y, r0, r1, from, to, color) {
  c.beginPath()
  c.arc(x, y, r1, from, to)
  c.arc(x, y, r0, to, from, true)
  c.closePath()
  path(c, color)
}

export const kiln = {
  tag: 'Heat diffusion',
  probe: [0, 'Original heat'],
  caption: ({ a }) =>
    'Top ' +
    fmt(a.rim[0], 2) +
    ' · opposite ' +
    fmt(a.rim[4], 2) +
    '. All eight points still hold ' +
    fmt(sum(a.rim), 1) +
    ' heat units.',
  draw({ a, c, w, h, small }) {
    const x = w / 2,
      y = h / 2,
      r = Math.min(h * 0.365, w * 0.32, h * 0.5 - 32)
    box(c, 0, 0, w, h, glow(c, x, y, h * 0.9, '#542c25', '#30201f', '#1d181d'))
    grain(c, w, h, 549, 0.015)
    for (let i = 1; i <= 5; i++)
      orb(c, x, y, r * (1.12 + i * 0.25), null, '#f8bc8711', i === 1 ? 1.4 : 0.75)
    const earth = linear(
      c,
      x - r,
      y - r,
      x + r,
      y + r,
      '#eb9762',
      '#ae5239',
      '#582d28',
      '#693a2d',
      '#c66840',
    )
    c.shadowBlur = r * 0.24
    c.shadowOffsetY = 6
    c.shadowColor = '#08040b99'
    orb(c, x, y + r * 0.07, r, '#6a362d')
    c.shadowColor = 'transparent'
    orb(c, x, y, r, earth, '#f1a762', 1)
    orb(
      c,
      x,
      y,
      r * 0.72,
      glow(c, x, y - r * 0.15, r * 0.88, '#171318', '#2c1719', '#442322', '#d66843'),
    )
    for (let j = 0; j < 20; j++)
      orb(c, x, y, r * (0.42 + 0.012 * j), null, j % 4 ? '#120d131c' : '#f6a67813', 0.8)
    for (let i = 0; i < 8; i++) {
      const angle = ((i - 2) * tau) / 8,
        from = angle - tau / 16 + 0.017,
        to = angle + tau / 16 - 0.017
      const fraction = Math.sqrt(clamp(a.rim[i] / 800))
      const tint = t =>
        'rgb(' +
        Math.round(95 + 160 * clamp(t * 2)) +
        ',' +
        Math.round(44 + 191 * clamp(t)) +
        ',' +
        Math.round(40 + 140 * clamp(t * t)) +
        ')'
      const warm = linear(
        c,
        ...polar(x, y, r * 0.57, angle),
        ...polar(x, y, r, angle),
        '#502427',
        tint(fraction),
        tint(fraction * 1.35),
      )
      arc(c, x, y, 0.697 * r, 0.973 * r, from, to, warm)
      arc(c, x, y, 0.972 * r, 0.998 * r, from, to, '#f9b88299')
      arc(c, x, y, 0.689 * r, 0.728 * r, from, to, '#56282599')
      const [u, v] = polar(x, y, 0.84 * r, angle)
      c.globalAlpha = clamp(fraction * 1.35)
      if (fraction > 0)
        orb(c, u, v, r * 0.57, glow(c, u, v, r * 0.57, '#ffec91dd', '#fa7e33a0', '#f1550000'))
      c.globalAlpha = 1
      orb(c, u, v, 3.8, '#2b1b1b', '#ffddaa')
      const [p, q] = polar(x, y, r + 11, angle)
      const side = Math.round(Math.cos(angle))
      const endX = p + side * (small ? 5 : 12)
      stroke(c, [polar(x, y, r + 0.5, angle), [p, q], [endX, q]], '#fed29d91', 1)
      label(
        c,
        fmt(a.rim[i], 2),
        endX + side * 5,
        q + (!side ? Math.sin(angle) * 6 : 0),
        '#ffe3bd',
        small ? 11 : 13,
        side < 0 ? 'right' : side > 0 ? 'left' : 'center',
        'mono',
        small ? 40 : 80,
      )
    }
    label(c, 'RIM', x, y - 8, '#eccab4', small ? 10 : 12, 'center', 'ui')
    label(c, '× 8', x, y + 10, '#ffc986', small ? 14 : 18)
  },
}

export const lens = {
  tag: 'Geometric optics',
  probe: [100, 'At focus'],
  pick: (x, w) => ((x * w - w * 0.16) * 142) / (w * 0.84 - (w < 520 ? 62 : 118)),
  caption: ({ n, a }) =>
    'The outer rays land ' +
    fmt(Math.abs(a.hits[0]), 3) +
    ' mm from the centre. ' +
    (n < 100
      ? 'The sensor sits before the crossing.'
      : n === 100
        ? 'All 33 rays land together.'
        : 'Past focus, the rays cross and spread out again.'),
  draw({ a, n, c, w, h, small }) {
    const x = w * 0.16,
      mid = h * 0.505,
      mm = (w - x - (small ? 62 : 118)) / 142
    const screen = x + n * mm,
      focus = x + 100 * mm,
      rail = w - (small ? 23 : 51),
      magnify = h * 0.049
    box(c, 0, 0, w, h, linear(c, 0, 0, w, h, '#101d33', '#152d46', '#06182c'))
    const unit = Math.max(14, mm * 5)
    for (let i = x % unit; i < w; i += unit)
      stroke(
        c,
        [
          [i, 0],
          [i, h],
        ],
        '#b2ddff13',
      )
    for (let j = mid % unit; j < h; j += unit)
      stroke(
        c,
        [
          [0, j],
          [w, j],
        ],
        '#b2ddff13',
      )
    const base = h * 0.84
    stroke(
      c,
      [
        [8, base],
        [x + 138 * mm, base],
      ],
      '#7297b9',
    )
    for (let i = 0; i <= 135; i += 5) {
      const u = x + i * mm
      stroke(
        c,
        [
          [u, base],
          [u, base + (i % 25 ? 4 : 8)],
        ],
        '#b4d7ed',
      )
      if (!(i % 25)) label(c, i, u, base + 17, i === 100 ? '#ffcf74' : '#b0c9df', small ? 10 : 12)
    }
    c.setLineDash([4, 5])
    stroke(
      c,
      [
        [4, mid],
        [x + 139 * mm, mid],
      ],
      '#b5deef99',
      1,
    )
    stroke(
      c,
      [
        [focus, h * 0.24],
        [focus, base],
      ],
      '#ffba4a96',
    )
    c.setLineDash([])
    for (let i = 0; i < 33; i++) {
      const yy = mid - (i - 16) * mm
      const hit = mid - a.hits[i] * mm
      stroke(
        c,
        [
          [7, yy],
          [x, yy],
          [screen, hit],
        ],
        i % 8 === 0 ? '#abf7ff' : '#8de6ffc9',
        i % 8 === 0 ? 1.5 : 0.6,
      )
      if (n < 100) {
        c.setLineDash([2, 4])
        stroke(
          c,
          [
            [screen, hit],
            [focus, mid],
          ],
          '#99dcff35',
          0.8,
        )
        c.setLineDash([])
      }
    }
    const lensRadius = Math.max(h * 0.192, mm * 18),
      curve = lensRadius * 0.35
    c.beginPath()
    c.moveTo(x, mid - lensRadius)
    c.bezierCurveTo(
      x + curve,
      mid - lensRadius * 0.65,
      x + curve,
      mid + lensRadius * 0.65,
      x,
      mid + lensRadius,
    )
    c.bezierCurveTo(
      x - curve,
      mid + lensRadius * 0.65,
      x - curve,
      mid - lensRadius * 0.65,
      x,
      mid - lensRadius,
    )
    path(
      c,
      linear(c, x - curve, mid, x + curve, mid, '#8fe7fb9d', '#dbffff42', '#6cb9ea65', '#baf7ffcf'),
      '#bdffff',
      1.25,
    )
    label(c, 'Lens', x, h * 0.12, '#b3dff1', small ? 12 : 14, 'center', 'ui')
    stroke(
      c,
      [
        [screen, h * 0.206],
        [screen, base],
      ],
      '#fec36c',
      2,
    )
    box(c, screen - 4, h * 0.2 - 3, 8, 7, '#ffc372', 2)
    label(c, n + ' mm', screen, h * 0.12, '#ffd289', small ? 12 : 14)
    if (n === 100)
      orb(c, screen, mid, 23, glow(c, screen, mid, 23, '#fff7ca', '#ffd06280', '#ffb43c00'))
    for (const height of a.hits) orb(c, screen, mid - height * mm, 1.3, '#ffefaa')
    const half = small ? 17 : 31
    box(c, rail - half, h * 0.176, 2 * half, h * 0.666, '#061424', 8, '#416283')
    label(c, 'Hits', rail, h * 0.1, '#ffeecc', small ? 11 : 14, 'center', 'ui')
    for (let i = -6; i <= 6; i++) {
      const yy = mid + i * magnify
      stroke(
        c,
        [
          [rail - half, yy],
          [rail - half + (i % 6 ? 3 : 6), yy],
        ],
        '#9ac4d7',
      )
    }
    for (const height of a.hits)
      orb(c, rail, mid - height * magnify, small ? 1.75 : 2.4, '#ffd485b8')
    label(c, '±6 mm', rail, h * 0.916, '#bbd8ee', small ? 10 : 12)
  },
}

export const paper = {
  tag: 'Mirrored cuts',
  probe: [12, 'Larger cut'],
  caption: ({ answer }) =>
    fmt((1024 - answer) / 4) +
    ' cut cells on each of four layers. Unfolding reveals ' +
    fmt(1024 - answer) +
    ' missing cells out of 1,024.',
  draw({ a, c, w, h, small }) {
    box(c, 0, 0, w, h, linear(c, 0, 0, w, h, '#224856', '#225f63', '#173d47'))
    grain(c, w, h, 81, 0.025)
    const side = Math.min(w * 0.55, h * 0.85),
      x = w * 0.68 - side * 0.5,
      y = h * 0.5 - side * 0.5
    const sketch = (sx, sy, rows, size) => {
      const step = size / rows
      const contour = new Path2D()
      for (let j = 0; j < rows; j++) {
        let i = 0
        while (i < rows) {
          if (maskAt(a.cut, i + 32 * j)) {
            i++
            continue
          }
          const from = i
          while (i < rows && !maskAt(a.cut, i + j * 32)) i++
          contour.rect(
            sx + step * from - 0.1,
            sy + j * step - 0.1,
            step * (i - from) + 0.2,
            step + 0.2,
          )
        }
      }
      c.save()
      c.setLineDash([3, 5])
      box(c, sx, sy, size, size, null, 0, '#ffecb785', 1)
      c.setLineDash([])
      c.shadowColor = '#102b37c0'
      c.shadowOffsetX = 4
      c.shadowOffsetY = 5
      c.shadowBlur = 6
      c.fillStyle = '#ffdc97'
      c.fill(contour)
      c.shadowColor = 'transparent'
      c.clip(contour)
      box(
        c,
        sx,
        sy,
        size,
        size,
        linear(c, sx, sy, sx + size, sy + size, '#fff1c4', '#f2d594', '#fff6ce'),
      )
      grainInside(c, sx, sy, size)
      for (let j = 1; j < rows; j++) {
        const d = j * step
        stroke(
          c,
          [
            [sx + d, sy],
            [sx + d, sy + size],
          ],
          '#93643518',
          0.6,
        )
        stroke(
          c,
          [
            [sx, sy + d],
            [sx + size, sy + d],
          ],
          '#93643518',
          0.6,
        )
      }
      if (rows === 32) {
        const half = size / 2
        box(c, sx, sy, half, half, '#ffba4c29')
        box(c, sx + half, sy + half, half, half, '#a9642519')
        stroke(
          c,
          [
            [sx + half, sy],
            [sx + half, sy + size],
          ],
          '#ad7a41',
          1.4,
        )
        stroke(
          c,
          [
            [sx, sy + half],
            [sx + size, sy + half],
          ],
          '#fffeeb',
          1.4,
        )
      }
      c.restore()
      for (const i of [0, 1])
        for (const j of [0, 1]) tick(c, sx + i * size, sy + j * size, 3.5, '#ffda99')
    }
    const mini = side * 0.51,
      l = w * 0.198 - mini * 0.5
    const top = (h - mini) / 2
    sketch(l, top, 16, mini)
    sketch(x, y, 32, side)
    label(c, 'Folded', l + mini / 2, top - 18, '#fff2bb', small ? 12 : 16, 'center', 'serif')
    label(c, '16 × 16', l + mini / 2, top + mini + 18, '#c7e9dc', small ? 11 : 13)
  },
}
function grainInside(c, x, y, size) {
  c.save()
  c.translate(x, y)
  grain(c, size, size, 42, 0.038, '#80624521')
  c.restore()
}
