import { maskAt } from './frame.mjs'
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

export const nightShift = {
  tag: 'Bay reservations',
  probe: [20, 'All bays open'],
  caption: ({ answer }) =>
    'Waiting in each aisle · ' + answer / 1000 + ' of 20. The total covers 1,000 aisles.',
  draw({ a, c, w, h, small }) {
    const gap = (w - 20) / 20,
      q = Math.min(h * 0.1, gap * 0.72)
    const x = i => 10 + gap * (i + 0.5),
      bays = h * 0.247,
      bots = h * 0.75
    const steel = '#38464d',
      mint = '#aeed96',
      waiting = '#ff9854'
    box(c, 0, 0, w, h, '#101d23')
    for (let i = 0; i < 20; i++) {
      const u = x(i)
      box(c, u - q * 0.64, bays - q * 0.68, q * 1.28, q * 1.2, '#213037', 2)
      box(
        c,
        u - q * 0.5,
        bays - q * 0.51,
        q,
        q,
        maskAt(a.reserved, i) ? '#38504a' : '#0e181d',
        2,
        steel,
        1,
      )
      if (maskAt(a.reserved, i)) {
        stroke(
          c,
          [
            [u - q * 0.33, bays],
            [u - q * 0.13, bays + q * 0.17],
            [u + q * 0.28, bays - q * 0.23],
          ],
          mint,
          Math.max(1.3, q * 0.1),
        )
      } else
        stroke(
          c,
          [
            [u - q * 0.22, bays],
            [u + q * 0.22, bays],
          ],
          '#6c7d80',
          1.5,
        )
      stroke(
        c,
        [
          [u, bays + q * 0.7],
          [u, bots - q * 0.68],
        ],
        '#c5edf118',
      )
    }
    const claimed = new Set()
    for (let i = 0; i < 20; i++) {
      const u = x(i),
        dest = a.target[i],
        occupied = claimed.has(dest),
        to = x(dest)
      const tone = occupied ? waiting : mint
      claimed.add(dest)
      c.beginPath()
      c.moveTo(u, bots - q * 0.7)
      c.bezierCurveTo(u, h * 0.5, to, h * 0.5, to, bays + q * 0.65)
      c.setLineDash(occupied ? [3, 3] : [])
      path(c, null, tone + (occupied ? '90' : 'a0'), occupied ? 1 : 1.55)
      c.setLineDash([])
      box(c, u - q * 0.53, bots - q * 0.47, q * 1.06, q, tone, q * 0.17)
      box(c, u - q * 0.31, bots - q * 0.23, q * 0.62, q * 0.29, '#142124', q * 0.065)
      for (const side of [-0.235, 0.235])
        orb(c, u + side * q, bots + q * 0.24, q * 0.074, '#142124')
      if (occupied) box(c, u - q * 0.45, bots + q * 0.67, q * 0.9, 2, waiting)
    }
    label(c, 'Bays in aisle 1', 12, h * 0.087, '#d7e9ef', small ? 11 : 14, 'left', 'ui')
    label(c, claimed.size + ' reserved', w - 12, h * 0.087, mint, small ? 11 : 13, 'right')
    label(c, '20 requests', 12, h * 0.92, '#d7e9ef', small ? 11 : 13, 'left')
    label(c, 20 - claimed.size + ' waiting', w - 12, h * 0.92, waiting, small ? 11 : 13, 'right')
  },
}

export const lastSnow = {
  tag: 'Replay a rope log',
  probe: [0, 'Replay all'],
  caption: ({ n, a }) => {
    const spent = a.stock[0] - a.stock[16]
    return (
      'Replay after command ' +
      n +
      '. ' +
      spent / 3 +
      ' secured pulls use ' +
      spent +
      ' m. Every fourth turn is unsecured.'
    )
  },
  draw({ a, c, n, w, h, small }) {
    const x = i => w * (0.07 + (0.86 * i) / 16),
      y = v => h * (0.27 + (0.54 * (120 - v)) / 36)
    const r = seeded(275)
    box(c, 0, 0, w, h, linear(c, 0, 0, 0, h, '#507da0', '#cbdada', '#ffe1c1'))
    orb(c, w * 0.74, h * 0.25, h * 0.115, '#ffe6ad')
    for (let k = 0; k < 4; k++) {
      const ridge = Array.from({ length: 44 }, (_, i) => [
        (i * w) / 43,
        h * (0.42 + 0.112 * k + 0.095 * Math.sin(i * 0.62 + k * 3) + r() * 0.12),
      ])
      stroke(c, [[0, h], ...ridge, [w, h]], '', 1, ['#d8e6e8', '#93b3cc', '#587b97', '#29506c'][k])
      for (let i = 1; i < ridge.length - 1; i++) {
        const [u, v] = ridge[i]
        if (ridge[i - 1][1] > v && ridge[i + 1][1] > v)
          stroke(
            c,
            [ridge[i - 1], [u, v], ridge[i + 1], [u + w * 0.016, v + h * 0.097]],
            '',
            1,
            k < 2 ? '#f7f4e5ac' : '#f6fff64a',
          )
      }
    }
    const track = Array.from(a.stock, (v, i) => [x(i), y(v)])
    stroke(c, track, '#142733', 4.6)
    stroke(c, track, '#ffb84c', 2.2)
    for (const [i, [u, v]] of track.entries()) {
      if (i <= n) orb(c, u, v, small ? 3 : 4, '#c7e4f0', '#244a61', 1.5)
      else if (a.stock[i] === a.stock[i - 1]) {
        c.save()
        c.translate(u, v)
        c.rotate(Math.PI * 0.25)
        box(c, -3, -3, 6, 6, '#233342', 1, '#e1faff', 1.3)
        c.restore()
      } else orb(c, u, v, small ? 4 : 5, '#ff8336', '#291c14', 1.6)
    }
    const [u, v] = track[n]
    stroke(
      c,
      [
        [u, h * 0.13],
        [u, v - 7],
      ],
      '#284564',
      1.2,
    )
    orb(c, u, v, small ? 6 : 8, null, '#fff6cd', 2)
    box(c, u - 15, h * 0.13 - 18, 30, 18, '#173246', 4)
    label(c, n, u, h * 0.13 - 9, '#ffedc5', 11)
    label(c, '120 m', x(0), y(120) - 11, '#0e324a', small ? 11 : 14, 'left')
    label(c, '16 turns', w - 15, h - 12, '#fcf3dc', small ? 11 : 13, 'right')
  },
}

export const booth = {
  tag: 'Sender handoff',
  probe: [1, 'One-frame gap'],
  caption: ({ a, answer }) => {
    const fresh = a.sender.filter(v => v === 2).length
    return (
      'Host 1 sent 60 frames. ' +
      answer +
      ' went missing. Host 2 supplied ' +
      fresh +
      ' and kept late copies off air.'
    )
  },
  draw({ a, c, w, h, small }) {
    box(c, 0, 0, w, h, '#172021')
    const x = w * 0.045,
      y = h * 0.217,
      dx = (w * 0.91) / 30,
      dy = (h * 0.519) / 6
    const colors = ['#5f353a', '#6ac6f3', '#b7ed83']
    let gap = 0,
      live = 0
    for (const [i, type] of a.sender.entries()) {
      if (!type) gap++
      if (type === 2) live++
      const u = x + (i % 30) * dx,
        v = y + Math.floor(i / 30) * dy
      box(c, u, v, dx * 0.88, dy * 0.83, colors[type], small ? 1 : 2.5)
      if (!type)
        stroke(
          c,
          [
            [u + 1, v + 1],
            [u + dx * 0.88 - 1, v + dy * 0.83 - 1],
          ],
          '#ff9691',
          1.4,
        )
      else {
        box(
          c,
          u + dx * 0.09,
          v + dy * 0.14,
          dx * 0.68,
          dy * 0.46,
          type === 1 ? '#356b9c' : '#3e7054',
          1.2,
        )
        if (!small)
          stroke(
            c,
            [
              [u + dx * 0.1, v + dy * 0.21],
              [u + dx * 0.48, v + dy * 0.21],
            ],
            '#effff58a',
            1,
          )
      }
    }
    label(c, 'ON AIR', x, h * 0.108, '#d4dfcb', small ? 11 : 14, 'left', 'ui')
    label(c, '180 frames  /  60 Hz', w - x, h * 0.108, '#f1e8ce', small ? 11 : 14, 'right')
    const strip = h * 0.782
    let count = 0
    for (const [type, total] of [
      [1, 60],
      [0, gap],
      [2, live],
    ]) {
      box(
        c,
        x + (count / 180) * w * 0.91,
        strip,
        (w * 0.91 * total) / 180,
        5,
        type === 0 ? '#eb8d80' : colors[type],
      )
      count += total
    }
    for (const [i, [title, col]] of [
      ['Host 1', colors[1]],
      ['Missed', '#ff9595'],
      ['Host 2', colors[2]],
    ].entries()) {
      label(
        c,
        title,
        x + w * 0.91 * (i / 2),
        h * 0.911,
        col,
        small ? 11 : 14,
        ['left', 'center', 'right'][i],
        'ui',
      )
    }
  },
}

export const theatre = {
  tag: 'Idempotent moves',
  probe: [30, '30 retries'],
  caption: ({ e, n }) =>
    fmt(32 * (n + 1)) +
    ' deliveries. Only ' +
    e.position.value +
    ' moves advance the marble. Each column belongs to one command.',
  draw({ a, n, e, c, w, h, small }) {
    const left = w * 0.05,
      dx = (w * 0.9) / 32,
      track = h * 0.76,
      slot = Math.min(dx * 0.38, h * 0.043)
    box(c, 0, 0, w, h, linear(c, 0, 0, 0, h, '#4d2335', '#321d2d', '#1b1926'))
    const accent = '#f6d78e',
      discard = '#f18875',
      ok = '#87e1c4'
    const step = Math.min((h * 0.48) / 30, 6)
    for (let col = 0; col < 32; col++) {
      const x = left + (col + 0.5) * dx
      if (col % 4 === 0)
        stroke(
          c,
          [
            [x - dx / 2, h * 0.162],
            [x - dx / 2, h * 0.82],
          ],
          '#fff8d01b',
        )
      for (let row = 0; row < n; row++) {
        const y = track - slot - 10 - row * step
        box(c, x - dx * 0.29, y, dx * 0.58, step * 0.59, discard, 1)
      }
      const accepted = maskAt(a.committed, col)
      orb(c, x, track, slot, accepted ? ok : '#231726', accent, 0.8)
      if (accepted) orb(c, x, track, slot * 0.38, '#20644c')
    }
    const right = left + (e.position.value - 0.5) * dx
    const marble = Math.max(7, slot * 1.4)
    orb(
      c,
      right,
      track,
      marble,
      glow(c, right - 2, track - 2, marble * 1.4, '#fffae4', '#f3c375', '#96442e'),
      '#fff3c6',
      1,
    )
    label(c, 'Retries', left, h * 0.1, discard, small ? 12 : 15, 'left', 'ui')
    label(c, n + ' per move', w - left, h * 0.1, '#fddcb0', small ? 11 : 14, 'right')
    label(c, 'Accepted', left, h * 0.913, ok, small ? 12 : 15, 'left', 'ui')
    label(c, e.position.value + ' of 32', w - left, h * 0.913, '#fff0c8', small ? 11 : 14, 'right')
    grain(c, w, h, 710, 0.011, '#f4cb9920')
  },
}

export const translation = {
  tag: 'Label fit',
  probe: [231, 'Fit them all'],
  pick: x => (250 * (x - 0.16)) / 0.79,
  caption: ({ n, a }) => {
    const need = Math.max(...a.widths)
    return (
      'Seven of 512 sample widths are shown. ' +
      (need > n
        ? 'Another ' + (need - n) + ' px would fit the widest label.'
        : 'All labels fit with ' + (n - need) + ' px to spare.')
    )
  },
  draw({ a, n, c, w, h, small }) {
    const x = w * 0.16,
      unit = (w * 0.79) / 250,
      edge = x + n * unit
    box(c, 0, 0, w, h, '#f1eae3')
    box(c, x, 0, n * unit, h, '#e9dfd4')
    for (let i = 0; i < 7; i++) {
      const v = a.widths[i]
      const y = h * (0.244 + i * 0.092),
        r = h * 0.027
      box(c, x, y - r, v * unit, 2 * r, '#366060', Math.min(3, r))
      if (v > n) box(c, edge, y - r, (v - n) * unit, r * 2, '#c35227', 0.7)
      label(c, v, x - 8, y, v > n ? '#923714' : '#254343', small ? 11 : 13, 'right')
    }
    stroke(
      c,
      [
        [edge, h * 0.16],
        [edge, h * 0.85],
      ],
      '#1c171b',
      1.7,
    )
    const guide = Math.max(34, Math.min(w - 34, edge))
    box(c, guide - 31, h * 0.095 - 10, 62, 20, '#202829', 4)
    label(c, n + ' px', guide, h * 0.095, '#fbedd5', small ? 11 : 13)
    label(c, 'Fits', w * 0.08, h * 0.917, '#1c4d47', small ? 11 : 14, 'left', 'ui')
    label(c, 'Clipped', w * 0.925, h * 0.917, '#9b3d19', small ? 11 : 14, 'right', 'ui')
    const middle = w * 0.53
    box(c, middle - 0.19 * w, h * 0.917 - 3, 0.152 * w, 6, '#366060')
    box(c, middle - 0.038 * w, h * 0.917 - 3, 0.165 * w, 6, '#c35227')
  },
}

export const bus = {
  tag: 'Timetable search',
  probe: [4, 'Miss by 1 min'],
  caption: ({ n, answer, a }) =>
    'At the stop by minute ' +
    (n + 2) +
    '. Depart at ' +
    (n + answer) +
    '. Binary search checked ' +
    sum(a.checked) +
    ' of 64 times.',
  draw({ a, n, answer, c, w, h, small }) {
    const left = w * 0.07,
      right = w - left,
      stop = n + answer
    const X = t => left + ((t - n + 2) / 16) * (right - left)
    const y = h * 0.53,
      step = (right - left) / 16,
      sx = X(stop)
    box(c, 0, 0, w, h, linear(c, 0, 0, 0, h, '#eff0d0', '#f6df9f'))
    const r = seeded(90)
    for (let x = 0; x < w;) {
      const len = r() * 40 + 24,
        top = h * (0.153 + 0.15 * r())
      box(c, x, top, len - 3, y - top, '#8dc1ae')
      for (let j = 7; j < len - 4; j += 10) box(c, x + j, top + 7, 4, 10, '#73a599')
      x += len
    }
    box(c, 0, y, w, h * 0.195, '#33413c')
    label(c, 'Minute ' + n, left, h * 0.085, '#293935', small ? 11 : 14, 'left', 'ui')
    label(c, 'Depart ' + stop, right, h * 0.085, '#214c41', small ? 12 : 15, 'right', 'ui')
    for (let t = n - 2; t <= n + 14; t++)
      if (t >= 0)
        stroke(
          c,
          [
            [X(t), y + 3],
            [X(t), y + 9],
          ],
          '#e5ddc1b0',
        )
    for (const t of a.departures)
      if (t >= n - 2 && t <= n + 14) {
        box(c, X(t) - 2, y, 4, 10, t === stop ? '#ffe066' : '#f0ebc9')
        label(c, t, X(t), y + h * 0.126, t === stop ? '#ffeb88' : '#e5e9cd', small ? 11 : 13)
      }
    const width = Math.min(w * 0.21, h * 0.433)
    const height = width * 0.47
    c.save()
    c.translate(sx, y - 6)
    box(c, -width / 2, -height, width, height, '#247161', 5, '#183831', 1)
    box(c, -width / 2, -height * 0.4, width, height * 0.14, '#e8bf42')
    for (let i = 0; i < 4; i++)
      box(
        c,
        -width * 0.455 + width * 0.24 * i,
        -height * 0.88,
        width * 0.19,
        height * 0.36,
        '#d7ebe1',
        2,
      )
    for (let i of [-1, 1]) orb(c, i * width * 0.32, 0, width * 0.086, '#192e2a', '#e5ebcd', 1)
    c.restore()
    const walker = X(n)
    orb(c, walker, y - 29, 4, '#603416')
    stroke(
      c,
      [
        [walker, y - 22],
        [walker, y - 12],
        [walker - 5, y - 3],
      ],
      '#944328',
      3,
    )
    stroke(
      c,
      [
        [walker, y - 12],
        [walker + 6, y - 4],
      ],
      '#603416',
      3,
    )
    stroke(
      c,
      [
        [walker, y - 19],
        [walker + 7, y - 14],
      ],
      '#603416',
      2.5,
    )
    box(c, walker, y + 2, 2 * step, 5, '#ffc554')
    for (let j = 0; j < a.checked.length; j++) {
      const x = left + ((right - left) * (j + 0.5)) / 64
      orb(c, x, h * 0.818, (right - left) / 190, a.checked[j] ? '#164034' : '#8c997b60')
    }
    label(
      c,
      'Timetable slots checked',
      w * 0.5,
      h * 0.921,
      '#345048',
      small ? 11 : 14,
      'center',
      'ui',
    )
  },
}

function fleet(a, n) {
  // Show the instant the last of the 60 boats arrives.
  const last = (a.waits.length - 1) * 3
  return Array.from(a.waits, (wait, index) => {
    const start = index * 3 + wait
    return start > last ? 2 : start + n > last ? 1 : 0
  })
}
export const harbour = {
  tag: 'Queue at one berth',
  probe: [3, 'No queue'],
  caption: ({ a, n }) => {
    const status = fleet(a, n),
      waiting = status.filter(v => v === 2).length
    return (
      'At minute 177 the last boat arrives. ' +
      status.filter(v => v === 0).length +
      ' have left, one is at the berth and ' +
      waiting +
      ' are waiting.'
    )
  },
  draw({ a, n, c, w, h, small }) {
    const status = fleet(a, n),
      r = seeded(991)
    box(c, 0, 0, w, h, linear(c, 0, 0, w, h, '#10464f', '#287474', '#1c545d'))
    for (let j = 0; j < 125; j++) box(c, r() * w, r() * h, 7 + 14 * r(), 1, '#bbf5ed1a')
    const dx = (w * 0.9) / 12,
      dy = (h * 0.64) / 5,
      s = Math.min(dx * 0.34, dy * 0.7)
    const tones = ['#8fc2b8', '#ffca62', '#fff2c7']
    for (let i = 0; i < 60; i++) {
      const x = w * 0.05 + ((i % 12) + 0.5) * dx,
        y = h * 0.135 + (Math.floor(i / 12) + 0.5) * dy
      const v = status[i]
      c.save()
      c.translate(x, y)
      if (v === 0) {
        c.setLineDash([2, 4])
        c.globalAlpha = 0.6
      }
      if (v === 1) box(c, -s * 1.17, -s * 0.55, 2.1 * s, 1.1 * s, '#533e35', 2, '#ffe7a7', 1)
      stroke(
        c,
        [
          [-s * 0.83, -s * 0.32],
          [s * 0.41, -s * 0.32],
          [s * 0.92, 0],
          [s * 0.41, s * 0.32],
          [-s * 0.83, s * 0.32],
        ],
        tones[v],
        1.2,
        v ? tones[v] : null,
      )
      if (v) {
        box(c, -s * 0.48, -s * 0.235, s * 0.49, s * 0.47, '#21505b', 1)
        box(c, s * 0.14, -s * 0.18, s * 0.21, s * 0.36, '#c76038', 1)
      }
      c.restore()
    }
    label(c, 'Arrival order', w * 0.05, h * 0.078, '#e4f1d9', small ? 11 : 15, 'left', 'ui')
    label(c, '60 boats', w * 0.95, h * 0.078, '#e4f1d9', small ? 11 : 15, 'right')
    box(c, 0, h * 0.822, w, h * 0.178, '#10353c')
    for (const [i, text] of ['Left', 'At berth', 'Waiting'].entries()) {
      const k = status.filter(v => i === v).length
      label(
        c,
        text + ' ' + k,
        w * (0.055 + i * 0.445),
        h * 0.91,
        tones[i],
        small ? 11 : 14,
        ['left', 'center', 'right'][i],
        'ui',
      )
    }
  },
}
