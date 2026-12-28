import { maskAt } from './frame.mjs'
import {
  tau,
  clamp,
  fmt,
  linear,
  glow,
  path,
  box,
  orb,
  stroke,
  label,
  grain,
  tick,
  seeded,
} from './ink.mjs'

const inkBlue = '#25548a',
  inkRed = '#d74834',
  inkBlack = '#302144'
export const inkRelay = {
  tag: 'Overlapping stroke IDs',
  probe: [96, 'Same marks'],
  caption: ({ n, answer }) =>
    'Each tablet has 96 marks. Merging keeps ' +
    fmt(answer) +
    ' unique IDs and counts ' +
    n +
    ' shared IDs only once.',
  draw({ a, c, w, h, small }) {
    box(c, 0, 0, w, h, '#eddbbd')
    grain(c, w, h, 382, 0.032, '#48372b19')
    const side = Math.min(w * 0.275, h * 0.68),
      u = side / 16
    const names = ['West', 'East', 'Merged']
    for (let pane = 0; pane < 3; pane++) {
      const centre = ((pane + 0.5) * w) / 3,
        left = centre - side / 2,
        top = (h - side) / 2
      const color = [inkRed, inkBlue, inkBlack][pane]
      box(c, left - 3, top - 3, side + 6, side + 6, '#f8f0db', 0, '#a398832a')
      for (let j = 0; j <= 1; j++)
        for (let i = 0; i <= 1; i++) tick(c, left + side * i, top + side * j, 4, '#61544a65')
      let count = 0
      const r = seeded(717)
      for (let id = 0; id < 256; id++) {
        const west = maskAt(a.west, id),
          east = maskAt(a.east, id)
        const on = pane === 0 ? west : pane === 1 ? east : maskAt(a.shared, id)
        const x = left + ((id % 16) + 0.5) * u,
          y = top + (Math.floor(id / 16) + 0.5) * u
        // Every ID has one fixed location and angle, even after merging.
        const tilt = 0.76 * Math.sin(id / 18) + r() * 0.24
        if (!on) {
          orb(c, x, y, u * 0.068, '#bea882')
          continue
        }
        count++
        c.save()
        c.translate(x, y)
        c.rotate(tilt)
        const tint = pane === 2 ? (west && east ? inkBlack : west ? inkRed : inkBlue) : color
        stroke(
          c,
          [
            [-u * 0.13, -u * 0.39],
            [u * 0.06, -u * 0.29],
            [u * 0.19, u * 0.27],
            [-u * 0.04, u * 0.4],
          ],
          tint,
          Math.max(1, u * 0.17),
          tint,
        )
        c.restore()
      }
      label(c, names[pane], centre, top - (small ? 17 : 24), color, small ? 12 : 17, 'center', 'ui')
      label(c, count, centre, top + side + (small ? 17 : 24), inkBlack, small ? 12 : 16)
    }
  },
}

export const printRescue = {
  tag: 'Direct layer support',
  probe: [16, 'No overlap'],
  caption: ({ answer }) =>
    'Blue cells sit above the base. Orange marks ' +
    answer +
    ' unsupported cells in the new layer.',
  draw({ a, c, w, h, small }) {
    box(c, 0, 0, w, h, linear(c, 0, 0, w, h, '#191a2b', '#373751'))
    const u = Math.min((w - 26) / 48, (h - 46) / 23),
      v = u * 0.412
    const x0 = w / 2 - 8 * u,
      y0 = h * 0.5 - 24 * v,
      lifted = h * 0.075
    const p = (x, y, z) => [x0 + (x - y) * u, y0 + (x + y) * v - z]
    for (let x = 0; x <= 32; x++)
      stroke(
        c,
        [p(x, 0, -lifted * 1.6), p(x, 16, -lifted * 1.6)],
        x % 4 ? '#b9d1ff0d' : '#b9d1ff44',
      )
    for (let y = 0; y <= 16; y++)
      stroke(
        c,
        [p(0, y, -lifted * 1.6), p(32, y, -lifted * 1.6)],
        y % 4 ? '#b9d1ff0d' : '#b9d1ff44',
      )
    function slab(field, z, depth, base) {
      for (let row = 0; row < 16; row++)
        for (let col = 0; col < 32; col++) {
          const k = row * 32 + col
          if (!maskAt(field, k)) continue
          const bad = !base && maskAt(a.floating, k)
          const face = bad ? '#ff8b45' : base ? '#9ca8d2' : '#70dbf2'
          const edge = bad ? '#96402f' : base ? '#596279' : '#28798e'
          const P = (i, j, d = 0) => p(col + i, row + j, z - d)
          if (col === 31 || !maskAt(field, k + 1))
            stroke(c, [P(1, 0), P(1, 1), P(1, 1, depth), P(1, 0, depth)], '#161a3144', 0.5, edge)
          if (row === 15)
            stroke(
              c,
              [P(0, 1), P(1, 1), P(1, 1, depth), P(0, 1, depth)],
              '#161a3155',
              0.5,
              bad ? '#c95431' : base ? '#747f9f' : '#368ea6',
            )
          stroke(c, [P(0, 0), P(1, 0), P(1, 1), P(0, 1)], '#191e3f77', 0.6, face)
          if (bad) orb(c, ...P(0.5, 0.5), 0.09 * u, '#562228')
        }
    }
    slab(a.bed, 0, lifted * 1.1, true)
    const left = Array.from({ length: 32 }, (_, i) => i).find(i => maskAt(a.layer, i))
    c.setLineDash([3, 3])
    for (const x of [left, left + 16])
      for (const y of [0, 16]) stroke(c, [p(x, y, lifted * 1.65), p(x, y, 0)], '#fff0d6aa')
    c.setLineDash([])
    slab(a.layer, lifted * 1.65, lifted * 0.55, false)
    label(c, 'Base · 16 × 16', 16, h - 16, '#e1e4ff', small ? 11 : 13, 'left')
    label(c, 'Top layer', w - 16, 16, '#ffe2c6', small ? 11 : 13, 'right')
  },
}

export const wildType = {
  tag: 'Curve construction',
  axis: 'y',
  pick: (_x, _w, y, h) => 80 - ((y * h - 26) * 140) / (h - 52),
  probe: [-52, 'Reflect arch'],
  caption: ({ a, n }) =>
    'The control point is at ' +
    n +
    '. The curve reaches ' +
    fmt(a['stroke.y'][32], 2) +
    ' halfway across. Its 64 segments give the length.',
  draw({ a, n, c, w, h, small }) {
    box(c, 0, 0, w, h, '#e9edf0')
    const x = i => w * 0.12 + (i / 64) * w * 0.76,
      y = v => 26 + ((80 - v) / 140) * (h - 52)
    for (let i = 0; i <= 64; i += 4)
      stroke(
        c,
        [
          [x(i), 12],
          [x(i), h - 15],
        ],
        i % 16 ? '#144d9221' : '#144d9240',
      )
    for (let i = -60; i <= 80; i += 20) {
      stroke(
        c,
        [
          [x(0) - 4, y(i)],
          [x(64) + 4, y(i)],
        ],
        i === 0 ? '#142444a3' : '#144d9234',
      )
      if (!small || i % 40 === 0) label(c, i, x(0) - 7, y(i), '#384c6a', small ? 10 : 12, 'right')
    }
    c.setLineDash([4, 4])
    stroke(
      c,
      [
        [x(0), y(0)],
        [x(32), y(n)],
        [x(64), y(0)],
      ],
      '#b84921',
      1.25,
    )
    c.setLineDash([])
    const points = Array.from(a['stroke.x'], (u, i) => [x(u), y(a['stroke.y'][i])])
    stroke(c, points, '#203c67', small ? 4 : 6.5)
    for (let i = 0; i < points.length; i += 4)
      orb(c, ...points[i], small ? 2 : 3, '#eaf2ff', '#203c67', 1)
    orb(c, x(32), y(n), small ? 5 : 7, '#c44921', '#fff', 1.5)
    label(c, n, x(32), y(n) + (n >= 0 ? -15 : 15), '#803213', small ? 12 : 14)
    for (const i of [0, 64]) box(c, x(i) - 4, y(0) - 4, 8, 8, '#1c3554', 0, '#efefe9')
    label(c, '64 segments', w * 0.96, h - 13, '#344861', small ? 10 : 13, 'right')
  },
}

export const needleMap = {
  tag: 'Street endpoints',
  probe: [15, 'Odd hub'],
  caption: ({ a, answer }) => {
    const odd = a.degree.reduce((s, n) => s + (n % 2), 0)
    return (
      odd +
      ' junctions have odd degree. Each stroke has two ends, so the minimum is ' +
      answer +
      '.'
    )
  },
  draw({ a, c, w, h, small }) {
    box(c, 0, 0, w, h, '#f0e2c5')
    grain(c, w, h, 736, 0.034, '#63371b13')
    const radius = Math.min(w * 0.29, h * 0.386),
      x = w * 0.363,
      y = h * 0.5
    const n = a.degree[0]
    for (let i = 1; i <= 5; i++) orb(c, x, y, radius * (0.245 * i), null, '#65321c21', 1)
    const tip = j => [
      x + radius * Math.cos((j * tau) / n - 1.57),
      y + radius * Math.sin((j * tau) / n - 1.57),
    ]
    const shades = ['#9c392b', '#174b50', '#af6e18', '#426396', '#834777']
    // Pair opposite spokes. When n is odd, the final stroke ends at the hub.
    const half = Math.floor(n / 2)
    for (let i = 0; i < Math.ceil(n / 2); i++) {
      const points = [tip(i), [x, y]]
      if (i < half) points.push(tip(i + Math.ceil(n / 2)))
      stroke(c, points, shades[i % shades.length], small ? 1.5 : 2.2)
    }
    for (let i = 0; i < n; i++)
      orb(
        c,
        ...tip(i),
        Math.min(small ? 3.5 : 5, (Math.PI * radius * 0.75) / n),
        '#f8eabf',
        '#582e1d',
        1.1,
      )
    orb(c, x, y, small ? 7 : 10, a.degree[0] % 2 ? '#aa3e2d' : '#f9edc9', '#513823', 1.55)
    const center = 0.82 * w
    label(c, 'Outer points', center, h * 0.258, '#402c22', small ? 11 : 15, 'center', 'ui')
    label(c, n, center, h * 0.39, '#9b3b22', small ? 20 : 28, 'center', 'serif')
    stroke(
      c,
      [
        [w * 0.7, h * 0.52],
        [w * 0.94, h * 0.52],
      ],
      '#51250d56',
    )
    label(c, 'Centre', center, h * 0.635, '#402c22', small ? 11 : 15, 'center', 'ui')
    label(
      c,
      n % 2 ? 'Odd' : 'Even',
      center,
      h * 0.765,
      '#983c29',
      small ? 16 : 21,
      'center',
      'serif',
    )
  },
}

export const shadow = {
  tag: 'Mask disagreement',
  probe: [0, 'Line up'],
  caption: ({ a, answer }) => {
    let matches = 0
    for (let i = 0; i < 256; i++) if (maskAt(a.pose, i) && maskAt(a.observed, i)) matches++
    return (
      matches +
      ' cells overlap. The ' +
      answer +
      ' coloured edge cells belong to only one shape. Anything outside the frame is clipped.'
    )
  },
  draw({ a, c, w, h, small }) {
    box(c, 0, 0, w, h, glow(c, w * 0.44, h * 0.5, h, '#43304f', '#251934', '#170f23'))
    const size = Math.min(h * 0.85, w * 0.55),
      u = size / 16
    const x = w * 0.357 - size * 0.5,
      y = h * 0.5 - size * 0.5
    box(c, x - 4, y - 4, size + 8, size + 8, '#0f1023', 4, '#f3d9ff3a')
    const colours = ['#211f36', '#fd897e', '#7cdae1', '#f5e3c3']
    const totals = [0, 0, 0, 0]
    for (let i = 0; i < 256; i++) {
      const code = maskAt(a.pose, i) + 2 * maskAt(a.observed, i)
      totals[code]++
      const px = x + (i % 16) * u,
        py = y + (i >> 4) * u
      box(c, px, py, u - 0.85, u - 0.85, colours[code], 1)
      if (maskAt(a.changed, i))
        orb(c, px + u * 0.44, py + u * 0.44, Math.max(1.1, u * 0.115), '#2d1837')
    }
    for (let index = 0; index < 3; index++) {
      const sx = w * 0.68,
        sy = h * (0.26 + index * 0.234),
        k = [1, 3, 2][index]
      box(c, sx, sy - 5, 10, 10, colours[k], 2)
      label(
        c,
        ['First only', 'Both', 'Moved only'][index],
        sx + 16,
        sy,
        '#e3d6ef',
        small ? 11 : 15,
        'left',
        'ui',
        w * 0.27 - 14,
      )
      label(c, totals[k], sx + 16, sy + (small ? 15 : 23), colours[k], small ? 12 : 18, 'left')
    }
  },
}

export const bridge = {
  tag: 'Point load',
  probe: [16, 'At centre'],
  pick: x => (32 * (x - 0.11)) / 0.78,
  caption: ({ n, answer }) =>
    'Cart at ' +
    n +
    ' of 32. The marked drop is ' +
    fmt(answer * 100, 2) +
    '% of the centre value. The span is schematic.',
  draw({ c, n, answer, w, h, small }) {
    box(c, 0, 0, w, h, linear(c, 0, 0, 0, h, '#e6d4ad', '#ffefc9', '#ceb58b'))
    const x0 = w * 0.11,
      x1 = w * 0.89,
      rail = h * 0.46
    const x = x0 + ((x1 - x0) * n) / 32,
      drop = h * 0.19 * answer
    const lake = h * 0.795
    const r = seeded(572)
    orb(c, w * 0.76, h * 0.25, h * 0.13, '#efa176')
    for (let i = 0; i < 3; i++) {
      const ridge = Array.from({ length: 51 }, (_, j) => [
        (w * j) / 50,
        h * (0.45 + i * 0.115 + 0.08 * Math.sin(j * 0.28 + i) + r() * 0.035),
      ])
      stroke(c, [[0, h], ...ridge, [w, h]], '', 1, ['#96b1a1', '#66877c', '#405e59'][i])
    }
    box(c, 0, lake, w, h - lake, '#295b65')
    for (let i = 0; i < 55; i++)
      box(c, r() * w, lake + r() * (h - lake), r() * 38, 0.9, '#a3d8c770')
    const stone = linear(c, 0, rail, 0, lake, '#3b3735', '#654939', '#3f4741')
    for (const end of [x0, x1]) {
      stroke(
        c,
        [
          [end - 5, rail],
          [end + 5, rail],
          [end + 11, lake + 6],
          [end - 11, lake + 6],
        ],
        '',
        1,
        stone,
      )
      box(c, end - 12, rail - 2, 24, 7, '#302d32', 1.5)
    }
    const point = s => [
      s,
      rail + drop * (s < x ? (s - x0) / Math.max(x - x0, 1) : (x1 - s) / Math.max(x1 - x, 1)),
    ]
    const chain = [point(x0), [x, rail + drop], point(x1)]
    c.setLineDash([4, 4])
    stroke(
      c,
      [
        [x0, rail],
        [x1, rail],
      ],
      '#3e3131c9',
      1,
    )
    c.setLineDash([])
    for (let s = x0; s < x1; s += 12) {
      const t = Math.min(x1, s + 12)
      stroke(c, [point(s), [point(t)[0], point(t)[1] + 9], point(t)], '#f1bf66', 1.8)
    }
    stroke(
      c,
      chain.map(([u, v]) => [u, v + 9]),
      '#693a25',
      2.4,
    )
    stroke(c, chain, '#372e2d', 5)
    stroke(c, chain, '#ffd57b', 1.15)
    const side = Math.min(h * 0.142, w * 0.115)
    c.save()
    c.translate(x, rail + drop - 5)
    box(c, -side * 0.54, -side * 0.66, side * 1.08, side * 0.54, '#a13220', 2, '#692716', 1)
    box(c, -side * 0.57, -side * 0.7, side * 1.14, side * 0.11, '#eb6d38')
    for (const s of [-1, 1])
      orb(c, s * side * 0.31, -side * 0.095, side * 0.14, '#291e20', '#f7c788', 1.5)
    c.restore()
    stroke(
      c,
      [
        [x, h * 0.19],
        [x, rail + drop - side - 5],
      ],
      '#7e4c33a7',
      1,
    )
    label(c, 'Load ' + n, x, h * 0.122, '#362519', small ? 11 : 15, 'center', 'ui')
    for (const [u, value] of [
      [x0, '0'],
      [x1, '32'],
    ])
      label(c, value, u, h * 0.924, '#fff5cf', small ? 12 : 14)
    grain(c, w, h, 439, 0.01, '#66361b14')
  },
}
