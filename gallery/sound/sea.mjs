// The water behind the recorder: light from the surface, a sea bed, drifting
// snow and eight whales. Every shape is drawn by this file.
import { random } from '../juice.mjs'

const mix = (a, b, f) => a + (b - a) * f
export const waters = [
  { name: 'The shelf', top: '#1c6f93', mid: '#0d3558', deep: '#07162f', ray: '#9fe9ff' },
  { name: 'The trench', top: '#1d3f8a', mid: '#101d52', deep: '#050820', ray: '#8fb0ff' },
  { name: 'The strait', top: '#2f7a78', mid: '#12414e', deep: '#081a28', ray: '#d4ffd9' },
  { name: 'Under the ice', top: '#7fc4da', mid: '#23608c', deep: '#0a2146', ray: '#f2ffff' },
  { name: 'The storm belt', top: '#4b4a86', mid: '#27234f', deep: '#0b0a21', ray: '#e6c9ff' },
]
export const singers = [
  { name: 'Blue whale', ink: '#6fb7ff' },
  { name: 'Fin whale', ink: '#79e0d2' },
  { name: 'Humpback', ink: '#b79bff' },
  { name: 'Orca', ink: '#ff8fa8' },
  { name: 'Beluga', ink: '#f4fbff' },
  { name: 'Narwhal', ink: '#9ff2b4' },
  { name: 'Sperm whale', ink: '#ffb27a' },
  { name: 'The lonely one', ink: '#ffe58a' },
]
// Outline tables: [along, above the spine, below the spine] from nose to tail.
const bodies = [
  [
    [0, 0.004, 0.012],
    [0.05, 0.035, 0.05],
    [0.16, 0.058, 0.085],
    [0.32, 0.066, 0.09],
    [0.5, 0.06, 0.07],
    [0.68, 0.042, 0.042],
    [0.84, 0.022, 0.02],
    [0.96, 0.01, 0.009],
  ],
  [
    [0, 0.004, 0.01],
    [0.05, 0.034, 0.042],
    [0.17, 0.056, 0.074],
    [0.34, 0.066, 0.08],
    [0.52, 0.06, 0.062],
    [0.7, 0.042, 0.036],
    [0.86, 0.02, 0.016],
    [0.96, 0.009, 0.008],
  ],
  [
    [0, 0.014, 0.022],
    [0.06, 0.05, 0.08],
    [0.18, 0.084, 0.13],
    [0.34, 0.1, 0.128],
    [0.52, 0.088, 0.09],
    [0.7, 0.056, 0.046],
    [0.86, 0.026, 0.02],
    [0.96, 0.012, 0.01],
  ],
  [
    [0, 0.02, 0.02],
    [0.05, 0.062, 0.05],
    [0.16, 0.1, 0.094],
    [0.34, 0.118, 0.11],
    [0.52, 0.1, 0.092],
    [0.7, 0.062, 0.05],
    [0.86, 0.028, 0.022],
    [0.96, 0.012, 0.01],
  ],
  [
    [0, 0.04, 0.026],
    [0.05, 0.096, 0.052],
    [0.14, 0.106, 0.092],
    [0.32, 0.112, 0.12],
    [0.5, 0.1, 0.108],
    [0.7, 0.064, 0.056],
    [0.86, 0.03, 0.024],
    [0.96, 0.014, 0.011],
  ],
  [
    [0, 0.034, 0.024],
    [0.05, 0.08, 0.05],
    [0.15, 0.094, 0.088],
    [0.32, 0.104, 0.112],
    [0.5, 0.092, 0.098],
    [0.7, 0.058, 0.05],
    [0.86, 0.028, 0.021],
    [0.96, 0.013, 0.01],
  ],
  [
    [0, 0.084, 0.036],
    [0.03, 0.108, 0.056],
    [0.14, 0.114, 0.078],
    [0.3, 0.112, 0.102],
    [0.48, 0.098, 0.092],
    [0.66, 0.068, 0.052],
    [0.84, 0.032, 0.022],
    [0.96, 0.013, 0.01],
  ],
  [
    [0, 0.006, 0.014],
    [0.05, 0.038, 0.05],
    [0.16, 0.06, 0.084],
    [0.32, 0.068, 0.088],
    [0.5, 0.06, 0.068],
    [0.68, 0.042, 0.04],
    [0.84, 0.021, 0.019],
    [0.96, 0.01, 0.009],
  ],
]
const skins = [
  ['#5f8fb4', '#274d72', '#8fb4c9'],
  ['#4f6f80', '#1f3b4d', '#c5d5d6'],
  ['#3f4d6d', '#18233f', '#d3dce6'],
  ['#1b2236', '#070b16', '#eef6ff'],
  ['#ffffff', '#cfe3ee', '#f8fdff'],
  ['#a9b7bb', '#5b707a', '#e8f0ee'],
  ['#746a70', '#322d38', '#8f8488'],
  ['#ffe9a3', '#8a6a3c', '#fff3c9'],
]
// A whale of the given length with its nose at the left. light is 0 to 1.
export function whale(g, kind, x, y, length, t, light = 1, flip = false) {
  const rows = bodies[kind]
  g.save()
  g.translate(x, y)
  if (flip) g.scale(-1, 1)
  g.scale(length, length)
  const beat = t * (kind === 3 || kind === 4 ? 3.2 : 1.7)
  const spine = u => Math.sin(beat - u * 3.4) * 0.028 * u * u + 0.004 * Math.sin(beat * 0.5)
  const outline = () => {
    g.beginPath()
    const up = rows.map(([u, a]) => [u, spine(u) - a]),
      low = rows.map(([u, , b]) => [u, spine(u) + b]).reverse()
    const nose = -0.05 * Math.sqrt(rows[1][1] + rows[1][2])
    const run = (list, first) => {
      // The nose is round: both sides leave it straight up and down.
      if (first) {
        g.moveTo(nose, spine(0) + (rows[0][2] - rows[0][1]) / 2)
        g.quadraticCurveTo(
          nose,
          list[0][1],
          (list[0][0] + list[1][0]) / 2,
          (list[0][1] + list[1][1]) / 2,
        )
      } else g.lineTo(...list[0])
      for (let i = 1; i < list.length - 1; i++) {
        const [px, py] = list[i],
          [nx, ny] = list[i + 1]
        g.quadraticCurveTo(px, py, (px + nx) / 2, (py + ny) / 2)
      }
      if (first) g.lineTo(...list.at(-1))
      else g.quadraticCurveTo(nose, list.at(-1)[1], nose, spine(0) + (rows[0][2] - rows[0][1]) / 2)
    }
    run(up, true)
    run(low, false)
    g.closePath()
  }
  const [top, base, belly] = skins[kind]
  const fluke = Math.cos(beat - 3.4)
  const paint = g.createLinearGradient(0, -0.11, 0, 0.12)
  paint.addColorStop(0, top)
  paint.addColorStop(0.3, base)
  paint.addColorStop(kind === 3 ? 0.99 : 0.52, base)
  paint.addColorStop(1, belly)
  g.globalAlpha *= light
  // The tail bends with the spine.
  const ty = spine(0.96)
  g.fillStyle = base
  g.beginPath()
  g.moveTo(0.88, spine(0.88) - 0.012)
  g.quadraticCurveTo(1.0, ty - 0.03 + fluke * 0.012, 1.075, ty - 0.066 + fluke * 0.05)
  g.quadraticCurveTo(1.045, ty + 0.0, 1.022, ty + fluke * 0.014)
  g.quadraticCurveTo(1.05, ty + 0.03, 1.07, ty + 0.056 + fluke * 0.05)
  g.quadraticCurveTo(0.99, ty + 0.03 + fluke * 0.012, 0.88, spine(0.88) + 0.012)
  g.fill()
  // Far fin, body, back fin, near fin.
  const pec = kind === 2 ? 0.27 : kind === 3 ? 0.12 : 0.1,
    wide = kind === 2 ? 0.034 : kind === 3 ? 0.046 : 0.026
  const wag = Math.sin(beat * 0.6) * 0.25
  const fin = (fx, fy, long, w, turn) => {
    g.save()
    g.translate(fx, fy)
    g.rotate(turn)
    g.beginPath()
    g.moveTo(-w * 0.7, 0)
    g.quadraticCurveTo(long * 0.25, -w * 0.2, long, w * 0.7)
    g.quadraticCurveTo(long * 0.5, w * 1.5, w * 0.5, w * 0.9)
    g.closePath()
    g.fill()
    g.restore()
  }
  g.fillStyle = base
  fin(0.27, spine(0.27) + 0.05, pec * 0.8, wide, 0.9 - wag)
  outline()
  g.fillStyle = paint
  g.fill()
  g.save()
  outline()
  g.clip()
  if (kind === 3) {
    g.fillStyle = '#f3fbff'
    g.beginPath()
    g.ellipse(0.12, spine(0.12) - 0.036, 0.035, 0.014, -0.15, 0, 7)
    g.fill()
    g.beginPath()
    g.ellipse(0.24, spine(0.24) + 0.116, 0.25, 0.034, 0.03, 0, 7)
    g.fill()
    g.beginPath()
    g.ellipse(0.6, spine(0.6) + 0.055, 0.1, 0.022, -0.35, 0, 7)
    g.fill()
    g.fillStyle = '#8fa5b952'
    g.beginPath()
    g.ellipse(0.5, spine(0.5) - 0.085, 0.07, 0.02, 0.2, 0, 7)
    g.fill()
  }
  if (kind <= 2 || kind === 7) {
    // Throat grooves.
    g.strokeStyle = kind === 7 ? '#8a6a3c70' : '#0d1c3055'
    g.lineWidth = 0.0024
    for (let i = 0; i < 6; i++) {
      g.beginPath()
      g.moveTo(0.03, spine(0.03) + 0.018 + i * 0.008)
      g.quadraticCurveTo(0.2, 0.04 + i * 0.017, 0.44, spine(0.44) + 0.026 + i * 0.012)
      g.stroke()
    }
  }
  if (kind === 5 || kind === 0 || kind === 6) {
    const r = random(kind + 3)
    g.fillStyle = kind === 5 ? '#2d3f4a70' : kind === 0 ? '#c9e4f12e' : '#1d182355'
    for (let i = 0; i < 90; i++) {
      g.beginPath()
      g.ellipse(
        r() * 0.9,
        spine(0.4) - 0.1 + r() * 0.16,
        0.003 + r() * 0.009,
        0.002 + r() * 0.005,
        r() * 3,
        0,
        7,
      )
      g.fill()
    }
  }
  // Light from the surface falls on the back.
  const back = g.createLinearGradient(0, -0.12, 0, 0.02)
  back.addColorStop(0, '#e8fbff')
  back.addColorStop(0.75, '#e8fbff10')
  back.addColorStop(1, '#e8fbff00')
  g.globalAlpha *= 0.34
  g.fillStyle = back
  g.fillRect(-0.08, -0.13, 1.1, 0.16)
  g.restore()
  g.fillStyle = base
  if (kind === 3) {
    g.beginPath()
    g.moveTo(0.37, spine(0.37) - 0.1)
    g.quadraticCurveTo(0.42, -0.22, 0.47, -0.27)
    g.quadraticCurveTo(0.46, -0.17, 0.5, spine(0.5) - 0.09)
    g.fill()
  } else if (kind < 4 || kind === 7) {
    const dx = kind === 2 ? 0.58 : 0.7,
      dy = kind === 2 ? 0.07 : 0.036
    g.beginPath()
    g.moveTo(dx, spine(dx) - dy)
    g.quadraticCurveTo(dx + 0.03, spine(dx) - dy - 0.03, dx + 0.058, spine(dx) - dy - 0.036)
    g.quadraticCurveTo(dx + 0.05, spine(dx) - dy, dx + 0.075, spine(dx) - dy + 0.014)
    g.fill()
  }
  if (kind === 5) {
    g.strokeStyle = '#f7f1dc'
    g.lineWidth = 0.008
    g.lineCap = 'round'
    g.beginPath()
    g.moveTo(0.01, spine(0) - 0.004)
    g.lineTo(-0.3, spine(0) - 0.05)
    g.stroke()
  }
  g.fillStyle = kind === 2 ? '#cfd8e2' : top
  fin(0.23, spine(0.23) + 0.056, pec, wide, 1.15 + wag)
  g.fillStyle = kind === 4 || kind === 5 ? '#0d1a26' : '#04070d'
  g.beginPath()
  g.arc(
    kind === 6 ? 0.2 : 0.105,
    spine(0.1) + (kind === 6 ? 0.044 : kind === 3 ? 0.002 : 0.014),
    0.0062,
    0,
    7,
  )
  g.fill()
  g.restore()
}
const hills = [0, 1, 2].map(k => {
  const r = random(70 + k)
  return Array.from({ length: 24 }, () => r())
})
export function water(g, w, h, t, { place = waters[0], shade = 1 } = {}) {
  const sky = g.createLinearGradient(0, 0, 0, h)
  sky.addColorStop(0, place.top)
  sky.addColorStop(0.34, place.mid)
  sky.addColorStop(1, place.deep)
  g.fillStyle = sky
  g.fillRect(0, 0, w, h)
  g.save()
  g.globalCompositeOperation = 'lighter'
  for (let i = 0; i < 7; i++) {
    const at = w * (0.04 + i * 0.16) + Math.sin(t * 0.13 + i * 2.1) * w * 0.05,
      lean = w * 0.13,
      wide = w * (0.025 + 0.02 * Math.sin(i * 5.1 + t * 0.21))
    const ray = g.createLinearGradient(0, 0, 0, h * 0.86)
    const power = Math.round(shade * (30 + 18 * Math.sin(t * 0.5 + i * 1.7)))
      .toString(16)
      .padStart(2, '0')
    ray.addColorStop(0, place.ray + power)
    ray.addColorStop(1, place.ray + '00')
    g.fillStyle = ray
    g.beginPath()
    g.moveTo(at - wide, 0)
    g.lineTo(at + wide, 0)
    g.lineTo(at + lean + wide * 3.4, h * 0.86)
    g.lineTo(at + lean - wide * 2.2, h * 0.86)
    g.fill()
  }
  g.restore()
  for (let k = 0; k < 3; k++) {
    g.fillStyle = place.deep
    g.globalAlpha = 0.42 + k * 0.24
    g.beginPath()
    g.moveTo(-20, h)
    const shift = (t * (4 + k * 7)) % (w * 2)
    for (let i = 0; i <= 24; i++) {
      const px = -20 + (i * (w + 60)) / 23
      const at = (i + (shift / w) * 23) % 24
      const lo = hills[k][Math.floor(at) % 24],
        hi = hills[k][(Math.floor(at) + 1) % 24]
      const f = at - Math.floor(at),
        rise = mix(lo, hi, f * f * (3 - 2 * f))
      g.lineTo(px, h - h * (0.05 + (0.2 - k * 0.045) * rise))
    }
    g.lineTo(w + 60, h)
    g.fill()
  }
  g.globalAlpha = 1
}
const flakes = (() => {
  const r = random(4)
  return Array.from({ length: 90 }, () => [r(), r(), 0.3 + r(), r() * 6])
})()
export function snow(g, w, h, t, drift = 12) {
  g.save()
  g.fillStyle = '#dff6ff'
  for (const [fx, fy, near, phase] of flakes) {
    const x = (((fx * w - t * drift * near) % w) + w) % w,
      y = (fy * h + t * 9 * near + Math.sin(t * 0.7 + phase) * 9) % h
    g.globalAlpha = 0.1 + 0.3 * near * (0.6 + 0.4 * Math.sin(t + phase))
    g.beginPath()
    g.arc(x, y, near * 1.5, 0, 7)
    g.fill()
  }
  g.restore()
}
