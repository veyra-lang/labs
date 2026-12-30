import { circle, glow, line, mono, rect, shape } from '../paint.mjs'
const ink = '#36291b',
  paper = '#f8e7bd',
  sea = '#115c59',
  warning = '#a53823'
const point = (x, y) => [x * 500, y * 500]

function boat(g, [x, y], heading, paint, active, clock, large) {
  g.save()
  g.translate(x, y)
  g.rotate(heading)
  const scale = large ? 1.18 : 0.82
  g.scale(scale, scale)
  if (active) {
    for (const sign of [-1, 1]) {
      const wake = []
      for (let i = 0; i < 13; i++)
        wake.push([-9 - 2 * i, sign * (3 + i * 0.55 + Math.sin(i + clock * 7) * 1.5)])
      line(g, wake, '#fffada', 2.4)
    }
  }
  shape(
    g,
    [
      [-10, -6],
      [5, -6],
      [15, 0],
      [5, 6],
      [-10, 6],
    ],
    paint,
    ink,
    1.8,
  )
  rect(g, -6, -3.6, 8, 7.2, paper, 1, ink, 1)
  rect(g, 0, -2.5, 2, 5, ink)
  circle(g, 8, 0, 1.75, '#ffd267')
  g.restore()
}

// The crossed ghost is where the first course put the boat at the
// third observation. The actual change appears only after all three locks.
export function routeMap(app) {
  const { g, e, a, get } = app
  const report = get('report'),
    corrected = report === 4,
    listening = report === 3
  const underway = !!get('sailing'),
    safe = !!get('rescued')
  const sight = i => point(a['fix.x'][i], a['fix.y'][i])
  const p0 = sight(0),
    p1 = sight(1),
    p2 = corrected ? sight(2) : p1
  const predicted = point(get('estimatedX'), get('estimatedY'))
  const start = point(e.portX(), e.portY()),
    origin = point(e.baseX(), e.baseY())
  const target = t => point(e.projectedX(t), e.projectedY(t))
  const marker = target(get('forecast'))
  const good = get('aligned') && (!corrected || e.viable())
  const col = good ? sea : warning
  // Anchor labels away from the corrected intercept and all previous fixes.
  const occupied = [
    [p0, 9, 9],
    [p1, 9, 9],
    [p2, 9, 9],
    [marker, 25, 25],
    [predicted, 10, 10],
    [origin, 15, 15],
    [[432, 226], 36, 37],
  ]
  const fix = ([x, y], name) => {
    const w = name.length * 6 + 5
    let best = Infinity,
      xx = x,
      yy = y
    for (const [dx, dy] of [
      [-25, -21],
      [25, -21],
      [-25, 21],
      [25, 21],
      [0, 32],
      [0, -32],
      [-42, 0],
      [42, 0],
      [-45, -26],
      [45, 26],
    ]) {
      const u = x + dx,
        v = y + dy
      let score = (dx * dx + dy * dy) / 1000
      for (const [[a, b], rw, rh] of occupied) {
        const ox = rw + w + 3 - Math.abs(a - u),
          oy = rh + 15 - Math.abs(b - v)
        if (ox > 0 && oy > 0) score += ox * oy
      }
      if (score < best) {
        best = score
        xx = u
        yy = v
      }
    }
    const distance = Math.hypot(x - marker[0], y - marker[1])
    if (listening || distance > 20) {
      line(
        g,
        [
          [x, y],
          [xx, yy],
        ],
        ink,
        1.3,
      )
      circle(g, x, y, 6, paper, ink, 2.1)
    }
    rect(g, xx - w, yy - 12, 2 * w, 24, paper, 2, ink, 0.9)
    mono(g, name, xx, yy, 18, ink, 'center')
    occupied.push([[xx, yy], w, 12])
  }
  g.save()
  g.lineJoin = 'round'
  if (report >= 3) {
    g.setLineDash([4.5, 5])
    line(g, [p1, predicted], warning, 2.8)
    g.setLineDash([])
    const [x, y] = predicted
    for (const sign of [-1, 1])
      line(
        g,
        [
          [x - 7, y + 7 * sign],
          [x + 7, y - 7 * sign],
        ],
        warning,
        2,
      )
  }
  const route = corrected ? [p0, p1, p2] : [p0, p1]
  line(g, route, paper, 7)
  line(g, route, ink, 3)
  if (!listening) {
    g.setLineDash([8, 6])
    line(g, [p2, target(14)], warning + 'c0', 2.5)
    circle(g, ...origin, e.radius() * 500, null, col, 2.4)
    g.setLineDash([])
  }
  if (report >= 3 && get('departure')) {
    const end = point(get('launchX'), get('launchY'))
    line(g, [start, end], '#46ad8e', 4)
    circle(g, ...start, 6, sea, paper, 2)
  }
  if (!listening) {
    line(g, [origin, marker], sea, 2.8)
    if (!underway && !safe) {
      circle(g, ...marker, 16, paper, col, 3)
      circle(g, ...marker, 6, col)
      for (const s of [-1, 1]) {
        line(
          g,
          [
            [marker[0] + s * 11, marker[1]],
            [marker[0] + s * 26, marker[1]],
          ],
          col,
          2,
        )
        line(
          g,
          [
            [marker[0], marker[1] + s * 11],
            [marker[0], marker[1] + s * 26],
          ],
          col,
          2,
        )
      }
    }
  }
  const hull = point(e.hullX(), e.hullY())
  const to = listening
    ? point(get('launchX'), get('launchY'))
    : underway || safe
      ? point(get('markX'), get('markY'))
      : marker
  const from = listening ? start : origin
  const heading = Math.atan2(to[1] - from[1], to[0] - from[0])
  if (underway || safe) {
    const ship = target(get('sailed'))
    if (safe) {
      const size = 20 + Math.sin(app.time * 3) * 3
      glow(g, ...ship, size * 2, '#44e8bf91')
      circle(g, ...ship, size, null, sea, 2.4)
      circle(g, ...ship, size + 5, null, sea + '85', 1.8)
    } else {
      line(g, [p2, ship], warning, 3.8)
      boat(g, ship, Math.atan2(get('vy'), get('vx')), warning, true, app.time, false)
      line(g, [origin, hull], '#194e48', 4.4)
    }
  }
  boat(
    g,
    hull,
    heading,
    sea,
    underway || (listening && get('departure') && e.progress() < 1),
    app.time,
    true,
  )
  fix(p0, 'I')
  fix(p1, 'II')
  if (corrected) fix(p2, 'III')
  const text = corrected
    ? safe
      ? 'RESCUED'
      : underway
        ? 'ON COURSE'
        : 'III · NEW COURSE'
    : listening
      ? 'III · LISTEN'
      : 'II · FIRST COURSE'
  rect(g, 142, 443, 216, 39, paper + 'f5', 3, ink, 1.4)
  mono(g, text, 250, 462, 18, col, 'center')
  g.restore()
}
