import { circle, glow, line, mono, rect, rng, shape, surface, tau } from '../paint.mjs'
const palettes = [
  ['#133f4d', '#18505a', '#2e6968', '#b4914e', '#d6ba78'],
  ['#153149', '#1e4766', '#375d70', '#7c7368', '#c5ada2'],
  ['#123531', '#144542', '#2e6255', '#8f9b5b', '#ccce76'],
  ['#242947', '#2b3a5b', '#344e67', '#776658', '#bc8a72'],
  ['#071f39', '#102d4c', '#0c4854', '#556782', '#a2c2d5'],
]
const red = '#ff6045',
  paper = '#fff2ca',
  brass = '#fac374',
  sky = '#73efe4'
const ink = '#14262c',
  bands = ['#ffe085', '#8cfcde', '#ffb3af']
const centre = (k, gap) => [((k % 9) + 0.5) * gap, (Math.floor(k / 9) + 0.5) * gap]
const ray = (g, x, y, r, n, col, phi = 0) => {
  const points = Array.from({ length: 2 * n }, (_, j) => {
    const a = (j * Math.PI) / n + phi
    return [x + Math.cos(a) * r * (j % 2 ? 0.28 : 1), y + Math.sin(a) * r * (j % 2 ? 0.28 : 1)]
  })
  shape(g, points, col, ink, r * 0.039)
}
const blend = (a, b, t) => a + (b - a) * t
export const cellName = k =>
  k < 0 ? '—' : String.fromCharCode(65 + (k % 9)) + (1 + Math.floor(k / 9))
function paperMap(app, size, gap) {
  const { a, get, ratio } = app
  const g = surface(Math.round(size * 1.17 * ratio), Math.round(size * 1.17 * ratio))
  g.scale(ratio, ratio)
  g.translate(size * 0.085, size * 0.085)
  const margin = size * 0.074,
    unit = size / 9
  const palette = palettes[Math.floor((get('watchId') - 1) / 10)]
  const seed = rng(4113 + 30487 * get('watchId'))
  rect(g, -margin, -margin, size + 2 * margin, size + 2 * margin, '#24221d', 6, '#ad8452', 1)
  rect(
    g,
    -margin + 4,
    -margin + 4,
    size + 2 * margin - 8,
    size + 2 * margin - 8,
    '#261e18',
    4,
    '#795a36',
    0.8,
  )
  rect(g, 0, 0, size, size, palette[0])
  glow(g, size * 0.61, size * 0.45, size * 0.7, palette[2])
  for (let i = 0; i < 1350; i++) {
    const x = seed() * size,
      y = seed() * size
    line(
      g,
      [
        [x, y],
        [Math.min(size, x + unit * (0.01 + 0.17 * seed())), y],
      ],
      i % 2 ? '#aacbd224' : '#03132631',
      0.5,
    )
  }
  for (let i = 0; i <= 9; i++) {
    const p = i * gap
    line(
      g,
      [
        [p, 0],
        [p, size],
      ],
      '#c9f3dc28',
      1,
    )
    line(
      g,
      [
        [0, p],
        [size, p],
      ],
      '#c9f3dc28',
      1,
    )
    if (i === 9) break
    const top = (i + 0.5) * gap
    mono(g, 'ABCDEFGHI'[i], top, size + margin * 0.48, gap * 0.286, brass, 'center')
    mono(g, String(i + 1), -margin * 0.55, top, gap * 0.3, brass, 'center')
  }
  rect(g, 0, 0, size, size, null, 0, '#cfb575', 1.31)
  for (const x of [-margin * 0.51, size + margin * 0.51])
    for (const y of [-margin * 0.51, size + margin * 0.51]) {
      circle(g, x, y, margin * 0.147, '#765c36', '#c2a371', 1)
      line(
        g,
        [
          [x - margin * 0.11, y + margin * 0.057],
          [x + margin * 0.11, y - margin * 0.057],
        ],
        '#221714',
        1.5,
      )
    }
  g.save()
  g.beginPath()
  g.rect(0, 0, size, size)
  g.clip()
  for (let k = 0; k < 81; k++)
    if (a.sea[k] === 1) {
      const [x, y] = centre(k, gap)
      for (let j = 0; j < 3; j++) {
        const r = gap * (0.57 + j * 0.117)
        circle(g, x, y, r, null, '#d7f0dc2e', 1)
      }
    }
  for (const layer of [0, 1, 2]) {
    for (let k = 0; k < 81; k++)
      if (a.sea[k] === 1) {
        const [x, y] = centre(k, gap)
        const r = gap * [0.54, 0.46, 0.39][layer]
        const fill = ['#7fb0a4', palette[3], palette[4]][layer]
        if (k % 9 !== 8 && a.sea[k + 1] === 1) rect(g, x, y - r * 0.94, gap, r * 1.88, fill)
        if (k < 72 && a.sea[k + 9] === 1) rect(g, x - r * 0.94, y, r * 1.88, gap, fill)
        if (
          k % 9 !== 8 &&
          k < 72 &&
          a.sea[k + 1] === 1 &&
          a.sea[k + 9] === 1 &&
          a.sea[k + 10] === 1
        )
          rect(g, x, y, gap, gap, fill)
        const pts = Array.from({ length: 14 }, (_, j) => {
          const t = (j / 14) * tau,
            rad = r * (0.874 + 0.207 * seed())
          return [x + rad * Math.cos(t), y + rad * Math.sin(t)]
        })
        shape(g, pts, fill)
      }
  }
  for (let k = 0; k < 81; k++) {
    const [x, y] = centre(k, gap)
    if (a.sea[k] === 1) {
      for (let n = 0; n < 11; n++) {
        const sx = x + (seed() - 0.5) * gap * 0.55,
          sy = y + (seed() - 0.5) * gap * 0.55
        circle(g, sx, sy, gap * (0.014 + seed() * 0.046), n % 3 ? '#44351d53' : '#f9f4b184')
      }
      if (seed() < 0.25) continue
      const r = gap * (0.16 + seed() * 0.11)
      shape(
        g,
        [
          [x - r, y + r * 0.48],
          [x - r * 0.11, y - r],
          [x + r, y + r * 0.48],
        ],
        palette[3],
        '#473424a1',
        0.8,
      )
      shape(
        g,
        [
          [x - r * 0.42, y - r * 0.49],
          [x - r * 0.11, y - r],
          [x + r * 0.34, y - r * 0.41],
          [x, y - r * 0.1],
        ],
        paper,
      )
    } else if (a.sea[k] === 2) {
      circle(g, x, y, gap * 0.37, '#e6b86122', '#f6ce7b75', 1)
      for (let j = -1; j <= 1; j++) {
        const v = y + j * gap * 0.117
        line(
          g,
          [
            [x - 0.23 * gap, v],
            [x - 0.12 * gap, v - gap * 0.05],
            [x + 0.09 * gap, v + gap * 0.03],
            [x + 0.22 * gap, v - gap * 0.02],
          ],
          '#ffda83',
          1.5,
        )
      }
    } else if (!a.sea[k]) circle(g, x, y, Math.max(1, gap * 0.024), '#c5f8ee61')
  }
  g.restore()
  const [x, y] = centre(get('watchDock'), gap)
  rect(g, x - gap * 0.264, y - gap * 0.31, gap * 0.528, gap * 0.61, '#6e3d25', 2, '#ffd991', 1.59)
  for (let j = -1; j <= 1; j++)
    line(
      g,
      [
        [x + j * gap * 0.129, y - gap * 0.28],
        [x + j * gap * 0.129, y + gap * 0.27],
      ],
      '#d59b57',
      gap * 0.063,
    )
  return g.canvas
}
function cutter(g, x, y, gap, heading) {
  g.save()
  g.translate(x, y)
  g.rotate(heading)
  const u = gap * 1.07
  g.scale(u, u)
  shape(
    g,
    [
      [-0.52, -0.193],
      [-0.25, -0.08],
      [-0.25, 0.08],
      [-0.52, 0.193],
      [-0.46, 0],
    ],
    '#ccfff881',
  )
  shape(
    g,
    [
      [-0.31, -0.183],
      [0.09, -0.183],
      [0.397, 0],
      [0.09, 0.183],
      [-0.31, 0.183],
    ],
    '#ffbc46',
    '#14242f',
    0.053,
  )
  rect(g, -0.22, -0.13, 0.296, 0.26, '#fff0cc', 0.034)
  rect(g, -0.17, -0.098, 0.177, 0.196, '#213d55', 0.021)
  line(
    g,
    [
      [0.139, -0.086],
      [0.139, 0.086],
    ],
    '#aa5035',
    0.05,
  )
  g.restore()
}
export function chartDesk(app) {
  const { a, e, get, g, $ } = app
  const scope = $('watchScope'),
    trace = scope.getContext('2d')
  let bg = null,
    gap = 0,
    left = 0,
    top = 0,
    size = 0
  function measure() {
    const area = app.c.getBoundingClientRect(),
      r = $('seaGrid').getBoundingClientRect()
    gap = r.width / 9
    size = r.width
    top = r.top - area.top
    left = r.left - area.left
    bg = paperMap(app, size, gap)
    scope.width = Math.round(scope.clientWidth * app.ratio)
    scope.height = Math.round(scope.clientHeight * app.ratio)
  }
  function waveform() {
    const w = scope.width,
      h = scope.height
    rect(trace, 0, 0, w, h, '#101d18')
    for (let i = 0; i < 21; i++)
      line(
        trace,
        [
          [(i * w) / 20, 0],
          [(i * w) / 20, h],
        ],
        '#275434',
        0.7,
      )
    for (let k = 0; k <= 400; k++) {
      const x = (k * w) / 401,
        l = Math.min(h * 0.89, a['sweep.strength'][k] * h)
      rect(trace, x, h - l, Math.ceil(w / 400), l, '#76ffcabb')
    }
    const x = ((get('khz') - 400) / 400) * w
    line(
      trace,
      [
        [x, 0],
        [x, h],
      ],
      '#ffc66c',
      2,
    )
  }
  function draw(t, tip) {
    if (!bg || !size) return
    const p = get('watchPhase'),
      now = get('watchMinute'),
      plan = get('watchPlan')
    const minute = p === 3 ? now : plan
    g.setTransform(app.ratio, 0, 0, app.ratio, 0, 0)
    rect(g, 0, 0, app.px, app.py, '#1d1914')
    for (let i = 0; i < app.py; i += 6)
      line(
        g,
        [
          [0, i],
          [app.px, i],
        ],
        i % 4 ? '#12090755' : '#5f391b21',
        1,
      )
    glow(g, app.px * 0.5, app.py * 0.48, app.px * 0.64, '#79572770')
    g.save()
    g.translate(left, top)
    g.drawImage(bg, -size * 0.085, -size * 0.085, size * 1.17, size * 1.17)
    const pt = k => centre(k, gap)
    for (let k = 0; k < 81; k++)
      if (a.sea[k] >= 3) {
        const [x, y] = pt(k)
        const ready = e.tideOpen(k, minute + 1)
        circle(g, x, y, gap * 0.317, ready ? '#113d36' : '#6d352a', ready ? sky : '#ff8f7e', 1.7)
        const wait = (3 - ((minute + 1 + a.sea[k]) % 3)) % 3
        mono(
          g,
          ready ? '✓' : minute >= get('watchEnd') ? '×' : String(wait),
          x,
          y,
          gap * 0.39,
          ready ? sky : '#ffcf9c',
          'center',
        )
      }
    for (const [k, col] of bands.entries()) {
      const x = a['station.x'][k] * size,
        y = a['station.y'][k] * size,
        lock = a['station.decoded'][k]
      if (lock && p <= 1 && p >= 0) {
        const ang = a['station.azimuth'][k]
        g.save()
        g.beginPath()
        g.rect(-gap * 0.05, -gap * 0.05, size + gap * 0.1, size + gap * 0.1)
        g.clip()
        line(
          g,
          [
            [x, y],
            [x + 2 * size * Math.sin(ang), y - 2 * size * Math.cos(ang)],
          ],
          col,
          Math.max(1.6, gap * 0.044),
        )
        g.restore()
      }
      if (k === get('active') && p === 0)
        glow(g, x, y, gap * (0.66 + 0.097 * Math.sin(t * 7)), col + 'c9')
      circle(g, x, y, gap * 0.24, lock ? col : '#3e3228', col, 1.3)
      mono(g, String.fromCharCode(65 + k), x, y, gap * 0.295, lock ? ink : col, 'center')
    }
    if (get('watchKit') >= 0 && !a['voyage.kit'][minute]) {
      const [x, y] = pt(get('watchKit'))
      rect(g, x - gap * 0.317, y - gap * 0.309, gap * 0.634, gap * 0.618, paper, 3, ink, 1.14)
      for (const [w, h] of [
        [0.45, 0.15],
        [0.15, 0.45],
      ])
        rect(g, x - gap * w * 0.5, y - gap * h * 0.5, gap * w, gap * h, red)
    }
    const route = Array.from({ length: plan + 1 }, (_, i) => pt(a['voyage.cell'][i]))
    for (let i = 1; i <= plan; i++) {
      const color = i <= now ? '#c3c4a8' : brass
      const [x, y] = route[i]
      if (a['voyage.cell'][i - 1] === a['voyage.cell'][i])
        circle(g, x, y, gap * 0.265, null, color, 1.51)
      else line(g, [route[i - 1], route[i]], color, Math.max(2, gap * 0.061))
      circle(g, x, y, gap * 0.072, color)
    }
    if (get('watchMarked')) {
      let prior = -1
      for (let i = get('watchEpoch'); i <= get('watchEnd'); i++) {
        const label = e.watchPlot(i)
        if (label < 0 || label === prior) continue
        const [x, y] = pt(label)
        if (prior >= 0) {
          g.setLineDash([gap * 0.125, gap * 0.144])
          line(g, [pt(prior), [x, y]], '#ffa897b0', gap * 0.047)
          g.setLineDash([])
        }
        circle(g, x, y, gap * 0.071, '#ffc6b3')
        prior = label
      }
      const k = e.watchPlot(minute)
      if (k >= 0) {
        const [x, y] = pt(k)
        glow(g, x, y, gap * 0.793, red + 'ab')
        circle(g, x, y, gap * (0.359 + 0.039 * Math.sin(4 * t)), null, paper, 1.45)
        ray(g, x, y, gap * 0.352, 5, '#ff7461', -Math.PI / 2)
      }
    }
    const from = route[now],
      to = route[now + 1] ?? from,
      f = get('watchTravel')
    const x = blend(from[0], to[0], f),
      y = blend(from[1], to[1], f)
    cutter(g, x, y, gap, Math.atan2(to[1] - from[1], to[0] - from[0]))
    if (p === 2 && plan > now) {
      const [sx, sy] = route[plan]
      circle(g, sx, sy, gap * 0.363, null, brass, 2.1)
      circle(g, sx, sy, gap * 0.23, null, '#fefbd2', 1.4)
    }
    if (tip >= 0) {
      const [u, v] = pt(tip)
      rect(g, u - gap * 0.469, v - gap * 0.469, gap * 0.938, gap * 0.938, '#84ffe644', 3, sky, 2.4)
    }
    g.restore()
    if (p === 0) waveform()
  }
  return { draw, measure }
}
