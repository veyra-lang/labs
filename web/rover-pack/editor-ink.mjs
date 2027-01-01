// A pending stroke is never a save. The driver can undo a stroke, finish
// the loop with points, change its smoothing or discard it in one tap.
import { lengthOf } from './editor-line.mjs'
import { draw, drawNew, prove, WHY } from './editor-edits.mjs'

export const paper = () => ({ strokes: [], future: [], smooth: 0, section: false })
const gap = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)

export function plot(draft, now) {
  draft.ready = null
  draft.closed = false
  const points = draft.strokes.flat()
  const size = lengthOf(points)
  const first = points[0],
    last = points.at(-1)
  const count = Math.max(0, points.length)
  if (!count)
    return draft.section ? 'Draw between two spots on the road' : 'Draw freely or tap to add points'
  if (count < 3 || size < 14) return 'Keep drawing to form a loop'
  if (count > 8000 || size > 1800) return 'Too much detail. Undo the last stroke.'
  draft.closed = gap(first, last) < Math.min(9, size * 0.1)
  const result = draft.section ? draw(now, points, true) : drawNew(now.sketch, points, draft.smooth)
  if (result.no) return WHY[result.no] || 'Widen the bends'
  const { stop } = prove(result)
  if (stop) return stop.text
  draft.ready = result
  return (
    Math.round(result.line.length) +
    ' m · ' +
    result.sketch.points.length +
    ' points' +
    (draft.section ? '' : draft.closed ? ' · Loop closed' : ' · Ends joined')
  )
}

export function ink(ctx, draft, stroke, screen, width, height) {
  const line = draft.strokes.flat()
  if (stroke) line.push(...stroke)
  ctx.save()
  if (!draft.section) {
    ctx.fillStyle = '#08161dd7'
    ctx.fillRect(0, 0, width, height)
    const grid = 32
    ctx.fillStyle = '#a5ced44f'
    for (let y = (height / 2) % grid; y < height; y += grid)
      for (let x = (width / 2) % grid; x < width; x += grid) ctx.fillRect(x - 1, y - 1, 1.8, 1.8)
  }
  if (!line.length) {
    ctx.restore()
    return
  }
  const path = (points, color, wide, dash = [], close = false) => {
    ctx.beginPath()
    for (const q of points) {
      const p = screen(q)
      ctx.lineTo(p.x, p.y)
    }
    if (close) ctx.closePath()
    ctx.setLineDash(dash)
    ctx.lineWidth = wide
    ctx.strokeStyle = color
    ctx.stroke()
  }
  const dot = (p, r, fill, stroke) => {
    ctx.beginPath()
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2)
    ctx.fillStyle = fill
    ctx.fill()
    ctx.strokeStyle = stroke
    ctx.lineWidth = 2
    ctx.stroke()
  }
  const show = !stroke && draft.ready && !draft.section
  const acid = '#ebff00'
  const first = screen(line[0]),
    last = screen(line.at(-1))
  if (!draft.section && line.length > 2) path([line.at(-1), line[0]], '#f9f7ee93', 2, [4, 5])
  path(line, '#081416', show ? 4 : 8)
  path(line, show ? '#fefee299' : acid, show ? 2 : 4)
  if (show) {
    const { line: lap } = draft.ready
    const points = Array.from(lap.x, (x, i) => ({ x, z: lap.z[i] }))
    path(points, '#101314', 8, [], true)
    path(points, acid, 4, [], true)
    for (const p of draft.ready.sketch.points) dot(screen(p), 3.5, '#fefef3', '#0b1b23')
  }
  const near = Math.hypot(last.x - first.x, last.y - first.y) < 25 && line.length > 3
  dot(first, near ? 13 : 8, near ? acid : '#102025', '#ebff00')
  if (!near) dot(last, 5, '#fff', '#111')
  ctx.restore()
}
