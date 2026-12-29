// All examples are original moving drawings. The classifier receives only
// their RGBA pixels, never the path coordinates, keyframes or clip number.
export const lips = [
  ['mama', 'English'],
  ['hello', 'English'],
  ['we', 'English'],
]
export const ink = [
  ['map', 'English'],
  ['sun', 'English'],
  ['owl', 'English'],
]

const strokes = [
  // The pen rises into two arches, circles the a and drops to the stem of p.
  [
    [62, 283],
    [98, 251],
    [135, 188],
    [142, 175],
    [130, 215],
    [105, 290],
    [135, 225],
    [178, 181],
    [200, 180],
    [205, 198],
    [190, 245],
    [173, 291],
    [205, 222],
    [247, 185],
    [263, 189],
    [265, 211],
    [244, 273],
    [253, 294],
    [288, 275],
    [333, 215],
    [380, 189],
    [392, 211],
    [376, 190],
    [344, 194],
    [306, 229],
    [295, 270],
    [307, 295],
    [333, 291],
    [368, 253],
    [397, 189],
    [369, 266],
    [377, 293],
    [412, 277],
    [470, 188],
    [455, 241],
    [413, 378],
    [424, 388],
    [451, 299],
    [481, 222],
    [516, 192],
    [551, 185],
    [572, 213],
    [565, 248],
    [539, 280],
    [504, 295],
    [480, 290],
    [497, 273],
    [530, 282],
    [564, 290],
    [606, 269],
    [640, 239],
  ],
  // Cursive sun.
  [
    [102, 260],
    [142, 229],
    [182, 166],
    [192, 151],
    [200, 166],
    [179, 204],
    [196, 235],
    [219, 275],
    [212, 303],
    [179, 319],
    [146, 309],
    [135, 289],
    [159, 281],
    [201, 299],
    [256, 263],
    [300, 191],
    [310, 185],
    [310, 200],
    [277, 279],
    [278, 305],
    [296, 313],
    [327, 293],
    [369, 216],
    [389, 183],
    [392, 194],
    [356, 292],
    [361, 311],
    [394, 298],
    [443, 220],
    [467, 184],
    [469, 200],
    [429, 310],
    [457, 259],
    [492, 211],
    [532, 188],
    [557, 195],
    [554, 227],
    [527, 293],
    [535, 310],
    [583, 289],
    [650, 236],
  ],
  // One continuous owl motion with a tall, looped final stroke.
  [
    [68, 261],
    [115, 214],
    [168, 189],
    [199, 193],
    [216, 225],
    [203, 265],
    [172, 299],
    [131, 302],
    [111, 276],
    [119, 234],
    [146, 200],
    [167, 193],
    [176, 214],
    [198, 234],
    [230, 227],
    [279, 187],
    [287, 209],
    [268, 279],
    [279, 302],
    [305, 288],
    [352, 201],
    [351, 223],
    [343, 284],
    [358, 306],
    [392, 285],
    [431, 214],
    [433, 192],
    [413, 208],
    [425, 231],
    [462, 221],
    [520, 164],
    [559, 103],
    [554, 84],
    [525, 104],
    [489, 178],
    [471, 269],
    [488, 299],
    [539, 299],
    [604, 264],
    [647, 225],
  ],
  // A motion the dictionary has never seen.
  [
    [91, 133],
    [164, 316],
    [246, 135],
    [328, 316],
    [410, 135],
    [492, 316],
    [574, 135],
    [644, 316],
  ],
]

const keyframes = [
  [
    [0, 0.01, 1, 0],
    [0.1, 0.01, 0.95, 0],
    [0.26, 0.94, 1.08, 0.12],
    [0.36, 0.74, 1.05, 0.08],
    [0.46, 0.01, 0.96, 0],
    [0.55, 0.01, 0.94, 0],
    [0.71, 0.89, 1.07, 0.08],
    [0.81, 0.68, 1.04, 0.05],
    [0.94, 0.01, 1, 0],
    [1, 0.01, 1, 0],
  ],
  [
    [0, 0.01, 1, 0],
    [0.14, 0.36, 1.13, 0.31],
    [0.27, 0.61, 1.22, 0.44],
    [0.41, 0.2, 1.09, 0.24],
    [0.54, 0.62, 0.91, 0.08],
    [0.66, 0.86, 0.75, 0],
    [0.79, 0.65, 0.66, 0],
    [0.92, 0.17, 0.81, 0],
    [1, 0.01, 1, 0],
  ],
  [
    [0, 0.01, 1, 0],
    [0.12, 0.36, 0.68, 0],
    [0.28, 0.6, 0.62, 0],
    [0.46, 0.56, 0.67, 0.06],
    [0.62, 0.34, 1.02, 0.37],
    [0.76, 0.23, 1.29, 0.8],
    [0.88, 0.18, 1.21, 0.66],
    [1, 0.01, 1, 0],
  ],
  [
    [0, 0.01, 1, 0],
    [0.12, 0.88, 1.22, 0.12],
    [0.22, 0.04, 1.11, 0],
    [0.34, 0.88, 1.22, 0.22],
    [0.51, 0.03, 1, 0],
    [0.66, 0.82, 1.18, 0.16],
    [0.75, 0.08, 1.13, 0],
    [0.86, 0.97, 1.24, 0.19],
    [1, 0.01, 1, 0],
  ],
]

const clamp = x => Math.max(0, Math.min(1, x))
const mix = (x, y, k) => x + (y - x) * k
function path(c, d, fill, stroke, width = 1) {
  const shape = new Path2D(d)
  if (fill) {
    c.fillStyle = fill
    c.fill(shape)
  }
  if (stroke) {
    c.lineWidth = width
    c.strokeStyle = stroke
    c.stroke(shape)
  }
}
function gradient(c, y1, y2, ...colors) {
  const g = c.createLinearGradient(0, y1, 0, y2)
  colors.forEach((value, i) => g.addColorStop(i / (colors.length - 1), value))
  return g
}
function line(c, x, y, u, v, color, width = 1) {
  c.beginPath()
  c.moveTo(x, y)
  c.lineTo(u, v)
  c.strokeStyle = color
  c.lineWidth = width
  c.stroke()
}
function oval(c, x, y, rx, ry, fill) {
  c.fillStyle = fill
  c.beginPath()
  c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2)
  c.fill()
}

function outline(anchors) {
  const route = []
  let total = 0
  for (let i = 0; i < anchors.length - 1; i++) {
    const a = anchors[Math.max(0, i - 1)],
      b = anchors[i],
      d = anchors[i + 1],
      e = anchors[Math.min(anchors.length - 1, i + 2)]
    const coord = (axis, u) => {
      const v = 1 - u
      return (
        v * v * v * b[axis] +
        3 * v * v * u * (b[axis] + (d[axis] - a[axis]) * 0.15) +
        3 * v * u * u * (d[axis] - (e[axis] - b[axis]) * 0.15) +
        u * u * u * d[axis]
      )
    }
    for (let n = i === 0 ? 0 : 1; n <= 10; n++) {
      const x = coord(0, n / 10),
        y = coord(1, n / 10)
      const prev = route[route.length - 1]
      if (prev) total += Math.hypot(x - prev.x, y - prev.y)
      route.push({ x, y, at: total })
    }
  }
  for (const p of route) p.at /= total
  return route
}
const routes = strokes.map(outline)
function hand(c, x, y, tilt) {
  c.save()
  c.translate(x, y)
  c.rotate(tilt)
  const skin = gradient(c, -63, 225, '#d7896a', '#f7b990', '#e7986f', '#bc664d')
  path(
    c,
    'M91 7C119 -18 109 -71 167 -96C248 -124 287 -86 317 -36C358 24 390 30 462 67L637 215L488 422L322 279Q261 224 220 205C166 178 107 138 77 93Q52 55 91 7Z',
    skin,
  )
  path(c, 'M102 39Q75 75 119 105Q148 139 164 112L192 69L141 38Z', '#c16c50')
  path(
    c,
    'M30 -12L390 -13Q411 -13 411 0Q411 13 390 13L30 12Z',
    gradient(c, -14, 14, '#932c37', '#f4724d', '#d13a38', '#871d31'),
  )
  path(c, 'M1 0L32 -12L32 12Z', gradient(c, -12, 12, '#edd3ac', '#e0b587', '#ac7650'))
  path(c, 'M0 0L10 -4L10 4Z', '#252b42')
  path(c, 'M39 -13H104V13H39Z', '#282b43')
  for (let i = 0; i < 8; i++) line(c, 51 + i * 6, -11, 52 + i * 6, 10, '#4e4c65', 2.2)
  path(c, 'M15 -11Q28 -15 44 -12V12Q30 15 15 11Z', '#04d8ee')
  line(c, 17, -6, 42, -7, '#5cf5ff', 2.5)
  path(
    c,
    'M114 -11C103 -46 131 -74 155 -86Q191 -108 244 -89Q225 -65 186 -58C166 -47 171 -9 150 1Q120 9 114 -11Z',
    gradient(c, -88, 2, '#faaf83', '#fbc49e', '#d98060'),
  )
  path(c, 'M125 -33Q126 -61 143 -58Q163 -53 151 -23Q146 -10 129 -14Z', '#ffcfbc')
  path(
    c,
    'M71 24C91 -10 119 -8 146 11L207 59Q223 72 256 84L281 127Q235 172 183 137L97 87Q55 58 71 24Z',
    gradient(c, 0, 158, '#ffd3ab', '#ee9f76', '#d6815f'),
  )
  path(c, 'M81 27C99 8 113 10 126 22L151 48Q134 70 115 68Q78 57 81 27Z', '#ffe0c9')
  path(c, 'M97 22Q117 19 135 47', null, '#fff0dd', 4)
  path(
    c,
    'M164 81Q176 48 189 49M175 89Q189 59 203 59M244 139Q298 146 333 178',
    null,
    '#ae513b70',
    3,
  )
  path(c, 'M306 -28Q369 47 469 68L689 196L550 482L345 284Q427 117 306 -28Z', '#263658')
  path(c, 'M327 8Q390 61 450 78Q482 174 381 313L324 268Q395 166 327 8Z', '#505d84')
  path(c, 'M378 67Q448 153 353 289', null, '#7c85a7', 5)
  c.restore()
}
function penFrame(c, word, v, t, visible) {
  c.fillStyle = gradient(c, 0, 480, '#f8eaca', '#fff9df', '#f6e5bb')
  c.fillRect(0, 0, 768, 480)
  for (let i = -12; i < 480; i += 39) line(c, 0, i, 768, i, '#9b9dbe66', 1.25)
  line(c, 49, 0, 49, 480, '#cb725b90', 1.6)
  line(c, 55, 0, 55, 480, '#cb725b77', 0.8)
  const route = routes[word]
  const size = 1 + 0.046 * Math.sin(v * 1.27)
  const dx = 9 * Math.sin(v * 0.71),
    dy = 5 * Math.cos(v * 1.51)
  function position(p) {
    return [
      (p.x - 384) * size + 384 + dx + 2.7 * Math.sin(p.at * 19 + v),
      (p.y - 240) * (size + 0.04 * Math.cos(v)) + 240 + dy + 3.1 * Math.cos(p.at * 14 + v),
    ]
  }
  const i = Math.max(
    1,
    route.findIndex(p => p.at >= t),
  )
  const a = route[i - 1],
    b = route[i],
    u = clamp((t - a.at) / (b.at - a.at))
  const [x0, y0] = position(a),
    [x1, y1] = position(b)
  const x = mix(x0, x1, u),
    y = mix(y0, y1, u)
  if (visible) {
    c.beginPath()
    for (let j = 0; j < i; j++) c.lineTo(...position(route[j]))
    c.lineTo(x, y)
    c.strokeStyle = '#313959'
    c.lineWidth = 5.1
    c.stroke()
  }
  const tilt = -0.86 + 0.048 * Math.sin(v + t * 9)
  c.save()
  c.translate(3, 12)
  oval(c, x + 121, y + 29, 172, 46, '#612d1516')
  c.restore()
  hand(c, x, y, tilt)
}
function lipFrame(c, word, v, t) {
  const key = keyframes[word]
  const index = Math.max(
    1,
    key.findIndex(f => f[0] >= t),
  )
  const a = key[index - 1],
    b = key[index]
  const ratio = clamp((t - a[0]) / (b[0] - a[0]))
  const u = ratio * ratio * (3 - 2 * ratio)
  const open = mix(a[1], b[1], u) * (1 + 0.047 * Math.sin(1.63 * v + t * 3.1))
  const width = mix(a[2], b[2], u) * (1 + 0.026 * Math.sin(v + t * 6.28))
  const teeth = mix(a[3], b[3], u)
  c.fillStyle = gradient(c, 0, 480, '#e5a181', '#fac7a3', '#e9a687')
  c.fillRect(0, 0, 768, 480)
  c.save()
  const scale = 1 + 0.031 * Math.sin(v * 0.9)
  c.translate(384 + 7 * Math.cos(v + t * 4), 237 + 4 * Math.sin(v * 1.1))
  c.scale(scale, scale)
  c.rotate(0.014 * Math.sin(v + t * 5))
  path(
    c,
    'M-165 -240Q-176 -154 -86 -145Q-42 -141 0 -151Q42 -138 74 -143Q159 -151 175 -240Z',
    '#dd8a6c58',
  )
  path(
    c,
    'M-139 -203Q-122 -176 -74 -190Q-48 -195 -37 -177Q-82 -168 -109 -173Q-132 -181 -139 -203Z',
    '#bd674e',
  )
  path(
    c,
    'M139 -203Q121 -176 74 -190Q48 -195 37 -177Q82 -168 109 -173Q132 -181 139 -203Z',
    '#bd674e',
  )
  path(
    c,
    'M-45 -149Q-29 -101 -57 -67Q-22 -88 -19 -148ZM45 -149Q29 -101 57 -67Q22 -88 19 -148Z',
    '#d58e7166',
  )
  path(c, 'M-265 -68Q-299 -19 -282 57M265 -68Q299 -19 282 57', null, '#c6796666', 4)
  oval(c, 0, 143 + open * 23, 128, 14, '#bb665340')
  const h = 7 + open * 129
  const top = -h * 0.46,
    bottom = h * 0.54
  c.save()
  c.scale(width, 1)
  const outer =
    'M-228 0C-152 -10 -99 ' +
    (top - 60) +
    ' -53 ' +
    (top - 53) +
    'Q-21 ' +
    (top - 48) +
    ' 0 ' +
    (top - 33) +
    'Q21 ' +
    (top - 48) +
    ' 53 ' +
    (top - 53) +
    'C99 ' +
    (top - 60) +
    ' 152 -10 228 0C149 8 156 ' +
    (bottom + 60) +
    ' 0 ' +
    (bottom + 58) +
    'C-147 ' +
    (bottom + 61) +
    ' -152 8 -228 0Z'
  path(c, outer, gradient(c, top - 52, bottom + 60, '#d75b65', '#bd414f', '#ed7576', '#cc5157'))
  path(
    c,
    'M-205 2Q-128 ' +
      (bottom + 41) +
      ' 0 ' +
      (bottom + 44) +
      'Q130 ' +
      (bottom + 41) +
      ' 205 2Q141 ' +
      (bottom + 13) +
      ' 0 ' +
      bottom +
      'Q-152 ' +
      bottom +
      ' -205 2Z',
    '#ef8583',
  )
  const cavity =
    'M-215 0Q-130 ' +
    (top - 6) +
    ' -48 ' +
    top +
    'Q0 ' +
    (top + 7) +
    ' 48 ' +
    top +
    'Q130 ' +
    (top - 6) +
    ' 215 0Q113 ' +
    (bottom + 1) +
    ' 0 ' +
    bottom +
    'Q-108 ' +
    bottom +
    ' -215 0Z'
  path(c, cavity, gradient(c, top, bottom, '#421d38', '#662138', '#34182e'))
  c.save()
  c.clip(new Path2D(cavity))
  if (open > 0.12) oval(c, 0, bottom * 0.99, 103, Math.max(4, h * 0.19), '#b54558')
  if (teeth > 0.015) {
    const shift = top + teeth * h * 0.77 + 6
    for (let i = -4; i <= 3; i++) {
      const left = i * 32
      const end = shift - Math.abs(i + 0.5) * 3
      path(c, 'M' + left + ' -120h32V' + (end - 5) + 'q0 6 -5 6h-21q-6 0 -6 -6Z', '#fff1d8')
      line(c, left, -72, left, end - 3, '#e9cdb6', 1.2)
    }
  }
  c.restore()
  path(
    c,
    'M-92 ' + (bottom + 20) + ' Q-57 ' + (bottom + 34) + ' 23 ' + (bottom + 30),
    null,
    '#ffb5a790',
    6,
  )
  path(c, 'M-86 ' + (top - 39) + ' Q-56 ' + (top - 49) + ' -33 ' + (top - 33), null, '#ffae9566', 5)
  c.restore()
  c.restore()
}

export function paintFrame(c, mode, word, variation, position, visible = false) {
  c.save()
  c.setTransform(c.canvas.width / 768, 0, 0, c.canvas.height / 480, 0, 0)
  c.lineCap = c.lineJoin = 'round'
  const t = clamp(position)
  const clock = clamp(
    t +
      0.026 * Math.sin(Math.PI * t) * Math.sin(variation * 1.83 + 6.28 * t) +
      0.027 * Math.sin(variation * 0.7) * Math.sin(Math.PI * t),
  )
  if (mode === 1) penFrame(c, word, variation, clock, visible)
  else lipFrame(c, word, variation, clock)
  c.restore()
}
