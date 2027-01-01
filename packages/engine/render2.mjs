import { colours, valleyColours, painting, crop } from './appearance.mjs'
import { FlatAssets } from './assets/raster.mjs'
import { actorState } from './assets/clips.mjs'
// An independent side-view renderer. Coordinates, input and events come
// from the same Veyra stage. The drawing code never advances the game.
import { bases, worldVector } from './transforms.mjs'
import { dice } from './art.mjs'

function rect(c, x, y, w, h, tint) {
  c.fillStyle = tint
  c.fillRect(x, y, w, h)
}
function path(c, points, tint, stroke = 0) {
  c.beginPath()
  for (let i = 0; i < points.length; i += 2) {
    if (i === 0) c.moveTo(points[i], points[i + 1])
    else c.lineTo(points[i], points[i + 1])
  }
  if (stroke) {
    c.lineWidth = stroke
    c.strokeStyle = tint
    c.stroke()
  } else {
    c.closePath()
    c.fillStyle = tint
    c.fill()
  }
}
function orb(c, x, y, r, tint) {
  c.beginPath()
  c.arc(x, y, r, 0, Math.PI * 2)
  c.fillStyle = tint
  c.fill()
}
function pine(c, x, y, h, c1) {
  rect(c, x - h * 0.025, y - h * 0.51, h * 0.05, h * 0.51, c1)
  for (let i = 0; i < 4; i++) {
    const a = h * (0.22 - 0.037 * i),
      b = y - h * (0.11 + i * 0.18)
    path(c, [x - a, b, x, b - h * 0.39, x + a, b], c1)
  }
}
function landscape(c, w, h, hues, pan, time) {
  const [sky, haze, light, back, middle, close, water] = hues
  const rand = dice(806)
  const gradient = c.createLinearGradient(0, 0, 0, h * 0.79)
  gradient.addColorStop(0, sky)
  gradient.addColorStop(1, haze)
  rect(c, 0, 0, w, h, gradient)
  c.fillStyle = light
  for (let i = 0; i < 120; i++) {
    const x = rand() * w,
      y = rand() * h * 0.69
    c.globalAlpha = 0.54 + 0.28 * Math.sin(i + time * 0.42)
    const r = rand() * 1.7 + 0.3
    c.fillRect(x, y, r, r)
    if (i % 13 === 0) c.fillRect(x - 2.2, y + 0.5, 6, 0.45)
  }
  c.globalAlpha = 1
  const sunX = w * 0.74 - pan * 0.018,
    sunY = h * 0.27,
    r = Math.min(h, w) * 0.084
  for (const size of [2.4, 1.9, 1.5, 1.17]) {
    c.globalAlpha = 0.058
    orb(c, sunX, sunY, r * size, light)
  }
  c.globalAlpha = 1
  orb(c, sunX, sunY, r, light)
  for (let i = 0; i < 12; i++) {
    const x = ((rand() * 1.25 * w + time * (1 + (i % 3)) * 1.5) % (w * 1.25)) - 0.2 * w,
      y = h * (0.23 + rand() * 0.28)
    const size = w * (0.04 + rand() * 0.08)
    c.globalAlpha = 0.24
    for (let k = 0; k < 4; k++)
      rect(c, x + rand() * size, y + rand() * 7, size * rand(), 0.5 + rand() * 3, light)
  }
  c.globalAlpha = 1
  for (let j = 0; j < 3; j++) {
    const tint = [back, middle, close][j]
    const pts = [-80, h]
    for (let x = -80; x < w + 88; x += 8) {
      const angle = ((x + pan * (j + 1) * 0.12) / w) * 8 + j * 4
      const y =
        h *
        (0.48 + j * 0.12 + 0.09 * Math.sin(angle) + 0.057 * Math.sin(angle * 2.7) + rand() * 0.018)
      pts.push(x, y)
      if (j > 0 && rand() > 0.42) pine(c, x, y + 14, rand() * h * 0.135 + 20, tint)
    }
    pts.push(w + 88, h)
    path(c, pts, tint)
  }
  rect(c, 0, h * 0.8, w, h * 0.2, water)
  for (let i = 0; i < 110; i++) {
    const x = rand() * w,
      y = (0.81 + rand() * 0.18) * h
    c.globalAlpha = 0.09 + rand() * 0.24
    rect(
      c,
      x + Math.sin(time + i) * 4,
      y,
      rand() * w * 0.055,
      0.64 + rand(),
      Math.abs(x - sunX) < w * 0.1 ? light : haze,
    )
  }
  c.globalAlpha = 1
}
function robot(c, shade, stride, face) {
  c.scale(face, 1)
  rect(c, -0.24, -0.31, 0.19, 0.3, '#222636')
  rect(c, 0.02, -0.31, 0.19, 0.29, '#222636')
  rect(c, -0.28, -0.11 + 0.06 * stride, 0.23, 0.11, '#181e30')
  rect(c, 0.03, -0.11 - 0.06 * stride, 0.23, 0.11, '#181e30')
  c.translate(0, -Math.abs(stride) * 0.04)
  rect(c, -0.25, -0.68, 0.46, 0.41, '#ffe9bd')
  rect(c, -0.265, -0.45, 0.49, 0.15, '#cb7550')
  path(c, [-0.14, -0.6, -0.46, -0.73, -0.84, -0.63, -0.52, -0.56, -0.11, -0.49], shade)
  rect(c, -0.29, -0.71, 0.56, 0.14, shade)
  rect(c, -0.32, -1.14, 0.65, 0.45, '#f9e4b7')
  rect(c, -0.15, -1.045, 0.52, 0.25, '#232a44')
  rect(c, 0.18, -1, 0.064, 0.142, '#a5fff0')
  rect(c, 0.301, -1, 0.04, 0.14, '#a5fff0')
  rect(c, -0.24, -1.33, 0.038, 0.29, '#222a43')
  orb(c, -0.223, -1.37, 0.063, '#ffb74b')
  rect(c, -0.33, -1.19, 0.65, 0.14, shade)
  rect(c, -0.35, -1.09, 0.77, 0.062, shade)
  orb(c, -0.198, -0.91, 0.083, shade)
}
// The depth fallback projects each visible face of a transformed box.
// Keep the same polygons for picking. A flat sprite approximation would
// lose the long dimension when a wall turns end-on.
function faces(n, m) {
  const vertices = Array.from({ length: 8 }, (_, k) => {
    const p = worldVector(m, {
      x: (k & 1 ? 0.5 : -0.5) * n.width,
      y: ((k & 2 ? 1 : 0) - (n.kind === 'floor' ? 1 : 0)) * n.height,
      z: (k & 4 ? 0.5 : -0.5) * n.depth,
    })
    return [p.x - 0.28 * p.z, -p.y + 0.45 * p.z]
  })
  const planes = [
    [0, 2, 3, 1],
    [4, 5, 7, 6],
    [1, 3, 7, 5],
    [0, 4, 6, 2],
    [0, 1, 5, 4],
    [2, 6, 7, 3],
  ]
  const visible = []
  for (const [k, plane] of planes.entries()) {
    const points = plane.flatMap(i => vertices[i])
    const [x, y, a, b, c, d] = points
    if ((a - x) * (d - y) - (c - x) * (b - y) >= -1e-10) continue
    visible.push({
      points,
      tint:
        k === 5 || (k < 2 && n.kind !== 'floor')
          ? n.color
          : k === 4
            ? '#27223b'
            : k < 2
              ? '#433253'
              : '#765069',
    })
  }
  return visible
}
function insideFace(points, x, y) {
  for (let i = 0; i < 8; i += 2) {
    const j = (i + 2) % 8
    if (
      (points[j] - points[i]) * (y - points[i + 1]) >
      (points[j + 1] - points[i + 1]) * (x - points[i])
    )
      return false
  }
  return true
}
export class ValleyView {
  constructor(canvas, depth = false) {
    this.canvas = canvas
    this.c = canvas.getContext('2d', { alpha: true })
    this.zoom = 1
    this.center = { x: 0, y: 0.85, z: 0 }
    this.depth = depth
    this.follow = false
    this.quality = 2
    this.assets = new FlatAssets()
    this.face = 1
  }
  setup(level, nodes) {
    const palette = colours(level)
    const key = JSON.stringify(palette)
    if (this.paletteKey !== key) {
      if (this.background) this.background.width = this.background.height = 0
      this.palette = palette
      this.background = painting(palette)
      this.paletteKey = key
    }
    this.valley = valleyColours(level)
    this.level = level
    this.nodes = nodes
    const frames = bases(nodes, level.mode === '2d')
    this.boxes = this.depth
      ? nodes.map(n => {
          const m = frames.get(n.id)
          return m && !n.asset && ['wall', 'door', 'floor'].includes(n.kind) ? faces(n, m) : null
        })
      : null
    this.frames = nodes.map(n => {
      const m = frames.get(n.id)
      if (!m || (this.depth && n.asset)) return null
      // Local and screen Y point in opposite directions. The fallback
      // is the projection of the same plane used by the 3D renderer.
      const u = this.depth ? 0.28 : 0,
        v = this.depth ? 0.45 : 0
      return [m[0] - u * m[2], -m[1] + v * m[2], -m[3] + u * m[5], m[4] - v * m[5]]
    })
    this.images = this.assets.setup(level, nodes, this.depth, this.depth ? frames : undefined)
    this.areas = []
  }
  size(w, h, dpr) {
    this.width = w
    this.height = h
    this.ratio = Math.min(this.quality, dpr, Math.sqrt(4_200_000 / (w * h)))
    if (
      this.canvas.width !== Math.round(w * this.ratio) ||
      this.canvas.height !== Math.round(h * this.ratio)
    ) {
      this.canvas.width = Math.round(w * this.ratio)
      this.canvas.height = Math.round(h * this.ratio)
    }
  }
  recenter(point) {
    this.center = { x: point?.x ?? 0, y: point?.y ?? 0.85, z: point?.z ?? 0 }
  }
  project(x, y, z = 0) {
    const dz = this.depth ? z - this.aim.z : 0
    return {
      x: this.width * 0.5 + (x - this.aim.x - dz * 0.28) * this.unit,
      y: this.height * 0.5 - (y - this.aim.y - dz * 0.45) * this.unit,
    }
  }
  point(x, y, h = 0) {
    if (this.depth) {
      const d = ((y - this.height * 0.5) / this.unit + h - this.aim.y) / 0.45
      return {
        x: this.aim.x + (x - this.width * 0.5) / this.unit + d * 0.28,
        y: h,
        z: d + this.aim.z,
      }
    }
    return {
      x: this.aim.x + (x - this.width * 0.5) / this.unit,
      y: this.aim.y + (this.height * 0.5 - y) / this.unit,
      z: 0,
    }
  }
  pick(x, y) {
    return (
      this.areas.findLast(area => {
        let dx = (x - area.x) / this.unit,
          dy = (y - area.y) / this.unit
        if (area.faces) return area.faces.some(({ points }) => insideFace(points, dx, dy))
        if (area.frame) {
          const [a, b, c, d] = area.frame,
            det = a * d - b * c
          if (Math.abs(det) < 1e-10) return false
          const localX = (dx * d - dy * c) / det
          dy = (dy * a - dx * b) / det
          dx = localX
        }
        return area.file
          ? area.file.inside(dx, dy)
          : Math.abs(dx) <= area.width / 2 && dy >= area.top && dy <= area.bottom
      })?.index ?? -1
    )
  }
  render(vm, { editing, selection, grid, follow, time }) {
    const c = this.c,
      w = this.width,
      h = this.height,
      t = time
    const a = vm.arrays,
      e = vm.exports
    this.aim = follow
      ? { x: e.playerX.value, y: Math.max(0.5, e.playerY.value * 0.75 + 0.9), z: e.playerZ.value }
      : this.center
    this.unit =
      Math.min(
        w /
          (follow && !this.level.shot
            ? Math.min(w < 590 ? 10 : 15, this.level.camera)
            : this.level.camera),
        h / 7,
      ) * this.zoom
    const u = this.unit
    c.setTransform(this.ratio, 0, 0, this.ratio, 0, 0)
    if (this.palette.backdrop === 'transparent') c.clearRect(0, 0, w, h)
    else if (this.background) {
      const art = this.background
      const { start, span } = crop(w, h, this.aim.x)
      c.drawImage(art, start * art.width, 0, span * art.width, art.height, 0, 0, w, h)
    } else if (this.palette.backdrop === 'plain') rect(c, 0, 0, w, h, this.palette.sky)
    else landscape(c, w, h, this.valley, this.aim.x * u, t)
    if (grid && editing) {
      const zero = this.project(0, 0)
      for (let x = zero.x % u; x < w; x += u) rect(c, x, 0, 1, h, '#fff5b73a')
      for (let y = zero.y % u; y < h; y += u) rect(c, 0, y, w, 1, '#fff5b73a')
    }
    this.areas = []
    const rank = i => {
      const kind = this.nodes[i].kind
      if (kind === 'player') return 100000
      return (
        (this.depth ? a['item.z'][i] * 10 : 0) + (kind === 'floor' ? -10 : kind === 'tree' ? -1 : 1)
      )
    }
    for (const i of this.nodes.map((_, i) => i).sort((a, b) => rank(a) - rank(b))) {
      const n = this.nodes[i],
        kind = n.kind
      if (kind === 'group' || !a['item.enabled'][i]) continue
      const { x, y } =
        kind === 'player'
          ? this.project(e.playerX.value, e.playerY.value, e.playerZ.value)
          : this.project(a['item.x'][i], a['item.y'][i], a['item.z'][i])
      const file = this.images[i],
        frame = this.frames[i]
      c.save()
      c.translate(x, y)
      c.scale(u, u)
      const box = this.boxes?.[i]
      if (box) {
        this.areas.push({ index: i, x, y, faces: box })
        for (const { points, tint } of box) {
          c.lineWidth = (selection === i && editing ? 1.8 : 0.6) / u
          path(c, points, tint)
          c.strokeStyle = selection === i && editing ? '#fffbab' : '#342843'
          c.stroke()
        }
        c.restore()
        continue
      }
      if (frame) c.transform(...frame)
      if (file) {
        if (file.sampleClip) file.sampleClip(e.tick.value, actorState(vm))
        this.areas.push({ index: i, file, x, y, frame })
        file.draw(c, editing && selection === i, u)
        c.restore()
        continue
      }
      const width = n.width,
        height = n.height,
        k = n.color,
        d = this.depth ? n.depth * 0.225 : 0
      const top = kind === 'floor' ? -d : -height,
        bottom = kind === 'floor' ? height + d : 0
      this.areas.push({ index: i, x, y, width, top, bottom, frame })
      if (kind === 'floor' || kind === 'wall') {
        const b = kind === 'floor' ? 0 : -height
        rect(c, -width / 2, b, width, height, '#332743')
        if (this.depth) {
          path(
            c,
            [
              -width * 0.5 + 0.62 * d,
              b - d,
              width * 0.5 + 0.62 * d,
              b - d,
              width * 0.5 - 0.62 * d,
              b + d,
              -width * 0.5 - 0.62 * d,
              b + d,
            ],
            k,
          )
        }
        const rand = dice(i + 44)
        for (let j = 0; j < Math.ceil(width / 0.31); j++) {
          rect(c, -width * 0.5 + j * 0.31, b + 0.05, 0.296, 0.1 + rand() * height * 0.82, '#433253')
          rect(c, -width * 0.5 + j * 0.31, b, 0.304, 0.14 + rand() * 0.2, '#765069')
        }
        rect(c, -width / 2, b, width, 0.14, k)
        rect(c, -width / 2, b, width, 0.036, '#ffe1a3')
        for (let j = 0; j < width * 1.3; j++) {
          const sx = (rand() - 0.5) * width
          path(c, [sx - 0.046, b, sx + 0.05, b - 0.11, sx + 0.02, b], k)
          orb(c, sx, b - 0.086, 0.032, j % 2 ? '#f39771' : '#fac662')
        }
      } else if (kind === 'player') {
        if (Math.abs(e.vx.value) > 0.05) this.face = Math.sign(e.vx.value)
        robot(c, k, Math.sin(t * 16) * Math.min(1, Math.abs(e.vx.value) * 0.22), this.face)
      } else if (kind === 'tree') {
        pine(c, 0.1, 0, height, '#232743')
        pine(c, 0, 0, height * 0.91, k)
      } else if (kind === 'light') {
        const b = -height * 0.57 + Math.sin(t * 3 + i) * 0.12
        orb(c, 0, b, width * 0.88, '#ffb83425')
        orb(c, 0, b, width * 0.62, '#ffe98053')
        path(c, [0, b - width * 0.62, width * 0.42, b, 0, b + width * 0.62, -width * 0.42, b], k)
        path(c, [0, b - width * 0.62, width * 0.42, b, 0, b + width * 0.62], '#fff0a1')
      } else if (kind === 'portal') {
        rect(c, -width * 0.5, -height, width, height, '#242440')
        rect(
          c,
          -width * 0.35,
          -height * 0.82,
          width * 0.7,
          height * 0.82,
          e.lights.value === e.required.value ? '#ffde82' : k,
        )
        path(
          c,
          [-width * 0.77, -height * 0.91, 0, -height * 1.23, width * 0.77, -height * 0.91],
          '#ef7752',
        )
        rect(c, -width * 0.66, -height * 0.92, width * 1.32, 0.09, '#f2bd84')
        orb(c, 0, -height * 0.97, 0.12, '#fff5aa')
      } else if (kind === 'hazard') {
        const m = Math.max(1, Math.ceil(width / 0.34))
        for (let j = 0; j < m; j++)
          path(
            c,
            [
              -width * 0.5 + (width * j) / m,
              0,
              -width * 0.5 + (width * (j + 0.5)) / m,
              -height,
              -width * 0.5 + (width * (j + 1)) / m,
              0,
            ],
            k,
          )
      } else if (kind === 'flag' || kind === 'decor') {
        rect(c, -0.04, -height, 0.08, height, '#85585a')
        path(c, [0, -height, 0.7, -height + 0.19, 0, -height + 0.42], k)
      } else if (kind === 'grass') {
        for (let j = -1; j < 2; j++) path(c, [0, 0, j * 0.34, -height, 0.11, 0], k)
      } else {
        rect(c, -width * 0.5, -height, width, height, k)
        rect(c, -width * 0.5, -height, width, 0.055, '#fff4c2')
      }
      if (editing && selection === i) {
        c.lineWidth = 1.6 / u
        c.strokeStyle = '#fffbab'
        c.strokeRect(-width * 0.5 - 0.085, top - 0.085, width + 0.17, bottom - top + 0.17)
      }
      c.restore()
    }
  }
  dispose() {
    if (this.background) this.background.width = this.background.height = 0
    this.background = null
    this.assets.dispose()
    this.areas = []
    this.images = []
  }
}
