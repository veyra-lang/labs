// Light in the abbey. The stone and the glass are painted once per size. Each
// frame adds only soft sprites: shafts from the windows, coloured pools on the
// floor under every beam, and dust that is visible while it crosses light.
import { circle, gradient, rect, rng, shape, surface, tau } from '../paint.mjs'
import { calm, chase } from '../juice.mjs'

const jewels = [
  ['#ff6a5c', '#ffb45c', '#ffdf86', '#c23f6a', '#7f4bd0'],
  ['#4f8dff', '#56d7ff', '#8af0dc', '#6f6cf2', '#b38bff'],
]
const mixHex = (a, b, t) => {
  const p = i => parseInt(a.slice(i, i + 2), 16),
    q = i => parseInt(b.slice(i, i + 2), 16)
  return (
    '#' +
    [1, 3, 5]
      .map(i =>
        Math.round(p(i) + (q(i) - p(i)) * t)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  )
}

// A lancet: straight sides and a pointed head.
function lancet(g, cx, top, w, h) {
  const r = w / 2,
    spring = top + w * 0.86
  g.beginPath()
  g.moveTo(cx - r, top + h)
  g.lineTo(cx - r, spring)
  g.quadraticCurveTo(cx - r, top + w * 0.3, cx, top)
  g.quadraticCurveTo(cx + r, top + w * 0.3, cx + r, spring)
  g.lineTo(cx + r, top + h)
  g.closePath()
}

function glazing(g, cx, top, w, h, palette, seed, lit) {
  const rand = rng(seed)
  g.save()
  lancet(g, cx, top, w, h)
  g.clip()
  rect(g, cx - w / 2, top, w, h, '#0a0f22')
  const cell = w / 5.2,
    cols = 7,
    rows = Math.ceil(h / cell) + 2
  const at = (i, j) => {
    const r = rng(seed + i * 97 + j * 389 + 11)
    r()
    return [
      cx - w / 2 + (i - 0.5) * (w / (cols - 2)) + (r() - 0.5) * cell * 0.62,
      top + (j - 0.5) * cell + (r() - 0.5) * cell * 0.62,
    ]
  }
  const middle = top + h * 0.5
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const quad = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)]
      const cut = rand() < 0.5
      for (const tri of cut
        ? [
            [quad[0], quad[1], quad[2]],
            [quad[0], quad[2], quad[3]],
          ]
        : [
            [quad[0], quad[1], quad[3]],
            [quad[1], quad[2], quad[3]],
          ]) {
        const y = (tri[0][1] + tri[1][1] + tri[2][1]) / 3
        // The colours cool towards the floor. The middle stays quiet for text.
        const deep = (y - top) / h
        const set = jewels[rand() < 0.16 + deep * 0.9 ? 1 : 0]
        let c =
          palette?.length && rand() < 0.34
            ? palette[Math.floor(rand() * palette.length)]
            : set[Math.floor(rand() * set.length)]
        const quiet = Math.exp(-(((y - middle) / (h * 0.27)) ** 2))
        c = mixHex(c, '#0a1026', (lit ? 0.12 : 0.58) + quiet * (lit ? 0.72 : 0.33))
        shape(g, tri, c, '#070a16', Math.max(1.6, w * 0.013))
      }
    }
  // Three tracery circles in the head of the window.
  for (const [dx, dy, r, k] of [
    [0, 0.46, 0.17, 0],
    [-0.21, 0.83, 0.13, 1],
    [0.21, 0.83, 0.13, 2],
  ]) {
    const x = cx + dx * w,
      y = top + dy * w
    circle(g, x, y, r * w * 1.14, '#070a16')
    for (let p = 0; p < 6; p++) {
      const a = (p * tau) / 6
      const c = jewels[k ? 1 : 0][p % 5]
      circle(
        g,
        x + Math.cos(a) * r * w * 0.6,
        y + Math.sin(a) * r * w * 0.6,
        r * w * 0.36,
        mixHex(c, '#0a1026', lit ? 0.05 : 0.5),
        '#070a16',
        2,
      )
    }
    circle(g, x, y, r * w * 0.34, lit ? '#fff1c4' : '#6d5b4e', '#070a16', 2)
  }
  g.restore()
}

export function nave(app, { x, y, s, palette }) {
  const px = app.c.width / app.w
  const { w, h } = app
  const size = 7 * s
  const windows = []
  const side = x - 24
  if (!app.phone && side > 120) {
    const width = Math.min(side - 14, h * 0.46)
    for (const cx of [x / 2 - 4, w - x / 2 + 4])
      windows.push({ cx, top: h * 0.025, w: width, h: h * 0.95 })
  } else if (y > 60) {
    const width = Math.min(w * 0.31, y * 1.18)
    for (const k of [-1, 0, 1])
      windows.push({
        cx: w / 2 + k * w * 0.325,
        top: k ? y * 0.16 : 4,
        w: width,
        h: y - (k ? y * 0.16 : 4) - 14,
      })
  }
  const layer = lit => {
    const g = surface(app.c.width, app.c.height)
    g.scale(px, px)
    if (!lit) {
      rect(
        g,
        0,
        0,
        w,
        h,
        gradient(g, 0, 0, 0, h, ...(palette?.slice(0, 3) ?? ['#1b1f47', '#2c3768', '#141a35'])),
      )
      // Courses of dressed stone.
      const rand = rng(501),
        course = Math.max(30, h / 17)
      for (let j = 0; j * course < h; j++)
        for (let i = -1; i * course * 1.9 < w + course; i++) {
          const u = (i + (j % 2) * 0.5) * course * 1.9
          rect(
            g,
            u + 1,
            j * course + 1,
            course * 1.9 - 2,
            course - 2,
            rand() < 0.5 ? '#ffffff08' : '#0000001a',
            3,
          )
          rect(g, u + 1, j * course + 1, course * 1.9 - 2, 1.2, '#ffffff0d')
        }
    }
    windows.forEach((v, i) => {
      if (!lit) {
        for (const [grow, color] of [
          [26, '#0b1024'],
          [20, '#6f6791'],
          [15, '#39365c'],
          [7, '#c49b57'],
          [4, '#0b1024'],
        ]) {
          lancet(g, v.cx, v.top - grow, v.w + 2 * grow, v.h + 2 * grow)
          g.fillStyle = color
          g.fill()
        }
      }
      glazing(
        g,
        v.cx,
        v.top,
        v.w,
        v.h,
        palette ? [palette[3] ?? '#ffc771'] : null,
        77 + i * 31,
        lit,
      )
    })
    if (!lit) {
      const vault = g.createRadialGradient(
        w / 2,
        h / 2,
        size * 0.4,
        w / 2,
        h / 2,
        Math.max(w, h) * 0.72,
      )
      vault.addColorStop(0, '#0000')
      vault.addColorStop(1, '#05081899')
      g.fillStyle = vault
      g.fillRect(0, 0, w, h)
    }
    return g.canvas
  }
  return { dark: layer(false), lit: layer(true), windows }
}

const sprites = new Map()
// One round glow per colour, drawn at any size.
export function pool(color) {
  if (!sprites.has(color)) {
    const g = surface(128, 128)
    const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64)
    grad.addColorStop(0, color + 'ff')
    grad.addColorStop(0.32, color + '78')
    grad.addColorStop(1, color + '00')
    g.fillStyle = grad
    g.fillRect(0, 0, 128, 128)
    sprites.set(color, g.canvas)
  }
  return sprites.get(color)
}
export function shine(g, x, y, r, color, alpha = 1) {
  g.globalAlpha = Math.max(0, Math.min(1, alpha))
  g.drawImage(pool(color), x - r, y - r, 2 * r, 2 * r)
  g.globalAlpha = 1
}

export class Air {
  constructor(seed = 90) {
    const rand = rng(seed)
    this.motes = Array.from({ length: 74 }, () => ({
      x: rand(),
      y: rand(),
      r: 0.5 + rand() * 1.5,
      v: 0.004 + rand() * 0.011,
      p: rand() * tau,
    }))
    this.level = 0
    this.flash = 0
  }
  // glow is the lit share of the window. It eases, so a turn is felt.
  step(dt, glow) {
    this.level = chase(this.level, glow, 3.2, dt)
    this.flash = Math.max(0, this.flash - dt * 0.85)
  }
  back(app, art, t) {
    const { g, w, h } = app
    g.drawImage(art.dark, 0, 0, w, h)
    const breath = 0.05 * Math.sin(t * 0.7) + 0.03 * Math.sin(t * 1.9 + 1)
    g.globalAlpha = Math.min(1, 0.42 + breath + this.level * 0.5 + this.flash * 0.4)
    g.drawImage(art.lit, 0, 0, w, h)
    g.globalAlpha = 1
    if (calm()) return
    // Shafts fall from each window towards the board.
    g.save()
    g.globalCompositeOperation = 'lighter'
    for (const [i, v] of art.windows.entries()) {
      const to = v.cx < w / 2 - 1 ? 1 : v.cx > w / 2 + 1 ? -1 : 0
      for (let k = 0; k < 4; k++) {
        const sway = Math.sin(t * (0.13 + k * 0.03) + i * 2 + k * 1.7)
        const x0 = v.cx + (k - 1.5) * v.w * 0.2,
          y0 = v.top + v.h * (0.05 + 0.05 * k)
        const reach = h * 0.95,
          x1 = x0 + to * reach * (0.42 + 0.09 * k) + sway * 34 + (to ? 0 : (k - 1.5) * 60)
        const color = jewels[k % 2][(i + k) % 5]
        const strength = 0.06 + 0.03 * sway + this.level * 0.09 + this.flash * 0.2
        const beam = g.createLinearGradient(x0, y0, x1, y0 + reach)
        beam.addColorStop(0, color)
        beam.addColorStop(1, color + '00')
        g.globalAlpha = Math.max(0, strength)
        g.fillStyle = beam
        g.beginPath()
        g.moveTo(x0 - v.w * 0.08, y0)
        g.lineTo(x0 + v.w * 0.08, y0)
        g.lineTo(x1 + v.w * 0.34, y0 + reach)
        g.lineTo(x1 - v.w * 0.1, y0 + reach)
        g.fill()
      }
    }
    g.restore()
  }
  front(app, t, color = '#ffe9b8') {
    const { g, w, h } = app
    if (calm()) return
    g.save()
    g.globalCompositeOperation = 'lighter'
    for (const m of this.motes) {
      const x = (m.x + 0.03 * Math.sin(t * 0.21 + m.p)) * w,
        y = ((((m.y - t * m.v) % 1) + 1) % 1) * h
      const twinkle = 0.5 + 0.5 * Math.sin(t * 1.3 + m.p * 3)
      shine(g, x, y, m.r * 5, color, 0.1 + 0.34 * twinkle * (0.5 + this.level * 0.5))
    }
    if (this.flash > 0) {
      g.globalAlpha = this.flash ** 2 * 0.5
      g.fillStyle = color
      g.fillRect(0, 0, w, h)
    }
    g.restore()
  }
}
