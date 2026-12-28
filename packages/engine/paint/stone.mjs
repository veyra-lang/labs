import { clamp, tau, vertices } from './geometry.mjs'
import { mix, random } from './surface.mjs'

// A rock is built inside the artist's silhouette. Four broken terraces
// share vertices. Splitting each wall into two facets keeps the planes
// continuous even when the rim is very uneven.
function ridge(s, w, h, roll) {
  const ring = []
  if (['kite', 'polygon', 'path'].includes(s.kind)) {
    const p = vertices(s)
    for (let i = 0; i < p.length; i += 2) ring.push([p[i] * w * 0.51, p[i + 1] * h * 0.51])
  } else {
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * tau
      const x = Math.cos(a),
        y = Math.sin(a)
      const r = s.kind === 'rect' ? 0.58 / Math.max(Math.abs(x), Math.abs(y)) : 0.524
      ring.push([w * x * r, h * y * r])
    }
  }
  // Triangles also get irregular facets, while high-sided paths keep
  // their original resolution.
  if (ring.length > 9) return ring
  const out = []
  for (let i = 0; i < ring.length; i++) {
    const [x, y] = ring[i],
      [nx, ny] = ring[(i + 1) % ring.length]
    const t = 0.4 + 0.2 * roll()
    out.push([x, y], [x + (nx - x) * t, y + (ny - y) * t])
  }
  return out
}

function face(g, a, b, c, color, highlight) {
  g.beginPath()
  g.moveTo(...a)
  g.lineTo(...b)
  g.lineTo(...c)
  g.closePath()
  g.fillStyle = g.strokeStyle = color
  g.lineWidth = 0.68
  g.stroke()
  g.fill()
  if (highlight) {
    g.beginPath()
    g.moveTo(...a)
    g.lineTo(...b)
    g.lineWidth = 0.72
    g.strokeStyle = highlight
    g.stroke()
  }
}

export function stone(g, s, w, h) {
  const color = s.color
  const roll = random(38123 + Math.round(w * 13 + h * 17))
  g.save()
  g.clip('evenodd')
  const border = ridge(s, w, h, roll)
  const size = Math.min(w, h)
  const dx = (roll() - 0.61) * w * 0.12,
    dy = -(0.04 + roll() * 0.1) * h
  const eye = [dx, dy]
  let outer = border
  for (const [amount, base, slope] of [
    [0.86, -0.38, 0.26],
    [0.63, -0.12, 0.42],
    [0.44, 0.14, 0.27],
    [0.22, 0.19, 0.22],
    [0, 0.32, 0.16],
  ]) {
    const inner =
      amount === 0
        ? border.map(() => eye)
        : border.map(([x, y]) => {
            const r = amount * (0.84 + 0.24 * roll())
            return [x * r + (1 - r) * dx, y * r + (1 - r) * dy]
          })
    for (let i = 0; i < border.length; i++) {
      const j = (i + 1) % border.length
      const a = outer[i],
        b = outer[j],
        c = inner[j],
        d = inner[i]
      const azimuth = Math.atan2(a[1] + b[1] - dy * 2, a[0] + b[0] - dx * 2)
      const sun = Math.cos(azimuth + 2.35)
      const light = base + slope * sun + (roll() - 0.5) * 0.24
      const shine = sun > 0.2 && roll() > 0.55 ? '#fffae76a' : null
      face(g, a, b, d, mix(color, light), shine)
      if (amount > 0)
        face(g, d, c, b, mix(color, light + (roll() - 0.5) * 0.35), sun < 0.15 ? '#19212149' : null)
    }
    outer = inner
  }
  // Small patches of warm lichen and short chips follow the strata. A
  // fixed seed makes both the live canvas and PNG share the same texture.
  for (let i = 0; i < clamp(Math.round(size), 10, 135); i++) {
    const x = (roll() - 0.5) * w,
      y = (roll() - 0.5) * h
    g.fillStyle = i % 3 ? '#1e2c3527' : '#fffae757'
    g.fillRect(x, y, roll() * 1.7 + 0.3, 0.56 + roll() * 0.8)
  }
  for (let i = 0; i < 4; i++) {
    const x = dx + (roll() - 0.45) * w * 0.49,
      y = dy + (roll() - 0.64) * h * 0.41
    for (let j = 0; j < 7; j++) {
      g.fillStyle = j % 3 ? '#dfd49e80' : '#63775f80'
      const r = clamp(size * 0.012, 0.35, 1.8)
      g.beginPath()
      g.ellipse(
        x + (roll() - 0.5) * 7 * r,
        y + (roll() - 0.5) * 4 * r,
        r * (0.5 + roll()),
        r * roll(),
        -0.3,
        0,
        tau,
      )
      g.fill()
    }
  }
  g.restore()
}

// Draw the open-water side before filling the opaque rock. Only this
// froth moves. It is decorative, never part of a hit region.
export function surf(g, time, seed, width) {
  const phase = time * 1.1 + seed * 3.59
  const ripples = Math.sin(phase)
  const d = clamp(width * 0.072, 1.3, 7)
  g.save()
  g.lineCap = 'butt'
  g.lineJoin = 'round'
  g.strokeStyle = '#e9fff290'
  g.lineWidth = d * 0.62
  g.stroke()
  g.strokeStyle = '#f9fff9d6'
  g.setLineDash([6, 3, 11, 8, 2, 4, 1, 7, 10, 3, 13, 9, 7, 7, 1, 4, 3, 13])
  g.lineDashOffset = phase * 3.5
  g.lineWidth = d * (1.32 + 0.25 * ripples)
  g.stroke()
  g.lineCap = 'butt'
  g.setLineDash([1, 5, 3, 16, 1, 14, 2, 10, 1, 33])
  g.lineDashOffset = -phase * 2
  g.lineWidth = d * (2.37 + 0.6 * ripples)
  g.strokeStyle = '#eefffe92'
  g.stroke()
  g.restore()
}
