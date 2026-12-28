import {
  tau,
  fmt,
  linear,
  glow,
  path,
  box,
  orb,
  stroke,
  label,
  grain,
  seeded,
  sum,
} from './ink.mjs'

// Decimal strings come from the Veyra big-integer reader. Do not send an
// account balance or the dice outcomes through a floating-point conversion.
const grouped = digits => digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
export const ledger = {
  tag: 'Exact decimal subtraction',
  probe: [6, 'Before carry'],
  caption: ({ digits, n }) =>
    'Add ' +
    n +
    ' cents, then subtract 9,007,199,254,740,990 cents. The exact remainder is ' +
    grouped(digits.remaining) +
    ' cents.',
  draw({ c, w, h, digits, small }) {
    box(c, 0, 0, w, h, '#134437')
    grain(c, w, h, 149, 0.034, '#d7f0bc18')
    const ticket = Math.min(w * 0.906, h * 2.35)
    const left = (w - ticket) / 2,
      top = h * 0.081,
      margin = ticket * 0.045
    c.save()
    c.shadowColor = '#081f17b3'
    c.shadowBlur = 15
    c.shadowOffsetY = 6
    box(c, left, top, ticket, h * 0.83, '#fcf3dc', 1)
    c.restore()
    for (let i = 0; i < 20; i++) {
      const u = left + ((i + 0.5) * ticket) / 20
      for (const v of [top, h * 0.911]) orb(c, u, v, 3, '#134437')
    }
    const slots = digits.balance.length,
      step = (ticket - 2 * margin) / slots
    const ink = '#21362a',
      stamp = '#ab3924',
      anchor = left + margin
    label(c, 'ADJUSTED BALANCE', anchor, h * 0.206, ink, small ? 11 : 13, 'left')
    label(c, 'CENTS', left + ticket - margin, h * 0.206, ink, small ? 11 : 13, 'right')
    for (const [i, d] of Array.from(digits.balance).entries()) {
      const x = anchor + i * step
      const changed = '9007199254740993'[i] !== d
      box(c, x, h * 0.295, step - 1, h * 0.198, changed ? '#f3c9aa' : '#ece5cd', 1, '#4439161c')
      label(c, d, x + step / 2, h * 0.394, changed ? stamp : ink, Math.min(step * 0.96, h * 0.121))
    }
    c.setLineDash([4, 3])
    stroke(
      c,
      [
        [anchor, h * 0.594],
        [left + ticket - margin, h * 0.594],
      ],
      '#63482370',
    )
    c.setLineDash([])
    label(c, 'Exact remainder', anchor, h * 0.737, ink, small ? 13 : 18, 'left', 'serif')
    const n = digits.remaining.length,
      dx = Math.min(30, ticket * 0.082)
    for (const [i, ch] of Array.from(digits.remaining).entries()) {
      const x = left + ticket - margin - dx * (n - i - 0.5)
      if (i === n - 1) box(c, x - dx * 0.5, h * 0.642, dx, h * 0.187, stamp, 4)
      label(c, ch, x, h * 0.737, i === n - 1 ? '#fff5ce' : ink, small ? 16 : 21)
    }
  },
}

export const pantry = {
  tag: 'Exact counts',
  probe: [2, 'Two dice'],
  caption: ({ n, answer }) =>
    'The count includes every roll with at least one six. Subtracting 5^' +
    n +
    ' from 6^' +
    n +
    ' leaves ' +
    answer +
    (answer === 1 ? ' digit.' : ' digits.'),
  draw({ digits, c, w, h, n, small }) {
    box(c, 0, 0, w, h, linear(c, 0, 0, w, h, '#463044', '#251e36', '#1a1731'))
    const x = w * 0.16,
      y = h * 0.44,
      s = Math.min(h * 0.334, w * 0.176)
    c.save()
    c.translate(x, y)
    c.rotate(-0.16)
    box(c, -s / 2, -s * 0.4, s, s, '#b7826a', s * 0.19)
    box(
      c,
      -s / 2,
      -s / 2,
      s,
      s,
      linear(c, -s * 0.5, 0, s * 0.5, s * 0.4, '#fffae1', '#efcda3'),
      s * 0.19,
    )
    for (const u of [-0.222, 0.222])
      for (const v of [-0.3, 0, 0.3]) {
        orb(c, u * s, v * s, s * 0.081, '#793242')
        orb(c, (u - 0.019) * s, (v - 0.014) * s, s * 0.046, '#ab503a')
      }
    c.restore()
    label(c, '× ' + n, x, h * 0.788, '#ffda9d', small ? 17 : 24)
    const left = w * 0.302,
      available = w * 0.648
    label(c, 'Winning outcomes', left, h * 0.182, '#ffc586', small ? 13 : 18, 'left', 'ui')
    const width = Math.min(26, available / 13),
      perRow = Math.max(16, Math.floor(available / (0.62 * width)))
    const lines = digits.winning.match(new RegExp('.{1,' + perRow + '}', 'g'))
    for (let i = 0; i < lines.length; i++) {
      const yy = h * 0.488 + (i - (lines.length - 1) / 2) * width * 1.38
      label(c, lines[i], left, yy, '#fff5df', width, 'left', 'mono', available)
    }
    const gap = available / 64
    for (let i = 0; i < 64; i++)
      box(
        c,
        left + i * gap,
        h * 0.785,
        gap * 0.72,
        h * 0.072,
        i < digits.winning.length ? '#fda75c' : '#594456',
        1,
      )
    label(c, 'One mark per digit', left, h * 0.922, '#eed0bc', small ? 10 : 13, 'left')
  },
}

export const calendar = {
  tag: 'Accumulated drift',
  probe: [134, 'First day'],
  caption: ({ digits, answer }) => {
    const tail = digits.drift.slice(-4).padStart(4, '0')
    return (
      'The two year lengths differ by 0.0075 days. The clocks are now ' +
      answer +
      '.' +
      tail +
      ' days apart. Only whole days count.'
    )
  },
  draw({ c, w, h, digits, answer, small }) {
    const remainder = Number(digits.drift.slice(-4)) / 10000
    box(c, 0, 0, w, h, linear(c, 0, 0, 0, h, '#173044', '#264e61'))
    const x = w * 0.237,
      y = h * 0.46,
      r = Math.min(w * 0.178, h * 0.338)
    for (let i = 0; i < 7; i++) orb(c, x, y, r * (0.5 + 0.18 * i), null, '#f3ebd81c')
    orb(c, x, y, r, '#153346', '#bdc8bc', 1.25)
    for (let t = 0; t < 24; t++) {
      const theta = (t * tau) / 24
      const p = s => [x + Math.sin(theta) * s * r, y - Math.cos(theta) * s * r]
      stroke(
        c,
        [p(t % 6 === 0 ? 0.752 : 0.855), p(0.954)],
        t % 6 === 0 ? '#ffe1a3' : '#d7ecd8',
        t % 6 ? 1 : 1.75,
      )
    }
    c.beginPath()
    c.arc(x, y, r * 0.669, -Math.PI / 2, tau * remainder - Math.PI / 2)
    path(c, null, '#ffbc5f', Math.max(3, r * 0.085))
    const th = tau * remainder
    orb(c, x + Math.sin(th) * r * 0.669, y - Math.cos(th) * r * 0.669, 3.8, '#fff6bb')
    label(c, fmt(100 * remainder, 2) + '%', x, y, '#ffe2a0', small ? 13 : 18)
    label(c, 'Partial day', x, h * 0.911, '#d9eada', small ? 11 : 14, 'center', 'ui')
    const dx = w * 0.093,
      dy = h * 0.181,
      left = w * 0.479
    label(c, 'Whole days', left, h * 0.142, '#d9eada', small ? 12 : 15, 'left', 'ui')
    for (let i = 0; i < 15; i++) {
      const x = left + (i % 5) * dx,
        y = h * 0.25 + Math.floor(i / 5) * dy
      const on = i < answer
      box(
        c,
        x,
        y,
        dx * 0.895,
        dy * 0.86,
        on ? '#ffdc96' : '#173248',
        3,
        on ? '#ffd18a' : '#739594',
        0.85,
      )
      if (i === answer && remainder > 0)
        box(c, x, y + dy * 0.81, dx * 0.895 * remainder, 2.4, '#ffc15e', 1)
      label(c, i + 1, x + dx * 0.44, y + dy * 0.423, on ? '#163044' : '#b8d5d5', small ? 12 : 16)
    }
    grain(c, w, h, 172, 0.019, '#f2dfbe14')
  },
}

export const council = {
  tag: 'Votes and ties',
  probe: [60, '60% threshold'],
  caption: ({ answer, e }) =>
    'Each seat represents a 20-voter council. ' +
    answer +
    ' majorities, ' +
    e.ties.value +
    ' ties and ' +
    (1000 - answer - e.ties.value) +
    ' minorities, grouped by outcome.',
  draw({ a, c, w, h, small }) {
    box(c, 0, 0, w, h, '#f1e9d8')
    const x = w * 0.5,
      base = h * 0.738,
      rx = Math.min(w * 0.462, h * 1.425),
      ry = h * 0.64
    const red = '#bb4c37',
      green = '#136855',
      gold = '#ce8e13'
    const loses = sum(a.counts.subarray(0, 10)),
      ties = a.counts[10]
    const lanes = Array.from({ length: 10 }, (_, i) => 55 + i * 10)
    let index = 0
    for (let j = 0; j < lanes.length; j++) {
      const f = 0.385 + 0.068 * j
      const total = lanes[j]
      const radius = Math.min((0.425 * rx * f * Math.PI) / total, 0.0285 * ry)
      for (let i = 0; i < total; i++) {
        const theta = ((i + 0.5) / total) * Math.PI
        const u = x - rx * f * Math.cos(theta),
          v = base - ry * f * Math.sin(theta)
        const tone = index < loses ? red : index < loses + ties ? gold : green
        if (tone === gold) box(c, u - radius, v - radius, radius * 2, radius * 2, gold, 0.3)
        else orb(c, u, v, radius, tone)
        index++
      }
    }
    box(c, x - rx * 0.16, base - ry * 0.105, rx * 0.32, ry * 0.137, '#55453a', 2)
    label(c, '1,000', x, base - ry * 0.038, '#fff2dc', small ? 11 : 15)
    for (const [i, [text, color, value]] of [
      ['Minority', red, loses],
      ['Tie', '#835503', ties],
      ['Majority', green, 1000 - loses - ties],
    ].entries()) {
      const u = w * (0.053 + 0.447 * i)
      label(
        c,
        text + ' ' + value,
        u,
        h * 0.891,
        color,
        small ? 11 : 15,
        ['left', 'center', 'right'][i],
        'ui',
      )
    }
  },
}

export const understudy = {
  tag: 'One learned decision',
  pick: x => ((0.728 - x) * 8) / 0.645,
  probe: [0, 'At the edge'],
  caption: ({ a, answer, n }) =>
    'At distance ' +
    n +
    ' the neuron sees ' +
    fmt(a.Jump_input[0], 2) +
    ' and returns ' +
    fmt(answer, 3) +
    '. The nine dots show its scores from the two training examples.',
  draw({ n, c, w, h, series, small }) {
    box(c, 0, 0, w, h, linear(c, 0, 0, 0, h, '#a7d4be', '#e8efd1'))
    const x = i => w * (0.728 - (0.645 * i) / 8),
      level = h * 0.726,
      actor = x(n),
      s = Math.min(w * 0.041, h * 0.073)
    const rnd = seeded(245)
    const edge = x(0) + 7
    orb(c, w * 0.856, h * 0.255, h * 0.118, '#fff8c4')
    for (let i = 0; i < 33; i++) {
      const u = rnd() * w
      stroke(
        c,
        [
          [u - 25, level + 22],
          [u, level - rnd() * h * 0.21],
          [u + 23, level + 22],
        ],
        '',
        1,
        '#63997b55',
      )
    }
    for (const [u, len] of [
      [0, edge],
      [w * 0.875, w * 0.125],
    ]) {
      box(c, u, level, len, h - level, '#595441')
      box(c, u, level, len, 5, '#304f36')
      for (let j = 0; j < len / 9; j++) box(c, u + j * 9, level + 7, 2, h * 0.04 * rnd(), '#a88858')
    }
    for (let i = 0; i < 9; i++) {
      const px = x(i),
        py = h * (0.434 - series[i] * 0.29)
      stroke(
        c,
        [
          [px, h * 0.46],
          [px, py],
        ],
        '#3367557c',
        2,
      )
      orb(
        c,
        px,
        py,
        i === n ? 5 : 3,
        i === n ? '#af3b22' : '#25684d',
        i === n ? '#fffdeb' : null,
        1.2,
      )
      label(c, i, px, h * 0.881, i === n ? '#ffcb71' : '#eee9cc', small ? 11 : 15)
    }
    label(c, 'Jump score', w * 0.048, h * 0.063, '#234b39', small ? 11 : 14, 'left', 'ui')
    c.save()
    c.translate(actor, level)
    for (const [u, v] of [
      [-0.5, -0.88],
      [0.5, -0.92],
    ])
      stroke(
        c,
        [
          [u * s, -1],
          [u * s, v * s],
        ],
        '#253831',
        s * 0.29,
      )
    box(c, -s * 0.75, -s * 1.9, s * 1.5, s * 1.24, '#c94124', s * 0.37, '#562d20', 1)
    box(c, -s * 0.5, -s * 1.66, s * 1.16, s * 0.51, '#f8eab9', s * 0.14)
    orb(c, s * 0.32, -s * 1.41, s * 0.12, '#233c36')
    stroke(
      c,
      [
        [0, -s * 1.9],
        [s * 0.31, -s * 2.35],
      ],
      '#172e22',
      1.7,
    )
    orb(c, s * 0.31, -s * 2.35, s * 0.14, '#dc4b25')
    c.restore()
    label(c, 'Gap', (edge + w * 0.875) / 2, h * 0.895, '#344e43', small ? 10 : 14, 'center', 'ui')
  },
}
