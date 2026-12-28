const colors = { x: '#ffa88f', y: '#9edba2', z: '#98baff' }
export function curveChart(canvas, controller) {
  const context = canvas.getContext('2d')
  let drag = null,
    transform
  function plot() {
    const { path, axis, axes, chosen, head } = controller
    const { keys } = path.track
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    const scale = Math.min(3, devicePixelRatio || 1)
    if (w < 2 || h < 2) return
    const iw = Math.round(w * scale),
      ih = Math.round(h * scale)
    if (canvas.width !== iw || canvas.height !== ih) {
      canvas.width = iw
      canvas.height = ih
    }
    const c = context
    c.setTransform(iw / w, 0, 0, ih / h, 0, 0)
    c.fillStyle = '#14171a'
    c.fillRect(0, 0, w, h)
    const min = Math.floor(Math.min(0, ...keys.flatMap(p => axes.map(k => p[k]))) - 0.2)
    const max = Math.ceil(Math.max(0.5, ...keys.flatMap(p => axes.map(k => p[k]))) + 0.2)
    const left = w < 360 ? 36 : 50,
      right = 16,
      top = 13,
      bottom = 23
    const width = w - left - right,
      height = h - top - bottom
    const last = path.last.frame
    const frame = x => Math.round((last * (x - left)) / width)
    const value = y => Math.round(20 * (max - ((y - top) * (max - min)) / height)) / 20
    const X = f => left + (width * f) / last
    const Y = v => top + (height * (max - v)) / (max - min)
    transform = drag?.space ?? { X, Y, frame, value, min, max }
    const g = transform
    c.font = '11px ui-monospace, monospace'
    c.lineWidth = 1
    c.textAlign = 'right'
    c.textBaseline = 'middle'
    c.fillStyle = '#a5adb5'
    for (const a of [g.max, 0, g.min]) {
      const y = g.Y(a)
      c.beginPath()
      c.strokeStyle = a === 0 ? '#69717a' : '#30353a'
      c.moveTo(left, y)
      c.lineTo(w - right, y)
      c.stroke()
      if (a === g.min && g.Y(a) - g.Y(0) < 13) continue
      c.fillText(String(a), left - 10, y)
    }
    for (let i = 0; i <= 4; i++) {
      const x = g.X((i * last) / 4)
      c.strokeStyle = '#30353a'
      c.beginPath()
      c.moveTo(x, top)
      c.lineTo(x, h - bottom)
      c.stroke()
      if (w < 460 && i % 2) continue
      c.textAlign = i === 4 ? 'right' : i === 0 ? 'left' : 'center'
      c.fillText(+((i * last) / 480).toFixed(2) + 's', x, h - 10)
    }
    for (const k of [...axes.filter(a => a !== axis), axis]) {
      if (k !== axis && !keys.some(p => p[k] !== 0)) continue
      c.beginPath()
      c.strokeStyle = colors[k]
      c.globalAlpha = k === axis ? 1 : 0.55
      c.lineWidth = k === axis ? 2.45 : 1.55
      c.moveTo(g.X(0), g.Y(0))
      for (let i = 1; i < keys.length; i++) {
        const p = keys[i],
          prev = keys[i - 1]
        if (p.ease === 'hold') c.lineTo(g.X(p.frame), g.Y(prev[k]))
        else {
          const n = Math.max(2, Math.ceil(((p.frame - prev.frame) / last) * w * 0.5))
          for (let j = 1; j < n; j++) {
            const t = prev.frame + ((p.frame - prev.frame) * j) / n
            c.lineTo(g.X(t), g.Y(path.at(k, t)))
          }
        }
        c.lineTo(g.X(p.frame), g.Y(p[k]))
      }
      c.stroke()
    }
    c.globalAlpha = 1
    c.lineWidth = 1.5
    c.strokeStyle = '#ff8054'
    c.beginPath()
    c.moveTo(g.X(head), 4)
    c.lineTo(g.X(head), h - bottom + 5)
    c.stroke()
    for (const [i, p] of keys.entries()) {
      const x = g.X(p.frame),
        y = g.Y(p[axis]),
        r = i === chosen ? 7 : 4.7
      c.fillStyle = i === chosen ? '#ff8054' : '#171a1f'
      c.strokeStyle = i === chosen ? '#fff' : colors[axis]
      c.beginPath()
      c.moveTo(x, y - r)
      c.lineTo(x + r, y)
      c.lineTo(x, y + r)
      c.lineTo(x - r, y)
      c.closePath()
      c.fill()
      c.stroke()
    }
    c.fillStyle = '#ff956a'
    c.beginPath()
    c.arc(g.X(head), g.Y(path.at(axis, head)), 3, 0, Math.PI * 2)
    c.fill()
  }
  const point = e => {
    const box = canvas.getBoundingClientRect()
    return { x: e.clientX - box.left, y: e.clientY - box.top }
  }
  function hit(x, y) {
    const { path, axis } = controller
    let distance = 19,
      which = -1
    for (const [i, p] of path.track.keys.entries()) {
      const d = Math.hypot(transform.X(p.frame) - x, transform.Y(p[axis]) - y)
      if (d < distance) {
        which = i
        distance = d
      }
    }
    return which
  }
  canvas.onpointerdown = e => {
    if (drag || !transform || e.button !== 0) return
    const { x, y } = point(e),
      index = hit(x, y)
    canvas.setPointerCapture(e.pointerId)
    drag = { space: transform, id: e.pointerId, index, x, y, record: true }
    if (index === -1) controller.seek(transform.frame(x))
    else controller.choose(index)
  }
  canvas.onpointermove = e => {
    if (!transform) return
    const { x, y } = point(e)
    if (!drag) {
      canvas.style.cursor = hit(x, y) >= 0 ? 'grab' : 'crosshair'
      return
    }
    if (e.pointerId !== drag.id) return
    if (drag.index === -1) {
      controller.seek(transform.frame(x))
      return
    }
    if (drag.index === 0 || (Math.hypot(x - drag.x, y - drag.y) < 2 && drag.record)) return
    canvas.style.cursor = 'grabbing'
    const { keys } = controller.path.track
    const i = drag.index,
      at = keys[i]
    const time =
      i === keys.length - 1
        ? at.frame
        : Math.max(keys[i - 1].frame + 1, Math.min(keys[i + 1].frame - 1, transform.frame(x)))
    const v = Math.max(
      Math.max(-160, transform.min),
      Math.min(Math.min(160, transform.max), transform.value(y)),
    )
    controller.move(time, v, drag.record)
    drag.record = false
  }
  canvas.onlostpointercapture =
    canvas.onpointerup =
    canvas.onpointercancel =
      e => {
        if (drag?.id !== e.pointerId) return
        drag = null
        canvas.style.cursor = ''
        plot()
      }
  return {
    plot,
    dispose() {
      canvas.onlostpointercapture =
        canvas.onpointerup =
        canvas.onpointerdown =
        canvas.onpointermove =
        canvas.onpointercancel =
          null
      drag = null
    },
  }
}
