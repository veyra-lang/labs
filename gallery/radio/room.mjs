// The radio room at night: rain on the window, its cold light on the desk, the
// warm lamp and the sea outside. Code draws all of it.
import { rng, surface } from '../paint.mjs'

const tau = Math.PI * 2
const mix = (a, b, k) => a + (b - a) * k

function streaks() {
  const g = surface(320, 640),
    r = rng(271)
  // Drops and the clear paths they leave. The tile repeats downwards.
  for (let i = 0; i < 46; i++) {
    const x = r() * 320,
      y = r() * 640,
      long = 40 + r() * 190,
      wide = 1.6 + r() * 3.4
    for (const dy of [-640, 0]) {
      const c = g.createLinearGradient(0, y + dy, 0, y + dy + long)
      c.addColorStop(0, '#d9f1ff00')
      c.addColorStop(1, '#d9f1ff')
      g.strokeStyle = c
      g.lineWidth = wide
      g.lineCap = 'round'
      g.beginPath()
      g.moveTo(x, y + dy)
      g.quadraticCurveTo(
        x + (r() - 0.5) * 16,
        y + dy + long / 2,
        x + (r() - 0.5) * 8,
        y + dy + long,
      )
      g.stroke()
      g.fillStyle = '#f2fbff'
      g.beginPath()
      g.ellipse(x, y + dy + long, wide * 1.2, wide * 1.7, 0, 0, tau)
      g.fill()
    }
  }
  for (let i = 0; i < 240; i++) {
    g.fillStyle = '#e8f7ff66'
    g.beginPath()
    g.arc(r() * 320, r() * 640, 0.6 + r() * 1.7, 0, tau)
    g.fill()
  }
  return g.canvas
}
function clouds() {
  const g = surface(1024, 300),
    r = rng(633)
  for (let i = 0; i < 70; i++) {
    const x = r() * 1024,
      y = 20 + r() * 230,
      s = 50 + r() * 110
    for (const dx of [-1024, 0, 1024]) {
      const c = g.createRadialGradient(x + dx, y, 0, x + dx, y, s)
      const ink = i % 3 ? '9,17,30' : '66,88,112'
      c.addColorStop(0, `rgba(${ink},.34)`)
      c.addColorStop(1, `rgba(${ink},0)`)
      g.fillStyle = c
      g.save()
      g.translate(x + dx, y)
      g.scale(1.7, 0.55)
      g.translate(-x - dx, -y)
      g.fillRect(x + dx - s, y - s, s * 2, s * 2)
      g.restore()
    }
  }
  return g.canvas
}
let rain = null,
  sky = null

// Lightning by itself, for a page where nothing else decides about it.
export function strikes(t) {
  const n = Math.floor(t / 7.3),
    late = t - n * 7.3 - 1.4 - ((n * 37) % 11) * 0.33
  if (late < 0 || late > 0.9) return 0
  return Math.max(0, 1 - late * 1.3) * (late < 0.09 || late > 0.16 ? 1 : 0.25)
}

// Light through the wet window falls on whatever is already drawn.
export function windowLight(g, w, h, t, flash) {
  rain ??= streaks()
  g.save()
  g.globalCompositeOperation = 'lighter'
  const tall = h * 0.78,
    wide = Math.min(w * 0.34, tall * 0.62)
  g.translate(w * 0.05, h * 0.1)
  g.transform(1, 0.1, -0.24, 1, tall * 0.24, 0)
  for (let i = 0; i < 2; i++)
    for (let j = 0; j < 2; j++) {
      const pw = wide * 0.94,
        ph = tall * 0.47,
        x = i * wide,
        y = j * tall * 0.5
      g.save()
      g.beginPath()
      g.rect(x, y, pw, ph)
      g.clip()
      const cold = g.createLinearGradient(x, y, x + pw, y + ph)
      cold.addColorStop(0, '#7fb4dc')
      cold.addColorStop(1, '#3b6a94')
      g.globalAlpha = 0.085 + flash * 0.42
      g.fillStyle = cold
      g.fillRect(x, y, pw, ph)
      g.globalAlpha = 0.1 + flash * 0.3
      const step = (t * 34 + i * 170) % (ph * 1.6)
      g.drawImage(rain, x, y + step - ph * 1.6, pw, ph * 1.6)
      g.drawImage(rain, x, y + step, pw, ph * 1.6)
      g.restore()
    }
  g.restore()
}
export function lamplight(g, w, h, t, x, y, r, edge = 'b0') {
  g.save()
  const flicker = 1 + 0.018 * Math.sin(t * 7.1) + 0.014 * Math.sin(t * 17.3)
  g.globalCompositeOperation = 'lighter'
  const warm = g.createRadialGradient(x, y, 0, x, y, r * flicker)
  warm.addColorStop(0, '#ffc77026')
  warm.addColorStop(0.45, '#ff9c3a14')
  warm.addColorStop(1, '#ff7a1a00')
  g.fillStyle = warm
  g.fillRect(0, 0, w, h)
  g.globalCompositeOperation = 'source-over'
  const dark = g.createRadialGradient(x, y, r * 0.52, x, y, r * 1.35)
  dark.addColorStop(0, '#04080f00')
  dark.addColorStop(1, '#04080f' + edge)
  g.fillStyle = dark
  g.fillRect(0, 0, w, h)
  g.restore()
}
// Evening on the chart, so that lamp and beams have something to light.
export function dusk(g, x, y, s) {
  g.save()
  g.globalCompositeOperation = 'multiply'
  const c = g.createRadialGradient(
    x + s * 0.5,
    y + s * 0.42,
    s * 0.2,
    x + s * 0.5,
    y + s * 0.42,
    s * 0.8,
  )
  c.addColorStop(0, '#dcc6a0')
  c.addColorStop(1, '#977f68')
  g.fillStyle = c
  g.fillRect(x, y, s, s)
  g.restore()
}
// A lighthouse beam that turns over the chart from one station.
export function beam(g, x, y, size, t, k, strength = 1) {
  const a = t * 0.55 + k * 2.2
  g.save()
  g.globalCompositeOperation = 'lighter'
  for (const turn of [0, Math.PI]) {
    const c = g.createRadialGradient(x, y, 0, x, y, size)
    c.addColorStop(0, '#fff1b4' + (strength > 0.7 ? '66' : '48'))
    c.addColorStop(1, '#fff1b400')
    g.fillStyle = c
    g.beginPath()
    g.moveTo(x, y)
    g.arc(x, y, size, a + turn - 0.13, a + turn + 0.13)
    g.fill()
  }
  g.restore()
}
// Small ink waves that run over open water. wet tells sea from land.
export function swell(g, size, t, wet, rough = 1) {
  g.save()
  g.strokeStyle = '#2f5f6fa0'
  g.lineWidth = 1.2
  g.beginPath()
  for (let i = 0; i < 92; i++) {
    const u = 0.05 + 0.9 * ((i * 0.618) % 1),
      v = 0.05 + 0.9 * ((i * 0.3819 + 0.13 * Math.floor(i / 7)) % 1)
    if (!wet(u, v)) continue
    const life = (t * 0.34 + i * 0.37) % 1,
      lift = Math.sin(life * Math.PI)
    const x = (u + life * 0.024 * rough) * size,
      y = v * size,
      s = (3 + 4.5 * lift) * (0.8 + rough * 0.25)
    if (lift < 0.2) continue
    g.moveTo(x - s * 1.6, y)
    g.quadraticCurveTo(x - s * 0.8, y - s * lift, x, y)
    g.quadraticCurveTo(x + s * 0.8, y - s * lift, x + s * 1.6, y)
  }
  g.stroke()
  g.restore()
}

// The sea outside. flash is 0 to 1, bolt picks the shape of the lightning.
export function outside(g, x, y, w, h, t, flash, bolt = 0, rough = 1) {
  sky ??= clouds()
  rain ??= streaks()
  g.save()
  g.beginPath()
  g.rect(x, y, w, h)
  g.clip()
  g.translate(x, y)
  const line = h * 0.62
  const air = g.createLinearGradient(0, 0, 0, line)
  air.addColorStop(0, '#0b1626')
  air.addColorStop(0.7, '#1d3850')
  air.addColorStop(1, '#4a6b7d')
  g.fillStyle = air
  g.fillRect(0, 0, w, line + 2)
  if (flash > 0) {
    g.globalAlpha = flash * 0.75
    g.fillStyle = '#a9c9ee'
    g.fillRect(0, 0, w, line + 2)
    g.globalAlpha = 1
  }
  const long = Math.max(w * 1.3, h * 3.2),
    shift = (t * 13) % long
  g.drawImage(sky, -shift, -h * 0.05, long, line * 1.12)
  g.drawImage(sky, long - shift - 1, -h * 0.05, long, line * 1.12)
  if (flash > 0.2) {
    const r = rng(bolt * 97 + 5)
    let px = w * (0.15 + 0.7 * r()),
      py = 0
    const path = new Path2D()
    path.moveTo(px, py)
    while (py < line) {
      px += (r() - 0.5) * w * 0.07
      py += line * (0.06 + r() * 0.09)
      path.lineTo(px, py)
      if (r() < 0.25) {
        path.lineTo(px + (r() - 0.5) * w * 0.12, py + line * 0.13)
        path.moveTo(px, py)
      }
    }
    g.save()
    g.globalCompositeOperation = 'lighter'
    for (const [wide, alpha] of [
      [15, 0.16],
      [6, 0.4],
      [2, 1],
    ]) {
      g.globalAlpha = alpha * flash
      g.lineWidth = wide
      g.strokeStyle = wide > 3 ? '#8fb7ff' : '#fff'
      g.stroke(path)
    }
    g.restore()
  }
  // Headland, tower and its turning light.
  const hx = w * 0.5,
    lamp = [hx + h * 0.02, line - h * 0.4]
  const a = t * 0.8
  g.save()
  g.globalCompositeOperation = 'lighter'
  for (const turn of [0, Math.PI]) {
    const c = Math.cos(a + turn),
      reach = w * 1.1,
      tilt = Math.sin(a + turn) * 0.05
    const ex = lamp[0] + c * reach,
      wide = h * (0.1 + 0.16 * Math.abs(c)),
      ey = lamp[1] + reach * tilt * 0.4
    const c2 = g.createLinearGradient(...lamp, ex, ey)
    c2.addColorStop(0, `rgba(255,240,180,${0.55 * Math.abs(c) + 0.08})`)
    c2.addColorStop(1, 'rgba(255,240,180,0)')
    g.fillStyle = c2
    g.beginPath()
    g.moveTo(...lamp)
    g.lineTo(ex, ey - wide)
    g.lineTo(ex, ey + wide)
    g.fill()
  }
  g.restore()
  g.fillStyle = '#0a141d'
  g.beginPath()
  g.moveTo(w * 0.33, line + h * 0.1)
  g.lineTo(w * 0.38, line - h * 0.03)
  g.lineTo(w * 0.43, line - h * 0.09)
  g.lineTo(w * 0.57, line - h * 0.11)
  g.lineTo(w * 0.64, line - h * 0.04)
  g.lineTo(w * 0.67, line)
  g.lineTo(w * 0.69, line + h * 0.1)
  g.fill()
  const tw = h * 0.045
  g.fillStyle = '#e4ded0'
  g.beginPath()
  g.moveTo(lamp[0] - tw, line - h * 0.09)
  g.lineTo(lamp[0] - tw * 0.6, lamp[1] + h * 0.04)
  g.lineTo(lamp[0] + tw * 0.6, lamp[1] + h * 0.04)
  g.lineTo(lamp[0] + tw, line - h * 0.09)
  g.fill()
  g.fillStyle = '#a5402c'
  for (const k of [0.24, 0.62])
    g.fillRect(
      lamp[0] - tw * 0.86,
      mix(line - h * 0.09, lamp[1] + h * 0.04, k) - h * 0.03,
      tw * 1.72,
      h * 0.042,
    )
  g.fillStyle = '#10202c'
  g.fillRect(lamp[0] - tw * 0.8, lamp[1] + h * 0.022, tw * 1.6, h * 0.022)
  const lit = g.createRadialGradient(...lamp, 0, ...lamp, h * 0.16)
  lit.addColorStop(0, '#fffbe0')
  lit.addColorStop(0.15, '#ffe69a')
  lit.addColorStop(1, '#ffd97000')
  g.fillStyle = lit
  g.beginPath()
  g.arc(...lamp, h * 0.16, 0, tau)
  g.fill()
  g.fillStyle = '#10202c'
  g.beginPath()
  g.moveTo(lamp[0] - tw * 0.8, lamp[1] - h * 0.022)
  g.lineTo(lamp[0], lamp[1] - h * 0.065)
  g.lineTo(lamp[0] + tw * 0.8, lamp[1] - h * 0.022)
  g.fill()
  // Rows of waves, nearer ones larger and darker.
  for (let k = 0; k < 6; k++) {
    const f = k / 5,
      y0 = line + (h - line) * f ** 1.4 * 0.86,
      high = h * (0.007 + 0.036 * f) * (0.7 + 0.5 * rough),
      len = h * (0.24 + 0.95 * f),
      go = t * (0.5 + f * 0.9) * (k % 2 ? 1 : -1)
    const at = u =>
      y0 +
      high * Math.sin((u / len) * tau + go * 2.1 + k) +
      high * 0.34 * Math.sin((u / len) * tau * 2.3 - go * 1.3 + k * 2)
    const top = [mix(66, 9, f), mix(98, 26, f), mix(114, 40, f)]
    g.fillStyle = `rgb(${top.map(c => Math.round(c + flash * 70))})`
    g.beginPath()
    g.moveTo(0, h)
    for (let u = 0; u <= w + 4; u += 4) g.lineTo(u, at(u))
    g.lineTo(w, h)
    g.fill()
    g.strokeStyle = `rgba(214,235,240,${0.1 + 0.2 * f + flash * 0.3})`
    g.lineWidth = 0.8 + f * 1.7
    g.beginPath()
    let pen = false
    for (let u = 0; u <= w + 4; u += 4) {
      const crest = at(u) < y0 - high * 0.55
      if (crest) g[pen ? 'lineTo' : 'moveTo'](u, at(u))
      pen = crest
    }
    g.stroke()
  }
  // Rain outside, then drops on the glass.
  g.strokeStyle = '#c4dcea38'
  g.lineWidth = 1
  g.beginPath()
  for (let i = 0; i < 90; i++) {
    const u = ((i * 0.618 + t * 0.35) % 1) * w * 1.2 - w * 0.1,
      v = ((i * 0.271 + t * (1.5 + (i % 5) * 0.12)) % 1) * h * 1.2 - h * 0.1
    g.moveTo(u, v)
    g.lineTo(u - h * 0.022, v + h * 0.075)
  }
  g.stroke()
  g.globalAlpha = 0.24
  const tile = h * 1.5,
    fall = (t * h * 0.08) % tile
  for (let u = 0; u < w; u += tile * 0.5) {
    g.drawImage(rain, u, fall - tile, tile * 0.5, tile)
    g.drawImage(rain, u, fall, tile * 0.5, tile)
  }
  g.restore()
}
