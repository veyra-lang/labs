import { maskAt } from './frame.mjs'
import { tau, fmt, linear, glow, path, box, orb, stroke, label, grain, seeded } from './ink.mjs'

export const garden = {
  tag: 'A new flowering rule',
  probe: [1, 'Daily bloom'],
  caption: ({ a, answer }) =>
    'All ' +
    a['plant.age'].length +
    ' plants are ' +
    a['plant.age'][0] +
    ' days old. They kept 256 gold buds and grew ' +
    (answer - 256) +
    ' pink ones.',
  draw({ a, c, w, h }) {
    box(c, 0, 0, w, h, linear(c, 0, 0, w, h, '#122e27', '#1c432f', '#11261b'))
    const r = seeded(109),
      dx = (w * 0.968) / 16,
      dy = (h * 0.936) / 8
    const side = Math.min(dx, dy)
    for (let row = 0; row < 8; row++) {
      const y = h * 0.032 + dy * row
      box(c, w * 0.012, y, w * 0.976, dy - 1, row % 2 ? '#172d21' : '#213729', dy * 0.29)
      for (let i = 0; i < 16; i++) {
        const n = a['plant.buds'][row * 16 + i],
          seedAngle = r() * tau
        const x = w * 0.016 + (i + 0.5) * dx,
          v = y + dy * 0.43
        c.save()
        c.translate(x, v)
        stroke(
          c,
          [
            [0, 0],
            [0, side * 0.37],
          ],
          '#76a66b',
          1.8,
        )
        for (const sign of [-1, 1]) {
          const u = (sign < 0 ? 0.08 : 0.155) * side
          c.beginPath()
          c.ellipse(
            sign * side * 0.12,
            u + side * 0.04,
            side * 0.138,
            side * 0.066,
            -sign * 0.62,
            0,
            tau,
          )
          path(c, sign > 0 ? '#729259' : '#6aac70')
        }
        const radius = side * Math.min(0.271, 0.115 + n * 0.014)
        for (let j = 0; j < n; j++) {
          const angle = seedAngle + (tau * j) / n
          const petal = Math.min(side * 0.118, ((Math.PI * radius) / n) * 0.86)
          c.beginPath()
          c.ellipse(
            radius * Math.cos(angle),
            radius * Math.sin(angle),
            petal * 1.35,
            petal,
            angle,
            0,
            tau,
          )
          path(c, j < 2 ? '#ffc653' : j % 2 ? '#ff8b89' : '#ffd1b9')
        }
        orb(c, 0, 0, side * 0.068, '#e1ad5f')
        c.restore()
      }
    }
    grain(c, w, h, 712, 0.014, '#ffe09611')
  },
}

export const iceChart = {
  tag: 'Erosion along a channel',
  probe: [10, 'Ten ships'],
  caption: ({ a }) =>
    'The limit is six units. Orange ice is thinner. Marks in the water show negative readings · ' +
    a.thickness.filter(t => t < 0).length +
    '.',
  draw({ a, c, n, w, h, small }) {
    box(c, 0, 0, w, h, linear(c, 0, 0, 0, h, '#152845', '#355d77', '#6b94a9'))
    const width = (w * 0.888) / 32,
      x0 = w * 0.074,
      level = h * 0.7,
      scale = (h * 0.52) / 24
    const water = linear(c, 0, level, 0, h, '#0b586c', '#0a304e', '#0b1c34')
    box(c, 0, level, w, h - level, water)
    const r = seeded(287)
    for (let j = 0; j < 170; j++) {
      const u = w * r(),
        v = level + (h - level) * r()
      box(c, u, v, r() * 12, 0.75, '#adfff959')
    }
    for (const [i, t] of a.thickness.entries()) {
      const x = x0 + i * width
      if (t > 0) {
        const y = level - t * scale
        const cap = t >= 6 ? '#ebfeff' : '#ffc99b',
          base = t >= 6 ? '#64bace' : '#c26949'
        box(c, x, y, width - 0.6, t * scale, linear(c, x, y, x, level, cap, base))
        stroke(
          c,
          [
            [x, y],
            [x + width - 1, y],
          ],
          '#fff9ed',
          1.45,
        )
        stroke(
          c,
          [
            [x + width * 0.8, level],
            [x + width * 0.47, Math.min(level, y + 0.6 * scale * t)],
            [x + width * 0.58, y + 1],
          ],
          '#33738559',
          0.9,
        )
        stroke(
          c,
          [
            [x, level],
            [x + width * 0.78, level],
            [x + width * 0.46, level + scale * t * 0.26],
          ],
          '',
          1,
          '#93e4ee58',
        )
      } else if (t < 0) {
        const y = level + 8
        stroke(
          c,
          [
            [x + 1, y + 4],
            [x + width - 2, y - 2],
          ],
          '#ff957e',
          1.8,
        )
      }
    }
    const cutoff = level - 6 * scale
    c.setLineDash([6, 3])
    stroke(
      c,
      [
        [x0, cutoff],
        [x0 + 32 * width, cutoff],
      ],
      '#e47638',
      1.65,
    )
    c.setLineDash([])
    label(c, 6, x0 - 6, cutoff, '#fff2cd', small ? 11 : 13, 'right')
    label(c, '0', x0 - 6, level, '#e0faff', small ? 11 : 13, 'right')
    label(c, 'Six-unit limit', x0, h * 0.9, '#ffd3b0', small ? 11 : 14, 'left', 'ui')
    label(c, '32 cells', w - x0, h * 0.9, '#bbf5ff', small ? 11 : 14, 'right')
    label(c, 'Ships', x0, h * 0.096, '#f3fcff', small ? 11 : 13, 'left', 'ui')
    const s = Math.min(22, w * 0.053),
      shift = (w * 0.91 - x0 - 53) / 12
    for (let i = 0; i < 12; i++) {
      const x = x0 + 53 + shift * (i + 0.48),
        y = h * 0.095
      stroke(
        c,
        [
          [x - s * 0.42, y - s * 0.2],
          [x + s * 0.2, y - s * 0.2],
          [x + s * 0.48, y],
          [x + s * 0.2, y + s * 0.2],
          [x - s * 0.42, y + s * 0.2],
        ],
        '#cae8f679',
        0.8,
        i < n ? '#dceefa' : null,
      )
      if (i < n) box(c, x - s * 0.24, y - s * 0.12, s * 0.22, s * 0.24, '#c95833')
    }
  },
}

export const city = {
  tag: 'Overlapping shadows',
  probe: [21, 'Cover both'],
  caption: ({ n, answer }) =>
    'One shadow spans ' +
    n +
    ' windows, the other spans 5. They share ' +
    (n + 5 - (48 - answer)) +
    ' windows. Lit windows stay yellow.',
  draw({ a, c, w, h, n, small }) {
    box(c, 0, 0, w, h, linear(c, 0, 0, 0, h, '#ffb275', '#fce192', '#f9d199'))
    const r = seeded(489)
    const sunX = w * 0.783,
      sunY = h * 0.27
    orb(c, sunX, sunY, h * 0.295, glow(c, sunX, sunY, h * 0.295, '#ffe7a4aa', '#fff0ad00'))
    orb(c, sunX, sunY, h * 0.11, '#fffadd')
    for (let layer = 0; layer < 3; layer++) {
      const roof = h * (0.38 + layer * 0.09)
      for (let u = 0; u < w;) {
        const t = roof - r() * 0.16 * h,
          side = (0.013 + r() * 0.05) * w
        box(c, u, t, side, h - t, ['#d9835f', '#ac5e51', '#7b434b'][layer])
        for (let j = 0; j < side * 0.7; j += 8) box(c, u + j + 4, t + 8, 3, 7, '#ffdda54d')
        u += side + 2
      }
    }
    const margin = w * 0.037,
      step = (w - 2 * margin) / 48,
      base = h * 0.573,
      high = margin + 16 * step
    const tower = (x, stories, colour) => {
      const tall = h * 0.009 * stories
      if (stories === 0) return
      box(c, x - step * 0.65, base - tall, step * 1.3, tall, colour)
      box(c, x - step * 0.91, base - tall, step * 1.82, Math.min(5, tall), '#f4af78')
      for (let j = 1; j < stories; j += 4)
        box(c, x - step * 0.38, base - tall + j * h * 0.009, step * 0.76, h * 0.009, '#ffd88599')
      stroke(
        c,
        [
          [x, base - tall],
          [x + step * stories, base],
          [x, base],
        ],
        '',
        1,
        '#21264078',
      )
    }
    tower(margin, n, '#27354a')
    tower(high, 5, '#563850')
    box(c, 0, base, w, h - base, '#2c2740')
    box(c, 0, base, w, h * 0.035, '#c98061')
    for (let i = 0; i < 48; i++) {
      const x = margin + i * step,
        y = base + h * 0.082
      const lit = !maskAt(a.dark, i)
      box(c, x, y, step * 0.69, h * 0.162, lit ? '#ffdb7c' : '#49506c', 0.7)
      if (lit) box(c, x, y, step * 0.69, h * 0.026, '#fffbd3')
      box(c, x, y + h * 0.09, step * 0.69, 1.3, '#21133459')
    }
    label(c, 'Windows 1–48', margin, h * 0.916, '#ffefcc', small ? 11 : 14, 'left', 'ui')
    label(c, 'Fixed shadow 17–21', w - margin, h * 0.916, '#ffcea8', small ? 10 : 14, 'right')
    grain(c, w, h, 387, 0.023, '#9954291a')
  },
}

export const ferry = {
  tag: 'Differential thrust',
  probe: [50, 'Balance'],
  caption: ({ a, n }) =>
    'Port stays at 50. Starboard is ' +
    n +
    '. The turn grows from 0 to ' +
    fmt(a.angles[60], 2) +
    ' at half a second and ' +
    fmt(a.angles[120], 2) +
    ' after one second.',
  draw({ c, n, w, h, a, small }) {
    box(c, 0, 0, w, h, linear(c, 0, 0, w, h, '#11465d', '#146b75', '#0d3a54'))
    const x = w * 0.5,
      y = h * 0.5,
      r = Math.min(h * 0.408, w * 0.31)
    const rnd = seeded(589)
    for (let i = 0; i < 72; i++) {
      const u = rnd() * w,
        v = rnd() * h
      stroke(
        c,
        [
          [u, v],
          [u + 8, v - 1],
          [u + 25, v],
        ],
        '#aaebff24',
        1.2,
      )
    }
    orb(c, x, y, r, null, '#8bd2cc93')
    orb(c, x, y, r * 0.88, null, '#8bd2cc55')
    const angle = value => (value / 17) * Math.PI * 0.42
    for (let k = -22; k <= 22; k++) {
      const theta = (k * Math.PI) / 44,
        d = k % 5 === 0 ? r * 0.867 : r * 0.934
      stroke(
        c,
        [
          [x + Math.sin(theta) * d, y - Math.cos(theta) * d],
          [x + r * Math.sin(theta), y - r * Math.cos(theta)],
        ],
        '#b5ebe6a3',
        1,
      )
    }
    c.setLineDash([5, 4])
    stroke(
      c,
      [
        [x, y - r],
        [x, y + r],
      ],
      '#a7f9f2ad',
    )
    c.setLineDash([])
    const turn = angle(a.angles[120])
    const ray = t => [x + Math.sin(t) * r * 0.9, y - Math.cos(t) * r * 0.9]
    stroke(
      c,
      Array.from(a.angles, v => ray(angle(v))),
      '#ffe595',
      3.4,
    )
    orb(c, ...ray(turn), 4, '#ffae63', '#f9eded', 1)
    c.save()
    c.translate(x, y)
    c.rotate(turn)
    for (const [side, power] of [
      [-1, 50],
      [1, n],
    ]) {
      const u = side * r * 0.122
      if (power)
        stroke(
          c,
          [
            [u - r * 0.045, r * 0.4],
            [u - r * 0.098, r * (0.5 + power * 0.004)],
            [u + r * 0.098, r * (0.5 + power * 0.004)],
            [u + r * 0.045, r * 0.4],
          ],
          '',
          1,
          linear(c, 0, r * 0.4, 0, r * 0.9, '#dcfffbc8', '#a6fcf300'),
        )
    }
    stroke(
      c,
      [
        [0, -0.624 * r],
        [0.214 * r, -0.32 * r],
        [0.216 * r, 0.39 * r],
        [0.14 * r, 0.473 * r],
        [-0.14 * r, 0.473 * r],
        [-0.216 * r, 0.39 * r],
        [-0.214 * r, -0.32 * r],
      ],
      '#172e3e',
      1.3,
      '#f8f2d6',
    )
    box(c, -r * 0.136, -r * 0.28, r * 0.272, r * 0.47, '#d7ad6e', 3)
    box(c, -r * 0.163, -r * 0.16, r * 0.326, r * 0.18, '#243b4c', 3)
    box(c, -r * 0.136, 0.13 * r, 0.272 * r, 0.225 * r, '#c55432', 3)
    orb(c, 0, -r * 0.385, r * 0.048, '#427e87')
    c.restore()
    for (const [side, power] of [
      [-1, 50],
      [1, n],
    ]) {
      const u = w * (0.5 + 0.385 * side)
      box(c, u - 6, h * 0.21, 12, h * 0.48, '#01243880', 5)
      box(
        c,
        u - 6,
        h * 0.69 - h * 0.0048 * power,
        12,
        h * 0.0048 * power,
        side < 0 ? '#aaf4e9' : '#ffd384',
        5,
      )
      label(c, power, u, h * 0.121, '#fff9e0', small ? 13 : 18)
      label(
        c,
        side < 0 ? 'Port' : 'Starboard',
        u,
        h * 0.794,
        '#f4eddd',
        small ? 10 : 14,
        'center',
        'ui',
      )
    }
  },
}

export const rain = {
  tag: 'Conserved water',
  probe: [0, 'Shut gate'],
  caption: ({ a, e }) => {
    const full = a.collected.findIndex(v => v === 1024)
    return (
      fmt(e.upper.value) +
      ' above + ' +
      fmt(e.lower.value) +
      ' below = 2,048 units. ' +
      (full > 0 ? 'The trays balance on step ' + full + '.' : 'The picture shows step 30.')
    )
  },
  draw({ c, n, w, h, e, small }) {
    box(c, 0, 0, w, h, '#e7ebd8')
    const line = '#25464c',
      blue = '#2878a0'
    const room = w * 0.334,
      depth = h * 0.452
    const x1 = w * 0.065,
      x2 = w - x1 - room,
      y1 = h * 0.133,
      y2 = h * 0.389
    const pipeY = h * 0.375,
      centre = w * 0.5
    const pipeW = 11 + h * 0.065
    box(c, x1 + room, pipeY - pipeW / 2, x2 - x1 - room, pipeW, '#758984', 2)
    box(c, x2 - 13, pipeY - pipeW * 0.5, pipeW, pipeW + h * 0.07, '#758984', 2)
    const aperture = n / 72
    if (aperture > 0)
      box(
        c,
        x1 + room,
        pipeY - aperture * pipeW * 0.36,
        x2 - x1 - room,
        aperture * pipeW * 0.72,
        '#43a4b7',
        1,
      )
    box(c, centre - 3, pipeY - h * 0.157, 6, h * 0.165, '#615743', 1)
    orb(c, centre, pipeY - h * 0.17, h * 0.045, '#cb6139', '#8c3420', 1.5)
    stroke(
      c,
      [
        [centre - h * 0.035, pipeY - h * 0.17],
        [centre + h * 0.035, pipeY - h * 0.17],
      ],
      '#fbe5b9',
      2,
    )
    box(c, centre - 5, pipeY - pipeW * 0.5, 10, Math.max(1, pipeW * (1 - aperture)), '#cf663c', 1)
    const tank = (x, y, n, title) => {
      const fill = (depth * n) / 2048,
        fy = y + depth - fill
      box(c, x, y, room, depth, '#fffdf391', 6)
      if (fill > 0) {
        box(c, x + 2, fy, room - 4, fill, linear(c, 0, fy, 0, y + depth, '#5ecae2', blue), 3)
        stroke(
          c,
          [
            [x + 2, fy],
            [x + room - 2, fy],
          ],
          '#207189',
          1.7,
        )
      }
      stroke(
        c,
        [
          [x, y],
          [x, y + depth],
          [x + room, y + depth],
          [x + room, y],
        ],
        line,
        3,
      )
      for (let t = 0; t <= 8; t++)
        stroke(
          c,
          [
            [x, y + (t * depth) / 8],
            [x + (t % 4 ? 5 : 12), y + (t * depth) / 8],
          ],
          line,
          1,
        )
      label(c, title, x + room / 2, y - 12, line, small ? 11 : 14, 'center', 'ui')
      label(c, fmt(n), x + room / 2, y + depth + 16, '#18475e', small ? 14 : 18)
    }
    tank(x1, y1, e.upper.value, 'Upper')
    tank(x2, y2, e.lower.value, 'Lower')
    label(c, 'Gate', centre, h * 0.672, line, small ? 11 : 14, 'center', 'ui')
    label(c, n, centre, h * 0.785, line, small ? 14 : 18)
  },
}

export const hourglass = {
  tag: 'One column of grains',
  probe: [96, 'Never flip'],
  caption: ({ n, answer }) =>
    'Down for ' +
    n +
    ' ticks, then up for ' +
    (96 - n) +
    '. ' +
    (48 - answer) +
    ' grains finish above the halfway mark and ' +
    answer +
    ' below it.',
  draw({ c, w, h, a, n, answer, small }) {
    box(c, 0, 0, w, h, glow(c, w * 0.51, h * 0.46, h, '#47404a', '#2c2836', '#211921'))
    const x = w * 0.467,
      r = h * 0.295,
      top = h * 0.104,
      bottom = h * 0.896,
      mid = h / 2
    for (const direction of [1, -1]) {
      const y = direction === 1 ? top : bottom
      c.beginPath()
      c.moveTo(x - r, y)
      c.bezierCurveTo(
        x - r,
        y + direction * h * 0.228,
        x - r * 0.21,
        mid - direction * 0.06 * h,
        x - 6,
        mid,
      )
      c.lineTo(x + 6, mid)
      c.bezierCurveTo(
        x + r * 0.21,
        mid - direction * 0.06 * h,
        x + r,
        y + direction * h * 0.228,
        x + r,
        y,
      )
      path(
        c,
        linear(c, x - r, 0, x + r, 0, '#c8dbff54', '#c8dbff02', '#9dc6cb34', '#ebfcfa62'),
        '#d5e0dc',
        1.1,
      )
      box(c, x - r - 5, y - 4, r * 2 + 10, 8, '#b58658', 3, '#f8d59b', 1)
    }
    const dy = (bottom - top - 12) / 128
    const columnTop = top + 6
    box(c, x - 4, columnTop, 8, 128 * dy, '#221b2a', 3)
    for (let i = 0; i < 128; i++)
      if (maskAt(a.grains, i))
        box(c, x - 3.5, columnTop + i * dy, 7, dy * 0.96, i % 2 ? '#f9b843' : '#ffe19f')
    c.setLineDash([4, 3])
    stroke(
      c,
      [
        [x - r * 0.61, mid],
        [x + r * 0.61, mid],
      ],
      '#f5d492b7',
      1,
    )
    c.setLineDash([])
    const rail = w * 0.79
    for (const [y, value, title] of [
      [0.263, 48 - answer, 'Above'],
      [0.654, answer, 'Below'],
    ]) {
      label(c, title, rail, y * h, '#dbccc3', small ? 11 : 15, 'center', 'ui')
      label(c, value, rail, y * h + h * 0.119, '#ffe4a3', small ? 17 : 24)
    }
    const gx = w * 0.132
    label(c, 'Flip', gx, h * 0.39, '#dbccc3', small ? 12 : 15, 'center', 'ui')
    label(c, n, gx, h * 0.52, '#d5ece8', small ? 15 : 19)
    box(c, gx - 17, h * 0.613, 34, 4, '#6d575c', 2)
    box(c, gx - 17, h * 0.613, (34 * n) / 96, 4, '#efca92', 2)
    grain(c, w, h, 461, 0.016, '#fec48413')
  },
}
