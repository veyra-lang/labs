import { clamp, tau } from './geometry.mjs'

export function mix(color, light) {
  const n = Number.parseInt(color.slice(1), 16)
  const t = clamp(Math.abs(light), 0, 1)
  const base = light >= 0 ? 255 : 0
  const channel = shift => Math.round(((n >> shift) & 255) * (1 - t) + base * t)
  return 'rgb(' + channel(16) + ',' + channel(8) + ',' + channel(0) + ')'
}
export function random(seed) {
  let state = seed | 0 || 7
  return () => {
    state ^= state << 13
    state ^= state >>> 17
    state ^= state << 5
    return (state >>> 0) / 4294967296
  }
}
export function layer(canvas, w, h) {
  const sheet = (canvas.ownerDocument ?? document).createElement('canvas')
  sheet.width = Math.max(1, Math.ceil(w))
  sheet.height = Math.max(1, Math.ceil(h))
  return sheet
}
function line(g, points) {
  g.beginPath()
  for (let i = 0; i < points.length; i += 2) g.lineTo(points[i], points[i + 1])
  g.stroke()
}
function chart(g, w, h) {
  g.save()
  g.strokeStyle = '#edfff1'
  g.lineWidth = 1
  // Pencil meridians, registration crosses, and divisions at the border.
  g.beginPath()
  for (let i = 72; i < w; i += 72) {
    g.moveTo(i, 0)
    g.lineTo(i, h)
  }
  for (let i = 72; i < h; i += 72) {
    g.moveTo(0, i)
    g.lineTo(w, i)
  }
  g.globalAlpha = 0.16
  g.setLineDash([2, 4])
  g.stroke()
  g.setLineDash([])
  g.beginPath()
  for (let i = 72; i < w; i += 72) {
    for (let j = 72; j < h; j += 72) {
      g.moveTo(i - 3, j)
      g.lineTo(i + 3, j)
      g.moveTo(i, j - 3)
      g.lineTo(i, j + 3)
    }
  }
  g.globalAlpha = 0.34
  g.stroke()
  g.beginPath()
  for (let i = 0; i < w; i += 12) {
    const len = i % 72 ? 4 : 9
    g.moveTo(i, 0)
    g.lineTo(i, len)
    g.moveTo(i, h)
    g.lineTo(i, h - len)
  }
  for (let j = 0; j < h; j += 12) {
    const len = j % 72 ? 4 : 9
    g.moveTo(0, j)
    g.lineTo(len, j)
    g.moveTo(w, j)
    g.lineTo(w - len, j)
  }
  g.globalAlpha = 0.45
  g.stroke()
  if (w > 240 && h > 240) {
    // A small engraved compass. No labels to translate or game markers
    // inferred from a particular level.
    g.translate(55, 55)
    g.lineWidth = 0.9
    g.globalAlpha = 0.55
    g.beginPath()
    g.arc(0, 0, 26, 0, tau)
    g.stroke()
    g.beginPath()
    g.arc(0, 0, 29, 0, tau)
    g.stroke()
    for (let i = 0; i < 32; i++) {
      if (i) g.rotate(tau / 32)
      line(g, [0, -26, 0, i % 4 ? -29 : -32])
      if (i % 4) continue
      const len = i % 8 ? 17 : 36
      g.fillStyle = '#edfff1'
      g.beginPath()
      g.moveTo(-5, -5)
      g.lineTo(0, -len)
      g.lineTo(0, 0)
      g.fill()
      g.fillStyle = '#176871'
      g.beginPath()
      g.moveTo(5, -5)
      g.lineTo(0, -len)
      g.lineTo(0, 0)
      g.fill()
    }
    g.beginPath()
    g.arc(0, 0, 2.4, 0, tau)
    g.stroke()
  }
  g.restore()
}
function sea(g, w, h, c, roll) {
  const tint = g.createLinearGradient(w * 0.12, 0, w * 0.84, h)
  tint.addColorStop(0, mix(c, 0.27))
  tint.addColorStop(0.52, c)
  tint.addColorStop(1, mix(c, -0.28))
  g.fillStyle = tint
  g.fillRect(0, 0, w, h)
  const u = Math.max(w / 1700, h / 1050, Math.min(w / 960, h / 540))
  g.save()
  g.scale(u, u)
  const width = w / u,
    height = h / u
  // The shallow shelf and darker current are composited onto the authored water colour.
  for (const [x, y, a, b] of [
    [0.06, 0.65, '#60fee95a', '#60fee900'],
    [0.87, 0.98, '#005f8177', '#005f8100'],
    [0.74, 0.07, '#b3ffdb61', '#b3ffdb00'],
    [0.25, 0.04, '#0086a088', '#0086a000'],
    [0.42, 0.59, '#00738a84', '#00738a00'],
    [0.47, 0.78, '#bff8a86a', '#bff8a800'],
  ]) {
    const tint = g.createRadialGradient(
      width * x,
      height * y,
      0,
      width * x,
      height * y,
      Math.min(width, height) * 0.58,
    )
    tint.addColorStop(0, a)
    tint.addColorStop(1, b)
    g.fillStyle = tint
    g.fillRect(0, 0, width, height)
  }
  // Long bands of changing depth. Fine lines follow the same contour at
  // different offsets so the cut water feels deeper behind each channel.
  function bank(x, y) {
    return (
      y +
      Math.sin(x * 0.006 + y * 0.002) * 51 +
      Math.sin(0.014 * x - y * 0.009) * 23 +
      Math.sin(x * 0.029 + y * 0.018) * 8
    )
  }
  for (let y = -180; y < height + 210; y += 79) {
    const tones = ['#178882', '#148891', '#f8fff0', '#f8fff0']
    for (let b = 0; b < 4; b++) {
      const points = []
      const offset = [0, 5, 11, 14][b]
      for (let x = -20; x <= width + 20; x += 9) points.push(x, bank(x, y) + offset)
      g.strokeStyle = tones[b]
      g.globalAlpha = [0.085, 0.067, 0.25, 0.13][b]
      g.lineWidth = [78, 18, 1.3, 1][b]
      line(g, points)
    }
  }
  chart(g, width, height)
  // Broken wavelets are seeded in world space. Only the small bright flecks
  // move at runtime, leaving the broad coloured plate cached.
  for (let i = 0; i < 420; i++) {
    const x = roll() * width,
      y = roll() * height,
      len = 4 + roll() * 20
    g.strokeStyle = i % 3 ? '#ebfff6' : '#076773'
    g.globalAlpha = 0.12 + roll() * 0.24
    g.lineWidth = 0.5 + roll() * 1.1
    line(g, [x, y, x + len * 0.6, y - 0.5, x + len, y + roll()])
    if (i % 3 === 0) line(g, [x + 3, y + 3, x + len * 0.5, y + 2.7])
  }
  for (let i = 0; i < 17; i++) {
    const x = roll() * width,
      y = roll() * height
    g.fillStyle = '#136674'
    g.globalAlpha = 0.31
    for (let fish = 0; fish < 2 + (i % 4); fish++) {
      const cx = x + fish * 5 + roll() * 4,
        cy = y + fish * 6
      g.beginPath()
      g.ellipse(cx, cy, 4.8, 1.4, -0.54, 0, tau)
      g.moveTo(cx + 2, cy - 1.25)
      g.lineTo(cx + 5.6, cy - 5.3)
      g.lineTo(cx + 7.5, cy - 2.1)
      g.fill()
    }
  }
  g.restore()
}
function surfaceTexture(canvas, width, height, finish, base) {
  const scale = Math.min(2, 8192 / Math.max(width, height), Math.sqrt(2359296 / (width * height)))
  const sheet = layer(canvas, width * scale, height * scale)
  const g = sheet.getContext('2d')
  g.scale(sheet.width / width, sheet.height / height)
  const roll = random(79430)
  if (finish === 'water') sea(g, width, height, base, roll)
  else {
    const paper = finish === 'paper'
    const tint = g.createLinearGradient(width * 0.1, 0, width * 0.85, height)
    tint.addColorStop(0, mix(base, paper ? 0.09 : 0.11))
    tint.addColorStop(0.55, base)
    tint.addColorStop(1, mix(base, paper ? -0.09 : -0.24))
    g.fillStyle = tint
    g.fillRect(0, 0, width, height)
    for (let i = 0; i < (paper ? 1800 : 750); i++) {
      const x = roll() * width,
        y = roll() * height
      const len = paper ? roll() * 6 : roll() * width * 0.32
      g.strokeStyle = i % 2 ? '#ffffff' : '#03161e'
      g.globalAlpha = paper ? 0.09 : 0.04
      g.lineWidth = roll() * 0.95 + 0.25
      line(g, [x, y, x + len, y + (paper ? roll() * 4 - 2 : len * 0.035)])
    }
  }
  g.globalAlpha = 1
  const shade = g.createRadialGradient(
    width * 0.45,
    height * 0.44,
    0,
    width * 0.5,
    height * 0.5,
    Math.hypot(width, height) * 0.5,
  )
  shade.addColorStop(0.5, '#001c2100')
  shade.addColorStop(1, finish === 'water' ? '#00485230' : '#001a272d')
  g.fillStyle = shade
  g.fillRect(0, 0, width, height)
  return sheet
}

export function backdrop(canvas, reducedMotion) {
  let key, sheet
  function dispose() {
    if (sheet) sheet.width = sheet.height = 0
    key = sheet = null
  }
  function draw(g, { width: w, height: h, surface = 'plain', background, time = 0 }) {
    if (surface === 'plain') {
      g.fillStyle = background
      g.fillRect(0, 0, w, h)
      return
    }
    const token = [w, h, background, surface].join('/')
    if (token !== key) {
      dispose()
      sheet = surfaceTexture(canvas, w, h, surface, background)
      key = token
    }
    g.drawImage(sheet, 0, 0, w, h)
    if (surface !== 'water' || reducedMotion) return
    g.save()
    g.strokeStyle = '#f9fff3'
    g.lineWidth = 1.35
    for (let i = 0; i < 78; i++) {
      const a = i * 67.453
      const t = time * 0.135 + a
      const f = t - Math.floor(t)
      const x = (a % 1) * w + (f - 0.5) * 36
      const y = ((113.159 * i) % 1) * h + Math.sin(t * 5) * 1.6
      g.globalAlpha = 0.7 * Math.sin(f * Math.PI) ** 2
      line(g, [x, y, x + 4 + 9 * f, y + 0.5])
    }
    g.restore()
  }
  return { draw, dispose }
}
