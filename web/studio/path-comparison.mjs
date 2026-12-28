// A comparison still reads only observed values. The exported picture
// highlights two paths at the same tick, independent of the camera.
export function pathsFor(report, project, tr) {
  const search = k => report.tracks.find(row => row.key === k)
  const fields = []
  const add = (name, x, y, side = false) => {
    if (!x || !y) return
    const changes = [x.first, y.first].filter(k => k !== null)
    fields.push({ name, x, y, side, first: changes.length ? Math.min(...changes) : null })
  }
  if (project.format === 'veyra.scene.1') {
    add(tr('Side view|Вид сбоку'), search('playerX'), search('playerY'), true)
    if (project.mode === '3d') add(tr('Top view|Вид сверху'), search('playerX'), search('playerZ'))
  } else {
    const points = new Map()
    for (const v of project.values) {
      if (!v.axis) continue
      const tag = v.trace ?? 'main'
      if (!points.has(tag)) points.set(tag, {})
      points.get(tag)[v.axis] = search(v.id)
    }
    for (const [name, { x, y }] of points) add(name, x, y)
  }
  return fields
}

function limits(path, project, w, h) {
  const { x, y, side } = path
  const fixed = Number.isFinite(project.width) && Number.isFinite(project.height)
  let left = x.base,
    right = x.top,
    top = y.base,
    bottom = y.top
  if (fixed) {
    left = Math.min(0, left)
    right = Math.max(project.width, right)
    top = Math.min(0, top)
    bottom = Math.max(project.height, bottom)
  }
  const spanX = Math.max(right - left, 0.01)
  const spanY = Math.max(bottom - top, 0.01)
  const scale = Math.min((w - 32) / spanX, (h - 32) / spanY)
  const cx = left + (right - left) * 0.5,
    cy = top + (bottom - top) * 0.5
  return {
    scale,
    px: v => w * 0.5 + (v - cx) * scale,
    py: v => h * 0.5 + (v - cy) * scale * (side ? -1 : 1),
  }
}

export function paintPath(canvas, path, tick, project) {
  const dpr = Math.min(3, window.devicePixelRatio || 1)
  const w = canvas.clientWidth,
    h = canvas.clientHeight
  if (w < 40 || h < 40) return
  const width = Math.round(w * dpr),
    height = Math.round(h * dpr)
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width
    canvas.height = height
  }
  const ctx = canvas.getContext('2d')
  ctx.setTransform(width / w, 0, 0, height / h, 0, 0)
  ctx.clearRect(0, 0, w, h)
  const { px, py, scale } = limits(path, project, w, h)
  const { x, y } = path
  if (project.objects) {
    ctx.save()
    ctx.translate(px(0), py(0))
    ctx.scale(scale, scale)
    ctx.fillStyle = '#19282f'
    ctx.strokeStyle = '#5b737d'
    ctx.lineWidth = 1 / scale
    ctx.fillRect(0, 0, project.width, project.height)
    ctx.strokeRect(0, 0, project.width, project.height)
    ctx.beginPath()
    ctx.rect(0, 0, project.width, project.height)
    ctx.clip()
    ctx.fillStyle = '#2e4249'
    ctx.strokeStyle = '#435860'
    for (const object of project.objects) {
      ctx.beginPath()
      if (object.radius > 0) ctx.arc(object.x, object.y, object.radius, 0, Math.PI * 2)
      else
        ctx.rect(
          object.x - object.width / 2,
          object.y - object.height / 2,
          object.width,
          object.height,
        )
      ctx.fill()
      ctx.stroke()
    }
    ctx.restore()
  } else {
    ctx.strokeStyle = '#35404a'
    ctx.lineWidth = 1
    for (let i = 1; i < 6; i++) {
      ctx.beginPath()
      ctx.moveTo(12, (h * i) / 6)
      ctx.lineTo(w - 12, (h * i) / 6)
      ctx.stroke()
    }
  }
  ctx.lineWidth = 2.2
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  for (const [side, color, dash, radius] of [
    ['before', '#91dfd1', [], 6],
    ['after', '#ff9b72', [6, 5], 3.5],
  ]) {
    const xs = x[side],
      ys = y[side]
    const path = new Path2D()
    let lastX = -1e9,
      lastY = -1e9
    for (let i = 0; i < xs.length; i++) {
      const tx = px(xs[i]),
        ty = py(ys[i])
      if (i !== tick && i !== xs.length - 1 && Math.abs(tx - lastX) + Math.abs(ty - lastY) < 0.4)
        continue
      lastX = tx
      lastY = ty
      path.lineTo(tx, ty)
      if (i === tick) {
        ctx.strokeStyle = color
        ctx.setLineDash(dash)
        ctx.globalAlpha = 1
        ctx.stroke(path)
      }
    }
    ctx.globalAlpha = 0.44
    ctx.stroke(path)
    ctx.globalAlpha = 1
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(px(xs[tick]), py(ys[tick]), radius, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.setLineDash([])
}

export function nearestTick(canvas, path, event, project, current) {
  const box = canvas.getBoundingClientRect()
  const { px, py } = limits(path, project, box.width, box.height)
  const x = event.clientX - box.x,
    y = event.clientY - box.y
  let best = Infinity,
    at = current
  for (const side of ['before', 'after']) {
    const xs = path.x[side],
      ys = path.y[side]
    for (let i = 0; i < xs.length; i++) {
      const d = (px(xs[i]) - x) ** 2 + (py(ys[i]) - y) ** 2
      if (d < best || (d === best && Math.abs(i - current) < Math.abs(at - current))) {
        at = i
        best = d
      }
    }
  }
  return at
}
