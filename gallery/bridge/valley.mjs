import { circle, ellipse, gradient, line, rect, rng, shape, surface } from '../paint.mjs'

const seasons = [
  {
    sky: ['#8ccad0', '#f8eab9'],
    sun: '#ffe57a',
    peak: ['#b5c7bf', '#87a9ac', '#eff1d6'],
    pine: ['#417264', '#245448'],
    bank: ['#5c8052', '#a4b95d'],
    water: ['#499c99', '#204f62'],
    cloud: '#fff9da',
  },
  {
    sky: ['#92cbe0', '#ffefcc'],
    sun: '#fff4bb',
    peak: ['#becbd3', '#8aaebd', '#f6f7ee'],
    pine: ['#497176', '#295b65'],
    bank: ['#668571', '#b7bd7e'],
    water: ['#4491a8', '#193d5e'],
    cloud: '#fff6df',
  },
  {
    sky: ['#f3a277', '#ffe3ae'],
    sun: '#fff3ae',
    peak: ['#e8b38f', '#bd8275', '#ffdfa0'],
    pine: ['#77734e', '#734139'],
    bank: ['#9d5733', '#d99c4e'],
    water: ['#618582', '#184452'],
    cloud: '#fff6cf',
  },
  {
    sky: ['#9cb9ca', '#eed3d9'],
    sun: '#ffcf73',
    peak: ['#bdb9cc', '#918cab', '#fcf5e7'],
    pine: ['#65658c', '#464168'],
    bank: ['#777485', '#ad9ba4'],
    water: ['#777ba5', '#343455'],
    cloud: '#fff1df',
  },
  {
    sky: ['#232c56', '#987291'],
    sun: '#fff4c5',
    peak: ['#626385', '#44486c', '#e4d7ec'],
    pine: ['#273f57', '#152f41'],
    bank: ['#445069', '#849194'],
    water: ['#354d70', '#12263e'],
    cloud: '#aea1bd',
  },
]
const dark = '#233b43',
  paper = '#fff3c8',
  brick = '#bf4729'

function sprig(g, x, y, h, c1, c2) {
  const r = h * 0.24
  rect(g, x - r * 0.11, y - h * 0.33, r * 0.22, h * 0.33, '#493e31')
  for (let i = 0; i < 3; i++) {
    const t = y - h + i * h * 0.2,
      b = t + h * 0.47,
      w = r * (0.7 + i * 0.15)
    shape(
      g,
      [
        [x, t],
        [x - w, b],
        [x, b - h * 0.055],
      ],
      c1,
    )
    shape(
      g,
      [
        [x, t],
        [x + w, b - h * 0.025],
        [x, b - h * 0.055],
      ],
      c2,
    )
  }
}

function mountain(g, x, y, w, h, ink, r) {
  const dx = w * 0.065
  const shoulder = x - w * (0.1 + r() * 0.15)
  const base = y + h
  shape(
    g,
    [
      [x - w, base],
      [shoulder - dx * 2, y + h * 0.32],
      [shoulder - dx, y + h * 0.36],
      [x, y],
      [x + w * 0.31, y + h * 0.26],
      [x + w * 0.4, y + h * 0.23],
      [x + w, base],
    ],
    ink[0],
  )
  shape(
    g,
    [
      [x, y],
      [x + w * 0.31, y + h * 0.26],
      [x + w * 0.4, y + h * 0.23],
      [x + w, base],
      [x + w * 0.18, base],
      [x + dx, y + h * 0.48],
    ],
    ink[1],
  )
  shape(
    g,
    [
      [x, y],
      [x + dx, y + h * 0.48],
      [x + w * 0.18, base],
      [x - dx * 3, base],
      [x - dx, y + h * 0.44],
    ],
    '#ffffff23',
  )
  shape(
    g,
    [
      [x, y],
      [x + w * 0.22, y + h * 0.185],
      [x + dx, y + h * 0.136],
      [x + dx * 0.5, y + h * 0.205],
      [x - dx, y + h * 0.105],
      [x - dx * 2, y + h * 0.21],
      [x - dx * 2.35, y + h * 0.19],
    ],
    ink[2],
  )
  shape(
    g,
    [
      [x, y],
      [x + w * 0.22, y + h * 0.185],
      [x + dx, y + h * 0.136],
    ],
    '#67596528',
  )
  for (let i = 0; i < 3; i++) {
    const px = x - w * 0.09 - w * r() * 0.3
    shape(
      g,
      [
        [px, y + h * (0.35 + r() * 0.28)],
        [px + dx, base],
        [px - dx * (1 + r()), base],
      ],
      '#415a6711',
    )
  }
}

function cloud(g, x, y, w, tint) {
  g.save()
  g.translate(x, y)
  g.scale(w / 150, w / 150)
  const cut = new Path2D(
    'M0 0 L6 -8 L23 -10 Q29 -25 49 -20 Q62 -54 91 -37 Q108 -33 112 -15 Q134 -15 144 -3 L151 0 Z',
  )
  g.translate(0, 4)
  g.fillStyle = '#374d5428'
  g.fill(cut)
  g.translate(0, -4)
  g.fillStyle = tint
  g.fill(cut)
  shape(
    g,
    [
      [0, 0],
      [61, -7],
      [151, 0],
    ],
    '#99a7a435',
  )
  g.restore()
}

function heaven(g, l, r) {
  const { w, h, y, level, palette: p } = l
  const twilight = level === 4
  rect(g, 0, 0, w, h, gradient(g, 0, 0, 0, y, ...p.sky))
  const sunX = w * (level === 1 ? 0.32 : level === 4 ? 0.65 : 0.68)
  const sunY = y * 0.465
  const sun = Math.min(w * 0.101, h * 0.122)
  circle(g, sunX + 2, sunY + 4, sun, '#74554a27')
  circle(g, sunX, sunY, sun, p.sun)
  if (twilight) {
    for (let i = 0; i < 95; i++) {
      const x = r() * w,
        top = r() * y * 0.7
      if (Math.hypot(x - sunX, top - sunY) < sun) continue
      const rr = r() * 0.9 + 0.35
      line(
        g,
        [
          [x - rr, top],
          [x + rr, top],
        ],
        paper,
        0.7,
      )
      line(
        g,
        [
          [x, top - rr * 1.6],
          [x, top + rr * 1.6],
        ],
        paper,
        0.7,
      )
    }
    for (let i = 0; i < 6; i++)
      circle(
        g,
        sunX + (r() - 0.5) * sun,
        sunY + (r() - 0.5) * sun,
        sun * (0.05 + 0.12 * r()),
        '#b7834325',
      )
  }
  return { x: sunX, y: sunY, r: sun }
}

// Mountains, forests and the river. The sky behind them stays clear.
function land(g, l, r, disc) {
  const { w, h, y, level, palette: p, water } = l
  const sunX = disc.x,
    sun = disc.r
  const total = w > 720 ? 7 : 4
  for (let i = 0; i <= total; i++) {
    const x = ((i + r() * 0.3) * w) / total
    const top = (0.3 + r() * 0.32) * y
    mountain(g, x, top, (w / total) * (1.15 + 0.37 * r()), water - top, p.peak, r)
  }
  for (let n = 0; n < 3; n++) {
    const step = Math.max(6, w * 0.012)
    const hill = []
    for (let x = -step; x < w + step * 2; x += step) {
      const shape = Math.cos((x / w) * 7.7 + n * 2.4) * 0.063
      hill.push([x, y * (0.81 + n * 0.12 + shape + r() * 0.024)])
    }
    const ink = n === 0 ? p.peak[1] : n === 1 ? p.pine[0] : p.pine[1]
    shape(g, [...hill, [w, water + 24], [0, water + 24]], ink)
    if (n === 0) continue
    for (const [x, top] of hill) {
      const height = (0.038 + r() * 0.12) * Math.min(h, w)
      sprig(g, x, top, height, p.pine[n - 1], ink)
    }
  }
  if (water < h) {
    rect(g, 0, water, w, h - water, gradient(g, 0, water, 0, h, ...p.water))
    rect(g, 0, water, w, 2, '#eeedd784')
    for (let i = 0; i < 400; i++) {
      const x = w * r(),
        t = water + (h - water) * r(),
        a = r() * w * 0.035
      line(
        g,
        [
          [x, t],
          [x + a, t + 0.8],
          [x + a * 1.4, t - 0.2],
        ],
        r() < 0.6 ? '#ebfae333' : '#10263624',
        0.5 + r(),
      )
    }
    for (let i = 0; i < 45; i++) {
      const x = sunX + (r() - 0.5) * sun * 1.9,
        t = water + r() * (h - water)
      rect(g, x, t, r() * sun * 0.54, 1.1, '#ffdea05e')
    }
  }
}

function cottage(g, x, y, size, night) {
  g.save()
  g.translate(x, y)
  g.scale(size / 100, size / 100)
  rect(g, 14, -95, 23, 42, '#623d30')
  rect(g, 10, -97, 31, 9, '#895541')
  shape(
    g,
    [
      [-53, -63],
      [-16, -95],
      [47, -68],
      [47, 0],
      [-53, 0],
    ],
    '#edd09c',
  )
  rect(g, 2, -64, 48, 64, '#bf7853')
  shape(
    g,
    [
      [-61, -63],
      [-25, -100],
      [26, -97],
      [58, -62],
      [3, -62],
      [-25, -91],
      [-54, -60],
    ],
    '#283b49',
  )
  shape(
    g,
    [
      [-25, -100],
      [26, -97],
      [58, -62],
      [4, -62],
    ],
    '#435b65',
  )
  line(
    g,
    [
      [-61, -63],
      [-25, -100],
      [27, -97],
    ],
    paper,
    4,
  )
  rect(g, -38, -33, 23, 33, '#624938')
  rect(g, -34, -29, 15, 12, night ? '#ffe386' : '#91b3ad')
  circle(g, -20, -9, 2, paper)
  circle(g, -23, -58, 11, paper, dark, 2.4)
  line(
    g,
    [
      [-23, -65],
      [-23, -58],
      [-17, -54],
    ],
    dark,
    1.9,
  )
  for (const u of [9, 30]) {
    rect(g, u, -44, 14, 24, night ? '#ffcd68' : '#536e71', 0, paper, 2)
    line(
      g,
      [
        [u, -31],
        [u + 14, -31],
      ],
      paper,
      1.9,
    )
  }
  rect(g, -52, -5, 103, 5, '#725444')
  g.restore()
}

function windmill(g, x, y, size) {
  g.save()
  g.translate(x, y)
  g.scale(size / 100, size / 100)
  shape(
    g,
    [
      [-27, 0],
      [-14, -76],
      [14, -76],
      [27, 0],
    ],
    paper,
  )
  shape(
    g,
    [
      [3, 0],
      [4, -76],
      [14, -76],
      [27, 0],
    ],
    '#ccac76',
  )
  shape(
    g,
    [
      [-19, -73],
      [0, -95],
      [20, -73],
    ],
    brick,
  )
  rect(g, -9, -24, 14, 24, '#684033')
  g.restore()
}

function sails(g, x, y, size, turn) {
  g.save()
  g.translate(x, y)
  g.scale(size / 100, size / 100)
  g.translate(0, -64)
  g.rotate(turn)
  for (let i = 0; i < 4; i++) {
    rect(g, -1, -57, 2, 57, dark)
    rect(g, 1, -57, 10, 37, paper, 0, '#614836', 1)
    for (let j = 0; j < 4; j++) rect(g, 1, -54 + j * 9, 10, 1, '#b19165')
    g.rotate(Math.PI * 0.5)
  }
  circle(g, 0, 0, 5, brick)
  g.restore()
}

function tower(g, x, y, size, night) {
  g.save()
  g.translate(x, y)
  g.scale(size / 100, size / 100)
  shape(
    g,
    [
      [-28, 0],
      [-14, -125],
      [14, -125],
      [28, 0],
    ],
    paper,
  )
  shape(
    g,
    [
      [-14, -90],
      [14, -109],
      [19, -84],
      [-19, -61],
    ],
    brick,
  )
  shape(
    g,
    [
      [-22, -39],
      [22, -67],
      [25, -42],
      [-24, -10],
    ],
    brick,
  )
  shape(
    g,
    [
      [1, -125],
      [14, -125],
      [28, 0],
      [7, 0],
    ],
    '#55393240',
  )
  rect(g, -24, -127, 48, 6, dark)
  rect(g, -15, -148, 30, 21, night ? '#ffe189' : '#d99e46', 1, dark, 3)
  line(
    g,
    [
      [0, -148],
      [0, -127],
    ],
    dark,
    3,
  )
  shape(
    g,
    [
      [-23, -148],
      [0, -163],
      [23, -148],
    ],
    dark,
  )
  rect(g, -8, -22, 14, 22, dark)
  g.restore()
}

function shore(g, side, l, r) {
  const { w, y, unit: u, spans, palette: p, level, h } = l
  const width = w * 0.5 + u * 0.3
  const depth = h - y + 5
  g.save()
  g.translate(side === 1 ? spans * u : 0, y)
  g.scale(side, 1)
  for (let i = 0; i < 13; i++) {
    const x = 0.28 * u + r() * width
    sprig(g, x, -u * 0.026, (0.4 + r() * 0.95) * u, p.pine[0], p.pine[1])
  }
  shape(
    g,
    [
      [0, 0],
      [width, 0],
      [width, depth],
      [0.4 * u, depth],
      [0.08 * u, depth * 0.7],
      [0.19 * u, depth * 0.59],
      [-0.12 * u, depth * 0.4],
    ],
    p.bank[0],
  )
  shape(
    g,
    [
      [0, 0],
      [0.44 * u, 0.52 * u],
      [0.2 * u, depth * 0.62],
      [-0.12 * u, depth * 0.4],
    ],
    '#28453d83',
  )
  shape(
    g,
    [
      [0.25 * u, depth * 0.42],
      [0.79 * u, depth * 0.2],
      [0.54 * u, depth * 0.79],
      [0.13 * u, depth * 0.74],
    ],
    '#fbe5b326',
  )
  shape(
    g,
    [
      [0.22 * u, depth * 0.73],
      [0.61 * u, depth * 0.54],
      [0.73 * u, depth],
      [0.32 * u, depth],
    ],
    '#122e366e',
  )
  for (let j = 0; j < 30; j++) {
    const x = (0.52 + r() * 3.5) * u,
      t = r() * depth
    shape(
      g,
      [
        [x, t],
        [x + u * 0.28, t + u * 0.06],
        [x + 0.12 * u, t + 0.31 * u],
      ],
      r() < 0.5 ? '#202d2933' : '#e6c69121',
    )
  }
  rect(g, -0.05 * u, 0, width, u * 0.12, p.bank[1])
  shape(
    g,
    [
      [-0.05 * u, u * 0.1],
      [0.39 * u, u * 0.1],
      [0.08 * u, u * 0.27],
    ],
    p.bank[1],
  )
  for (let i = 0; i < 18; i++) {
    const x = u * (0.4 + r() * 2.9)
    shape(
      g,
      [
        [x, 0],
        [x - 0.03 * u, -u * (0.07 + r() * 0.17)],
        [x + u * 0.04, 0],
      ],
      p.bank[1],
    )
  }
  g.restore()

  if (side === 1) {
    const x = u * (spans + 0.76)
    if (level === 1) tower(g, x, y, 0.91 * u, false)
    else cottage(g, x, y, 0.82 * u, level === 4)
    rect(g, x - 0.62 * u, y - 0.74 * u, 0.031 * u, 0.8 * u, dark)
  } else if (level === 0) windmill(g, -1.54 * u, y - u * 0.06, u * 1.24)
  else {
    for (let i = 0; i < 3; i++)
      sprig(g, -u * (1.55 + i * 0.43), y - u * 0.03, u * (1.72 - 0.33 * i), '#46766d', '#29534c')
  }
}

function balloon(g, x, y, u) {
  g.save()
  g.translate(x, y)
  g.scale(u / 100, u / 100)
  for (const side of [-1, 1])
    line(
      g,
      [
        [side * 4, 2],
        [side * 25, -53],
      ],
      '#473f42',
      2,
    )
  g.fillStyle = paper
  g.fill(
    new Path2D('M-10 -23 C-20 -37 -56 -57 -52 -91 C-52 -159 52 -159 52 -91 C56 -57 20 -37 10 -23Z'),
  )
  g.fillStyle = '#ba4940'
  g.fill(
    new Path2D(
      'M-10 -23 C-23 -50 -56 -82 -27 -131 C-38 -79 -20 -53 -4 -23Z M7 -23 C20 -52 28 -90 13 -138 C57 -106 41 -58 10 -23Z',
    ),
  )
  ellipse(g, 0, -94, 8, 43, '#e0903f')
  rect(g, -11, -26, 22, 6, dark)
  rect(g, -10, -11, 20, 13, '#655252')
  g.restore()
}

function supports(g, l, a) {
  const { unit: u, y, spans, nodes, level } = l
  for (let i = spans + 1; i < nodes; i++) {
    if (!a['peg.fixed'][i]) continue
    const x = a['peg.x'][i] * u,
      t = y - a['peg.y'][i] * u
    if (t > y) {
      shape(
        g,
        [
          [x - 0.17 * u, t],
          [x + 0.17 * u, t],
          [x + 0.37 * u, l.h],
          [x - 0.27 * u, l.h],
        ],
        '#8f8e7d',
      )
      shape(
        g,
        [
          [x + 0.06 * u, t],
          [x + 0.17 * u, t],
          [x + 0.37 * u, l.h],
          [x + 0.16 * u, l.h],
        ],
        '#46565b',
      )
      for (let j = 0; j < 6; j++)
        rect(g, x - 0.16 * u, t + u * (0.32 + j * 0.29), 0.39 * u, u * 0.015, '#444a4a4b')
      rect(g, x - 0.27 * u, t - u * 0.04, 0.54 * u, 0.14 * u, '#ecd196', u * 0.012, dark, u * 0.022)
      rect(g, x - 0.27 * u, t + 0.1 * u, 0.54 * u, 0.045 * u, '#865942')
    } else {
      if (level === 3) {
        line(
          g,
          [
            [x, t],
            [x, t - 0.58 * u],
          ],
          dark,
          0.026 * u,
        )
        balloon(g, x, t - 0.55 * u, 0.7 * u)
      } else {
        shape(
          g,
          [
            [x - 0.1 * u, y],
            [x + 0.11 * u, y],
            [x + 0.054 * u, t],
            [x - 0.045 * u, t],
          ],
          '#934934',
          dark,
          u * 0.018,
        )
        shape(
          g,
          [
            [x - 0.1 * u, y],
            [x, y],
            [x, t],
            [x - 0.04 * u, t],
          ],
          '#e39a61',
        )
        rect(g, x - 0.13 * u, t - u * 0.05, 0.26 * u, 0.1 * u, paper, 0, dark, u * 0.019)
        line(
          g,
          [
            [x, t],
            [x, t - u * 0.47],
          ],
          dark,
          u * 0.02,
        )
        shape(
          g,
          [
            [x, t - u * 0.47],
            [x + u * 0.3, t - u * 0.4],
            [x, t - u * 0.32],
          ],
          '#ca4144',
        )
      }
    }
  }
}

function texture(seed) {
  const p = surface(224, 224)
  const raster = p.createImageData(224, 224)
  const random = rng(seed)
  for (let i = 0; i < raster.data.length; i += 4) {
    const v = random() < 0.5 ? 0 : 255
    raster.data[i] = raster.data[i + 1] = raster.data[i + 2] = v
    raster.data[i + 3] = Math.floor(random() * 19)
  }
  p.putImageData(raster, 0, 0)
  for (let i = 0; i < 560; i++) {
    const x = random() * 224,
      y = random() * 224
    line(
      p,
      [
        [x, y],
        [x + random() * 5 - 2.5, y + random() * 6 - 3],
      ],
      '#fcf6ce14',
      0.5,
    )
  }
  return p.canvas
}

// Small paper things that never stop: birds, sails, a flag, a boat, weather.
function bird(g, x, y, d, beat) {
  const lift = d * (0.15 + 0.5 * beat)
  line(
    g,
    [
      [x - d, y - lift],
      [x - d * 0.42, y - lift * 0.35],
      [x, y + d * 0.2],
      [x + d * 0.42, y - lift * 0.35],
      [x + d, y - lift],
    ],
    '#374e55c8',
    Math.max(1, d * 0.16),
  )
}

function boat(g, x, y, u, tilt) {
  g.save()
  g.translate(x, y)
  g.rotate(tilt)
  g.scale(u / 100, u / 100)
  shape(
    g,
    [
      [-34, -13],
      [34, -13],
      [21, 5],
      [-21, 5],
    ],
    paper,
  )
  shape(
    g,
    [
      [-34, -13],
      [0, -13],
      [-6, 5],
      [-21, 5],
    ],
    '#e2c793',
  )
  shape(
    g,
    [
      [-17, -13],
      [0, -43],
      [0, -13],
    ],
    '#f3dfae',
  )
  shape(
    g,
    [
      [17, -13],
      [0, -43],
      [0, -13],
    ],
    paper,
  )
  g.restore()
}

const weather = [
  { n: 18, colors: ['#fff6d8', '#ffe28a'], fall: 0.012, drift: 0.03, size: 2.2 },
  { n: 46, colors: ['#ffffff', '#e6f4ff'], fall: 0.055, drift: 0.018, size: 2.6 },
  { n: 26, colors: ['#e2703a', '#f3b04a', '#b8472a'], fall: 0.05, drift: 0.05, size: 4.6 },
  { n: 26, colors: ['#ffd9e4', '#fff0f4', '#f3aec6'], fall: 0.042, drift: 0.045, size: 4 },
  { n: 22, colors: ['#fff3a0', '#ffd76a'], fall: -0.008, drift: 0.012, size: 2 },
]

// Pre-render cut-paper layers at display resolution. Only the near banks
// follow the carriage. The distant folds stay in the background.
export function valley(app, layout) {
  const l = { ...layout, palette: seasons[layout.level] }
  const { w, h, unit: u, level, ratio, water, y: deck, spans } = l
  const r = rng(731 + 1927 * level)
  const layer = (width = w, height = h) => {
    const p = surface(Math.ceil(width * ratio), Math.ceil(height * ratio))
    p.scale(ratio, ratio)
    return p
  }
  const back = layer(),
    front = layer()
  const disc = heaven(back, l, r)
  land(front, l, r, disc)
  const margin = Math.ceil(l.maxPan) + 3
  const banks = layer(w + margin * 2)
  banks.translate(l.left + margin, 0)
  shore(banks, -1, l, r)
  shore(banks, 1, l, r)
  supports(banks, l, app.a)
  const grain = app.g.createPattern(texture(1296), 'repeat')
  const clouds = [
    [0.38, 0.44, -0.06, 0.0026],
    [0.26, 0.56, 0.63, 0.0042],
    [0.13, 0.32, 0.39, 0.0062],
    [0.17, 0.25, 0.93, 0.005],
  ].map(([size, height, x, speed]) => {
    const width = w * size,
      p = layer(width * 1.04, width * 0.4)
    cloud(p, 0, width * 0.36, width, l.palette.cloud)
    return {
      image: p.canvas,
      w: width * 1.04,
      h: width * 0.4,
      y: deck * height - width * 0.36,
      x,
      speed,
    }
  })
  const air = weather[level]
  const wrap = (v, size) => ((v % size) + size) % size

  function paint(g, pan, t) {
    g.drawImage(back.canvas, 0, 0, w, h)
    // Long rays turn behind the sun.
    g.save()
    g.translate(disc.x, disc.y)
    g.rotate(t * 0.018)
    g.fillStyle = level === 4 ? '#fff4c50b' : '#fff7cc1f'
    for (let i = 0; i < 12; i++) {
      g.rotate(Math.PI / 6)
      g.beginPath()
      g.moveTo(disc.r * 1.12, -disc.r * 0.05)
      g.lineTo(disc.r * 5.4, -disc.r * 0.52)
      g.lineTo(disc.r * 5.4, disc.r * 0.52)
      g.lineTo(disc.r * 1.12, disc.r * 0.05)
      g.fill()
    }
    g.restore()
    for (const c of clouds) {
      const x = wrap(c.x * w + t * c.speed * w + c.w, w + c.w * 1.1) - c.w
      g.drawImage(c.image, x, c.y + Math.sin(t * 0.3 + c.x * 9) * 1.5, c.w, c.h)
    }
    if (level === 4) {
      const cycle = t % 11
      if (cycle < 0.8) {
        const k = cycle / 0.8,
          x = w * (0.2 + 0.34 * k),
          top = deck * (0.1 + 0.18 * k)
        g.globalAlpha = Math.sin(k * Math.PI)
        line(
          g,
          [
            [x - w * 0.07, top - deck * 0.038],
            [x, top],
          ],
          '#fffbe0',
          2,
        )
        g.globalAlpha = 1
      }
    } else if (level !== 1) {
      const x = wrap(w * 0.24 + t * w * 0.0045, w * 1.2) - w * 0.1
      balloon(g, x, deck * 0.42 + 6 * Math.sin(t * 0.5), Math.min(w, h) * 0.13)
    }
    g.drawImage(front.canvas, 0, 0, w, h)
    if (level !== 4)
      for (let i = 0; i < 6; i++) {
        const d = (0.7 + 0.12 * (i % 3)) * Math.max(3, Math.min(w, h) * 0.012)
        const x = wrap(w * (0.3 + i * 0.027 + (i % 2) * 0.02) + t * w * 0.017, w * 1.25) - w * 0.1
        const glide = Math.sin(t * 0.8 + i * 0.4) > 0.55
        bird(
          g,
          x,
          deck * (0.3 + 0.03 * Math.abs(i - 2.5)) + 5 * Math.sin(t * 0.7 + i),
          d,
          glide ? 0.8 : 0.5 + 0.5 * Math.sin(t * 9 + i * 1.7),
        )
      }
    if (water < h) {
      const depth = h - water
      for (let i = 0; i < 34; i++) {
        const near = (i * 0.6180339) % 1
        const x = wrap(w * ((i * 0.317) % 1) + t * u * (0.05 + near * 0.13), w + u) - u * 0.5
        const y = water + depth * (0.06 + 0.9 * near) + u * 0.02 * Math.sin(t * 1.4 + i)
        const size = u * (0.07 + 0.13 * near)
        line(
          g,
          [
            [x - size, y],
            [x - size * 0.1, y - size * 0.17],
            [x + size * 1.2, y],
          ],
          '#fdf7cd66',
          Math.max(1, u * 0.012),
        )
      }
      for (let i = 0; i < 16; i++) {
        const k = Math.max(0, Math.sin(t * (1.1 + (i % 5) * 0.22) + i * 2.1))
        rect(
          g,
          disc.x + disc.r * 0.9 * Math.sin(i * 7.7) - disc.r * 0.2 * k,
          water + depth * (0.04 + 0.055 * i),
          disc.r * 0.4 * k,
          1.6,
          '#fff0b0b0',
        )
      }
      // A paper boat follows the current past the piers.
      const x = wrap(t * u * 0.16 + w * 0.42, w + u * 2) - u
      const y = water + u * 0.13 + u * 0.02 * Math.sin(t * 1.7)
      ellipse(g, x, y + u * 0.05, u * 0.36, u * 0.035, '#0f2b3a3d')
      boat(g, x, y, u * 0.6, 0.07 * Math.sin(t * 1.3))
    }
    g.drawImage(banks.canvas, pan - margin, 0, w + margin * 2, h)
    const left = l.left + pan
    if (level === 0) sails(g, left - 1.54 * u, deck - u * 0.06, u * 1.24, t * 0.55 - 0.8)
    const pole = left + u * (spans + 0.17),
      wave = k => Math.sin(t * 5.2 - k * 3.4) * 0.045 * u * k
    shape(
      g,
      [
        [pole, deck - 0.74 * u],
        [pole + 0.12 * u, deck - 0.715 * u + wave(0.4)],
        [pole + 0.33 * u, deck - 0.65 * u + wave(1)],
        [pole + 0.12 * u, deck - 0.6 * u + wave(0.4)],
        [pole, deck - 0.565 * u],
      ],
      '#f85d34',
    )
    if (level !== 1) {
      const x = left + (spans + 0.76) * u - 0.205 * u,
        y = deck - 0.8 * u
      for (let i = 0; i < 4; i++) {
        const k = (i / 4 + t * 0.16) % 1
        g.globalAlpha = 0.5 * (1 - k)
        circle(
          g,
          x + u * (0.3 * k + 0.04 * Math.sin(t + i * 2)),
          y - k * u * 0.62,
          u * (0.035 + 0.09 * k),
          '#fff8e6',
        )
      }
      g.globalAlpha = 1
    }
  }
  function finish(g, t = 0) {
    for (let i = 0; i < air.n; i++) {
      const pace = 0.7 + ((i * 0.37) % 1) * 0.7
      const x =
          wrap(
            ((i * 0.618) % 1) * w + t * air.drift * w * pace + 14 * Math.sin(t * 0.9 + i),
            w + 20,
          ) - 10,
        y = wrap(((i * 0.371) % 1) * h + t * air.fall * h * pace, h + 20) - 10,
        size = air.size * (0.7 + ((i * 0.53) % 1) * 0.7)
      g.fillStyle = air.colors[i % air.colors.length]
      if (level === 4) {
        g.globalAlpha = 0.15 + 0.75 * Math.max(0, Math.sin(t * 1.6 * pace + i * 2.3))
        circle(g, x, y, size * 2.6, '#ffe07026')
        circle(g, x, y, size * 0.8, air.colors[i % 2])
      } else if (level < 2) {
        g.globalAlpha = 0.75
        g.beginPath()
        g.arc(x, y, size * 0.8, 0, 7)
        g.fill()
      } else {
        const turn = t * 1.7 * pace + i,
          flat = 0.25 + 0.75 * Math.abs(Math.sin(turn * 1.3))
        g.globalAlpha = 0.9
        g.save()
        g.translate(x, y)
        g.rotate(turn)
        g.scale(1, flat)
        g.beginPath()
        g.moveTo(-size * 1.5, 0)
        g.quadraticCurveTo(0, -size * 1.2, size * 1.5, 0)
        g.quadraticCurveTo(0, size * 1.2, -size * 1.5, 0)
        g.fill()
        g.restore()
      }
    }
    g.globalAlpha = 1
    rect(g, 0, 0, w, h, grain)
  }
  return { paint, finish }
}
