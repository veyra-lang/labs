import { routeMap } from './course.mjs'
import { circle, gradient, line, mono, rect, shape, txt } from '../paint.mjs'

const ink = '#36291b',
  paper = '#f2dda8',
  cyan = '#79f7cd',
  orange = '#ffc171',
  rust = '#98391e'
const degrees = angle =>
  String(Math.round((angle * 180) / Math.PI + 360) % 360).padStart(3, '0') + '°'
export const minutes = t => {
  const ticks = Math.round(t * 60)
  return String(Math.floor(ticks / 60)).padStart(2, '0') + ':' + String(ticks % 60).padStart(2, '0')
}

export function navigatorPanel(app, screw) {
  const { g, e, a, get } = app
  const corrected = get('report') === 4
  const eta = get('sailing') ? get('sailed') : get('forecast')
  rect(
    g,
    0,
    0,
    500,
    500,
    gradient(g, 0, 0, 0, 500, '#605342', '#30291f', '#514334'),
    17,
    '#17130e',
    4,
  )
  rect(g, 5, 5, 490, 490, null, 14, '#968365', 1)
  for (const x of [18, 482]) for (const y of [18, 482]) screw(g, x, y, 7)
  mono(g, 'INTERCEPT', 42, 42, 23, paper)
  mono(g, corrected ? 'REPORT  III' : 'REPORT  II', 453, 42, 20, paper, 'right')
  rect(g, 30, 69, 440, 217, '#181410', 12, '#8e7c56', 2)
  rect(g, 38, 77, 424, 201, gradient(g, 40, 70, 40, 280, '#0e2426', '#1b4241', '#07191d'), 9)
  const px = t => 61 + t * 27,
    py = d => 249 - d * (e.pace() > 0.07 ? 131 : 161)
  if (corrected) {
    const limit = px(e.reachLimit())
    rect(g, limit, 84, 439 - limit, 165, '#bc40275e')
    line(
      g,
      [
        [limit, 85],
        [limit, 249],
      ],
      '#ffac8c',
      1.8,
    )
    mono(g, 'LIMIT', limit + 7, 228, 14, '#ffb896')
  }
  for (let i = 0; i < 8; i++) {
    const x = px(i * 2)
    line(
      g,
      [
        [x, 90],
        [x, 249],
      ],
      '#b1d9a432',
      1.25,
    )
    mono(g, String(i * 2), x, 262, 14, '#cedeaf', 'center')
  }
  for (let i = 0; i < 5; i++)
    line(
      g,
      [
        [61, py(i * 0.2)],
        [439, py(i * 0.2)],
      ],
      '#b1d9a432',
      1.25,
    )
  const path = []
  for (let j = 0; j <= 56; j++) {
    const t = j / 4
    path.push([px(t), py(e.distanceAt(t))])
  }
  line(g, path, orange, 3)
  line(
    g,
    [
      [61, py(0)],
      [439, py(e.rangeAt(14))],
    ],
    cyan,
    3,
  )
  const x = px(eta)
  line(
    g,
    [
      [x, 85],
      [x, 249],
    ],
    '#fffcd9',
    2,
  )
  circle(g, x, py(e.rangeAt(eta)), 5, cyan)
  circle(g, x, py(e.distanceAt(eta)), 5, orange)
  mono(g, '+' + minutes(eta), 63, 109, 24, '#ffffeb')
  for (let i = 0; i < 43; i++) rect(g, 44, 80 + i * 4.4, 410, 1, '#03120c36')
  mono(g, 'Cutter range', 34, 311, 17, cyan)
  mono(g, 'Target distance', 465, 311, 17, orange, 'right')
  const rows = ['Time', 'A', 'B', 'C']
  const col = [88, 195, 309, 419]
  for (let j = 0; j < 4; j++) mono(g, rows[j], col[j], 352, 17, paper, 'center')
  for (let which = 0; which < (corrected ? 3 : 2); which++) {
    const y = corrected ? 379 + which * 31 : 390 + which * 39
    rect(g, 35, y - 16, 430, 33, which ? '#30251d' : '#3e3022')
    mono(g, ['00:00', '06:00', '09:00'][which], col[0], y, 18, paper, 'center')
    for (let i = 0; i < 3; i++)
      mono(
        g,
        degrees(
          a[
            which === 1 && corrected
              ? 'station.middle'
              : which
                ? 'station.azimuth'
                : 'station.previous'
          ][i],
        ),
        col[i + 1],
        y,
        20,
        which ? '#fff5d5' : '#d7c499',
        'center',
      )
  }
  const aligned = get('aligned')
  const status = corrected
    ? 'FUEL ' +
      e.demand(eta).toFixed(2) +
      ' / ' +
      get('fuel').toFixed(2) +
      ' · FOG ' +
      minutes(e.closeIn())
    : aligned
      ? 'RANGES MATCH'
      : get('margin') > 0
        ? 'ADD TIME'
        : 'REDUCE TIME'
  mono(g, status, 250, 469, 19, aligned ? cyan : paper, 'center')
}

export function driftChart(app) {
  const { g, e, a, get } = app
  if (get('report') === 0) return
  if (get('turning') && get('report') >= 2) {
    routeMap(app)
    return
  }
  g.save()
  g.setLineDash([6, 8])
  for (let i = 0; i < 3; i++) {
    const x = a['station.x'][i] * 500,
      y = a['station.y'][i] * 500,
      d = a['station.previous'][i]
    line(
      g,
      [
        [x, y],
        [x + 690 * Math.sin(d), y - 690 * Math.cos(d)],
      ],
      '#473c2878',
      1.75,
    )
  }
  g.restore()
  if (get('report') !== 2) return
  const start = [e.portX() * 500, e.portY() * 500]
  const before = [a['fix.x'][0] * 500, a['fix.y'][0] * 500]
  const at = [a['fix.x'][1] * 500, a['fix.y'][1] * 500]
  const future = [get('aheadX') * 500, get('aheadY') * 500]
  const aligned = !!get('aligned')
  const end = [at[0] + get('vx') * 7000, at[1] + get('vy') * 7000]
  line(g, [before, at], ink, 2.4)
  g.setLineDash([6, 6])
  line(g, [at, end], rust, 3)
  circle(g, ...start, e.radius() * 500, null, aligned ? '#097548' : '#205665', 3.3)
  g.setLineDash([])
  for (const [j, point] of [before, at].entries()) {
    circle(g, ...point, 6, j ? ink : paper, ink, 2)
    mono(g, j ? 'II' : 'I', point[0] - 7, point[1] - 14, 18, ink, 'right')
  }
  line(g, [start, future], aligned ? '#1a6944' : '#254a62', 2.4)
  const [x, y] = start
  shape(
    g,
    [
      [x - 14, y - 4],
      [x + 14, y - 4],
      [x + 8, y + 7],
      [x - 8, y + 7],
    ],
    '#1b4e56',
    ink,
    2,
  )
  rect(g, x - 6, y - 13, 12, 8, paper, 0, ink, 1.8)
  const hue = aligned ? '#1d6e47' : rust
  const [tx, ty] = future
  circle(g, tx, ty, 16, paper, hue, 3)
  circle(g, tx, ty, 7, hue)
  for (const sign of [-1, 1]) {
    line(
      g,
      [
        [tx + sign * 11, ty],
        [tx + sign * 26, ty],
      ],
      hue,
      2,
    )
    line(
      g,
      [
        [tx, ty + sign * 11],
        [tx, ty + sign * 26],
      ],
      hue,
      2,
    )
  }
  rect(g, 153, 444, 194, 36, '#ecdbafeb', 2, ink, 1.4)
  txt(g, 'Drift +' + minutes(get('forecast')), 250, 462, 20, hue, 'center')
}
