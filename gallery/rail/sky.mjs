// The air round the model railway. Low clouds drift under the board in 3D.
// Lamps, headlights, birds, mist and confetti share one transparent sheet.
import * as R from '../../packages/engine/render/index.mjs'
import { calm, random, sheet } from '../juice.mjs'
import { rng, surface, tau } from '../paint.mjs'

// sky, sun, sun strength, sea of air, cloud, darkness
export const hours = {
  day: ['#fff8dc', '#fff5da', 2.2, '#8fd0cf', '#ffffff', 0],
  dusk: ['#e9c2c9', '#ffb98c', 1.75, '#7c5a86', '#f0d3d6', 0.6],
  night: ['#8ea3e6', '#a9bdff', 1.15, '#1d2a55', '#5a6cab', 1],
  dawn: ['#ffe3ea', '#ffc7a8', 1.9, '#e0a7a8', '#ffe6ea', 0.3],
  mist: ['#dbe6ee', '#e8f0ff', 1.5, '#9fb6c4', '#f2f7fb', 0.3],
}

export function cloudSea(scene) {
  const rand = rng(77)
  const lumps = []
  for (let i = 0; i < 30; i++) {
    const x = rand() * 116 - 58,
      z = rand() * 74 - 40,
      y = -7.2 - rand() * 3.4,
      size = 1.5 + rand() * 1.9,
      n = 6 + Math.floor(rand() * 4)
    for (let k = 0; k < n; k++)
      lumps.push({
        x,
        z: z + (rand() - 0.5) * size * 1.5,
        y: y + rand() * size * 0.34,
        dx: (k - n / 2) * size * 0.86,
        r: size * (0.62 + 0.62 * Math.sin(((k + 0.7) / n) * Math.PI)),
        v: 0.32 + ((i * 37) % 10) * 0.035,
      })
  }
  const paint = new R.Standard({ color: '#ffffff', roughness: 1, flatShading: true })
  const sea = new R.Instances(R.icosahedron(1, 1), paint, lumps.length)
  sea.frustumCulled = false
  sea.receiveShadow = true
  scene.add(sea)
  const node = new R.Node()
  let shown = -1
  return {
    paint,
    step(t) {
      const now = calm() ? 0 : t
      if (Math.abs(now - shown) < 1 / 40) return
      shown = now
      lumps.forEach((b, i) => {
        const x = ((((b.x + now * b.v + 58) % 116) + 116) % 116) - 58
        node.position.set(x + b.dx, b.y, b.z)
        node.scale.set(b.r, b.r * 0.62, b.r)
        node.rotation.y = i
        node.updateMatrix()
        sea.setMatrixAt(i, node.matrix)
      })
      sea.instanceMatrix.needsUpdate = true
    },
  }
}

const glows = new Map()
function glow(color) {
  if (glows.has(color)) return glows.get(color)
  const g = surface(96, 96)
  const grad = g.createRadialGradient(48, 48, 0, 48, 48, 48)
  grad.addColorStop(0, color + 'f0')
  grad.addColorStop(0.25, color + '88')
  grad.addColorStop(1, color + '00')
  g.fillStyle = grad
  g.fillRect(0, 0, 96, 96)
  glows.set(color, g.canvas)
  return g.canvas
}

// Warm points on the board, in board coordinates: windows, lamps, stations.
const lamps = [
  [-13, 0.6, 2.7, 1],
  [-10, 0.6, 3.1, 0.9],
  [-11.6, 0.6, 4.9, 0.9],
  [-8.9, 0.6, 6, 0.9],
  [-14, 0.7, 6.7, 1.1],
  [-12.6, 0.5, 7.9, 0.7],
  [8.1, 0.6, -5.4, 0.9],
  [9.9, 0.5, -6.2, 0.7],
  [7.1, 0.5, -7.2, 0.8],
  [4.56, 0.9, -7, 1.5],
  [13.34, 0.9, -4.3, 1.5],
  [12.32, 0.9, 7.2, 1.5],
  [-12.9, 1.5, 0.62, 1.1],
  [-8.91, 1.5, 0.62, 1.1],
  [-6, 1, 0, 0.7],
  [3, 1, 2.57, 0.7],
]

export function railAir(app, project) {
  const air = sheet(app)
  const rand = random(31)
  const birds = Array.from({ length: 7 }, (_, i) => ({ p: rand() * tau, y: 0.1 + 0.05 * i }))
  const stars = Array.from({ length: 90 }, () => [rand(), rand(), rand()])
  let dark = 0,
    fog = 0,
    flash = 0
  return {
    ...air,
    set(level, mist) {
      dark = level
      fog = mist
    },
    hurt() {
      flash = 1
    },
    // heads lists the engines: board position, heading and colour.
    frame(t, dt, heads) {
      flash = Math.max(0, flash - dt * 1.6)
      const { px: w, py: h } = app
      const unit = Math.min(w, h * 1.7) / 37
      const still = calm()
      air.frame(dt, g => {
        g.save()
        if (dark > 0.6)
          for (const [x, y, k] of stars) {
            // Stars stand outside the board, in the open corners.
            const u = x * w,
              v = y * h
            if (Math.abs(u - w / 2) / w + Math.abs(v - h / 2) / h < 0.56) continue
            g.globalAlpha = 0.25 + 0.6 * Math.abs(Math.sin(t * (0.4 + k) + k * 40))
            g.fillStyle = '#dfe8ff'
            g.fillRect(u, v, 1 + k * 1.6, 1 + k * 1.6)
          }
        if (dark > 0.1) {
          g.globalCompositeOperation = 'lighter'
          for (const [i, [x, y, z, size]] of lamps.entries()) {
            const p = project(x, y, z)
            const r = unit * size * 1.7
            g.globalAlpha = dark * (0.62 + 0.09 * Math.sin(t * 3 + i * 5))
            g.drawImage(glow('#ffb45c'), p.x - r, p.y - r, 2 * r, 2 * r)
          }
          for (const { x, z, turn, color } of heads) {
            const from = project(x + Math.cos(turn) * 0.6, 0.8, z - Math.sin(turn) * 0.6),
              to = project(x + Math.cos(turn) * 5, 0.1, z - Math.sin(turn) * 5)
            const dx = to.x - from.x,
              dy = to.y - from.y,
              len = Math.hypot(dx, dy) || 1
            const beam = g.createLinearGradient(from.x, from.y, to.x, to.y)
            beam.addColorStop(0, '#fff2b8')
            beam.addColorStop(1, '#fff2b800')
            g.globalAlpha = dark * 0.62
            g.fillStyle = beam
            const nx = (-dy / len) * unit * 1.15,
              ny = (dx / len) * unit * 1.15
            g.beginPath()
            g.moveTo(from.x, from.y)
            g.lineTo(to.x + nx, to.y + ny)
            g.lineTo(to.x - nx, to.y - ny)
            g.fill()
            const r = unit * 1.3
            g.globalAlpha = dark * 0.7
            g.drawImage(glow(color), from.x - r, from.y - r, 2 * r, 2 * r)
          }
          g.globalCompositeOperation = 'source-over'
        } else if (!still) {
          // Shadows of clouds cross the fields. Birds follow the river.
          for (let i = 0; i < 3; i++) {
            const x = ((t * 0.42 + i * 17) % 50) - 25,
              z = -5 + i * 5 + Math.sin(i * 9) * 2
            if (Math.abs(x) > 17) continue
            const p = project(x, 0.2, z)
            g.globalAlpha = 0.11 * Math.min(1, (17 - Math.abs(x)) / 5)
            g.fillStyle = '#0c3a3c'
            g.beginPath()
            g.ellipse(p.x, p.y, unit * 3.4, unit * 1.7, -0.3, 0, tau)
            g.ellipse(p.x + unit * 2.4, p.y - unit * 0.7, unit * 2.2, unit * 1.3, -0.3, 0, tau)
            g.fill()
          }
          g.globalAlpha = 0.85
          g.strokeStyle = '#f7fff8'
          g.lineWidth = Math.max(1.4, unit * 0.075)
          g.lineJoin = 'round'
          for (const b of birds) {
            const k = (t * 0.021 + b.p / 90) % 1
            const x = (k * 1.3 - 0.15) * w,
              y = h * (0.2 + b.y + 0.05 * Math.sin(t * 0.7 + b.p))
            const lift = Math.sin(t * 7 + b.p) * unit * 0.2,
              wing = unit * 0.32
            g.beginPath()
            g.moveTo(x - wing, y - lift)
            g.lineTo(x, y)
            g.lineTo(x + wing, y - lift)
            g.stroke()
          }
        }
        if (fog > 0) {
          for (let i = 0; i < 7; i++) {
            const x = (((i * 0.21 + t * 0.012 * (1 + (i % 3))) % 1.4) - 0.2) * w,
              y = h * (0.24 + 0.1 * i)
            const r = Math.min(w, h) * (0.3 + 0.06 * (i % 3))
            g.globalAlpha = fog * 0.36
            g.drawImage(glow('#e8f1f7'), x - r * 1.7, y - r * 0.5, r * 3.4, r)
          }
        }
        if (flash > 0) {
          g.globalAlpha = flash * 0.34
          g.fillStyle = '#e03a2b'
          g.fillRect(0, 0, w, h)
        }
        g.restore()
      })
    },
  }
}
