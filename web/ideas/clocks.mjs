import { tau, fmt, linear, glow, path, box, orb, stroke, label, grain, seeded } from './ink.mjs'

// A fixed lettering made of 2,048 destinations. The Veyra displacement and
// velocity set the position and tail of the corresponding point.
function lettering() {
  const r = seeded(835)
  const points = []
  for (let i = 0; i < 2048; i++) {
    const k = i % 3,
      t = r()
    let x, y
    if (k === 0) {
      if (t < 0.44) {
        x = 0
        y = t / 0.44
      } else if (t < 0.74) {
        x = (t - 0.44) / 0.3
        y = 0
      } else {
        x = (t - 0.74) * 3.2
        y = 0.456
      }
    } else if (k === 1) {
      const ang = t * tau
      x = 0.5 + 0.51 * Math.cos(ang)
      y = 0.5 + 0.515 * Math.sin(ang)
    } else if (t < 0.8) {
      const ang = (0.9 + (t / 0.8) * 0.945) * tau
      x = 0.48 + 0.51 * Math.cos(ang)
      y = 0.5 + 0.515 * Math.sin(ang)
    } else if (t < 0.94) {
      x = 0.985
      y = 0.492 + (t - 0.8) * 2.34
    } else {
      x = 0.985 - (t - 0.94) * 7.58
      y = 0.49
    }
    points.push([
      k * 1.41 + x + (r() - 0.5) * 0.135,
      y + (r() - 0.5) * 0.095,
      r() * tau,
      0.52 + r() * 0.7,
    ])
  }
  return points
}
const ink = lettering()
export const fogPost = {
  tag: 'Spring displacement',
  probe: [0, 'After gust'],
  caption: ({ a, n }) => {
    const peak = a['dots.offset'].reduce((m, v) => Math.max(m, Math.abs(v)), 0)
    return (
      'Each of 2,048 dots has a fixed target in FOG. At tick ' +
      n +
      ' the largest displacement is ' +
      fmt(peak, 3) +
      ' units.'
    )
  },
  draw({ a, n, c, w, h, small }) {
    box(c, 0, 0, w, h, linear(c, 0, 0, 0, h, '#8fbdc7', '#e7e2c6', '#feccb0'))
    const rand = seeded(179)
    orb(c, w * 0.812, h * 0.25, h * 0.13, '#fff5d288')
    for (let k = 0; k < 2; k++) {
      const levels = [[0, h]]
      for (let j = 0; j <= 60; j++)
        levels.push([
          (j * w) / 60,
          h * (0.78 + 0.084 * k + 0.047 * Math.sin(j / 4 + k) + rand() * 0.028),
        ])
      levels.push([w, h])
      stroke(c, levels, '', 1, k ? '#506b7380' : '#6d90996e')
    }
    grain(c, w, h, 423, 0.038, '#3830241b')
    const s = Math.min(w * 0.189, h * 0.474),
      left = w * 0.5 - s * 1.91,
      top = h * 0.475 - s * 0.5
    const factor = Math.min(h * 0.021, w * 0.009)
    const off = a['dots.offset'],
      v = a['dots.velocity']
    for (let i = 0; i < ink.length; i++) {
      const [x, y, a, size] = ink[i],
        dx = Math.cos(a) * factor,
        dy = Math.sin(a) * factor
      const px = left + x * s + off[i] * dx,
        py = top + y * s + off[i] * dy
      if (Math.abs(v[i]) > 0.035)
        stroke(
          c,
          [
            [px, py],
            [px - v[i] * dx * 3, py - v[i] * dy * 3],
          ],
          '#25556366',
          0.85,
        )
      orb(c, px, py, Math.max(0.75, s * 0.012) * size, i % 17 ? '#09243fc7' : '#89311d')
    }
    label(c, '2,048 dots', 15, h - 13, '#102737', small ? 11 : 13, 'left')
    label(c, 'Tick ' + n, w - 15, h - 13, '#102737', small ? 11 : 13, 'right')
  },
}

export const fireflies = {
  tag: 'Coupled clocks',
  probe: [60, 'Strong pull'],
  caption: ({ a }) =>
    'The gap between two groups shrinks from 2.4 to ' +
    fmt(a.gap[48], 4) +
    ' radians in 48 steps. Their two markers meet as the score approaches one.',
  draw({ a, c, w, h, small }) {
    const rand = seeded(655)
    box(c, 0, 0, w, h, linear(c, 0, 0, 0, h, '#18182f', '#21475b', '#215057', '#183535'))
    for (let i = 0; i < 81; i++) orb(c, w * rand(), h * 0.72 * rand(), rand() * 0.96, '#d7f0ff79')
    for (let j = 0; j < 3; j++) {
      const pts = Array.from({ length: 39 }, (_, i) => [
        (w * i) / 38,
        h * (0.68 + j * 0.082 + Math.sin(i / 6 + j * 2) * 0.054 + rand() * 0.021),
      ])
      stroke(c, [[0, h], ...pts, [w, h]], '', 1, ['#113a42', '#0a2b36', '#09232a'][j])
    }
    for (let i = 0; i < w / 1.9; i++) {
      const x = rand() * w,
        y = h * (1.015 - rand() * 0.169)
      stroke(
        c,
        [
          [x, h],
          [x + 5, y],
        ],
        i % 2 ? '#1e4040' : '#122f32',
        1.25,
      )
    }
    const x = w * 0.5,
      y = h * 0.476,
      r = h * 0.329
    orb(c, x, y, r * 1.42, glow(c, x, y, r * 1.42, '#4e8d734d', '#16303e00'))
    for (let j = 0; j < 48; j++) {
      const t = (j * tau) / 48
      const p = d => [x + Math.cos(t) * d, y + Math.sin(t) * d]
      stroke(c, [p(r * 0.952), p(r)], j % 4 ? '#bce3d65e' : '#d9fbffda', 1.3)
    }
    const colours = ['#ffeb76', '#6aeec1']
    for (let i = 0; i < 2; i++) {
      const side = i ? -1 : 1,
        theta = -Math.PI * 0.5 + side * a.gap[48] * 0.5
      const px = x + r * 0.83 * Math.cos(theta),
        py = y + r * 0.83 * Math.sin(theta)
      const color = colours[i]
      stroke(
        c,
        [
          [x, y],
          [px, py],
        ],
        color,
        2,
      )
      orb(c, px, py, 14, glow(c, px, py, 14, color + 'ef', color + '00'))
      orb(c, px, py, 3.8, '#ffffb3')
      const cx = x + side * w * 0.287,
        cy = h * 0.618
      for (let k = 0; k < 28; k++) {
        const tx = cx + Math.cos(k) * w * (0.04 + rand() * 0.124),
          ty = cy + h * (rand() - 0.5) * 0.54
        const strength = 1.36 + Math.sin(theta + 0.33) * -0.74
        const d = (1.1 + rand() * 1.7) * strength * 0.6
        orb(c, tx, ty, d * 4.4, glow(c, tx, ty, d * 4.4, color + '72', color + '00'))
        orb(c, tx, ty, d * 0.58, color)
      }
      label(c, i ? 'Group A' : 'Group B', cx, h * 0.146, color, small ? 11 : 15, 'center', 'ui')
    }
    orb(c, x, y, 4, '#e5eec8')
    label(c, 'Phase gap · ' + fmt(a.gap[48], 3) + ' rad', x, h * 0.927, '#e3f3cb', small ? 11 : 14)
  },
}

function wheel(c, x, y, r, period, turns, shade, small) {
  c.save()
  c.translate(x, y)
  orb(c, 0, 4, r, '#1c181a')
  orb(
    c,
    0,
    0,
    r,
    linear(c, -r, -r, r, r, '#f8eaca', shade, '#765236', '#d7bb88', '#715245'),
    '#fdedbb',
    0.8,
  )
  orb(c, 0, 0, r * 0.78, '#211d20', '#60443d', r * 0.042)
  for (let j = 0; j < period; j++) {
    const t = (j / period - 0.25) * tau
    const p = d => [r * d * Math.cos(t), r * d * Math.sin(t)]
    stroke(c, [p(0.83), p(0.975)], j ? '#42332d' : '#fff4bf', j ? 1.5 : 3)
  }
  for (let i = 0; i < 6; i++) {
    c.rotate(tau / 6)
    box(c, -r * 0.055, -r * 0.77, r * 0.11, r * 0.75, shade)
  }
  orb(c, 0, 0, r * 0.57, '#392c27', shade, 1.3)
  orb(c, 0, -r * 0.9, r * 0.077, '#e3613c', '#fddc8d', 1.1)
  label(c, period, 0, 0, '#ffe9c3', r * 0.49, 'center', 'serif')
  c.restore()
  label(
    c,
    turns + (turns === 1 ? ' turn' : ' turns'),
    x,
    y + r + (small ? 17 : 24),
    '#f8dcaa',
    small ? 11 : 14,
  )
}

export const orchestra = {
  tag: 'Common periods',
  probe: [15, 'Period 15'],
  caption: ({ answer, n }) =>
    'At tick ' +
    fmt(answer) +
    ' the three wheels have made ' +
    answer / 12 +
    ', ' +
    answer / 20 +
    ' and ' +
    answer / n +
    ' full turns. No earlier positive tick fits all three periods.',
  draw({ n, answer, c, w, h, small }) {
    box(c, 0, 0, w, h, linear(c, 0, 0, w, h, '#211719', '#493232', '#1d1b20'))
    const radius = Math.min(w * 0.134, h * 0.3)
    const values = [12, 20, n]
    for (let i = 0; i < 3; i++) {
      const x = ((i + 0.5) * w) / 3,
        y = h * 0.474
      const shade = ['#cda35d', '#c98564', '#e9c997'][i]
      orb(c, x, y, radius * 1.26, null, '#f8cf8433')
      stroke(
        c,
        [
          [x + radius, y],
          [x + w / 3 - radius, y],
        ],
        i < 2 ? '#cb9e665c' : 'transparent',
        7,
      )
      wheel(c, x, y, radius, values[i], answer / values[i], shade, small)
      label(
        c,
        ['Wheel A', 'Wheel B', 'Wheel C'][i],
        x,
        y - radius - (small ? 19 : 22),
        '#f8e9c8',
        small ? 11 : 15,
        'center',
        'ui',
      )
    }
    grain(c, w, h, 731, 0.014, '#ffe8b90e')
  },
}
