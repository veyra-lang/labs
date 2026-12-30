import { bank as guardianBank } from './bank.mjs'
import { circle, gradient, glow, line, shape, rect, clamp } from '../paint.mjs'

// A miniature cutaway of the ridge. The stream and lightning both follow
// exact Veyra samples. The glow only decorates paths that conducted.
export function channel(app, box, time) {
  const { g, a, e, get } = app
  const { x, y, width, height } = box
  const u = t => x + width * (0.5 + t * 0.49)
  const v = t => y - height * t * 0.66
  const ridge = get('ridge'),
    flow = get('effect'),
    light = get('lit')
  const awake = flow === 2
  const fade = gradient(
    g,
    0,
    y - height,
    0,
    y + height * 0.14,
    '#011e2700',
    '#031d2b88',
    '#051523db',
  )
  shape(
    g,
    [
      [x - width * 0.025, y],
      [x, y - height * 0.4],
      [x + width * 0.2, y - height * 0.76],
      [x + width * 0.34, y - height * 0.72],
      [x + width * 0.5, y - height],
      [x + width * 0.75, y - height * 0.72],
      [x + width, y - height * 0.49],
      [x + width * 1.02, y],
      [x + width * 0.84, y + height * 0.12],
      [x + width * 0.15, y + height * 0.12],
    ],
    fade,
  )
  line(
    g,
    [
      [u(-1), y],
      [u(-0.74), y + height * 0.083],
      [u(0), y + height * 0.12],
      [u(0.73), y + height * 0.083],
      [u(1), y],
    ],
    '#b5945996',
    1.25,
  )
  line(
    g,
    [
      [u(-0.83), y + height * 0.09],
      [u(0), y + height * 0.15],
      [u(0.86), y + height * 0.09],
    ],
    '#efdaac5c',
    1,
  )
  for (const s of [-1, 1]) {
    shape(
      g,
      [
        [u(0.15 * s), v(-0.08)],
        [u(0.39 * s), v(0.27)],
        [u(0.68 * s), v(0.14)],
        [u(0.92 * s), v(0.49)],
        [u(0.99 * s), v(-0.08)],
      ],
      '#193947',
    )
    line(
      g,
      [
        [u(0.36 * s), v(0.25)],
        [u(0.68 * s), v(0.14)],
        [u(0.92 * s), v(0.49)],
      ],
      '#4d6e74',
      1.25,
    )
  }
  for (const d of [-1, 1])
    for (let i = 0; i < 5; i++) {
      const cx = u(d * (0.38 + i * 0.069))
      const cy = v(0.15 + 0.037 * Math.cos(i * 7 + d))
      const h = height * (0.13 + 0.042 * Math.sin(i * 9 + d))
      line(
        g,
        [
          [cx, cy],
          [cx, cy - h],
        ],
        '#402d21',
        2,
      )
      for (let i = 1; i <= 3; i++) {
        const radius = h * (0.41 - i * 0.06)
        const bottom = cy - h * i * 0.19
        shape(
          g,
          [
            [cx - radius, bottom],
            [cx, bottom - 0.5 * h],
            [cx + radius, bottom],
          ],
          i === 3 ? '#759474' : '#1e4c49',
        )
      }
    }
  if (get('guardian')) guardianBank(app, u, v, width, time)
  else if (ridge) {
    shape(
      g,
      [
        [u(-0.71), v(0)],
        [u(0), v(0.55)],
        [u(0.71), v(0)],
      ],
      gradient(g, x, y, x + width, y, '#2c4958', '#7d977f', '#193544'),
    )
    for (let i = 0; i < 5; i++) {
      const k = i * 0.104
      shape(
        g,
        [
          [u(-0.69 + k), v(0)],
          [u(0), v(0.55)],
          [u(-0.58 + k), v(0)],
        ],
        '#19384970',
      )
    }
    for (let i = 0; i < 24; i++) {
      const t = (i - 12) * 0.055,
        k = 0.55 - 0.78 * Math.abs(t)
      const end = t + 0.034 * Math.sign(t)
      shape(
        g,
        [
          [u(t), v(k)],
          [u(end), v(k * 0.6)],
          [u(t + 0.081), v(k * 0.28)],
        ],
        i % 2 ? '#99af925e' : '#1430393a',
      )
    }
    line(
      g,
      [
        [u(-0.71), v(0)],
        [u(0), v(0.55)],
        [u(0.71), v(0)],
      ],
      '#dcce92',
      2.4,
    )
    shape(
      g,
      [
        [u(-0.174), v(0.413)],
        [u(0), v(0.55)],
        [u(0.172), v(0.415)],
        [u(0.052), v(0.438)],
        [u(0.004), v(0.38)],
        [u(-0.055), v(0.455)],
      ],
      '#ebe3bf',
    )
  }
  const bank = 20
  for (const d of [-1, 1]) {
    const water = get(d < 0 ? 'leftPool' : 'rightPool')
    if (water) {
      const size = Math.min(1, water / 11)
      const xx = u(d * 0.78)
      const bed = width * 0.113 * size
      shape(
        g,
        [
          [xx - bed, y],
          [xx - bed * 0.51, y + 7],
          [xx + bed * 0.47, y + 7],
          [xx + bed, y],
        ],
        awake ? '#c3fff4' : '#48bfd9',
      )
      line(
        g,
        [
          [xx - bed, y],
          [xx + bed, y],
        ],
        '#a4fff9',
        2,
      )
    }
    const path = []
    for (let j = 0; j <= bank; j++) {
      if (!a['stream.wet'][bank + j * d]) break
      const t = (d * 0.77 * j) / bank
      path.push([u(t), v(e.heightAt(t)) - 2])
    }
    if (path.length > 1) {
      line(g, path, '#126482', 7)
      line(g, path, '#79eceb', 3.3)
      if (awake) {
        const boundary = Math.floor(clamp(get('age') * 3.1) * bank)
        const bolt = path
          .slice(0, boundary + 1)
          .map(([xx, yy], i) => [xx, yy - 3 + Math.sin(i * 18 + time * 11) * 2.1])
        if (bolt.length > 1) line(g, bolt, '#fff4bf', 3)
      }
    }
  }
  for (let i = 0; i < 48; i++) {
    if (!a['rain.alive'][i]) continue
    const px = u(a['rain.x'][i]),
      py = v(a['rain.y'][i])
    line(
      g,
      [
        [px, py],
        [px - width * 0.006 * a['rain.vx'][i], py + height * 0.023 * a['rain.vy'][i]],
      ],
      '#a0f7ff',
      1.5,
    )
    circle(g, px, py, 1.9, '#baffff')
  }
  if (awake) {
    const bolt = [
      [0, 1.32],
      [-0.16, 1.05],
      [0.046, 1.08],
      [-0.09, 0.84],
      [0.014, 0.86],
      [0, 0.57],
    ].map(([xx, yy]) => [u(xx), v(yy)])
    line(g, bolt, '#ec774991', 8)
    line(g, bolt, '#fff8c6', 2.5)
  }
  for (const [i, t] of [0.84, -0.84, 0].entries()) {
    if (i >= get('roots')) break
    const on = !!(light & (1 << i)),
      active = i === get('ritual')
    const cx = u(t),
      cy = i === 2 ? y - (ridge ? height * 0.46 : height * 0.14) : y - height * 0.12
    const size = Math.max(6, Math.min(11, height * 0.087))
    if (on || active) glow(g, cx, cy, size * 3.8, on ? '#ffc372a6' : '#fff79a4d')
    const colour = on ? '#ffd477' : active ? '#baeee6' : '#668285'
    shape(
      g,
      [
        [cx, cy - size],
        [cx + size * 0.7, cy],
        [cx, cy + size],
        [cx - size * 0.7, cy],
      ],
      on ? '#fff5b4' : '#0d3140',
      colour,
      1.65,
    )
    if (active) circle(g, cx, cy, size * 1.4, null, '#fff0b0', 1.2)
  }
}
