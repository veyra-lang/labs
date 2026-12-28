// Orthographic painting guide. Every coordinate refers to one chart tile.
import { width as w, depth as d, colors, marks } from '../../../packages/engine/tiles/index.mjs'

const step = 40
export function glyph(c, name, x, y, r = 1) {
  c.save()
  c.translate(x, y)
  c.scale(r, r)
  c.lineJoin = 'round'
  c.lineCap = 'round'
  function fill(color, u, v, b, h) {
    c.fillStyle = color
    c.fillRect(u, v, b, h)
  }
  function poly(points, color, edge = '#253f42') {
    c.beginPath()
    for (let i = 0; i < points.length; i += 2) c.lineTo(points[i], points[i + 1])
    c.closePath()
    c.fillStyle = color
    c.fill()
    if (edge) {
      c.lineWidth = 2
      c.strokeStyle = edge
      c.stroke()
    }
  }
  if (name === 'portal') {
    poly(
      [-15, 13, -15, -9, -10, -15, 10, -15, 15, -9, 15, 13, 9, 13, 9, -7, -9, -7, -9, 13],
      '#ba6740',
    )
    fill('#321f24', -18, -16, 36, 6)
    fill('#ffdb73', -17, -14, 34, 2)
    poly([0, -4, 6, 3, 0, 10, -6, 3], '#fffcc9')
  }
  if (name === 'player') {
    poly([-13, 11, -13, -9, 12, -9, 12, 11, 7, 15, -8, 15], '#ffebe0')
    fill('#103942', -9, -6, 21, 14)
    fill('#fffbd4', -6, -3, 3, 6)
    fill('#fffbd4', 5, -3, 3, 6)
    poly([-17, -7, -12, -15, 10, -15, 18, -7, 11, -5, -11, -5], '#ff5c26')
  }
  if (name === 'tree') {
    fill('#40251c', -3, 5, 6, 12)
    poly([0, -19, 10, -2, 7, -2, 15, 10, 0, 14, -15, 10, -7, -2, -10, -2], '#337454')
    poly([0, -16, 0, 12, -12, 9, -4, -3, -7, -3], '#73a746', null)
  }
  if (name === 'hazard') {
    poly([-17, 12, -11, -11, -6, 1, 0, -15, 6, 1, 11, -11, 17, 12], '#f75c4d')
    fill('#862939', -15, 8, 30, 3)
  }
  if (name === 'light') {
    c.fillStyle = '#ff9500'
    c.beginPath()
    c.arc(0, 0, 15, 0, Math.PI * 2)
    c.fill()
    c.lineWidth = 2.2
    c.strokeStyle = '#684229'
    c.stroke()
    poly([0, -12, 8, 0, 0, 12, -8, 0], '#fffbb0', null)
    poly([0, -12, -8, 0, 0, 0], '#fff', null)
  }
  if (name === 'flag') {
    fill('#274041', -8, -15, 3, 31)
    fill('#274041', -13, 12, 13, 5)
    poly([-6, -16, 15, -11, 8, -6, 13, 0, -6, 0], '#ff6e2d')
  }
  if (name === 'none') {
    c.strokeStyle = '#e6eceb'
    c.lineWidth = 3
    c.beginPath()
    c.arc(0, 0, 13, 0, Math.PI * 2)
    c.moveTo(-9, 9)
    c.lineTo(9, -9)
    c.stroke()
  }
  c.restore()
}

export function paint(canvas, data, { cursor, radius, route, selected, mode }) {
  const density = Math.min(3, window.devicePixelRatio || 1)
  const width = Math.max(960, Math.min(3072, Math.round(canvas.clientWidth * density)))
  const height = Math.round((width * d) / w)
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width
    canvas.height = height
  }
  const ctx = canvas.getContext('2d')
  ctx.setTransform(width / (step * w), 0, 0, height / (step * d), 0, 0)
  const xy = i => [((i % w) + 0.5) * step, (Math.floor(i / w) + 0.5) * step]
  const sea = ctx.createLinearGradient(0, step * d, step * w, 0)
  sea.addColorStop(0, '#1c6971')
  sea.addColorStop(0.6, '#17616b')
  sea.addColorStop(1, '#0e404e')
  ctx.fillStyle = sea
  ctx.fillRect(0, 0, w * step, d * step)
  const { columns, marks: decor } = data
  // Small hatches in open water, two shallow bands around the coastline.
  for (const [i, n] of columns.entries()) {
    if (n) continue
    const [x, y] = xy(i)
    for (let k = 0; k < 2; k++) {
      const delta = (i * 173 + k * 121) % 29
      ctx.fillStyle = k ? '#c3fcff22' : '#95f6e944'
      ctx.fillRect(
        x - 16 + delta * 0.55,
        y - 9 + 12 * k + ((i * 3) % 8),
        6 + (((i + k) * 129) % 11),
        1.8,
      )
    }
  }
  ctx.lineJoin = 'round'
  for (const [size, color] of [
    [29, '#39adab'],
    [24, '#6ad3b7'],
    [21.5, '#fff0c1'],
  ]) {
    for (const [i, n] of columns.entries()) {
      if (n) {
        const [x, y] = xy(i)
        ctx.beginPath()
        ctx.roundRect(x - size, y - size, size * 2, size * 2, Math.max(1, size - 19))
        ctx.fillStyle = color
        ctx.fill()
      }
    }
  }
  for (const [i, n] of columns.entries()) {
    if (!n) continue
    const [x, y] = xy(i)
    const h = n & 15
    ctx.fillStyle = colors[n >> 4]
    ctx.fillRect(x - 20, y - 20, 40.5, 40.5)
    ctx.fillStyle = 'rgba(255,255,255,' + (h - 1) * 0.055 + ')'
    ctx.fillRect(x - 20, y - 20, 40, 40)
    const neighbour = j => (j < 0 || j >= columns.length ? 0 : columns[j] & 15)
    const south = h - neighbour(i + w)
    if (south > 0) {
      const size = Math.min(13, 2 + south * 2)
      ctx.fillStyle = '#52362266'
      ctx.fillRect(x - 20, y + 20 - size, 40, size)
    }
    if (i % w === 0 || h > neighbour(i - 1)) {
      ctx.fillStyle = '#e8f4ae6b'
      ctx.fillRect(x - 20, y - 20, 3, 40)
    }
    if (h > neighbour(i - w)) {
      ctx.fillStyle = '#fff9ceab'
      ctx.fillRect(x - 20, y - 20, 40, 2.4)
    }
    if (h > 1 && !decor[i]) {
      ctx.fillStyle = '#1525268a'
      ctx.textAlign = 'left'
      ctx.font = '600 13px ui-monospace, monospace'
      ctx.fillText(String(h), x - 14, y - 2)
    }
  }
  ctx.strokeStyle = '#eafffb45'
  ctx.lineWidth = 0.85
  ctx.beginPath()
  for (let i = 0; i <= w; i++) {
    ctx.moveTo(i * step, 0)
    ctx.lineTo(i * step, step * d)
  }
  for (let i = 0; i <= d; i++) {
    ctx.moveTo(0, i * step)
    ctx.lineTo(step * w, i * step)
  }
  ctx.stroke()
  if (route?.tiles.length) {
    const stroke = (color, lineWidth, pattern) => {
      ctx.beginPath()
      ctx.setLineDash(pattern)
      for (const i of route.tiles) ctx.lineTo(...xy(i))
      ctx.lineWidth = lineWidth
      ctx.strokeStyle = color
      ctx.stroke()
      ctx.setLineDash([])
    }
    stroke('#0f2a32a0', 9, [])
    stroke(route.planned ? '#fffbd9' : '#feaa88', 4.4, [11, 6])
  }
  for (const [i, k] of decor.entries()) if (k) glyph(ctx, marks[k], ...xy(i))
  if (selected !== null) {
    const [x, y] = xy(selected)
    ctx.lineWidth = 5
    ctx.strokeStyle = '#ff7059'
    ctx.strokeRect(x - 21, y - 21, 42, 42)
  }
  if (cursor !== null) {
    const [x, y] = xy(cursor),
      r = (radius + 0.5) * step
    ctx.lineWidth = 5
    ctx.strokeStyle = '#102b2d'
    ctx.strokeRect(x - r, y - r, 2 * r, 2 * r)
    ctx.strokeStyle = mode === 'erase' ? '#ff8b67' : 'white'
    ctx.lineWidth = 3
    ctx.strokeRect(x - r, y - r, 2 * r, 2 * r)
  }
}
