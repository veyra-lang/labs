// Scene and camera options carry only data. An untouched scene keeps its
// original JSON shape, so recordings and the default courses still match.
export const backdrops = ['classic', 'city', 'draft', 'plain', 'transparent']
export const swatches = ['sky', 'horizon', 'sun', 'shade', 'surface', 'accent']

function data(input, name, keys) {
  if (
    !input ||
    typeof input !== 'object' ||
    Array.isArray(input) ||
    Object.keys(input).some(k => !keys.includes(k))
  )
    throw TypeError('Expected ' + name + ' settings without extra properties.')
}
function number(input, key, fallback, lo, hi) {
  const value = input[key] === undefined ? fallback : input[key]
  if (!Number.isFinite(value) || value < lo || value > hi)
    throw RangeError('Camera ' + key + ' must be from ' + lo + ' through ' + hi + '.')
  return value
}
export function cameraShot(input, mode = '3d') {
  data(input, 'camera', ['mode', 'x', 'y', 'z', 'yaw', 'pitch', 'zoom'])
  if (!['fixed', 'follow'].includes(input.mode))
    throw TypeError('Choose a fixed or following camera.')
  return {
    mode: input.mode,
    x: number(input, 'x', 0, -100000, 100000),
    y: number(input, 'y', mode === '3d' ? 0.65 : 0.85, -100000, 100000),
    z: number(input, 'z', 0, -100000, 100000),
    yaw: number(input, 'yaw', (0.31 * 180) / Math.PI, -180, 180),
    pitch: number(input, 'pitch', (0.515 * 180) / Math.PI, 8, 85),
    zoom: number(input, 'zoom', 1, 0.15, 8),
  }
}
export function visuals(level, mode) {
  const result = {}
  if (level.shot !== undefined) result.shot = cameraShot(level.shot, mode)
  const input = level.appearance
  if (input !== undefined) {
    data(input, 'appearance', ['backdrop', ...swatches])
    const selected = input.backdrop === undefined ? 'classic' : input.backdrop
    if (!backdrops.includes(selected))
      throw TypeError('Unknown backdrop. Choose ' + backdrops.join(', ') + '.')
    const appearance = { backdrop: selected }
    for (const key of swatches) {
      if (input[key] === undefined) continue
      if (typeof input[key] !== 'string' || !/^#[0-9a-f]{6}$/i.test(input[key]))
        throw TypeError('Choose a six-digit colour for ' + key + '.')
      appearance[key] = input[key].toLowerCase()
    }
    if (selected !== 'classic' || Object.keys(appearance).length > 1) result.appearance = appearance
  }
  return result
}

const classic = {
  morning: ['#b5dfdc', '#c3e3ff', '#fff2c6', '#c6bdab', '#268c9e', '#b7f4df'],
  dusk: ['#d4ad96', '#f1b3a5', '#ffc879', '#c5968c', '#345676', '#ffb76a'],
  midnight: ['#425272', '#80b8ec', '#a9ceff', '#7871a3', '#305574', '#76a1bd'],
}
const side = {
  morning: ['#aecce8', '#f8eab9', '#fdf7da', '#28596a', '#476e83', '#87b7b0'],
  dusk: ['#774377', '#ffab65', '#ffe1a1', '#3c365c', '#6b4260', '#b46271'],
  midnight: ['#18203f', '#9772ad', '#ffe7ba', '#15192e', '#292346', '#554276'],
}
const city = {
  morning: ['#7fbdd6', '#ffdeb1', '#fff5d5', '#374b62', '#6c93a4', '#fe9157'],
  dusk: ['#615c96', '#ffb48e', '#ffe1ae', '#313358', '#8f667b', '#ff945f'],
  midnight: ['#18223f', '#597495', '#bae9ff', '#111b32', '#37537a', '#ffc87b'],
}
const draft = {
  morning: ['#f5f1e5', '#e2e8e2', '#fff9ec', '#465a61', '#8b9b9f', '#ba6036'],
  dusk: ['#f1dfd2', '#ddd1be', '#ffdfca', '#785156', '#b4816d', '#bc4136'],
  midnight: ['#1b3853', '#213f60', '#ccedff', '#b1d5e0', '#7197a7', '#f7a963'],
}
const plain = {
  morning: ['#e4e6df', '#e3edf2', '#fff5d6', '#b7b6ac', '#6a8183', '#ff8356'],
  dusk: ['#432e50', '#efd3ba', '#ffc879', '#c5968c', '#bd8160', '#f7cc33'],
  midnight: ['#101621', '#a2c6ff', '#b5ddff', '#5b6282', '#476377', '#8ce3c8'],
}
export const palettes = Object.freeze({
  linen: ['#f3e8d2', '#fad6ab', '#fff5d6', '#8c6954', '#b49a7c', '#da5830'],
  lagoon: ['#68bfc1', '#d5efd5', '#ffffdd', '#254c60', '#38868d', '#ffbf53'],
  violet: ['#48346e', '#eb928c', '#ffeeb3', '#28283d', '#724c84', '#fd9981'],
})
export function scheme(colors) {
  return Object.fromEntries(swatches.map((key, i) => [key, colors[i]]))
}
export function colours(level) {
  const { backdrop = 'classic', ...custom } = level.appearance ?? {}
  const theme = level.theme
  const options =
    backdrop === 'draft'
      ? draft
      : backdrop === 'city'
        ? city
        : backdrop === 'classic'
          ? level.mode === '2d'
            ? side
            : classic
          : plain
  return { backdrop, ...scheme(options[theme]), ...custom }
}

function mix(a, b, t) {
  const hex = index =>
    Math.round(
      parseInt(a.slice(index, index + 2), 16) * (1 - t) +
        parseInt(b.slice(index, index + 2), 16) * t,
    )
      .toString(16)
      .padStart(2, '0')
  return '#' + hex(1) + hex(3) + hex(5)
}
export function valleyColours(level) {
  const p = colours({ ...level, mode: '2d' })
  const middle =
    level.appearance?.shade || level.appearance?.accent
      ? mix(p.accent, p.shade, 0.5)
      : { morning: '#54888b', dusk: '#603a60', midnight: '#292849' }[level.theme]
  return [p.sky, p.horizon, p.sun, p.accent, middle, p.shade, p.surface]
}

// Bake one bounded painting per palette. Moving the camera changes its
// crop, never the number of draw commands or texture uploads per building.
const width = 2048,
  height = 960
function random(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0
    return (seed >>> 0) / 4294967296
  }
}
function line(c, x, y, u, v, col, size = 1) {
  c.strokeStyle = col
  c.lineWidth = size
  c.beginPath()
  c.moveTo(x, y)
  c.lineTo(u, v)
  c.stroke()
}
function sheet(c, color, points) {
  c.fillStyle = color
  c.beginPath()
  for (let i = 0; i < points.length; i += 2) c.lineTo(points[i], points[i + 1])
  c.closePath()
  c.fill()
}
function rect(c, x, y, w, h, tint) {
  c.fillStyle = tint
  c.fillRect(x, y, w, h)
}
function fade(c, y, stop, a, b) {
  const gradient = c.createLinearGradient(0, y, 0, stop)
  gradient.addColorStop(0, a)
  gradient.addColorStop(1, b)
  return gradient
}
function roof(c, x, y, w, h, p, rng, tint, shade) {
  const base = y + h
  const span = w * 0.7
  const pane = mix(tint, p.sun, 0.28)
  const frame = mix(tint, shade, 0.51)
  const tilt = Math.min(w * 0.17, 18)
  sheet(c, pane, [x, y + tilt, x + span, y, x + w, y + tilt, x + w, base, x, base])
  sheet(c, fade(c, y, base, tint, p.shade), [x, y + tilt, x + span, y, x + span, base, x, base])
  sheet(c, shade, [x + span, y, x + w, y + tilt, x + w, base, x + span, base])
  const cells = Math.max(2, Math.floor(w / 11))
  const step = Math.max(8, Math.min(15, w * 0.13))
  const repeat = Math.floor((h - tilt) / step)
  const cWidth = span / cells
  const streaks = rng() > 0.55
  for (let j = 0; j < repeat; j++) {
    const at = y + tilt + 3 + j * step
    const light = rng()
    for (let i = 0; i < cells; i++) {
      const colour = rng() < 0.08 ? mix(p.accent, p.sun, rng() * 0.52) : light < 0.45 ? frame : pane
      rect(
        c,
        x + 2 + i * cWidth,
        at - tilt * (i / cells),
        Math.max(1, cWidth - 2),
        step * (streaks ? 0.59 : 0.77),
        colour,
      )
    }
    line(c, x + span + 1, at - tilt, x + w - 1, at, frame, Math.max(1, step * 0.23))
    if (j % 6 === 0) line(c, x, at - 1, x + span, at - tilt - 1, tint, 1.8)
  }
  line(c, x + span, y, x + span, base, pane, 1.4)
  if (rng() < 0.42) {
    const column = x + w * 0.55
    line(c, column, y + 4, column, y - 32, shade, 2)
    line(c, column, y - 31, column, y - 35, p.accent, 2.5)
  }
}

function skyline(c, p) {
  const rng = random(842)
  rect(c, 0, 0, width, height, fade(c, 0, 555, p.sky, p.horizon))
  const haze = c.createRadialGradient(1125, 198, 16, 1125, 198, 348)
  haze.addColorStop(0, p.sun + 'ba')
  haze.addColorStop(1, p.sun + '00')
  rect(c, 0, 0, width, 560, haze)
  c.fillStyle = p.sun
  c.beginPath()
  c.arc(1125, 198, 74, 0, 2 * Math.PI)
  c.fill()
  // Broken bands of high cloud. Keep a quiet centre behind the course.
  for (let i = 0; i < 44; i++) {
    const x = rng() * width,
      y = 46 + rng() * 302,
      w = 52 + rng() * 240
    const points = [x, y]
    for (let j = 1; j <= 6; j++) points.push(x + (j * w) / 7, y - rng() * 6)
    points.push(x + w, y, x + w * 0.4, y + 2)
    sheet(c, p.horizon + '54', points)
  }
  for (let layer = 0; layer < 3; layer++) {
    const tint = mix(p.horizon, p.surface, 0.21 + layer * 0.23)
    const shade = mix(tint, p.shade, 0.12 + layer * 0.08)
    for (let x = -15; x < width;) {
      const w = 12 + rng() * (29 + 9 * layer)
      const y = 390 + layer * 70 + rng() * 154 - Math.pow(rng(), 4) * 156
      rect(c, x, y, w, height - y, tint)
      rect(c, x + w * 0.68, y, w * 0.32, height - y, shade)
      if (rng() < 0.47) rect(c, x + w * 0.36, y - 14, w * 0.45, 14, tint)
      if (rng() < 0.18) line(c, x + w * 0.31, y, x + w * 0.31, y - 32, shade, 1)
      x += w - rng() * 5
    }
  }
  // An elevated rail crosses above the rooftops. Braces and supports keep
  // a readable rhythm at phone size, even behind the bright player.
  const steel = mix(p.surface, p.shade, 0.58)
  const side = mix(p.horizon, p.surface, 0.67)
  for (let x = -40; x < width; x += 148) {
    rect(c, x, 569, 14, 390, steel)
    line(c, x + 7, 639, x - 44, 575, steel, 7)
    line(c, x + 7, 639, x + 58, 575, steel, 7)
    line(c, x, 575, x + 148, 575, side, 5)
    line(c, x, 585, x + 148, 585, steel, 7)
  }
  for (let j = 0; j < 4; j++) {
    const x = 914 + j * 91
    rect(c, x, 543, 88, 25, mix(p.horizon, p.sun, 0.47))
    rect(c, x, 550, 88, 8, steel)
    rect(c, x, 561, 88, 4, p.accent)
    for (let k = 0; k < 8; k++) rect(c, x + 5 + 10 * k, 550, 2, 8, side)
  }
  // Four ranges, from pale curtain walls to the shaded foreground.
  for (const [x, y, w] of [
    [74, 127, 162],
    [248, 235, 84],
    [372, 300, 90],
    [600, 198, 118],
    [748, 351, 81],
    [1292, 287, 100],
    [1465, 164, 124],
    [1615, 227, 113],
    [1819, 304, 100],
    [1956, 190, 134],
  ]) {
    const tint = mix(p.surface, p.horizon, 0.15 + rng() * 0.26)
    roof(c, x, y, w, height - y, p, rng, tint, mix(p.shade, tint, 0.64))
  }
  rect(c, 0, 305, width, 460, fade(c, 305, 765, p.horizon + '00', p.horizon + '65'))
  for (let x = -23; x < width;) {
    const w = 50 + rng() * 105
    const y = 590 + rng() * 230
    roof(
      c,
      x,
      y,
      w,
      height - y,
      p,
      rng,
      mix(p.shade, p.surface, 0.72),
      mix(p.shade, p.surface, 0.31),
    )
    x += w + rng() * 24 - 7
  }
  rect(c, 0, 680, width, 280, fade(c, 680, height, p.shade + '00', p.shade + 'f1'))
}

function drafting(c, p) {
  rect(c, 0, 0, width, height, fade(c, 0, height, p.sky, p.horizon))
  const unit = 34
  for (let i = -22; i < 84; i++) {
    const x = i * unit
    const ink = p.surface + (i % 5 === 0 ? '5a' : '23')
    line(c, x, 0, x + height * 0.56, height, ink)
    line(c, x, 0, x - height * 0.56, height, ink)
  }
  const ruled = p.shade + '58'
  for (let y = 64; y < height; y += 32) {
    const span = y % 160 === 0 ? 36 : 14
    line(c, 560, y, 560 + span, y, ruled, 1.5)
    line(c, 1488 - span, y, 1488, y, ruled, 1.5)
  }
  // A pair of construction studies in the margins of the drawing.
  function study(origin, base, floors) {
    const project = (x, y, z) => [origin + (x - y) * 0.894, base + (x + y) * 0.447 - z]
    const edge = (a, b, tint, size = 1) => line(c, ...a, ...b, tint, size)
    const box = (x, y, w, d, h, at, tint) => {
      const corners = [
        [x, y],
        [x + w, y],
        [x + w, y + d],
        [x, y + d],
      ]
      for (let j = 0; j < corners.length; j++) {
        const a = corners[j],
          b = corners[(j + 1) % 4]
        edge(project(...a, at), project(...a, at + h), tint)
        edge(project(...a, at + h), project(...b, at + h), tint)
        edge(project(...a, at), project(...b, at), tint)
      }
    }
    const ink = p.shade + '65'
    box(-18, -16, 274, 144, 14, -4, ink)
    for (let i = 0; i < floors; i++) {
      box(0, 0, 240, 106, 9, 67 * i + 14, ink)
      for (let j = 0; j < 6; j++) box(9 + j * 42, 8, 7, 82, 58, 67 * i + 23, p.surface + '59')
    }
    const ax = project(152, 74, 0)
    edge(ax, project(152, 74, 67 * floors + 148), p.accent + 'ab', 1.8)
    const rim = project(0, 0, 67 * floors + 38)
    edge([origin - 128, rim[1]], [origin + 300, rim[1]], p.accent + '91', 1.2)
    c.strokeStyle = p.accent + 'a3'
    c.beginPath()
    c.arc(...rim, 6, 0, 2 * Math.PI)
    c.stroke()
  }
  study(708, 391, 4)
  study(1216, 831, 3)
  for (const x of [560, 1488])
    for (const y of [55, 905]) {
      line(c, x - 12, y, x + 12, y, p.accent, 2)
      line(c, x, y - 12, x, y + 12, p.accent, 2)
      c.strokeStyle = ruled
      c.beginPath()
      c.arc(x, y, 7, 0, 2 * Math.PI)
      c.stroke()
    }
}
export function painting(p) {
  if (p.backdrop !== 'city' && p.backdrop !== 'draft') return null
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const c = canvas.getContext('2d', { alpha: false })
  if (p.backdrop === 'city') skyline(c, p)
  else drafting(c, p)
  return canvas
}
export function crop(w, h, x, yaw = 0) {
  const span = Math.min(1, Math.max(0.38, ((w / h) * height) / width))
  const shift = Math.tanh(x * 0.025) * 0.19 + Math.sin(yaw) * 0.21
  return { start: (1 - span) * (0.5 + shift), span }
}
