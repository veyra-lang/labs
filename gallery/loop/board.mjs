// A circuit board made by code: solder mask, copper traces at 45 degrees,
// chips, vias and printed labels. The traces are kept, so light can run on them.
import { random } from '../juice.mjs'

const copper = '#b8793a'
export function route(w, h, seed = 5, count = 34) {
  const r = random(seed),
    grid = 18,
    lines = []
  for (let i = 0; i < count; i++) {
    let x = Math.round((r() * w) / grid) * grid,
      y = Math.round((r() * h) / grid) * grid
    let dir = Math.floor(r() * 8)
    const points = [[x, y]]
    const turns = 3 + Math.floor(r() * 4)
    for (let k = 0; k < turns; k++) {
      const step = grid * (2 + Math.floor(r() * 9)),
        a = (dir * Math.PI) / 4
      const long = dir % 2 ? step * Math.SQRT2 : step
      x += Math.cos(a) * long
      y += Math.sin(a) * long
      points.push([Math.round(x), Math.round(y)])
      dir = (dir + (r() < 0.5 ? 1 : 7)) % 8
    }
    let length = 0
    const marks = [0]
    for (let k = 1; k < points.length; k++)
      marks.push(
        (length += Math.hypot(points[k][0] - points[k - 1][0], points[k][1] - points[k - 1][1])),
      )
    lines.push({ points, marks, length, pace: 60 + r() * 130, from: r() * 900 })
  }
  return lines
}
export function along(line, s) {
  let k = 1
  while (k < line.marks.length - 1 && line.marks[k] < s) k++
  const [ax, ay] = line.points[k - 1],
    [bx, by] = line.points[k],
    f = (s - line.marks[k - 1]) / Math.max(1, line.marks[k] - line.marks[k - 1])
  return [ax + (bx - ax) * f, ay + (by - ay) * f]
}
function trace(g, points) {
  g.beginPath()
  points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)))
}
export function chip(g, x, y, w, h, label, { pins = 8, ink = '#d9e8dd' } = {}) {
  g.save()
  g.shadowColor = '#000b'
  g.shadowBlur = 18
  g.shadowOffsetY = 9
  g.fillStyle = '#c7ccc4'
  for (let i = 0; i < pins; i++) {
    const px = x + ((i + 0.5) * w) / pins - 3
    g.fillRect(px, y - 7, 6, h + 14)
  }
  g.shadowColor = 'transparent'
  const body = g.createLinearGradient(x, y, x, y + h)
  body.addColorStop(0, '#34383a')
  body.addColorStop(0.08, '#212527')
  body.addColorStop(1, '#0f1213')
  g.fillStyle = body
  g.beginPath()
  g.roundRect(x, y, w, h, 4)
  g.fill()
  g.strokeStyle = '#5b6365'
  g.lineWidth = 1
  g.stroke()
  g.fillStyle = '#0a0c0d'
  g.beginPath()
  g.arc(x + 11, y + h / 2, 4, 0, 7)
  g.fill()
  if (label) {
    g.fillStyle = ink
    g.font = '600 12px Plex,monospace'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(label, x + w / 2 + 5, y + h / 2 + 1)
  }
  g.restore()
}
export function paintBoard(g, w, h, lines, { seed = 5, parts = 7 } = {}) {
  const r = random(seed + 99)
  const mask = g.createLinearGradient(0, 0, w * 0.4, h)
  mask.addColorStop(0, '#0f5a49')
  mask.addColorStop(0.45, '#0a3b35')
  mask.addColorStop(1, '#061f22')
  g.fillStyle = mask
  g.fillRect(0, 0, w, h)
  // A lamp above the bench.
  const lamp = g.createRadialGradient(w * 0.24, -h * 0.1, 10, w * 0.24, -h * 0.1, w * 0.75)
  lamp.addColorStop(0, '#ffe2a245')
  lamp.addColorStop(0.5, '#ffc56a14')
  lamp.addColorStop(1, '#ffc56a00')
  g.fillStyle = lamp
  g.fillRect(0, 0, w, h)
  g.lineCap = g.lineJoin = 'round'
  for (const { points } of lines) {
    trace(g, points)
    g.strokeStyle = '#04191799'
    g.lineWidth = 8
    g.stroke()
    g.strokeStyle = '#125546'
    g.lineWidth = 5
    g.stroke()
    g.strokeStyle = '#2a8468a8'
    g.lineWidth = 1.2
    g.stroke()
    for (const [x, y] of [points[0], points.at(-1)]) {
      g.fillStyle = copper
      g.beginPath()
      g.arc(x, y, 6.5, 0, 7)
      g.fill()
      g.fillStyle = '#ffd99a'
      g.beginPath()
      g.arc(x - 1.5, y - 1.5, 2.6, 0, 7)
      g.fill()
      g.fillStyle = '#071413'
      g.beginPath()
      g.arc(x, y, 2.4, 0, 7)
      g.fill()
    }
  }
  const letters = 'RCULQ'
  for (let i = 0; i < parts * 3; i++) {
    const x = r() * w,
      y = r() * h,
      turn = r() < 0.5
    g.save()
    g.translate(x, y)
    if (turn) g.rotate(Math.PI / 2)
    g.shadowColor = '#0009'
    g.shadowBlur = 5
    g.shadowOffsetY = 3
    g.fillStyle = '#cfd2ca'
    g.fillRect(-13, -5, 26, 10)
    g.shadowColor = 'transparent'
    g.fillStyle = ['#1c1f20', '#7d5b37', '#2c3e63'][i % 3]
    g.fillRect(-8, -5, 16, 10)
    g.fillStyle = '#ffffff30'
    g.fillRect(-8, -5, 16, 2)
    g.fillStyle = '#d8ead9a0'
    g.font = '500 9px Plex,monospace'
    g.textAlign = 'center'
    g.fillText(letters[i % 5] + (10 + Math.floor(r() * 80)), 0, 18)
    g.restore()
  }
  const edge = g.createRadialGradient(
    w / 2,
    h * 0.46,
    h * 0.3,
    w / 2,
    h / 2,
    Math.hypot(w, h) * 0.58,
  )
  edge.addColorStop(0, '#02080a00')
  edge.addColorStop(1, '#02080ad8')
  g.fillStyle = edge
  g.fillRect(0, 0, w, h)
}
// Small lights that run along the traces. power goes from 0 to 1.
export function currents(g, lines, t, power = 0.4) {
  g.save()
  g.globalCompositeOperation = 'lighter'
  lines.forEach((line, i) => {
    if (i % 5 > 1 + power * 4) return
    const lap = line.length + 340,
      s = (line.from + t * line.pace * (0.7 + power)) % lap
    g.fillStyle = i % 3 === 0 ? '#86cbff' : i % 3 === 1 ? '#81f3bd' : '#ffcd78'
    // Two lights on every trace, each with a tail that fades.
    for (const head of [s, (s + lap / 2) % lap])
      for (let k = 0; k < 13; k++) {
        const at = head - k * 8
        if (at < 0 || at > line.length) continue
        const [x, y] = along(line, at)
        g.globalAlpha = (0.62 - k * 0.045) * (0.55 + power / 2)
        g.beginPath()
        g.arc(x, y, k ? 4 - k * 0.2 : 5.5, 0, 7)
        g.fill()
      }
  })
  g.restore()
}
