// Movement and particles shared by the gallery games. Positions advance only
// with the frame time a game passes in, so a captured frame can be repeated.
export const calm = () => !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches
export const ease = {
  out: t => 1 - (1 - t) ** 3,
  inOut: t => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2),
  back: t => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2,
  bounce: t => {
    const n = 7.5625,
      d = 2.75
    if (t < 1 / d) return n * t * t
    if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75
    if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375
    return n * (t -= 2.625 / d) * t + 0.984375
  },
}
// Follow a value without depending on the frame rate.
export const chase = (from, to, speed, dt) => to + (from - to) * Math.exp(-speed * dt)

export function random(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// Trauma fades by itself. The offset grows with its square, so a small knock
// stays small and several at once stay bounded.
export class Shake {
  constructor(size = 9) {
    this.size = size
    this.trauma = 0
    this.x = this.y = this.turn = 0
  }
  add(amount) {
    if (!calm()) this.trauma = Math.min(1, this.trauma + amount)
  }
  step(dt, t) {
    this.trauma = Math.max(0, this.trauma - dt * 1.7)
    const k = this.trauma ** 2 * this.size
    this.x = k * Math.sin(t * 71 + 1.3)
    this.y = k * Math.sin(t * 83 + 4.1)
    this.turn = k * 0.0016 * Math.sin(t * 59)
  }
}

const F = 13
// One flat pool. A burst past the limit replaces the oldest sparks.
export class Sparks {
  constructor(limit = 420, seed = 11) {
    this.limit = limit
    this.data = new Float32Array(limit * F)
    this.color = new Array(limit).fill('#fff')
    this.kind = new Array(limit).fill('dot')
    this.next = 0
    this.random = random(seed)
    this.alive = 0
  }
  burst(x, y, o = {}) {
    const {
      n = 14,
      speed = 120,
      spread = Math.PI * 2,
      angle = -Math.PI / 2,
      life = 0.8,
      size = 3,
      colors = ['#fff'],
      gravity = 0,
      drag = 1.6,
      kind = 'dot',
      around = 0,
    } = o
    const total = calm() ? Math.ceil(n / 3) : n
    for (let i = 0; i < total; i++) {
      const k = this.next
      this.next = (k + 1) % this.limit
      const r = this.random,
        at = k * F,
        a = angle + (r() - 0.5) * spread,
        v = speed * (0.35 + 0.65 * r()),
        d = this.data
      const ring = r() * Math.PI * 2,
        off = around * Math.sqrt(r())
      d[at] = x + Math.cos(ring) * off
      d[at + 1] = y + Math.sin(ring) * off
      d[at + 2] = Math.cos(a) * v
      d[at + 3] = Math.sin(a) * v
      d[at + 4] = d[at + 5] = life * (0.55 + 0.45 * r())
      d[at + 6] = size * (0.5 + 0.7 * r())
      d[at + 7] = gravity
      d[at + 8] = drag
      d[at + 9] = r() * 6.28
      d[at + 10] = (r() - 0.5) * 11
      d[at + 11] = r()
      this.color[k] = colors[Math.floor(r() * colors.length)]
      this.kind[k] = kind
    }
  }
  step(dt) {
    let alive = 0
    const d = this.data
    for (let at = 0; at < d.length; at += F) {
      if (d[at + 4] <= 0) continue
      d[at + 4] -= dt
      const slow = Math.exp(-d[at + 8] * dt)
      d[at + 2] *= slow
      d[at + 3] = d[at + 3] * slow + d[at + 7] * dt
      d[at] += d[at + 2] * dt
      d[at + 1] += d[at + 3] * dt
      d[at + 9] += d[at + 10] * dt
      alive++
    }
    this.alive = alive
  }
  draw(g) {
    if (!this.alive) return
    const d = this.data
    g.save()
    for (let k = 0; k < this.limit; k++) {
      const at = k * F,
        left = d[at + 4]
      if (left <= 0) continue
      const f = left / d[at + 5],
        size = d[at + 6],
        x = d[at],
        y = d[at + 1],
        kind = this.kind[k]
      g.fillStyle = g.strokeStyle = this.color[k]
      if (kind === 'glow') {
        g.globalCompositeOperation = 'lighter'
        g.globalAlpha = f * 0.28
        g.beginPath()
        g.arc(x, y, size * 2.6, 0, 7)
        g.fill()
        g.globalAlpha = f
        g.beginPath()
        g.arc(x, y, size * 0.7 * (0.5 + f / 2), 0, 7)
        g.fill()
        continue
      }
      g.globalCompositeOperation = 'source-over'
      g.globalAlpha = Math.min(1, f * 2.2)
      if (kind === 'paper') {
        const c = Math.cos(d[at + 9]),
          s = Math.sin(d[at + 9]),
          w = size * 1.5,
          h = size * (0.25 + 0.75 * Math.abs(Math.sin(d[at + 9] * 1.7)))
        g.beginPath()
        g.moveTo(x + c * w - s * h, y + s * w + c * h)
        g.lineTo(x - c * w - s * h, y - s * w + c * h)
        g.lineTo(x - c * w + s * h, y - s * w - c * h)
        g.lineTo(x + c * w + s * h, y + s * w - c * h)
        g.fill()
      } else if (kind === 'streak') {
        g.lineWidth = size * f
        g.beginPath()
        g.moveTo(x, y)
        g.lineTo(x - d[at + 2] * 0.06, y - d[at + 3] * 0.06)
        g.stroke()
      } else if (kind === 'puff') {
        g.globalAlpha = f * 0.5
        g.beginPath()
        g.arc(x, y, size * (1.7 - f), 0, 7)
        g.fill()
      } else if (kind === 'square') g.fillRect(x - size / 2, y - size / 2, size, size)
      else {
        g.beginPath()
        g.arc(x, y, size * (0.35 + 0.65 * f), 0, 7)
        g.fill()
      }
    }
    g.restore()
  }
  clear() {
    this.data.fill(0)
    this.alive = 0
  }
}

// Words that rise from the place where something happened.
export class Floats {
  constructor(font = '800 1px Manrope,sans-serif') {
    this.font = font
    this.list = []
  }
  add(x, y, text, color = '#fff', size = 18, life = 1.1) {
    if (this.list.length > 14) this.list.shift()
    this.list.push({ x, y, text, color, size, life, left: life })
  }
  step(dt) {
    for (const f of this.list) f.left -= dt
    this.list = this.list.filter(f => f.left > 0)
  }
  draw(g) {
    if (!this.list.length) return
    g.save()
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    for (const f of this.list) {
      const k = 1 - f.left / f.life
      const size = f.size * (k < 0.14 ? ease.back(k / 0.14) : 1)
      g.globalAlpha = Math.min(1, f.left / (f.life * 0.4))
      g.font = this.font.replace('1px', Math.max(1, size).toFixed(1) + 'px')
      const y = f.y - 34 * ease.out(k)
      g.lineWidth = size * 0.2
      g.strokeStyle = '#0a0d18b8'
      g.strokeText(f.text, f.x, y)
      g.fillStyle = f.color
      g.fillText(f.text, f.x, y)
    }
    g.restore()
  }
  clear() {
    this.list = []
  }
}

// A transparent sheet above a WebGL picture. It takes no input and it is
// cleared only while something is moving on it.
export function sheet(app) {
  const canvas = document.createElement('canvas')
  canvas.className = 'juiceSheet'
  canvas.setAttribute('aria-hidden', 'true')
  Object.assign(canvas.style, {
    position: 'absolute',
    inset: '0',
    width: '100%',
    height: '100%',
    pointerEvents: 'none',
  })
  app.c.after(canvas)
  const g = canvas.getContext('2d')
  const sparks = new Sparks(),
    floats = new Floats()
  let dirty = false
  return {
    canvas,
    g,
    sparks,
    floats,
    frame(dt, paint) {
      const w = Math.floor(app.px * app.ratio),
        h = Math.floor(app.py * app.ratio)
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w
        canvas.height = h
      }
      sparks.step(dt)
      floats.step(dt)
      const busy = !!paint || sparks.alive > 0 || floats.list.length > 0
      if (!busy && !dirty) return
      g.setTransform(1, 0, 0, 1, 0, 0)
      g.clearRect(0, 0, w, h)
      g.setTransform(app.ratio, 0, 0, app.ratio, 0, 0)
      paint?.(g)
      sparks.draw(g)
      floats.draw(g)
      dirty = busy
    },
  }
}
