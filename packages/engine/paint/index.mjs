import { viewport, pointer, projectPoint, contains, dimensions } from './geometry.mjs'
import { backdrop, layer } from './surface.mjs'
import { painting } from './shapes.mjs'
import { effect } from './effects.mjs'
export { glassProject, glassRun } from './glass.mjs'

const maxEdge = 8192
function valid(n, label) {
  if (!Number.isFinite(n) || n <= 0) throw RangeError('Expected positive ' + label + '.')
  return n
}
function grid(g, w, h, spacing, scale, guide) {
  const origin = spacing === true ? guide : null
  let d = valid(origin?.size ?? (spacing === true ? 32 : spacing), 'grid spacing')
  while (d * scale < 9 || Math.max(w, h) / d > 1024) d *= 2
  g.save()
  g.beginPath()
  const first = n => ((n % d) + d) % d || d
  for (let x = first(origin?.x ?? 0); x < w; x += d) {
    g.moveTo(x, 0)
    g.lineTo(x, h)
  }
  for (let y = first(origin?.y ?? 0); y < h; y += d) {
    g.moveTo(0, y)
    g.lineTo(w, y)
  }
  g.strokeStyle = '#e7ffff54'
  g.lineWidth = 1 / scale
  g.stroke()
  g.restore()
}
function selected(item, target) {
  if (!target) return false
  if (typeof target === 'string') return item.id === target || item.object === target
  return (
    (item.id === target.id || item.object === target.id) &&
    (target.index == null || target.index === item.index)
  )
}
function markSelection(g, items, target, scale) {
  // A scene object can contribute many layers. Enclose its whole footprint
  // once so bolts and lettering remain legible under the selection.
  const shapes = items.filter(s => selected(s, target) && s.alpha > 0)
  if (shapes.length < 2 || !shapes[0].object || !shapes.every(s => s.object === shapes[0].object)) {
    for (const s of shapes) decorate(g, s, scale)
    return
  }
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity
  for (const s of shapes) {
    let cx = s.x,
      cy = s.y,
      x,
      y
    if (s.kind === 'line') {
      cx = (s.x + s.x2) / 2
      cy = (s.y + s.y2) / 2
      x = Math.abs(s.x - s.x2) / 2
      y = Math.abs(s.y - s.y2) / 2
    } else {
      const { w, h } = dimensions(s),
        a = s.kind === 'disc' || s.kind === 'ring' ? 0 : s.angle
      const cos = Math.abs(Math.cos(a)),
        sin = Math.abs(Math.sin(a))
      x = (cos * w + sin * h) / 2
      y = (sin * w + cos * h) / 2
    }
    x0 = Math.min(x0, cx - x)
    x1 = Math.max(x1, cx + x)
    y0 = Math.min(y0, cy - y)
    y1 = Math.max(y1, cy + y)
  }
  decorate(
    g,
    { kind: 'rect', x: (x0 + x1) / 2, y: (y0 + y1) / 2, width: x1 - x0, height: y1 - y0 },
    scale,
  )
}
function decorate(g, s, scale) {
  g.save()
  g.beginPath()
  if (s.kind === 'line') {
    g.moveTo(s.x, s.y)
    g.lineTo(s.x2, s.y2)
  } else {
    g.translate(s.x, s.y)
    if (s.angle) g.rotate(s.angle)
    const { w, h } = dimensions(s),
      d = 4 / scale
    g.rect(-w * 0.5 - d, -h * 0.5 - d, w + 2 * d, h + 2 * d)
  }
  g.lineWidth = 3.25 / scale
  g.strokeStyle = '#142331'
  g.stroke()
  g.lineWidth = 1.65 / scale
  g.strokeStyle = '#fff88b'
  g.stroke()
  g.restore()
}

export function createPainter(canvas, project, options = {}) {
  const g = canvas?.getContext?.('2d')
  if (!g) throw TypeError('Expected a canvas with a 2D context.')
  const base = backdrop(canvas, options.reducedMotion)
  const ink = painting(canvas)
  const cap = valid(options.maxPixels ?? 6000000, 'pixel budget')
  let width = 1,
    height = 1,
    dpr = 1,
    box,
    manual = false,
    dead = false,
    last = null,
    camera = {},
    rotate = false,
    language = options.language ?? 'en'
  function alive() {
    if (dead) throw Error('This painter is disposed.')
  }
  function setProject(next) {
    alive()
    valid(next.width, 'world width')
    valid(next.height, 'world height')
    if (next.width > maxEdge || next.height > maxEdge)
      throw RangeError('World dimensions exceed 8192 units.')
    project = next
    ink.setProject(project)
    box = viewport(project, width, height, dpr, camera, rotate)
    last = null
  }
  function resize(w, h, density) {
    alive()
    manual = w != null || h != null || density != null
    width = valid(w ?? (canvas.clientWidth || project.width), 'CSS width')
    height = valid(h ?? (canvas.clientHeight || project.height), 'CSS height')
    dpr = Math.min(
      valid(density ?? (globalThis.devicePixelRatio || 1), 'pixel ratio'),
      maxEdge / width,
      maxEdge / height,
      Math.sqrt(cap / (width * height)),
    )
    const px = Math.max(1, Math.floor(width * dpr)),
      py = Math.max(1, Math.floor(height * dpr))
    if (canvas.width !== px || canvas.height !== py) {
      // A canvas without stylesheet dimensions derives its CSS box from
      // its backing store. Freeze only those axes which actually follow it,
      // otherwise a 2x display would double their size on every draw.
      const cw = canvas.clientWidth,
        ch = canvas.clientHeight
      const intrinsicW = cw > 0 && cw === canvas.width && !canvas.style?.width
      const intrinsicH = ch > 0 && ch === canvas.height && !canvas.style?.height
      if (canvas.width !== px) canvas.width = px
      if (canvas.height !== py) canvas.height = py
      if (canvas.style) {
        const driftW = intrinsicW && canvas.clientWidth === px && px !== cw
        const driftH = intrinsicH && canvas.clientHeight === py && py !== ch
        if (driftW) canvas.style.width = cw + 'px'
        if (driftH) canvas.style.height = ch + 'px'
      }
    }
    box = viewport(project, width, height, dpr, camera, rotate)
    return box
  }
  function render(ctx, frame, view, b, ratio) {
    const x = b.x * ratio,
      y = b.y * ratio,
      unit = b.scale * ratio
    ctx.save()
    try {
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.fillStyle = options.letterbox ?? '#0d151c'
      ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height)
      if (b.rotate) ctx.setTransform(0, unit, -unit, 0, x + b.width * ratio, y)
      else ctx.setTransform(unit, 0, 0, unit, x, y)
      ctx.beginPath()
      ctx.rect(0, 0, frame.width, frame.height)
      ctx.clip()
      base.draw(ctx, frame)
      ink.begin(frame, options.reducedMotion)
      for (const s of frame.graphics) ink.draw(ctx, s, unit, language)
      for (const e of frame.events ?? []) effect(ctx, e, language, options.reducedMotion)
      if (view.grid) grid(ctx, frame.width, frame.height, view.grid, b.scale, project.grid)
      if (view.selected) markSelection(ctx, frame.graphics, view.selected, b.scale)
    } finally {
      ctx.restore()
    }
  }
  function draw(frame, view = {}) {
    alive()
    if (frame.width !== project.width || frame.height !== project.height)
      throw Error('Use setProject before drawing a different world size.')
    camera = view.camera ?? {}
    rotate = view.rotate === true
    language = view.language ?? options.language ?? 'en'
    if (manual) box = viewport(project, width, height, dpr, camera, rotate)
    else resize()
    render(g, frame, view, box, dpr)
    last = frame
    return box
  }
  function point(clientX, clientY, limit = false) {
    alive()
    return pointer(
      box,
      project,
      canvas.getBoundingClientRect(),
      width,
      height,
      clientX,
      clientY,
      limit,
    )
  }
  function screen(x, y) {
    alive()
    return projectPoint(box, canvas.getBoundingClientRect(), width, height, x, y)
  }
  function pick(clientX, clientY, { objectsOnly = false } = {}) {
    const p = point(clientX, clientY)
    if (!p || !last) return null
    for (let i = last.graphics.length - 1; i >= 0; i--) {
      const s = last.graphics[i]
      if ((!objectsOnly || s.object) && contains(s, p.x, p.y, ink.sample)) return s
    }
    return null
  }
  async function snapshot({ scale = 2 } = {}) {
    alive()
    if (!last) throw Error('Draw a frame before taking a snapshot.')
    const w = Math.round(last.width * valid(scale, 'export scale')),
      h = Math.round(last.height * scale)
    if (!w || !h || w * h > 16777216 || w > maxEdge || h > maxEdge)
      throw RangeError('Choose a scale up to 16 megapixels and 8192 pixels per edge.')
    const target = layer(canvas, w, h)
    try {
      render(target.getContext('2d'), last, {}, viewport(project, w, h, 1), 1)
      return await new Promise((resolve, reject) =>
        target.toBlob(
          blob => (blob ? resolve(blob) : reject(Error('Could not encode the frame.'))),
          'image/png',
        ),
      )
    } finally {
      target.width = target.height = 0
    }
  }
  function dispose() {
    if (dead) return
    dead = true
    last = project = null
    base.dispose()
    ink.dispose()
  }
  setProject(project)
  resize()
  return {
    draw,
    point,
    screen,
    pick,
    resize,
    setProject,
    snapshot,
    dispose,
    get box() {
      return box
    },
  }
}
