// The painted world around the thread: sky, drifting mist, cranes, lamps and
// the ink that a runner leaves. Nothing here changes the simulation.
import { rng, surface, gradient, circle, rect, line } from '../paint.mjs'

const paper = '#f2e7cb'
// sky from top to bottom, the disc, the colour of the mist and its strength
export const skies = [
  { sky: ['#f3e7c9', '#efe2c3', '#f9f0d7'], disc: '#c7462b', mist: '#fff8e4' },
  { sky: ['#e9c097', '#f6e2b9', '#d5d9bb'], disc: '#c7462b', mist: '#fff3d4' },
  { sky: ['#a9cdc4', '#ddf1d8', '#e2d3a4'], disc: '#d2553a', mist: '#f4fbe8' },
  { sky: ['#e78a53', '#ffcf94', '#f3d9b0'], disc: '#b8331f', mist: '#ffe3bd' },
  { sky: ['#6f6a9c', '#c78fa6', '#f0bf8d'], disc: '#ffdca4', mist: '#f3c7bd', wash: '#4a3a6e30' },
  {
    sky: ['#2b3a66', '#5b7298', '#b7c3bf'],
    disc: '#f8f1d2',
    mist: '#c9d8dc',
    wash: '#1d2b5533',
    night: true,
    deep: [1, 1, 1],
  },
  { sky: ['#8197b6', '#d7e8f4', '#fff0d6'], disc: '#e3694c', mist: '#ffffff', snow: true },
]
export const skyFor = (course, weaving, valley) =>
  valley
    ? skies[1 + ((valley - 1) % 6)]
    : weaving
      ? skies[[1, 2, 3, 6, 4][Math.floor((weaving - 1) / 10)]]
      : skies[course === 1 ? 2 : course === 2 ? 1 : 0]

// Join the right edge to the left one so a layer can repeat without a seam.
export function seamless(canvas, fade) {
  const w = canvas.width - fade,
    h = canvas.height,
    g = surface(w, h),
    edge = surface(fade, h)
  g.drawImage(canvas, 0, 0)
  g.globalCompositeOperation = 'destination-out'
  rect(g, 0, 0, fade, h, gradient(g, 0, 0, fade, 0, '#000', '#0000'))
  g.globalCompositeOperation = 'source-over'
  edge.drawImage(canvas, w, 0, fade, h, 0, 0, fade, h)
  edge.globalCompositeOperation = 'destination-in'
  rect(edge, 0, 0, fade, h, gradient(edge, 0, 0, fade, 0, '#000', '#0000'))
  g.globalCompositeOperation = 'lighter'
  g.drawImage(edge.canvas, 0, 0)
  return g.canvas
}

// A tree drawn once. The scene turns and scales the picture.
export function treeSprite(paint, seed, ink) {
  const g = surface(260, 290)
  g.scale(2, 2)
  paint(g, 65, 135, 1, 0, ink, rng(seed))
  return (to, x, y, size, turn) => {
    to.save()
    to.translate(x, y)
    to.rotate(turn)
    to.drawImage(g.canvas, -65 * size, -135 * size, 130 * size, 145 * size)
    to.restore()
  }
}

const bands = new Map()
function band(color) {
  if (bands.has(color)) return bands.get(color)
  const g = surface(1100, 220),
    r = rng(63)
  for (let i = 0; i < 46; i++) {
    const x = 90 + r() * 920,
      y = 66 + r() * 88,
      w = 70 + r() * 190
    g.save()
    g.translate(x, y)
    g.scale(1, 0.16 + r() * 0.1)
    const soft = g.createRadialGradient(0, 0, 0, 0, 0, w)
    soft.addColorStop(0, color + '30')
    soft.addColorStop(1, color + '00')
    g.fillStyle = soft
    g.beginPath()
    g.arc(0, 0, w, 0, 7)
    g.fill()
    g.restore()
  }
  bands.set(color, g.canvas)
  return g.canvas
}
export function mist(g, w, h, x, t, color, row) {
  const art = band(color),
    wide = Math.max(1100, w * 0.9),
    high = h * [0.2, 0.26, 0.34][row],
    y = h * [0.4, 0.53, 0.66][row],
    move = (x * [0.09, 0.2, 0.42][row] + t * [5, 9, 14][row]) % wide
  g.globalAlpha = [0.6, 0.62, 0.66][row]
  for (let k = 0; k * wide - move < w; k++) g.drawImage(art, k * wide - move, y, wide, high)
  g.globalAlpha = 1
}

export function backdrop(g, w, h, look, sun, r, t) {
  rect(g, 0, 0, w, h, gradient(g, 0, 0, 0, h, ...look.sky))
  if (look.night) {
    for (let i = 0; i < 46; i++) {
      const u = (i * 0.61803) % 1,
        v = (i * 0.3813 + 0.13) % 1
      g.globalAlpha = 0.35 + 0.45 * Math.sin(t * (0.6 + u) + i) ** 2
      circle(g, u * w, h * 0.16 + v * h * 0.33, i % 6 ? 1.1 : 1.8, '#fffbe6')
    }
    g.globalAlpha = 1
  }
  const y = h * 0.286,
    glow = g.createRadialGradient(sun, y, r * 0.8, sun, y, r * 2.9)
  glow.addColorStop(0, look.disc + '3d')
  glow.addColorStop(1, look.disc + '00')
  g.fillStyle = glow
  g.fillRect(sun - r * 3, y - r * 3, r * 6, r * 6)
  circle(g, sun, y, r, look.disc)
  if (look.night) {
    g.globalAlpha = 0.1
    circle(g, sun - r * 0.3, y - r * 0.2, r * 0.24, '#506078')
    circle(g, sun + r * 0.32, y + r * 0.3, r * 0.16, '#506078')
    g.globalAlpha = 1
  }
}

// Three cranes cross the valley, far behind the branches.
export function cranes(g, w, h, t, ink) {
  for (let i = 0; i < 3; i++) {
    const at = ((t * 0.021 + i * 0.043) % 1.5) - 0.2,
      x = at * w,
      y = h * (0.22 + 0.05 * i) + Math.sin(t * 0.7 + i) * 9,
      s = Math.max(0.7, Math.min(1.25, w / 1100)) * (1 - i * 0.13),
      flap = Math.sin(t * 3.1 + i * 1.4)
    g.save()
    g.translate(x, y)
    g.scale(s, s)
    g.lineJoin = g.lineCap = 'round'
    g.fillStyle = '#fffdf3'
    g.strokeStyle = ink
    g.lineWidth = 1.3
    g.beginPath()
    g.moveTo(-14, 0)
    g.quadraticCurveTo(0, -5, 13, -1)
    g.quadraticCurveTo(0, 6, -14, 0)
    g.fill()
    g.stroke()
    line(
      g,
      [
        [12, -1],
        [22, -5],
        [31, -4],
      ],
      ink,
      2,
    )
    circle(g, 31, -4, 1.9, '#c43220')
    line(
      g,
      [
        [-13, 0],
        [-31, 3],
      ],
      ink,
      1.4,
    )
    for (const side of [1, -1]) {
      const lift = -flap * 15 * (side > 0 ? 1 : 0.8) - 5
      g.beginPath()
      g.moveTo(6, -2)
      g.quadraticCurveTo(1 - side * 2, lift * 0.75, -9 - side * 5, lift * 1.4)
      g.quadraticCurveTo(-9, lift * 0.45, -7, -1)
      g.fill()
      g.stroke()
      line(
        g,
        [
          [-9 - side * 5, lift * 1.4],
          [-10, lift * 0.62],
        ],
        ink,
        3.2,
      )
    }
    g.restore()
  }
}

export function lantern(g, x, y, t, i, night) {
  const swing = Math.sin(t * 1.9 + i * 1.7) * 0.13
  g.save()
  g.translate(x, y - 17)
  g.rotate(swing)
  g.globalCompositeOperation = 'lighter'
  const glow = g.createRadialGradient(0, 16, 2, 0, 16, night ? 62 : 42)
  glow.addColorStop(0, night ? '#ffc45aa8' : '#ff9d3a5c')
  glow.addColorStop(1, '#ff9d3a00')
  g.fillStyle = glow
  g.fillRect(-64, -48, 128, 128)
  g.globalCompositeOperation = 'source-over'
  line(
    g,
    [
      [0, -7],
      [0, 3],
    ],
    '#1c2726',
    1.6,
  )
  g.fillStyle = '#e8502a'
  g.beginPath()
  g.ellipse(0, 16, 14, 13, 0, 0, 7)
  g.fill()
  g.fillStyle = '#ffce5c'
  g.beginPath()
  g.ellipse(0, 16, 7.5, 11, 0, 0, 7)
  g.fill()
  g.strokeStyle = '#8f2415'
  g.lineWidth = 1.1
  for (const k of [0.35, 0.72]) {
    g.beginPath()
    g.ellipse(0, 16, 14 * k, 13, 0, 0, 7)
    g.stroke()
  }
  rect(g, -7, 2, 14, 3.4, '#1c2726')
  rect(g, -7, 27, 14, 3.4, '#1c2726')
  line(
    g,
    [
      [0, 30],
      [Math.sin(t * 3 + i) * 2, 41],
    ],
    '#c43220',
    2,
  )
  g.restore()
}
// The place of a lamp that has been caught.
export function ember(g, x, y) {
  g.globalAlpha = 0.34
  circle(g, x, y, 4, null, '#a4773e', 1.5)
  g.globalAlpha = 1
}

export function snowfall(g, w, h, t) {
  g.fillStyle = '#ffffff'
  for (let i = 0; i < 70; i++) {
    const deep = 0.5 + ((i * 0.377) % 1),
      x = (((i * 0.6180339 * w + t * 26 * deep) % (w + 20)) + Math.sin(t + i) * 8 + w) % w,
      y = (i * 0.3819 * h + t * 38 * deep) % h
    g.globalAlpha = 0.45 + 0.4 * (deep - 0.5)
    g.beginPath()
    g.arc(x, y, 1.2 + deep * 1.3, 0, 7)
    g.fill()
  }
  g.globalAlpha = 1
}

// Bamboo close to the eye. It passes faster than the runner.
export function bamboo(g, w, h, x, t, ink) {
  const every = Math.max(760, w * 0.8)
  g.save()
  g.globalAlpha = 0.13
  for (let k = -1; k < 3; k++) {
    const id = Math.floor((x * 1.35) / every) + k,
      at = id * every - x * 1.35 + 160 + ((id * 137) % 90),
      top = h * (0.47 + 0.08 * Math.sin(id * 2.1)),
      lean = Math.sin(t * 0.8 + id) * 5
    if (at < -160 || at > w + 160) continue
    for (let j = 0; j < 3; j++) {
      const px = at + j * 36 - 30,
        py = top + j * 34
      line(
        g,
        [
          [px, h],
          [px + lean * 0.5, (py + h) / 2],
          [px + lean + 5, py],
        ],
        ink,
        9 - j * 2,
      )
      for (let n = 0; n < 4; n++) {
        const ly = py + n * 30,
          dir = n % 2 ? 1 : -1
        g.fillStyle = ink
        g.beginPath()
        g.moveTo(px + lean, ly)
        g.quadraticCurveTo(px + dir * 26, ly - 9, px + dir * 58, ly + 17 + lean)
        g.quadraticCurveTo(px + dir * 22, ly + 9, px + lean, ly)
        g.fill()
      }
    }
  }
  g.restore()
}

// A wet brush crosses the page between two valleys. k runs from 0 to 1.
export function wipe(g, w, h, k, ink) {
  if (k <= 0 || k >= 1) return
  const front = (k < 0.5 ? k * 2 : 1) * 1.25,
    back = (k < 0.5 ? 0 : (k - 0.5) * 2) * 1.25
  g.save()
  g.fillStyle = ink
  const rows = 15
  for (let i = 0; i < rows; i++) {
    const wave = 0.12 * Math.sin(i * 2.3) + 0.06 * Math.sin(i * 5.1),
      from = Math.max(-0.02, back - 0.13 + wave) * w,
      to = Math.min(1.02, front - 0.13 + wave) * w
    if (to <= from) continue
    const y = (i / rows) * h,
      high = h / rows + 2
    g.beginPath()
    g.moveTo(from, y - 1)
    g.lineTo(to, y - 1)
    g.quadraticCurveTo(to + 46, y + high * 0.4, to - 8, y + high)
    g.lineTo(from, y + high)
    g.quadraticCurveTo(from + 40, y + high * 0.5, from, y - 1)
    g.fill()
  }
  g.restore()
}
export const page = paper
