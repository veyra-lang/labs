// All dimensions are CSS pixels. A scene reads a completed Wasm frame
// and draws a still image, with no mutable model of its own.
export const tau = Math.PI * 2
export const mix = (a, b, f) => a + (b - a) * f
export const clamp = (x, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x))
export const fmt = (v, places = 1) =>
  Number(v.toFixed(places)).toLocaleString('en-US', { maximumFractionDigits: places })
export const sum = a => a.reduce((s, n) => s + n, 0)
export function seeded(seed) {
  let n = seed >>> 0
  return () => (n = (Math.imul(n, 1664525) + 1013904223) >>> 0) / 4294967296
}

function stops(g, colors) {
  colors.forEach((v, i) => g.addColorStop(i / (colors.length - 1), v))
  return g
}
export function linear(c, x, y, u, v, ...colors) {
  return stops(c.createLinearGradient(x, y, u, v), colors)
}
export function glow(c, x, y, r, ...colors) {
  return stops(c.createRadialGradient(x, y, 0, x, y, r), colors)
}

export function path(c, fill, stroke, width = 1) {
  if (fill) {
    c.fillStyle = fill
    c.fill()
  }
  if (stroke) {
    c.lineWidth = width
    c.strokeStyle = stroke
    c.stroke()
  }
}
export function box(c, x, y, w, h, fill, r = 0, stroke = '', width = 1) {
  c.beginPath()
  if (r) c.roundRect(x, y, w, h, r)
  else c.rect(x, y, w, h)
  path(c, fill, stroke, width)
}
export function orb(c, x, y, r, fill, stroke = '', width = 1) {
  if (!(r > 0)) return
  c.beginPath()
  c.arc(x, y, r, 0, tau)
  path(c, fill, stroke, width)
}
export function stroke(c, points, color, width = 1, fill = '') {
  c.beginPath()
  for (const [i, [x, y]] of points.entries()) i ? c.lineTo(x, y) : c.moveTo(x, y)
  if (fill) c.closePath()
  path(c, fill, color, width)
}
export function label(
  c,
  text,
  x,
  y,
  color,
  size = 12,
  align = 'center',
  style = 'mono',
  max = Infinity,
) {
  c.font =
    style === 'mono'
      ? '500 ' + size + 'px Plex,monospace'
      : style === 'serif'
        ? '600 ' + size + 'px Literata,serif'
        : '800 ' + size + 'px Manrope,sans-serif'
  c.textAlign = align
  c.textBaseline = 'middle'
  c.fillStyle = color
  if (Number.isFinite(max)) c.fillText(String(text), x, y, max)
  else c.fillText(String(text), x, y)
}
export function grain(c, w, h, seed = 919, n = 0.01, color = '#ffffff11') {
  const r = seeded(seed)
  c.fillStyle = color
  for (let i = 0; i < w * h * n; i++) c.fillRect(r() * w, r() * h, 0.5 + r() * 1.25, 0.5 + r())
}
export function tick(c, x, y, size, color) {
  stroke(
    c,
    [
      [x - size, y],
      [x + size, y],
    ],
    color,
  )
  stroke(
    c,
    [
      [x, y - size],
      [x, y + size],
    ],
    color,
  )
}

export function paint(canvas, frame, scene) {
  const { clientWidth: w, clientHeight: h } = canvas
  if (!w || !h) return
  const ratio = clamp(window.devicePixelRatio || 1, 1, 3)
  const width = Math.round(w * ratio),
    height = Math.round(h * ratio)
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width
    canvas.height = height
  }
  const c = canvas.getContext('2d', { alpha: false })
  c.save()
  c.setTransform(width / w, 0, 0, height / h, 0, 0)
  c.lineJoin = 'round'
  c.lineCap = 'round'
  try {
    scene.draw({ ...frame, c, w, h, small: w < 520 })
  } finally {
    c.restore()
  }
}
