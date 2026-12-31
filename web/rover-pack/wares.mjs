// The looks of the things that break: one picture painted in the browser and a
// small model for every kind of body. A whole crate is built from the same
// boards that fly apart later, so nothing changes at the moment of the hit.
import { dice } from './race.mjs'
import { KINDS, SHAPES } from './props.mjs'
import { spin, times } from './yard.mjs'

const TAU = Math.PI * 2
const smooth = t => ((t = Math.max(0, Math.min(1, t))), t * t * (3 - 2 * t))
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))
const mix = (a, b, t) => a + (b - a) * t

// ---- the picture: 4 by 4 fields ----
const WOOD = 0
const OLD = 1
const CARD = 2
const LABEL = 3
const STRAW = 4
const SACK = 5
const STRIPE = 6
const METAL = 7
const ARROWS = 8
const PAPER = 9
const SNOW = 10
const SOIL = 11
const PLAIN = 12
const MARK = 13
const CLOTH = 14
const LEAF = 15

export function sheet(size = 1024) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const c = canvas.getContext('2d')
  const W = size / 4
  const roll = dice(77123)
  const field = (k, paint) => {
    c.save()
    c.translate((k % 4) * W, Math.floor(k / 4) * W)
    c.beginPath()
    c.rect(0, 0, W, W)
    c.clip()
    c.scale(W / 256, W / 256)
    paint()
    c.restore()
  }
  const fill = v => {
    c.fillStyle = v
    c.fillRect(0, 0, 256, 256)
  }
  const specks = (many, colour, a, b, alpha) => {
    c.fillStyle = colour
    for (let k = 0; k < many; k++) {
      c.globalAlpha = alpha * (0.3 + roll() * 0.7)
      const r = a + (b - a) * roll() ** 2
      c.beginPath()
      c.ellipse(roll() * 256, roll() * 256, r, r * (0.5 + roll() * 0.5), roll() * 3, 0, TAU)
      c.fill()
    }
    c.globalAlpha = 1
  }
  const grain = (base, dark, many) => {
    fill(base)
    c.lineCap = 'round'
    for (let k = 0; k < many; k++) {
      const y = roll() * 256
      const w = 6 + roll() * 9
      const p = roll() * 9
      c.strokeStyle = dark
      c.globalAlpha = 0.05 + roll() ** 3 * 0.42
      c.lineWidth = 0.6 + roll() * 1.8
      c.beginPath()
      const from = roll() < 0.6 ? 0 : roll() * 200
      for (let x = from; x <= 256; x += 16) c.lineTo(x, y + Math.sin(x / 47 + p) * w * 0.35)
      c.stroke()
    }
    for (let k = 0; k < 4; k++) {
      const x = roll() * 256
      const y = roll() * 256
      for (let q = 5; q > 0; q--) {
        c.strokeStyle = dark
        c.globalAlpha = 0.16 + 0.07 * (5 - q)
        c.lineWidth = 1.5
        c.beginPath()
        c.ellipse(x, y, q * 3.4, q * 1.5, 0, 0, TAU)
        c.stroke()
      }
    }
    c.globalAlpha = 1
  }
  field(WOOD, () => {
    grain('#f0cf9d', '#7a4a1e', 170)
    specks(50, '#6b4320', 0.6, 2.2, 0.35)
  })
  field(OLD, () => {
    grain('#c9b9a0', '#4e4030', 210)
    specks(120, '#3c3226', 0.5, 3, 0.35)
    specks(40, '#f4ecdd', 0.6, 4, 0.25)
  })
  const card = () => {
    fill('#d0a470')
    for (let y = 0; y < 256; y += 4) {
      c.fillStyle = y % 8 ? '#c79a66' : '#d8ae7b'
      c.globalAlpha = 0.35
      c.fillRect(0, y, 256, 2)
    }
    c.globalAlpha = 1
    specks(260, '#8d6335', 0.4, 1.4, 0.35)
    specks(20, '#a87c4b', 3, 18, 0.16)
  }
  field(CARD, () => {
    card()
    c.fillStyle = '#5e4022'
    c.globalAlpha = 0.5
    c.fillRect(0, 126, 256, 2.4)
    c.globalAlpha = 1
  })
  field(LABEL, () => {
    card()
    // Tape, a label with a bar code, and the two signs every parcel has.
    c.fillStyle = '#e8d8b4'
    c.globalAlpha = 0.85
    c.fillRect(0, 108, 256, 34)
    c.globalAlpha = 1
    c.fillStyle = '#b98d5b'
    c.fillRect(0, 107, 256, 1.6)
    c.fillRect(0, 141, 256, 1.6)
    c.fillStyle = '#fffdf4'
    c.fillRect(140, 24, 92, 66)
    c.fillStyle = '#1a1b1d'
    let x = 148
    while (x < 224) {
      const w = 1 + roll() * 3
      c.fillRect(x, 32, w, 26)
      x += w + 1 + roll() * 3
    }
    c.fillStyle = '#1f74ee'
    c.fillRect(148, 65, 44, 5)
    c.fillStyle = '#8f8b80'
    c.fillRect(148, 75, 66, 3.4)
    c.strokeStyle = '#3f2b17'
    c.fillStyle = '#3f2b17'
    c.lineWidth = 5
    for (const at of [34, 70]) {
      c.beginPath()
      c.moveTo(at, 224)
      c.lineTo(at, 180)
      c.stroke()
      c.beginPath()
      c.moveTo(at - 12, 187)
      c.lineTo(at, 166)
      c.lineTo(at + 12, 187)
      c.fill()
    }
    c.fillRect(20, 230, 64, 5)
    c.beginPath()
    c.moveTo(106, 168)
    c.lineTo(138, 168)
    c.quadraticCurveTo(138, 196, 124, 200)
    c.lineTo(124, 226)
    c.lineTo(136, 232)
    c.lineTo(108, 232)
    c.lineTo(120, 226)
    c.lineTo(120, 200)
    c.quadraticCurveTo(106, 196, 106, 168)
    c.fill()
  })
  field(STRAW, () => {
    fill('#c99a3a')
    for (let k = 0; k < 1500; k++) {
      c.strokeStyle = ['#f6d77c', '#e7bb55', '#8f6520', '#fff0b0', '#b1802b'][
        Math.floor(roll() * 5)
      ]
      c.globalAlpha = 0.75
      c.lineWidth = 1 + roll() * 2.1
      const x = roll() * 256
      const y = roll() * 256
      const a = (roll() - 0.5) * 1.1
      const l = 14 + roll() * 34
      c.beginPath()
      c.moveTo(x, y)
      c.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l)
      c.stroke()
    }
    c.globalAlpha = 1
  })
  field(SACK, () => {
    fill('#c4ab7c')
    for (let y = 0; y < 256; y += 5)
      for (let x = 0; x < 256; x += 5) {
        const on = ((x + y) / 5) & 1
        c.fillStyle = on ? '#d9c295' : '#8c7549'
        c.globalAlpha = 0.45 + roll() * 0.4
        c.fillRect(x, y, on ? 5 : 4, on ? 4 : 5)
      }
    c.globalAlpha = 1
    specks(30, '#6e5a34', 3, 16, 0.18)
  })
  field(STRIPE, () => {
    fill('#f7f4ea')
    c.fillStyle = '#e2261b'
    for (let x = -256; x < 256; x += 86) {
      c.beginPath()
      c.moveTo(x, 256)
      c.lineTo(x + 43, 256)
      c.lineTo(x + 299, 0)
      c.lineTo(x + 256, 0)
      c.fill()
    }
    specks(90, '#3a3532', 0.5, 2.4, 0.3)
    specks(14, '#8d8478', 4, 16, 0.12)
  })
  field(METAL, () => {
    fill('#e2e4e4')
    for (let k = 0; k < 240; k++) {
      c.strokeStyle = roll() < 0.5 ? '#ffffff' : '#8f9698'
      c.globalAlpha = 0.18 + roll() * 0.2
      c.lineWidth = 0.6 + roll()
      const y = roll() * 256
      c.beginPath()
      c.moveTo(roll() * 200, y)
      c.lineTo(roll() * 256, y + roll() * 6 - 3)
      c.stroke()
    }
    c.globalAlpha = 1
    specks(60, '#6c5a48', 0.5, 2.6, 0.4)
  })
  field(ARROWS, () => {
    fill('#ffc400')
    c.fillStyle = '#17181a'
    for (let x = -30; x < 256; x += 76) {
      c.beginPath()
      c.moveTo(x, 20)
      c.lineTo(x + 38, 20)
      c.lineTo(x + 78, 128)
      c.lineTo(x + 38, 236)
      c.lineTo(x, 236)
      c.lineTo(x + 40, 128)
      c.fill()
    }
    c.strokeStyle = '#17181a'
    c.lineWidth = 7
    c.strokeRect(5, 5, 246, 246)
    specks(70, '#6b5a22', 0.5, 2.6, 0.35)
  })
  field(PAPER, () => {
    fill('#ffffff')
    c.fillStyle = '#ffd75e'
    for (let y = 0; y < 5; y++)
      for (let x = 0; x < 5; x++) {
        const cx = x * 52 + 24 + (y % 2) * 26
        const cy = y * 52 + 24
        c.beginPath()
        for (let k = 0; k < 10; k++) {
          const r = k % 2 ? 5 : 12
          c.lineTo(cx + Math.sin((k * TAU) / 10) * r, cy - Math.cos((k * TAU) / 10) * r)
        }
        c.fill()
      }
  })
  field(SNOW, () => {
    fill('#eef4fb')
    specks(260, '#c3d5ea', 1, 11, 0.16)
    specks(320, '#ffffff', 0.5, 5, 0.75)
  })
  field(SOIL, () => {
    fill('#5a3d25')
    specks(500, '#2f1e10', 0.8, 6, 0.5)
    specks(260, '#8d6846', 0.6, 4, 0.5)
  })
  field(PLAIN, () => {
    fill('#ffffff')
    specks(120, '#8a857c', 0.5, 2.2, 0.28)
    specks(16, '#b5aea2', 5, 22, 0.12)
  })
  field(MARK, () => {
    grain('#eac791', '#7a4a1e', 170)
    // A stencil: the small rover of the game.
    c.fillStyle = '#5c2f12'
    c.globalAlpha = 0.72
    c.beginPath()
    c.roundRect(62, 86, 132, 66, 16)
    c.fill()
    for (const x of [84, 128, 172]) {
      c.beginPath()
      c.arc(x, 170, 17, 0, TAU)
      c.fill()
    }
    c.fillRect(150, 34, 5, 54)
    c.beginPath()
    c.moveTo(155, 34)
    c.lineTo(186, 46)
    c.lineTo(155, 58)
    c.fill()
    c.globalAlpha = 1
    specks(200, '#eac791', 0.6, 3.4, 0.8)
  })
  field(CLOTH, () => {
    fill('#ffffff')
    c.fillStyle = '#9a9a9a'
    c.globalAlpha = 0.1
    for (let x = 0; x < 256; x += 3) {
      c.fillRect(x, 0, 1, 256)
      c.fillRect(0, x, 256, 1)
    }
    c.globalAlpha = 1
  })
  field(LEAF, () => {
    fill('#ffffff')
    c.strokeStyle = '#6f6f6f'
    c.globalAlpha = 0.5
    c.lineWidth = 5
    c.beginPath()
    c.moveTo(128, 0)
    c.lineTo(128, 256)
    c.stroke()
    c.lineWidth = 2.4
    for (let y = 30; y < 250; y += 32) {
      c.beginPath()
      c.moveTo(20, y - 24)
      c.lineTo(128, y + 14)
      c.lineTo(236, y - 24)
      c.stroke()
    }
    c.globalAlpha = 1
  })
  return canvas
}

// ---- models ----
// Colours are kept as roots of the linear value, so that eight bits are enough.
const linear = v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const tones = new Map()
const tone = hex => {
  let c = tones.get(hex)
  if (!c) {
    c = [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255].map(v => linear(v / 255))
    tones.set(hex, c)
  }
  return c
}

class Mold {
  at = []
  nor = []
  uv = []
  tone = []
  gloss = []
  index = []
  q = [0, 0, 0, 1]
  o = [0, 0, 0]
  constructor(fine) {
    this.fine = fine
    this.roll = dice(991)
  }
  put(q, o, fn) {
    const a = this.q
    const b = this.o
    const r = spin(a, ...o)
    this.o = [b[0] + r[0], b[1] + r[1], b[2] + r[2]]
    this.q = times(a, q)
    fn()
    this.q = a
    this.o = b
  }
  /** look: roughness, metal, light of its own, how much the wind moves it. */
  vertex(p, n, tile, u, v, colour, shade, look) {
    const a = spin(this.q, ...p)
    const b = spin(this.q, ...n)
    this.at.push(a[0] + this.o[0], a[1] + this.o[1], a[2] + this.o[2])
    this.nor.push(...b)
    const m = 0.006
    this.uv.push(
      ((tile % 4) + m + clamp(u) * (1 - 2 * m)) / 4,
      1 - (Math.floor(tile / 4) + m + clamp(v) * (1 - 2 * m)) / 4,
    )
    const c = typeof colour === 'number' ? tone(colour) : colour
    this.tone.push(c[0] * shade, c[1] * shade, c[2] * shade)
    this.gloss.push(look[0], look[1], look[2] ?? 0, look[3] ?? 0)
    return this.at.length / 3 - 1
  }
  quad(a, b, c, d) {
    this.index.push(a, b, c, a, c, d)
  }
  /**
   * A box with broken edges. `tiles` is one field or six (+x -x +y -y +z -z).
   * The grain follows the long side. `whole` puts the entire field on a face.
   */
  box(size, tiles, colour, more = {}) {
    const { edge = 0.004, look = [0.75, 0], at, q, whole, span = 0.5, shade = 1 } = more
    if (q || at) {
      const rest = { edge, look, whole, span, shade }
      this.put(q ?? [0, 0, 0, 1], at ?? [0, 0, 0], () => this.box(size, tiles, colour, rest))
      return
    }
    const h = size
    const e = this.fine ? Math.min(edge, Math.min(...h) * 0.45) : 0
    const corner = new Map()
    for (let axis = 0; axis < 3; axis++)
      for (const sign of [1, -1]) {
        const tile = Array.isArray(tiles) ? tiles[axis * 2 + (sign < 0 ? 1 : 0)] : tiles
        const u = (axis + 1) % 3
        const v = (axis + 2) % 3
        // The long side runs along the width of the field.
        const [a, b] = axis === 0 ? [2, 1] : axis === 1 ? [0, 2] : [0, 1]
        const long = whole || h[a] >= h[b]
        const su = whole ? 1 : clamp((2 * (long ? h[a] : h[b])) / span)
        const sv = whole ? 1 : clamp((2 * (long ? h[b] : h[a])) / span)
        const u0 = this.roll() * (1 - su)
        const v0 = this.roll() * (1 - sv)
        const n = [0, 0, 0]
        n[axis] = sign
        const ids = []
        for (const [x, y] of [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ]) {
          const p = [0, 0, 0]
          p[axis] = sign * h[axis]
          p[u] = x * (h[u] - e)
          p[v] = y * (h[v] - e)
          const s = (p[a] / h[a] + 1) / 2
          const t = (1 - p[b] / h[b]) / 2
          // Do not mirror pictures.
          const f = (axis === 0 && sign > 0) || (axis === 2 && sign < 0) ? 1 - s : s
          const pu = u0 + (long ? f : t) * su
          const pv = v0 + (long ? t : f) * sv
          const id = this.vertex(p, n, tile, pu, pv, colour, shade, look)
          ids.push(id)
          corner.set([axis, sign, x, y].join(), id)
        }
        if (sign > 0) this.quad(...ids)
        else this.quad(ids[0], ids[3], ids[2], ids[1])
      }
    if (!e) return
    // The broken edges catch the light.
    const get = (axis, sign, u, v) => corner.get([axis, sign, u, v].join())
    for (let a = 0; a < 3; a++) {
      const b = (a + 1) % 3
      for (const s of [1, -1])
        for (const t of [1, -1])
          this.bevel(get(a, s, t, -1), get(a, s, t, 1), get(b, t, 1, s), get(b, t, -1, s))
    }
    for (const x of [1, -1])
      for (const y of [1, -1])
        for (const z of [1, -1]) this.bevel(get(0, x, y, z), get(1, y, z, x), get(2, z, x, y))
  }
  bevel(...ids) {
    const xyz = [0, 1, 2]
    const P = ids.map(i => xyz.map(k => this.at[i * 3 + k]))
    const n = xyz.map(k => ids.reduce((s, i) => s + this.nor[i * 3 + k], 0))
    const l = Math.hypot(...n)
    const base = this.at.length / 3
    ids.forEach((i, k) => {
      this.at.push(...P[k])
      this.nor.push(...n.map(a => a / l))
      this.uv.push(this.uv[i * 2], this.uv[i * 2 + 1])
      this.tone.push(...xyz.map(c => Math.min(1, this.tone[i * 3 + c] * 1.12)))
      this.gloss.push(...[0, 1, 2, 3].map(c => this.gloss[i * 4 + c]))
    })
    const x = xyz.map(k => P[1][k] - P[0][k])
    const y = xyz.map(k => P[2][k] - P[0][k])
    const c = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]]
    const order = ids.length === 4 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2]
    if (c[0] * n[0] + c[1] * n[1] + c[2] * n[2] < 0) order.reverse()
    this.index.push(...order.map(k => base + k))
  }
  /** Rings about the y axis: [height, radius, colour, field]. */
  lathe(rings, tile, colour, more = {}) {
    let { sides = 18, look = [0.6, 0], turns = 2, top = true, bottom = true } = more
    if (!this.fine) sides = Math.max(5, Math.round(sides * 0.6))
    for (let k = 1; k < rings.length; k++) {
      const [y0, r0, c0, t0] = rings[k - 1]
      const [y1, r1] = rings[k]
      const tint = c0 ?? colour
      const l = Math.hypot(y1 - y0, r1 - r0) || 1
      const ny = (r0 - r1) / l
      const nr = (y1 - y0) / l
      const field = t0 ?? tile
      const v0 = 1 - (y0 - rings[0][0]) / 0.6
      const v1 = 1 - (y1 - rings[0][0]) / 0.6
      let a0
      let a1
      for (let i = 0; i <= sides; i++) {
        const a = (i / sides) * TAU
        const s = Math.sin(a)
        const c = Math.cos(a)
        const u = Math.abs((((i / sides) * turns) % 2) - 1)
        const n = [s * nr, ny, c * nr]
        const b0 = this.vertex([s * r0, y0, c * r0], n, field, u, v0, tint, 1, look)
        const b1 = this.vertex([s * r1, y1, c * r1], n, field, u, v1, tint, 1, look)
        if (i) this.quad(a0, b0, b1, a1)
        a0 = b0
        a1 = b1
      }
    }
    const lid = ([y, r, tint = colour], up) => {
      const m = this.vertex([0, y, 0], [0, up, 0], tile, 0.5, 0.5, tint, 1, look)
      for (let i = 0; i <= sides; i++) {
        const s = Math.sin((i / sides) * TAU)
        const c = Math.cos((i / sides) * TAU)
        const p = [s * r, y, c * r]
        const k = this.vertex(p, [0, up, 0], tile, 0.5 + s * 0.4, 0.5 + c * 0.4, tint, 1, look)
        if (i) this.index.push(...(up > 0 ? [m, k - 1, k] : [m, k, k - 1]))
      }
    }
    if (top) lid(rings[rings.length - 1], 1)
    if (bottom) lid(rings[0], -1)
  }
  /** A ball that may be lumpy or flat. */
  ball(r, tile, colour, more = {}) {
    let { look = [0.7, 0], lump = 0, flat = 1, sides = 14, rows = 9, seed = 1, shade } = more
    if (!this.fine) {
      sides = Math.max(6, Math.round(sides * 0.6))
      rows = Math.max(4, Math.round(rows * 0.6))
    }
    const first = this.at.length / 3
    for (let j = 0; j <= rows; j++)
      for (let i = 0; i <= sides; i++) {
        const a = (i / sides) * TAU
        const b = (j / rows) * Math.PI
        const x = Math.sin(a) * Math.sin(b)
        const y = Math.cos(b)
        const z = Math.cos(a) * Math.sin(b)
        const bump =
          Math.sin(x * 5 + seed) * Math.sin(y * 6 + seed * 2) +
          0.6 * Math.sin(z * 9 - x * 7 + seed * 3)
        const k = r * (1 + lump * bump)
        const l = Math.hypot(x, y / flat, z)
        this.vertex(
          [x * k, y * k * flat, z * k],
          [x / l, y / flat / l, z / l],
          tile,
          Math.abs((((i / sides) * 2) % 2) - 1),
          j / rows,
          colour,
          (shade ? shade(x) : 1) * (0.82 + 0.09 * (y + 1)),
          look,
        )
        if (i && j) {
          const p = first + j * (sides + 1) + i
          this.quad(p - sides - 2, p - 1, p, p - sides - 1)
        }
      }
  }
  /** A leaf: one bent sheet that is drawn from both sides. */
  leaf(p, dir, size, colour, shade = 1, look = [0.8, 0, 0, 0.35]) {
    const l = Math.hypot(...dir)
    const d = dir.map(v => v / l)
    let s = [d[2], 0, -d[0]]
    const k = Math.hypot(...s) || 1
    s = s.map(v => v / k)
    const up = [d[1] * s[2] - d[2] * s[1], d[2] * s[0] - d[0] * s[2], d[0] * s[1] - d[1] * s[0]]
    if (up[1] < 0) up.forEach((v, i) => (up[i] = -v))
    const P = (a, b, c) => [0, 1, 2].map(i => p[i] + (d[i] * a + s[i] * b + up[i] * c) * size)
    // Lit like the bush it grows on, not like a sheet of paper.
    const n = [0, 1, 2].map(i => up[i] * 0.55 + d[i] * 0.45 + (i === 1 ? 0.35 : 0))
    const q = Math.hypot(...n)
    n.forEach((v, i) => (n[i] = v / q))
    const a = this.vertex(P(0, 0, 0), n, LEAF, 0.5, 1, colour, 0.66 * shade, look)
    const b = this.vertex(P(0.5, 0.34, 0.12), n, LEAF, 1, 0.5, colour, shade, look)
    const c = this.vertex(P(1, 0, -0.06), n, LEAF, 0.5, 0, colour, 1.15 * shade, look)
    const e = this.vertex(P(0.5, -0.34, 0.12), n, LEAF, 0, 0.5, colour, 0.9 * shade, look)
    this.quad(a, b, c, e)
  }
}

const about = {
  x: a => [Math.sin(a / 2), 0, 0, Math.cos(a / 2)],
  y: a => [0, Math.sin(a / 2), 0, Math.cos(a / 2)],
  z: a => [0, 0, Math.sin(a / 2), Math.cos(a / 2)],
}
const HERE = [0, 0, 0, 1]
const PINE = 0xf3dcb4
const DARK = 0xb98a58
const STEEL = 0x9aa1a5
const BLACK = 0x2a2c2e
const SHINY = [0.35, 0.75]
const GREENS = [0x4f8a2e, 0x69a13a, 0x3f7428, 0x84b548, 0x5b9634]
const FALL = [0xe6752a, 0xf2a73a, 0xc24a1f, 0xf6c64a, 0x9c5a26]

/** The nails at the ends of a board. */
function nails(m, x, y, z, r = 0.0045) {
  if (!m.fine) return
  const head = [
    [0, r],
    [0.0018, r * 0.7],
  ]
  for (const sx of [-1, 1])
    for (const sy of [-1, 1])
      m.put(about.x((Math.sign(z) * Math.PI) / 2), [sx * x, sy * y, z], () =>
        m.lathe(head, METAL, 0x6d6a64, { sides: 6, look: SHINY, bottom: false }),
      )
}
function foliage(m, r, high, many, seed) {
  const roll = dice(seed)
  m.ball(r * 0.64, LEAF, 0x2c4a1d, { flat: high / r, lump: 0.11, look: [0.95, 0] })
  many = Math.round(many * (m.fine ? 1.9 : 0.62))
  for (let k = 0; k < many; k++) {
    const y = 1 - (2 * (k + 0.5)) / many
    if (y < -0.75) continue
    const a = k * 2.39996 + roll() * 0.5
    const s = Math.sqrt(1 - y * y)
    const n = [Math.sin(a) * s, y, Math.cos(a) * s]
    const lift = 0.64 + roll() * 0.28
    const dir = [
      n[0] * 0.45 + (roll() - 0.5) * 1.8,
      n[1] * 0.45 + 0.3 + (roll() - 0.5) * 1.3,
      n[2] * 0.45 + (roll() - 0.5) * 1.8,
    ]
    const at = [n[0] * r * lift, n[1] * high * lift, n[2] * r * lift]
    const size = (0.056 + roll() * 0.036) * (m.fine ? 1 : 1.65)
    const green = GREENS[Math.floor(roll() * GREENS.length)]
    m.leaf(at, dir, size, green, 0.62 + 0.42 * clamp((y + 1) / 1.6))
  }
}
function pile(m, r, high, many) {
  const roll = dice(41 + many)
  if (!m.fine) many = Math.round(many * 0.45)
  const tall = high > 0.05
  if (tall) m.ball(r * 0.86, LEAF, 0x7c3f17, { flat: (high / r) * 0.9, lump: 0.06, look: [1, 0] })
  for (let k = 0; k < many; k++) {
    const a = roll() * TAU
    const q = Math.sqrt(roll())
    const y = high * Math.sqrt(Math.max(0, 1 - q * q)) + 0.004 + roll() * 0.012
    const dir = [
      roll() - 0.5 + Math.sin(a) * 0.4 * q,
      tall ? (roll() - 0.25) * 0.8 : (roll() - 0.4) * 0.16,
      roll() - 0.5 + Math.cos(a) * 0.4 * q,
    ]
    const at = [Math.sin(a) * q * r, y, Math.cos(a) * q * r]
    const size = (0.055 + roll() * 0.045) * (m.fine ? 1 : 1.4)
    m.leaf(at, dir, size, FALL[Math.floor(roll() * FALL.length)], 1, [0.8, 0, 0, tall ? 0.12 : 0])
  }
}
function parcel(m, h) {
  const more = { edge: 0.006, look: [0.88, 0], whole: true }
  m.box(h, [CARD, CARD, LABEL, CARD, LABEL, LABEL], 0xffffff, more)
}
function gift(m, h) {
  // White paper takes the colour of the thing, the ribbon stays gold.
  m.box(h, PAPER, 0xffffff, { edge: 0.006, look: [0.45, 0], whole: true })
  const gold = 0xffc93c
  const satin = { look: [0.35, 0.2], edge: 0.006 }
  m.box([h[0] + 0.0025, h[1] + 0.0025, 0.013], CLOTH, gold, satin)
  m.box([0.013, h[1] + 0.0025, h[2] + 0.0025], CLOTH, gold, satin)
  for (const s of [-1, 1])
    m.box([0.036, 0.004, 0.015], CLOTH, gold, {
      ...satin,
      at: [s * 0.032, h[1] + 0.02, 0],
      q: about.z(s * 0.5),
    })
  m.box([0.011, 0.01, 0.012], CLOTH, gold, { ...satin, at: [0, h[1] + 0.01, 0] })
}

/**
 * A heap that the wind and a shovel made: steep above, and running out flat, so that it
 * grows out of the ground. The rim lies under the ground, also where that is not level.
 */
function drift(m, { wide, high, seed, rough = 1 }) {
  const look = [0.75, 0]
  const roll = dice(seed)
  const waves = Array.from({ length: 5 }, (_, k) => [k + 2, roll() * TAU, 0.075 / (1 + k * 0.45)])
  const bumps = Array.from({ length: 7 }, () => {
    const a = roll() * TAU
    const r = (0.1 + roll() * 0.36) * wide
    return [Math.sin(a) * r, Math.cos(a) * r, 0.08 + roll() * 0.1, roll() - 0.3]
  })
  const reach = a => wide * waves.reduce((s, [n, w, h]) => s + h * Math.sin(a * n + w), 1.12)
  const height = (x, z) => {
    const t = Math.hypot(x, z) / reach(Math.atan2(x, z))
    const body = t < 1 ? 0.93 * (1 - t * t) ** 3.4 + 0.07 * (1 - t) : 0
    let y = high * body
    for (const [bx, bz, r, h] of bumps) {
      const d = ((x - bx) ** 2 + (z - bz) ** 2) / (r * r)
      y += high * 0.2 * rough * h * Math.exp(-d * 1.6) * Math.min(1, body * 4)
    }
    return y - 0.075 * smooth((t - 0.8) / 0.3)
  }
  const sides = m.fine ? 30 : 14
  const rings = m.fine ? [0.16, 0.32, 0.47, 0.61, 0.74, 0.86, 0.97, 1.1] : [0.35, 0.68, 0.92, 1.1]
  const point = (x, z) => {
    const e = 0.012
    const dx = (height(x + e, z) - height(x - e, z)) / (2 * e)
    const dz = (height(x, z + e) - height(x, z - e)) / (2 * e)
    const l = Math.hypot(dx, 1, dz)
    const [u, v] = [0.5 + x / wide / 2.8, 0.5 + z / wide / 2.8]
    // Towards the rim it takes the grey of the snow around it.
    const pale = 1 - 0.13 * smooth((Math.hypot(x, z) / wide - 0.35) / 0.6)
    const n = [-dx / l, 1 / l, -dz / l]
    return m.vertex([x, height(x, z), z], n, SNOW, u, v, 0xffffff, pale, look)
  }
  const top = point(0, 0)
  const ids = rings.map(r =>
    Array.from({ length: sides }, (_, k) => {
      const a = (k * TAU) / sides
      const to = r * reach(a)
      return point(Math.sin(a) * to, Math.cos(a) * to)
    }),
  )
  for (let k = 0; k < sides; k++) {
    const q = (k + 1) % sides
    m.index.push(top, ids[0][k], ids[0][q])
    for (let r = 1; r < rings.length; r++)
      m.quad(ids[r - 1][k], ids[r][k], ids[r][q], ids[r - 1][q])
  }
}
/** Lumps that rolled down and lie half in the snow. */
function clods(m, many, from, more, size) {
  const roll = dice(many)
  for (let k = 0; k < many; k++) {
    const a = k * 2.4 + roll()
    const r = from + roll() * more
    const s = size * (0.6 + roll() * 0.8)
    m.put(HERE, [Math.sin(a) * r, s * 0.1, Math.cos(a) * r], () =>
      m.ball(s, SNOW, 0xffffff, {
        flat: 0.8,
        lump: 0.14,
        seed: k,
        sides: 8,
        rows: 6,
        look: [0.75, 0],
      }),
    )
  }
}

const MODELS = {
  cone(m) {
    // The centre of mass is at 0, the foot at -0.09.
    const O = 0xff5a12
    const W = 0xf9f6ee
    const r = y => mix(0.095, 0.022, (y + 0.066) / 0.376)
    const ring = (y, c) => [y, r(y), c]
    const base = { at: [0, -0.078, 0], edge: 0.008, look: [0.8, 0] }
    m.box([0.125, 0.012, 0.125], PLAIN, 0x33363a, base)
    m.lathe(
      [
        [-0.066, 0.108, O],
        ring(-0.05, O),
        ring(0.03, W),
        ring(0.105, O),
        ring(0.165, W),
        ring(0.225, O),
        ring(0.3, O),
        [0.31, 0.017, O],
      ],
      PLAIN,
      O,
      { look: [0.42, 0], bottom: false },
    )
  },
  drum(m) {
    const O = 0xff6a13
    const W = 0xf6f3ea
    m.lathe(
      [
        [-0.25, 0.158, O],
        [-0.236, 0.17, O],
        [-0.13, 0.166, O],
        [-0.12, 0.158, W],
        [-0.03, 0.158, O],
        [-0.02, 0.167, O],
        [0.05, 0.166, O],
        [0.06, 0.158, W],
        [0.15, 0.158, O],
        [0.16, 0.167, O],
        [0.235, 0.17, O],
        [0.25, 0.155, O],
      ],
      PLAIN,
      O,
      { look: [0.45, 0] },
    )
    m.box([0.07, 0.012, 0.014], PLAIN, BLACK, { at: [0, 0.258, 0], look: [0.6, 0] })
  },
  plank(m) {
    const sides = [PLAIN, PLAIN, PLAIN, PLAIN, STRIPE, STRIPE]
    m.box([0.475, 0.075, 0.012], sides, 0xffffff, { edge: 0.005, look: [0.4, 0], whole: true })
  },
  trestle(m) {
    for (const s of [-1, 1]) {
      const leg = { at: [0, 0, s * 0.052], q: about.x(s * -0.21), look: SHINY }
      m.box([0.014, 0.245, 0.013], METAL, STEEL, leg)
      const foot = { at: [0, -0.233, s * 0.102], look: [0.8, 0] }
      m.box([0.022, 0.012, 0.028], PLAIN, BLACK, foot)
    }
    m.box([0.013, 0.011, 0.062], METAL, STEEL, { at: [0, -0.06, 0], look: SHINY })
  },
  picket(m) {
    // A board with a point.
    const paint = { look: [0.62, 0], edge: 0.003 }
    m.box([0.043, 0.225, 0.008], OLD, 0xffffff, { ...paint, at: [0, -0.025, 0] })
    const tip = { ...paint, at: [0, 0.2, 0], q: about.z(Math.PI / 4) }
    m.box([0.03, 0.03, 0.0078], OLD, 0xffffff, tip)
  },
  rail(m) {
    m.box([0.3, 0.022, 0.012], OLD, 0xf2ece0, { look: [0.7, 0] })
  },
  slat(m) {
    m.box([0.21, 0.062, 0.009], WOOD, PINE)
    nails(m, 0.194, 0.034, 0.009)
    nails(m, 0.194, 0.034, -0.009)
  },
  panel(m) {
    for (const y of [-0.137, 0, 0.137])
      m.box([0.192, 0.062, 0.008], y ? WOOD : MARK, PINE, { at: [0, y, -0.006], whole: !y })
    for (const s of [-1, 1]) m.box([0.022, 0.2, 0.009], WOOD, DARK, { at: [s * 0.166, 0, 0.009] })
    m.box([0.2, 0.019, 0.0075], WOOD, DARK, { at: [0, 0, 0.0085], q: about.z(0.82) })
  },
  hatch(m) {
    for (const z of [-0.142, 0, 0.142])
      m.box([0.21, 0.008, 0.066], z ? WOOD : MARK, PINE, { at: [0, 0.004, z], whole: !z })
    for (const s of [-1, 1]) m.box([0.018, 0.006, 0.19], WOOD, DARK, { at: [s * 0.15, -0.009, 0] })
  },
  batten(m) {
    m.box([0.4, 0.04, 0.009], OLD, 0xffe3b8)
    nails(m, 0.374, 0.02, 0.009)
  },
  beam(m) {
    m.box([0.026, 0.275, 0.034], OLD, 0xe2bd88, { edge: 0.006 })
  },
  parcelL: m => parcel(m, SHAPES.parcelL.half),
  parcelM: m => parcel(m, SHAPES.parcelM.half),
  parcelS: m => parcel(m, SHAPES.parcelS.half),
  giftL: m => gift(m, SHAPES.giftL.half),
  giftS: m => gift(m, SHAPES.giftS.half),
  tray(m) {
    m.box([0.194, 0.007, 0.144], WOOD, DARK, { at: [0, -0.066, 0] })
    for (const s of [-1, 1]) {
      for (const y of [-0.034, 0.038]) {
        m.box([0.2, 0.029, 0.006], y > 0 ? WOOD : OLD, PINE, { at: [0, y, s * 0.144] })
        m.box([0.006, 0.029, 0.138], WOOD, PINE, { at: [s * 0.194, y, 0] })
      }
      for (const t of [-1, 1])
        m.box([0.013, 0.074, 0.013], WOOD, DARK, { at: [s * 0.176, 0, t * 0.126] })
    }
  },
  apple(m) {
    const more = { look: [0.3, 0], flat: 0.92, sides: 11, rows: 7, shade: x => 1 + x * 0.2 }
    m.ball(0.036, PLAIN, 0xd8261c, more)
    m.box([0.0015, 0.007, 0.0015], PLAIN, 0x3d2a16, { at: [0, 0.036, 0], edge: 0 })
    if (m.fine) m.leaf([0, 0.034, 0], [0.8, 0.5, 0.2], 0.026, 0x4c8a2c)
  },
  orange(m) {
    m.ball(0.04, PLAIN, 0xff8b12, { look: [0.45, 0], flat: 0.95, sides: 11, rows: 7 })
  },
  bin(m) {
    const G = 0x3c6f57
    m.lathe(
      [
        [-0.25, 0.118, G],
        [-0.235, 0.128, G],
        [-0.06, 0.136, G],
        [-0.055, 0.142, 0xe8ecea],
        [-0.02, 0.143, G],
        [-0.015, 0.139, G],
        [0.225, 0.15, G],
        [0.23, 0.158, G],
        [0.25, 0.158, G],
        [0.25, 0.146, 0x1c2521],
        [0.0, 0.136, 0x141a18],
        [0.0, 0.001, 0x141a18],
      ],
      METAL,
      G,
      { look: [0.42, 0.25], top: false },
    )
    for (const s of [-1, 1])
      m.box([0.008, 0.02, 0.034], METAL, BLACK, { at: [s * 0.153, 0.16, 0], look: [0.5, 0.3] })
  },
  cap(m) {
    const G = 0x2f5b47
    m.lathe(
      [
        [-0.02, 0.162],
        [-0.004, 0.166],
        [0.012, 0.12],
        [0.02, 0.05],
      ],
      METAL,
      G,
      { look: [0.4, 0.25] },
    )
    m.box([0.034, 0.008, 0.009], METAL, BLACK, { at: [0, 0.032, 0], look: [0.5, 0.3] })
  },
  wad(m) {
    m.ball(0.035, PLAIN, 0xf3efe2, { lump: 0.2, sides: 8, rows: 6, seed: 4, look: [0.9, 0] })
  },
  side(m) {
    for (const y of [-0.063, 0.063]) m.box([0.35, 0.06, 0.012], WOOD, 0xd99a5b, { at: [0, y, 0] })
    nails(m, 0.33, 0.09, 0.012)
  },
  end(m) {
    for (const y of [-0.063, 0.063]) m.box([0.012, 0.06, 0.125], WOOD, 0xc98a4d, { at: [0, y, 0] })
  },
  soil(m) {
    m.ball(0.2, SOIL, 0xffffff, { flat: 0.26, lump: 0.08, look: [1, 0] })
    for (const s of [-1, 1])
      m.put(HERE, [s * 0.15, -0.01, 0], () =>
        m.ball(0.12, SOIL, 0xffffff, {
          flat: 0.4,
          lump: 0.12,
          seed: s + 3,
          look: [1, 0],
          sides: 9,
        }),
      )
  },
  tuft(m) {
    foliage(m, 0.125, 0.12, 46, 9)
    const roll = dice(31)
    for (let k = 0; k < 6; k++) {
      const a = k * 1.05 + roll()
      const p = [Math.sin(a) * 0.085, 0.07 + roll() * 0.05, Math.cos(a) * 0.085]
      const petals = m.fine ? 5 : 3
      for (let q = 0; q < petals; q++) {
        const b = (q * TAU) / petals
        const pink = [0xff4f7a, 0xffd23c, 0xffffff][k % 3]
        m.leaf(p, [Math.sin(b), 0.5, Math.cos(b)], 0.036, pink, 1, [0.6, 0, 0, 0.3])
      }
    }
  },
  wisp(m) {
    m.box([0.103, 0.19, 0.172], STRAW, 0xffffff, { edge: 0.026, look: [0.95, 0], span: 0.42 })
  },
  hay(m) {
    m.box([0.31, 0.2, 0.18], STRAW, 0xffffff, { edge: 0.024, look: [0.95, 0], span: 0.6 })
    // Two strings hold it together. They break first.
    for (const s of [-1, 1])
      m.box([0.005, 0.2035, 0.1835], PLAIN, 0x2f6fb4, {
        at: [s * 0.13, 0, 0],
        edge: 0.024,
        look: [0.7, 0],
      })
    const roll = dice(8)
    for (let k = 0; k < (m.fine ? 60 : 14); k++) {
      const x = (roll() - 0.5) * 0.6
      const top = roll() < 0.5
      const s = roll() < 0.5 ? -1 : 1
      const p = top ? [x, 0.198, (roll() - 0.5) * 0.34] : [x, (roll() - 0.5) * 0.38, 0.178 * s]
      const dir = top
        ? [roll() - 0.5, 0.7, roll() - 0.5]
        : [roll() - 0.5, roll() - 0.5, Math.sign(p[2]) * 0.7]
      m.leaf(p, dir, 0.035 + roll() * 0.04, 0xf0cc6a)
    }
  },
  bag(m) {
    // A pillow: a ball pressed into a box.
    const first = m.at.length / 3
    const sides = m.fine ? 16 : 9
    const rows = m.fine ? 8 : 5
    const p = (v, e) => Math.sign(v) * Math.abs(v) ** e
    for (let j = 0; j <= rows; j++)
      for (let i = 0; i <= sides; i++) {
        const a = (i / sides) * TAU
        const b = (j / rows) * Math.PI
        const sb = Math.sin(b)
        const x = p(Math.sin(a), 0.45) * p(sb, 0.5)
        const y = p(Math.cos(b), 0.7)
        const z = p(Math.cos(a), 0.45) * p(sb, 0.5)
        const sag = 1 - 0.18 * Math.abs(x) ** 6
        const n = [Math.sin(a) * sb * 0.8, Math.cos(b), Math.cos(a) * sb]
        const l = Math.hypot(...n)
        m.vertex(
          [x * 0.155, y * 0.062 * sag, z * 0.1 * sag],
          n.map(v => v / l),
          SACK,
          Math.abs((((i / sides) * 2) % 2) - 1),
          j / rows,
          0xffffff,
          0.8 + 0.12 * (y + 1),
          [0.95, 0],
        )
        if (i && j) {
          const k = first + j * (sides + 1) + i
          m.quad(k - sides - 2, k - 1, k, k - sides - 1)
        }
      }
    // The tied corner.
    const knot = [
      [0, 0.02],
      [0.012, 0.011],
      [0.034, 0.026],
    ]
    m.put(about.z(-Math.PI / 2), [0.15, 0.004, 0], () =>
      m.lathe(knot, SACK, 0xe2cfa4, { sides: 8, look: [0.95, 0] }),
    )
  },
  board(m) {
    const sides = [METAL, METAL, METAL, METAL, ARROWS, METAL]
    m.box([0.45, 0.17, 0.011], sides, 0xffffff, { edge: 0.004, look: [0.4, 0.1], whole: true })
  },
  post(m) {
    m.box([0.013, 0.35, 0.013], METAL, STEEL, { look: SHINY })
    m.box([0.034, 0.006, 0.034], METAL, 0x6e7478, { at: [0, -0.344, 0], look: SHINY })
  },
  flag(m) {
    const pole = [
      [-0.62, 0.011],
      [0.62, 0.006],
    ]
    const foot = [
      [-0.62, 0.05],
      [-0.6, 0.044],
      [-0.585, 0.016],
    ]
    m.lathe(pole, PLAIN, 0xf4f1e6, { sides: 7, look: [0.35, 0] })
    m.lathe(foot, PLAIN, BLACK, { sides: 10, look: [0.7, 0] })
    m.put(HERE, [0, 0.625, 0], () =>
      m.ball(0.012, PLAIN, 0xf4f1e6, { sides: 7, rows: 5, look: [0.35, 0] }),
    )
    // The cloth is flat here, the wind moves it in the shader.
    const steps = m.fine ? 12 : 6
    const first = m.at.length / 3
    for (let i = 0; i <= steps; i++)
      for (let j = 0; j < 2; j++) {
        const u = i / steps
        const h = 0.24 * (1 - u * 0.55)
        const colour = u > 0.34 && u < 0.67 ? 0xfff6e6 : 0xff3d2e
        const at = [0.008 + u * 0.36, 0.6 - h * j - u * 0.11 * (1 - j), 0]
        m.vertex(at, [0, 0.25, 0.97], CLOTH, u, j, colour, 1, [0.85, 0, 0, u])
        if (i && j) {
          const k = first + i * 2 + 1
          m.quad(k - 2, k, k - 1, k - 3)
        }
      }
  },
  stand(m) {
    // Foot at -0.22, the arm reaches to x = 0.2.
    const I = 0x2b2e33
    const look = [0.45, 0.5]
    m.lathe(
      [
        [-0.22, 0.12],
        [-0.2, 0.118],
        [-0.185, 0.05],
        [-0.17, 0.018],
        [0.82, 0.014],
        [0.83, 0.022],
        [0.85, 0.006],
      ],
      METAL,
      I,
      { sides: 12, look },
    )
    const arm = [
      [0, 0.011],
      [0.2, 0.009],
    ]
    const stay = [
      [0, 0.007],
      [0.14, 0.007],
    ]
    m.put(about.z(-Math.PI / 2), [0, 0.77, 0], () => m.lathe(arm, METAL, I, { sides: 8, look }))
    m.put(about.z(-0.8), [0.01, 0.66, 0], () => m.lathe(stay, METAL, I, { sides: 6, look }))
  },
  lamp(m) {
    const I = 0x2b2e33
    const look = [0.45, 0.4]
    m.lathe(
      [
        [-0.1, 0.05],
        [-0.086, 0.058],
        [-0.08, 0.05],
      ],
      METAL,
      I,
      { sides: 10, look },
    )
    m.lathe(
      [
        [0.05, 0.057],
        [0.055, 0.075],
        [0.082, 0.03],
        [0.1, 0.012],
        [0.14, 0.003],
      ],
      METAL,
      I,
      { sides: 10, look },
    )
    m.lathe(
      [
        [-0.079, 0.0505],
        [0.049, 0.0575],
      ],
      PLAIN,
      0xffa53c,
      { sides: 10, look: [0.4, 0, 3.4], top: false, bottom: false },
    )
    for (let k = 0; k < 6; k++) {
      const a = (k * TAU) / 6
      const at = [Math.sin(a) * 0.056, -0.015, Math.cos(a) * 0.056]
      m.box([0.004, 0.066, 0.004], METAL, I, { at, q: about.y(a), look, edge: 0 })
    }
  },
  tree(m) {
    // Foot at -0.17: a pot, a thin trunk and a round crown.
    const C = 0xc4602f
    const S = 0x3f2a18
    m.lathe(
      [
        [-0.17, 0.098, C],
        [-0.155, 0.105, C],
        [0.075, 0.133, C],
        [0.08, 0.148, C],
        [0.12, 0.148, C],
        [0.12, 0.13, S],
        [0.1, 0.12, S],
      ],
      PLAIN,
      S,
      { look: [0.85, 0] },
    )
    const trunk = [
      [0.08, 0.02],
      [0.4, 0.013],
      [0.74, 0.01],
    ]
    m.lathe(trunk, WOOD, 0x8a5f38, { sides: 7, look: [0.9, 0] })
    m.put(HERE, [0, 0.9, 0], () => foliage(m, 0.27, 0.33, 150, 21))
  },
  spike(m) {
    // White with frost at the foot, clear blue at the tip.
    m.lathe(
      [
        [-0.18, 0.052, 0xf4f9fc],
        [-0.12, 0.041, 0xe6f2fa],
        [-0.02, 0.03, 0xb4d9f2],
        [0.1, 0.015, 0x8fc6ec],
        [0.18, 0.002, 0xc9e8fb],
      ],
      PLAIN,
      0xbfe4fb,
      { sides: 6, look: [0.1, 0.05, 0.05] },
    )
  },
  shard(m) {
    m.lathe(
      [
        [-0.09, 0.046, 0xf4f9fc],
        [-0.05, 0.034, 0xdcedf8],
        [0.03, 0.017, 0xa3d0ef],
        [0.09, 0.002, 0xc9e8fb],
      ],
      PLAIN,
      0xbfe4fb,
      { sides: 5, look: [0.1, 0.05, 0.05] },
    )
  },
  snowL: m => m.ball(0.225, SNOW, 0xffffff, { lump: 0.02, look: [0.8, 0] }),
  snowM(m) {
    m.ball(0.165, SNOW, 0xffffff, { lump: 0.02, look: [0.8, 0] })
    for (const y of [-0.05, 0.01, 0.07])
      m.put(HERE, [0, y, Math.sqrt(0.163 ** 2 - y * y)], () =>
        m.ball(0.014, PLAIN, 0x202124, { sides: 7, rows: 5 }),
      )
    // A scarf.
    const wool = [
      [0.1, 0.13],
      [0.115, 0.142],
      [0.145, 0.125],
      [0.15, 0.1],
    ]
    m.lathe(wool, CLOTH, 0xd32626, { look: [0.95, 0], top: false, bottom: false })
    const end = { at: [0.075, 0.04, 0.15], q: about.x(-0.35), look: [0.95, 0] }
    m.box([0.026, 0.075, 0.01], CLOTH, 0xd32626, end)
  },
  snowS(m) {
    m.ball(0.12, SNOW, 0xffffff, { lump: 0.02, look: [0.8, 0] })
    for (const s of [-1, 1])
      m.put(HERE, [s * 0.042, 0.03, 0.108], () =>
        m.ball(0.012, PLAIN, 0x202124, { sides: 7, rows: 5 }),
      )
    const nose = [
      [0, 0.017],
      [0.09, 0.002],
    ]
    m.put(about.x(Math.PI / 2), [0, 0, 0.11], () =>
      m.lathe(nose, PLAIN, 0xff7a1c, { sides: 7, look: [0.6, 0] }),
    )
  },
  hat(m) {
    m.lathe(
      [
        [-0.06, 0.135],
        [-0.052, 0.135],
        [-0.048, 0.084],
        [-0.03, 0.084, 0xd32626],
        [-0.008, 0.083],
        [0.06, 0.078],
      ],
      CLOTH,
      0x26282c,
      { look: [0.9, 0] },
    )
  },
  broom(m) {
    const stick = [
      [-0.42, 0.011],
      [0.2, 0.01],
    ]
    const twigs = [
      [0.18, 0.02],
      [0.23, 0.026],
      [0.42, 0.07],
    ]
    m.lathe(stick, WOOD, 0xc99a63, { sides: 7, look: [0.8, 0] })
    m.lathe(twigs, STRAW, 0xe9c574, { sides: 9, look: [0.95, 0] })
  },
  // ---- things that only stand ----
  bush(m) {
    m.put(HERE, [0, 0.22, 0], () => foliage(m, 0.28, 0.27, 170, 3))
    m.put(HERE, [0.13, 0.14, 0.09], () => foliage(m, 0.17, 0.15, 60, 13))
    m.put(HERE, [-0.15, 0.13, -0.05], () => foliage(m, 0.16, 0.14, 60, 17))
  },
  leaves: m => pile(m, 0.38, 0.17, 230),
  leavesFlat: m => pile(m, 0.72, 0.012, 110),
  snow(m) {
    drift(m, { wide: 0.86, high: 0.3, seed: 3, rough: 1.5 })
    clods(m, 9, 0.5, 0.25, 0.022)
  },
  snowFlat(m) {
    drift(m, { wide: 0.62, high: 0.055, seed: 7, rough: 2.4 })
    clods(m, 13, 0.2, 0.5, 0.04)
  },
}

const baked = new Map()
/** The points of a model as short numbers. Made once for every level of detail. */
export function model(name, fine = true) {
  const key = name + fine
  let out = baked.get(key)
  if (out) return out
  if (!MODELS[name]) return null
  const m = new Mold(fine)
  MODELS[name](m)
  const n = m.at.length / 3
  out = {
    name,
    count: n,
    at: new Float32Array(m.at),
    nor: Int8Array.from(m.nor, v => Math.round(clamp(v, -1, 1) * 127)),
    uv: Uint16Array.from(m.uv, v => Math.round(clamp(v) * 65535)),
    tone: Float32Array.from(m.tone),
    gloss: Uint8Array.from(m.gloss, (v, i) => Math.round(clamp(i % 4 === 2 ? v / 4 : v) * 255)),
    index: Uint32Array.from(m.index),
    size: 0,
  }
  for (let i = 0; i < n; i++)
    out.size = Math.max(out.size, Math.hypot(m.at[i * 3], m.at[i * 3 + 1], m.at[i * 3 + 2]))
  baked.set(key, out)
  return out
}
export const hasModel = name => !!MODELS[name]

const TINTS = {
  giftL: [0xe2362c, 0x1f74ee, 0x2f9e57, 0x8b4fd0],
  giftS: [0x2f9e57, 0xe2362c, 0xf08a24, 0x1f74ee],
}
/** What a thing is drawn with: [model, place, turn, when it is seen, number of the piece]. */
export function setOf(name) {
  const kind = KINDS[name]
  const low = kind.whole ? (SHAPES[kind.whole].low ?? SHAPES[kind.whole].half[1]) : 0
  if (kind.heap)
    return [
      [name, [0, 0, 0], HERE, 'whole', 0],
      [name + 'Flat', [0, 0, 0], HERE, 'flat', 0],
    ]
  const pieces = kind.pieces.map((p, i) => [p.shape, p.at, p.turn, 'piece', i])
  // Some whole things have a model of their own, the others are their pieces.
  if (kind.whole && MODELS[kind.whole])
    return [[kind.whole, [0, low, 0], HERE, 'whole', 0], ...pieces]
  if (pieces.length) return pieces.map(p => [p[0], p[1], p[2], 'both', p[4]])
  return [[name, [0, 0, 0], HERE, 'whole', 0]]
}
/** Colour of piece i of thing k. Every thing differs a little from the next one. */
export function tintOf(shape, k, i) {
  const t = 0.88 + 0.12 * Math.abs(Math.sin(k * 12.9898 + i * 4.1414))
  const own = TINTS[shape]
  if (!own) return [t, t, t]
  return tone(own[(k * 7 + i * 3) % own.length])
}
