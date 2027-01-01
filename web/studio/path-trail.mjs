// Orthographic projection gives a stable pixels-per-metre axis for each
// drag. The overlay marks the selected object's pivot, including group nodes
// that have no visible mesh of their own.
const clampValue = x => Math.max(-160, Math.min(160, Math.round(x * 20) / 20))
export function trail(canvas, controller, viewFor) {
  const c = canvas.getContext('2d')
  let points = [],
    drag,
    origin,
    vector
  const screen = point => {
    const { x, y, z } = vector(point)
    return viewFor().project(x + origin.x, y + origin.y, z + origin.z)
  }
  function draw(point, current, projectVector) {
    vector = projectVector
    const offset = vector(point)
    const w = canvas.clientWidth,
      h = canvas.clientHeight,
      s = Math.min(3, devicePixelRatio || 1)
    if (!w || !h) return
    if (canvas.width !== Math.round(w * s) || canvas.height !== Math.round(h * s)) {
      canvas.width = Math.round(w * s)
      canvas.height = Math.round(h * s)
    }
    c.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0)
    c.clearRect(0, 0, w, h)
    origin = { x: current.x - offset.x, y: current.y - offset.y, z: current.z - offset.z }
    const { path, chosen } = controller
    points = path.track.keys.map(screen)
    c.lineJoin = 'round'
    c.beginPath()
    for (const [i, p] of points.entries()) {
      if (i === 0 || path.track.keys[i].ease === 'hold') c.moveTo(p.x, p.y)
      else c.lineTo(p.x, p.y)
    }
    c.strokeStyle = 'rgba(15,26,34,.72)'
    c.lineWidth = 4
    c.stroke()
    c.strokeStyle = '#fff5cb'
    c.lineWidth = 2
    c.setLineDash([6, 4])
    c.stroke()
    c.setLineDash([])
    const dot = (p, r, color, outline) => {
      c.beginPath()
      c.arc(p.x, p.y, r, 0, Math.PI * 2)
      c.fillStyle = color
      c.fill()
      c.lineWidth = 2
      c.strokeStyle = outline
      c.stroke()
    }
    for (const p of points) dot(p, 4, '#1c3238', '#fff5cb')
    if (chosen < points.length) dot(points[chosen], 7, '#ff8752', '#1b2326')
    dot(screen(point), 3.1, '#ff8752', '#fff')
  }
  function locate(e, target) {
    if (!origin) return
    const box = canvas.getBoundingClientRect()
    const { chosen } = controller
    let best = -1,
      dist = 20
    const options = points.map((_, i) => i).reverse()
    if (chosen > 0) options.unshift(chosen)
    for (const i of options) {
      const p = points[i]
      const d = Math.hypot(p.x + box.left - e.clientX, p.y + box.top - e.clientY)
      if (d < dist) {
        dist = d
        best = i
      }
    }
    if (!target) return best
    if (best < 0) return false
    const axis = controller.axis,
      key = controller.path.track.keys[best]
    const p = screen(key),
      other = screen({ ...key, [axis]: key[axis] + 1 })
    const dx = other.x - p.x,
      dy = other.y - p.y
    controller.choose(best)
    drag = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      key,
      best,
      dx,
      dy,
      k: dx * dx + dy * dy,
      first: true,
    }
    target.setPointerCapture(e.pointerId)
    return true
  }
  function move(e, target) {
    if (!drag) {
      target.style.cursor = locate(e) > 0 ? 'grab' : ''
      return false
    }
    if (drag.id !== e.pointerId || drag.best === 0 || drag.k < 1) return true
    const x = e.clientX - drag.x,
      y = e.clientY - drag.y
    const delta = (x * drag.dx + y * drag.dy) / drag.k
    const next = clampValue(drag.key[controller.axis] + delta)
    target.style.cursor = 'grabbing'
    if (next !== controller.path.track.keys[drag.best][controller.axis]) {
      controller.move(drag.key.frame, next, drag.first)
      drag.first = false
    }
    return true
  }
  return {
    draw,
    press: locate,
    move,
    release: () => {
      drag = undefined
    },
  }
}
