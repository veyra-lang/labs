import { circle, gradient, glow, line, shape } from '../paint.mjs'

// A cutaway follows the very same height samples as the droplets.
// The gold tear hangs from the next root. After casting, the white
// stream records the bank the player actually chose.
export function bank(app, u, v, width, time) {
  const { g, e, get } = app
  const ridge = get('ridge'),
    flow = get('effect')
  const target = flow === 1 || get('goal') === 2 ? get('targetBank') : get('slope')
  if (ridge) {
    const sample = t => [u(t), v(e.heightAt(t))]
    const path = Array.from({ length: 41 }, (_, j) => sample(((j - 20) * 0.77) / 20))
    shape(g, path, gradient(g, u(-0.77), v(0), u(0.77), v(0), '#224952', '#42827a', '#1a394f'))
    for (let i = 0; i < 40; i += 2) {
      const t = ((i - 20) * 0.77) / 20
      const end = [u(t + 0.035), v(0.012)]
      shape(g, [path[i], end, path[i + 1]], i % 4 ? '#0c305161' : '#7fc4af47')
    }
    line(g, path, '#decc9b', 2.4)
    const cap = path.slice(17, 24)
    shape(g, [...cap, [u(0.032), v(0.38)], [u(-0.02), v(0.42)], [u(-0.073), v(0.36)]], '#efe7c6')
    if (get('peaks') > 1) line(g, path.slice(10, 30), '#b2f6ff', 3)
  }
  if (get('goal') !== 1 && flow !== 1) return
  for (const arrow of !flow && e.chooseBank() ? [target, -target] : [target]) {
    const x = u(0.784 * arrow),
      y = v(0.49),
      r = Math.max(7, width * 0.034)
    glow(g, x, y, r * 3.1, '#ffd56d93')
    shape(
      g,
      [
        [x, y - r * 1.41],
        [x + r * 0.75, y],
        [x, y + r * 0.73],
        [x - r * 0.75, y],
      ],
      '#ffd675',
      '#fff3b7',
      1.8,
    )
    if (!flow)
      for (let k = 0; k < 6; k++) {
        const f = (time * 0.57 + k / 6) % 1
        const t = target * (0.13 + f * 0.58)
        const z = e.heightAt(t) + 0.15 + 0.04 * Math.sin(f * 3.1416)
        circle(g, u(t), v(z), Math.max(1.7, 0.009 * width), k % 2 ? '#fff5b4' : '#81f1ed')
      }
  }
}

export function tracer(g, points, r) {
  const [x, y] = points[0]
  const end = points.find(p => Math.hypot(p[0] - x, p[1] - y) > r * 0.227) ?? points[5]
  const a = Math.atan2(end[1] - y, end[0] - x)
  const d = Math.min(13, r * 0.093)
  glow(g, x, y, d * 2.7, '#ffd569cf')
  circle(g, x, y, d, '#ffb239', '#fff3ca', 2.4)
  g.save()
  g.translate(...end)
  g.rotate(a)
  shape(
    g,
    [
      [d * 0.87, 0],
      [-d, -d * 0.79],
      [-d * 0.58, 0],
      [-d, d * 0.79],
    ],
    '#fff6c1',
    '#b98d45',
    1.3,
  )
  g.restore()
  circle(g, ...points.at(-1), d * 0.58, '#113242', '#fcf5dd', 1.8)
}
