import { circle, line, mono, rect, rng, shape, surface } from '../paint.mjs'
import { east, south } from './architecture.mjs'

// The notebook deliberately uses remembered doors, never the unexplored
// map. A stale wing is cross-hatched until the player sees it again.
export function mapPage(app) {
  const { a, get, e } = app
  const g = surface(960, 1108),
    r = rng(4133),
    n = get('size')
  const s = 848 / n,
    phase = get('found')
  const ink = '#282e2a',
    faint = '#ab9e7c',
    chalk = '#b23924'
  const side = get('sideB'),
    racing = get('budget') > 0
  const code = String(get('floorCode')).padStart(4, '0')
  rect(g, 0, 0, 960, 1108, '#e5dcc3')
  for (let i = 0; i < 27000; i++)
    rect(g, r() * 960, r() * 1108, r() * 3, 1, r() < 0.5 ? '#12090009' : '#fffced25')
  mono(g, side ? 'SIDE B  /  ERASE HEAD' : 'PLAN  /  LEVEL −1', 54, 53, 34, ink)
  mono(g, '№ ' + code, 903, 53, 32, ink, 'right')
  g.save()
  g.translate(56, 112)
  for (let i = 0; i <= n; i++) {
    line(
      g,
      [
        [i * s, 0],
        [i * s, 848],
      ],
      '#bfb59a',
      1,
    )
    line(
      g,
      [
        [0, i * s],
        [848, i * s],
      ],
      '#bfb59a',
      1,
    )
  }
  function door(x, y, d, b, c) {
    const fx = east[d],
      fy = south[d]
    const tx = x + fx * s * 0.47,
      ty = y + fy * s * 0.47
    const wall = (from, to) =>
      line(
        g,
        [
          [tx - fy * s * from, ty + fx * s * from],
          [tx - fy * s * to, ty + fx * s * to],
        ],
        c,
        n === 8 ? 4 : 3,
      )
    if (b) {
      wall(-0.47, -0.23)
      wall(0.23, 0.47)
    } else wall(-0.47, 0.47)
  }
  for (let i = 0; i < n * n; i++) {
    if (!a['cell.visited'][i]) continue
    const x = ((i % n) + 0.5) * s,
      y = (Math.floor(i / n) + 0.5) * s
    const old = a['cell.epoch'][i] !== phase
    rect(g, x - s * 0.49, y - s * 0.49, s * 0.98, s * 0.98, old ? '#c3ba9a6a' : '#faf2d8')
    if (old)
      for (let k = -0.4; k <= 0.4; k += 0.2) {
        line(
          g,
          [
            [x + s * k, y + s * 0.42],
            [x + s * 0.42, y + s * k],
          ],
          '#8f806b65',
          1.8,
        )
        line(
          g,
          [
            [x + s * k, y - s * 0.42],
            [x - s * 0.42, y + s * k],
          ],
          '#8f806b65',
          1.8,
        )
      }
    for (let d = 0; d < 4; d++)
      door(x, y, d, a['cell.remembered'][i] & (1 << d), old ? '#847960' : ink)
    if (i === get('home')) {
      rect(g, x - s * 0.3, y - s * 0.28, s * 0.6, s * 0.56, null, 1, '#15664b', 3)
      line(
        g,
        [
          [x, y - s * 0.26],
          [x, y + s * 0.26],
        ],
        '#15664b',
        3,
      )
    }
    const note = a['cell.note'][i]
    if (note) {
      circle(g, x + s * 0.21, y - s * 0.21, s * 0.195, '#efe3cc', chalk, 2)
      mono(g, String(note), x + s * 0.21, y - s * 0.21, Math.min(23, s * 0.28), chalk, 'center')
      const d = a['cell.facing'][i]
      line(
        g,
        [
          [x, y],
          [x + east[d] * s * 0.29, y + south[d] * s * 0.29],
        ],
        chalk,
        3,
      )
    }
  }
  for (const [index, room] of a.reels.entries()) {
    if (!(get('taken') & (1 << index))) continue
    const x = ((room % n) + 0.5) * s,
      y = (Math.floor(room / n) + 0.5) * s
    mono(g, ['I', 'II', 'III'][index], x, y, s * 0.4, '#7c3e2d', 'center')
  }
  if (side) {
    // Show held seams outside explored rooms without revealing their
    // other doors. The red pencil follows the actual erased history.
    for (let i = 0; i < n * n; i++) {
      const x = ((i % n) + 0.5) * s,
        y = (Math.floor(i / n) + 0.5) * s
      if (e.burned(i)) {
        rect(g, x - 0.43 * s, y - 0.43 * s, 0.86 * s, 0.86 * s, '#704036df')
        for (const sign of [-1, 1])
          line(
            g,
            [
              [x - 0.24 * s, y - 0.24 * s * sign],
              [x + 0.24 * s, y + 0.24 * s * sign],
            ],
            '#ffac8c',
            Math.max(3, 0.042 * s),
          )
      }
      for (const d of [0, 1]) {
        if (!(a.held[i] & (1 << d))) continue
        const dx = east[d] * s,
          dy = south[d] * s
        const ink = '#06725d'
        line(
          g,
          [
            [x, y],
            [x + dx, y + dy],
          ],
          ink,
          Math.max(5, 0.101 * s),
        )
        for (const t of [0, 1]) circle(g, x + t * dx, y + t * dy, 0.09 * s, '#fffada', ink, 3)
      }
    }
    const booth = get('inkRoom')
    if (booth >= 0) {
      const x = ((booth % n) + 0.5) * s,
        y = (Math.floor(booth / n) + 0.5) * s
      circle(g, x, y, 0.33 * s, '#77452e')
      mono(g, 'M', x, y, s * 0.41, '#ffe9b8', 'center')
    }
    const gold = get('gold')
    if (racing && gold >= 0 && get('goldAt') < 0 && !e.burned(gold)) {
      const x = ((gold % n) + 0.5) * s,
        y = (Math.floor(gold / n) + 0.5) * s
      circle(g, x, y, s * 0.269, '#f8cb4c', '#513910', 3)
      mono(g, '★', x, y, s * 0.36, '#543400', 'center')
    }
    if (e.canRewind()) {
      const fork = a['frames.room'][get('forkAt')]
      const x = ((fork % n) + 0.5) * s,
        y = (Math.floor(fork / n) + 0.5) * s
      circle(g, x, y, 0.33 * s, null, '#0e755f', 4)
      mono(g, '«', x, y, 0.45 * s, '#004731', 'center')
    }
  }
  const i = get('here')
  g.translate(((i % n) + 0.5) * s, (Math.floor(i / n) + 0.5) * s)
  g.rotate(get('facing') * Math.PI * 0.5)
  const k = s * 0.31
  shape(
    g,
    [
      [0, -k],
      [-k * 0.88, k],
      [0, k * 0.54],
      [k * 0.88, k],
    ],
    chalk,
    '#fbedd1',
    2,
  )
  g.restore()
  mono(g, '▲ You    ▥ Lift    ① Chalk', 56, 1010, 31, ink)
  mono(
    g,
    racing
      ? '✕ Erased   « Rewind   ★ Master   ━ Held'
      : side
        ? 'Green lines mark held doors'
        : 'Hatching marks old passages',
    56,
    1063,
    racing ? 27 : 29,
    '#67583d',
  )
  return g.canvas
}
