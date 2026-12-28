import { caption, clamp, tau } from './geometry.mjs'
import { random, mix } from './surface.mjs'

// A pure function of recorded time and seed. Scrubbing back to a tick never
// depends on requestAnimationFrame frequency or hidden particle history.
export function effect(g, item, language, reduced = false) {
  const { color, dx, dy, age, duration } = item
  const p = clamp(age / duration, 0, 1)
  if (p >= 1) return
  const fade = (1 - p) ** 1.5,
    roll = random(item.seed)
  g.save()
  g.translate(item.x, item.y)
  g.strokeStyle = g.fillStyle = color
  g.lineCap = 'round'
  g.globalAlpha = fade
  if (item.effect === 'label') {
    g.font = '800 16px system-ui, sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    const text = caption(item.text ?? item.label, language, item.value)
    const y = reduced ? -16 : -16 - 32 * p
    g.strokeStyle = '#082330bb'
    g.lineWidth = 3
    g.strokeText(text, 0, y, 280)
    g.fillText(text, 0, y, 280)
  } else if (item.effect === 'ring' || item.effect === 'pulse' || reduced) {
    const pulse = item.effect === 'pulse'
    const r = reduced ? 15 : pulse ? 36 + 10 * Math.sin(tau * p) : 7 + 39 * (1 - (1 - p) ** 3)
    g.lineWidth = pulse ? 4 : 2.5
    g.beginPath()
    g.arc(0, 0, r, 0, tau)
    g.stroke()
    if (pulse) {
      const grad = g.createRadialGradient(0, 0, 0, 0, 0, r)
      grad.addColorStop(0, color + '93')
      grad.addColorStop(1, color + '00')
      g.fillStyle = grad
      g.fill()
    }
  } else {
    const trail = item.effect === 'trail',
      spark = item.effect === 'spark'
    const direction = Math.atan2(dy, dx)
    const aim = !trail && (dx !== 0 || dy !== 0)
    const n = Math.min(128, item.count)
    for (let i = 0; i < n; i++) {
      const angle = trail
        ? direction + Math.PI + (roll() - 0.5) * 1.5
        : aim
          ? direction + (roll() - 0.5) * 2.1
          : roll() * tau
      const x = Math.cos(angle),
        y = Math.sin(angle)
      const reach = trail ? 3 + roll() * 20 : 20 + roll() * (spark ? 61 : 97)
      const r = reach * (1 - (1 - p) ** 2)
      const sx = x * r + (trail ? -dx * age * 0.08 : 0)
      const sy = y * r + (trail ? -dy * age * 0.08 : spark ? 0 : 42 * p * p)
      const size = (0.6 + roll() * 2.2) * (1 - p * 0.45)
      g.globalAlpha = fade * (0.5 + 0.5 * roll())
      if (trail) {
        g.lineWidth = 1.1
        g.beginPath()
        g.arc(sx, sy, size, 0, tau)
        g.stroke()
      } else if (spark) {
        g.lineWidth = size
        g.beginPath()
        g.moveTo(sx, sy)
        g.lineTo(sx + x * 8 * fade, sy + y * 8 * fade)
        g.stroke()
      } else {
        g.fillStyle = mix(color, roll() * 0.5 - 0.25)
        g.save()
        g.translate(sx, sy)
        g.rotate(angle + p * 4)
        g.fillRect(-size, -size * 0.5, size * 2.7, size)
        g.restore()
      }
    }
  }
  g.restore()
}
