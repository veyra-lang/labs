export const tau = Math.PI * 2
export const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n))
export const finite = (v, fallback = 0) => (Number.isFinite(v) ? v : fallback)

// World coordinates run right and down. This is the single transform for
// painting, editor handles and replayable, normalised pointer input.
export function viewport(project, width, height, dpr, camera = {}, rotate = false) {
  const w = project.width,
    h = project.height
  const zoom = clamp(finite(camera.zoom, 1), 0.05, 64)
  const worldWidth = rotate ? h : w,
    worldHeight = rotate ? w : h
  const scale = Math.min(width / worldWidth, height / worldHeight) * zoom
  const cx = finite(camera.x, w * 0.5),
    cy = finite(camera.y, h * 0.5)
  const x = width * 0.5 - scale * (rotate ? h - cy : cx)
  const y = height * 0.5 - scale * (rotate ? cx : cy)
  return Object.freeze({
    x,
    y,
    width: worldWidth * scale,
    height: worldHeight * scale,
    scale,
    dpr,
    rotate,
  })
}

export function pointer(box, project, rect, width, height, clientX, clientY, limit = false) {
  if (!rect.width || !rect.height || !Number.isFinite(clientX) || !Number.isFinite(clientY))
    return null
  let px = ((clientX - rect.left) * width) / rect.width
  let py = ((clientY - rect.top) * height) / rect.height
  // Scale and inverse-scale can differ by a few ulps exactly on a corner.
  const eps = 1e-8
  const inside =
    px >= -eps &&
    py >= -eps &&
    px <= width + eps &&
    py <= height + eps &&
    px >= box.x - eps &&
    py >= box.y - eps &&
    px <= box.x + box.width + eps &&
    py <= box.y + box.height + eps
  if (!inside && !limit) return null
  px = clamp(px, 0, width)
  py = clamp(py, 0, height)
  const a = clamp((px - box.x) / box.width, 0, 1),
    b = clamp((py - box.y) / box.height, 0, 1)
  const u = box.rotate ? b : a,
    v = box.rotate ? 1 - a : b
  return { x: u * project.width, y: v * project.height, u, v, inside }
}

export function projectPoint(box, rect, width, height, x, y) {
  return {
    x:
      rect.left +
      ((box.x + (box.rotate ? box.width - y * box.scale : x * box.scale)) * rect.width) / width,
    y: rect.top + ((box.y + (box.rotate ? x : y) * box.scale) * rect.height) / height,
  }
}

const kite = [1, 0, -0.14, -1, -1, 0, -0.14, 1]
const regular = Array.from({ length: 13 }, (_, n) => {
  const points = []
  for (let i = 0; i < n; i++) points.push(Math.cos((i * tau) / n), Math.sin((i * tau) / n))
  return points
})
export function vertices(shape) {
  if (shape.kind === 'path') return shape.points ?? []
  if (shape.kind === 'kite') return kite
  return regular[clamp(Math.trunc(finite(shape.sides, 6)), 3, 12)]
}

function segment(x, y, ax, ay, bx, by) {
  const dx = bx - ax,
    dy = by - ay,
    d = dx * dx + dy * dy
  const t = d ? clamp(((x - ax) * dx + (y - ay) * dy) / d, 0, 1) : 0
  return Math.hypot(x - ax - t * dx, y - ay - t * dy)
}
export function dimensions(shape) {
  if (shape.kind === 'disc' || shape.kind === 'ring') {
    const r = Math.max(0, finite(shape.radius, 10))
    return { w: r * 2, h: r * 2, r }
  }
  const fallback = Math.max(0, finite(shape.radius, 10)) * 2
  const w = Math.max(0, finite(shape.width, fallback)),
    h = Math.max(0, finite(shape.height, fallback))
  return { w, h, r: clamp(finite(shape.radius), 0, Math.min(w, h) * 0.5) }
}

// Exclude emitted light, drop shadows, editor overlays and transparent pixels
// from hit testing. Geometry uses the same winding and vertices as the paint.
export function contains(shape, worldX, worldY, sample) {
  if (finite(shape.alpha, 1) <= 0) return false
  if (shape.kind === 'line') {
    const width = finite(shape.width, 2)
    return (
      width > 0 &&
      segment(worldX, worldY, shape.x, shape.y, shape.x2, shape.y2) <=
        width * 0.5 + (shape.stroke ? Math.max(0, finite(shape.strokeWidth)) : 0)
    )
  }
  const dx = worldX - shape.x,
    dy = worldY - shape.y
  const angle = finite(shape.angle),
    cos = Math.cos(angle),
    sin = Math.sin(angle)
  const x = dx * cos + dy * sin,
    y = dy * cos - dx * sin
  const { w, h, r } = dimensions(shape)
  if (w <= 0 || h <= 0) return false
  const stroke =
    shape.kind === 'ring' || shape.stroke
      ? Math.max(0, finite(shape.strokeWidth, shape.kind === 'ring' ? 3 : 1)) * 0.5
      : 0
  if (shape.kind === 'disc') return Math.hypot(x, y) <= r + stroke
  if (shape.kind === 'ring') return stroke > 0 && Math.abs(Math.hypot(x, y) - r) <= stroke
  const ax = Math.abs(x),
    ay = Math.abs(y)
  if (ax > w * 0.5 + stroke || ay > h * 0.5 + stroke) return false
  if (shape.kind === 'path' || shape.kind === 'kite' || shape.kind === 'polygon') {
    const points = vertices(shape)
    let inside = false
    for (let i = 0, j = points.length - 2; i < points.length; j = i, i += 2) {
      const x1 = points[i] * w * 0.5,
        y1 = points[i + 1] * h * 0.5,
        x2 = points[j] * w * 0.5,
        y2 = points[j + 1] * h * 0.5
      if (segment(x, y, x1, y1, x2, y2) <= stroke + 1e-7) return true
      if (y1 > y !== y2 > y && x < ((x2 - x1) * (y - y1)) / (y2 - y1) + x1) inside = !inside
    }
    return inside
  }
  if (shape.kind === 'sprite') return sample?.(shape, x / w + 0.5, y / h + 0.5) ?? true
  if (shape.kind === 'rect' && r > 0)
    return Math.hypot(Math.max(0, ax - w * 0.5 + r), Math.max(0, ay - h * 0.5 + r)) <= r + stroke
  return true
}

export function caption(value, language, number) {
  const [en, ru] = String(value ?? '').split('|')
  const template = String(language ?? 'en').startsWith('ru') ? (ru ?? en) : en
  return template.replaceAll('{value}', String(number ?? 0))
}
