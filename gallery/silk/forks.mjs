import { circle, ellipse, line, shape } from '../paint.mjs'

const ink = '#1c2726',
  scarlet = '#bb301f',
  paper = '#f2e7cb',
  jade = '#08645c'
const storage = 'red-thread.wind.1'
function read() {
  try {
    const value = JSON.parse(localStorage.getItem(storage))
    if (
      value &&
      Number.isInteger(value.ribbons) &&
      value.ribbons >= 0 &&
      value.ribbons <= 3 &&
      Number.isInteger(value.ticks) &&
      value.ticks > 0 &&
      value.ticks < 5500
    )
      return value
  } catch {}
  return null
}
export function records() {
  let best = read()
  return {
    finish(ribbons, seconds) {
      const ticks = Math.round(seconds * 120)
      if (!best || ribbons > best.ribbons || (ribbons === best.ribbons && ticks < best.ticks)) {
        best = { ribbons, ticks }
        try {
          localStorage.setItem(storage, JSON.stringify(best))
        } catch {}
      }
    },
    label() {
      return best
        ? 'Best ' + best.ribbons + '/3 · ' + (best.ticks / 120).toFixed(2) + ' s'
        : 'High earns ribbons. Low catches a fall.'
    },
  }
}

// Wash strokes show the wind. The grip at the end of each arm follows
// the moving anchor in Veyra. Both grips stay visible when the route changes.
export function gusts(g, t, w, h) {
  g.save()
  for (let i = 0; i < 14; i++) {
    const x = ((0.037 * t + 0.413 * i) % 1) * w * 1.35 - 0.35 * w
    const y = h * (0.137 + 0.392 * ((i * 0.516) % 1))
    const span = 90 + 60 * Math.sin(i)
    g.lineWidth = i % 3 === 0 ? 2.1 : 1.04
    g.strokeStyle = i % 2 ? '#68756855' : '#fdf7e4c4'
    g.beginPath()
    g.moveTo(x, y)
    g.bezierCurveTo(x + 0.34 * span, y - 11, x + 0.89 * span, y + 12, x + span, y)
    g.stroke()
    if (i % 3 === 0) ellipse(g, x + span * 0.73, y + 1, 7, 2.1, jade, 0.24 * Math.sin(t + i))
  }
  g.restore()
}
export function fork(g, x, y, other, upper, active, used, t, side) {
  const high = Math.min(y, other),
    low = Math.max(y, other)
  const trunk = x + 28 * side
  line(
    g,
    [
      [trunk, high - 31],
      [trunk + 13 * side, high + 33],
      [trunk - 5 * side, low - 4],
      [x, low],
    ],
    ink,
    5.6,
  )
  line(
    g,
    [
      [trunk, high - 31],
      [x, high],
    ],
    ink,
    5.3,
  )
  for (const [h, selected] of [
    [high, upper],
    [low, !upper],
  ]) {
    const swatch = h === high ? scarlet : jade
    const dir = side < 0 ? -1 : 1
    const wind = Math.sin(t * 4.25 + 0.02 * x)
    g.save()
    if (!selected) g.globalAlpha = 0.58
    if (h === high) {
      shape(
        g,
        [
          [x, h - 12],
          [x + dir * 27, h - 16],
          [x + dir * 57, h - 13 + wind * 5],
          [x + dir * 44, h - 3 + wind * 3],
          [x + dir * 58, h + 6 + wind * 5],
          [x + dir * 24, h + 2],
          [x, h + 7],
        ],
        swatch,
      )
      shape(
        g,
        [
          [x + 22 * dir, h - 13],
          [x + 27 * dir, h - 6],
          [x + 22 * dir, h + 1],
          [x + 17 * dir, h - 6],
        ],
        paper,
      )
    } else {
      for (let j = 0; j < 3; j++) {
        g.beginPath()
        g.moveTo(x + dir * 4, h + 1)
        g.quadraticCurveTo(x + dir * 23, h + 30 + j * 6, x + dir * 46, h - 4)
        g.lineWidth = 2.3
        g.strokeStyle = jade
        g.stroke()
      }
      line(
        g,
        [
          [x + 42 * dir, h - 6],
          [x + 48 * dir, h + 3],
          [x + 54 * dir, h + 13 + wind * 4],
        ],
        jade,
        3,
      )
    }
    const r = selected ? 13 : 8
    circle(g, x, h, r + 2, paper)
    circle(g, x, h, r, swatch)
    circle(g, x, h, r * 0.37, used && selected ? ink : paper)
    if (selected && active) circle(g, x, h, r + 6 + 2 * Math.sin(t * 5), null, swatch, 2.9)
    g.restore()
  }
}
export function rescue(g, get, runnerX) {
  const flash = get('netFlash')
  if (!get('reserve') && !flash) return
  const x = flash ? get('catchX') : runnerX
  const spring = flash ? 42 * Math.sin(flash * 15.3) * flash : 0
  g.save()
  g.globalAlpha = flash
    ? Math.min(1, flash * 3)
    : Math.max(0.38, Math.min(0.87, 0.41 + (get('y') - 300) / 260))
  for (let i = 0; i < 4; i++) {
    const y = 433 + i * 5
    g.beginPath()
    g.moveTo(x - 91, y)
    g.quadraticCurveTo(x, 496 + i * 9 + spring, x + 91, y)
    g.lineWidth = i === 0 ? 4.1 : 2.2
    g.strokeStyle = jade
    g.stroke()
  }
  for (let i = -1; i <= 1; i += 2) {
    circle(g, x + i * 93, 435, 6, ink)
    circle(g, x + i * 93, 435, 3.8, paper)
  }
  g.restore()
}
export function ribbon(g, x, y, remaining) {
  if (remaining <= 0) return
  const f = 1 - remaining / 0.84
  g.save()
  g.globalAlpha = 1 - f * f
  for (let i = 0; i < 9; i++) {
    const a = i * 2.39
    const u = x - (16 + 91 * f) * Math.cos(a),
      v = y - 25 - 63 * f - (13 + 39 * f) * Math.sin(a)
    ellipse(g, u, v, 8, 2.9, i % 2 ? scarlet : '#a4773e', a - f * 4)
  }
  g.restore()
}
