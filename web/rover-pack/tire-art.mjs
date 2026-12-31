// Small drawings for the shelf of the garage: twelve tires, seen a little from
// the side so that one knows them by their outline, and the five wheels. All are
// drawn from a few numbers with the same view of a drum.
const VIEW = 0.62 // how far the wheel is turned away
const X = 17
const Y = 23
const DARK = '#23271f'
const WALL = '#15180f'
const LUG = '#a9ad9f'
const FLANK = '#5d6155'
const PIN = '#fffdf2'

const n1 = v => Math.round(v * 10) / 10
/** A point of the drum on the paper: `y` along the axle, radius, angle from the top. */
const spot = (y, r, a, view = VIEW) =>
  n1(X + y * Math.cos(view) - r * Math.sin(a) * Math.sin(view)) + ' ' + n1(Y - r * Math.cos(a))
const shape = (points, fill, more = '') =>
  `<path d="M${points.join('L')}z" fill="${fill}" ${more}/>`
const EDGE = 'stroke="#3a3f34" stroke-width=".5"'
const oval = (y, r, fill, more = '', view = VIEW) =>
  `<ellipse cx="${n1(X + y * Math.cos(view))}" cy="${Y}" rx="${n1(r * Math.sin(view))}" ry="${n1(r)}" fill="${fill}" ${more}/>`
const steps = (n, make) => Array.from({ length: n + 1 }, (_, k) => make(k / n))
/** The rubber: rows of [y, radius] from the far side to the near one. */
function drum(rows, fill, view) {
  let out = ''
  for (let k = 0; k + 1 < rows.length; k++) {
    const [p, q] = [rows[k], rows[k + 1]]
    out += shape(
      [
        ...steps(12, t => spot(p[0], p[1], t * Math.PI, view)),
        ...steps(12, t => spot(q[0], q[1], (1 - t) * Math.PI, view)),
      ],
      fill,
      `stroke="${fill}" stroke-width=".4"`,
    )
  }
  return out
}
/** A block on the tread: `path` holds [y, angle, top] and `d` is its length in angle. */
function lug(a, path, d, foot, view) {
  const line = (up, side) => path.map(([y, b, r]) => spot(y, up ? r : foot, a + b + side * d, view))
  const [t0, t1, f0, f1] = [line(1, -0.5), line(1, 0.5), line(0, -0.5), line(0, 0.5)]
  const box = [
    [f0, t0],
    [f1, t1],
  ].map(([f, t]) => shape([...f, ...[...t].reverse()], FLANK))
  const end = shape([f0.at(-1), t0.at(-1), t1.at(-1), f1.at(-1)], FLANK)
  return box.join('') + end + shape([...t0, ...[...t1].reverse()], LUG)
}
/** Blocks all around, those at the edge of the picture first. */
function lugs(n, make, from = 0) {
  return steps(n, t => from + t * Math.PI * 2)
    .slice(0, n)
    .map(a => a % (Math.PI * 2))
    .filter(a => a > -0.05 && a < Math.PI + 0.05)
    .sort((a, b) => Math.abs(b - Math.PI / 2) - Math.abs(a - Math.PI / 2))
    .map(make)
    .join('')
}
const dot = (y, r, a, size, fill) => {
  const [x, z] = spot(y, r, a).split(' ')
  return `<circle cx="${x}" cy="${z}" r="${size}" fill="${fill}" ${EDGE}/>`
}
const needle = (y, r, a, long, wide, fill) =>
  shape([spot(y, r, a - wide / r), spot(y, r + long, a), spot(y, r, a + wide / r)], fill, EDGE)
const flat = (w, r, d = 1.5) => [
  [-w, r - d],
  [-w + d, r],
  [w - d, r],
  [w, r - d],
]
/** Rim, coloured wall and ring on the near side. */
const face = (w, r, rim, { wall = WALL, ring = null, thick = 1.4 } = {}) =>
  oval(w, r, wall) +
  (ring ? oval(w, (r + rim) / 2 + 0.3, 'none', `stroke="${ring}" stroke-width="${thick}"`) : '') +
  oval(w, rim, '#0b0d08', 'stroke="#7d8275" stroke-width="1"') +
  oval(w + 0.6, rim * 0.5, '#3a3f34')

const TAU = Math.PI * 2
const both = make => make(-1) + make(1)
const ART = {
  road: () => {
    const line = y =>
      shape(
        [
          ...steps(12, t => spot(y - 0.5, 21.1, t * Math.PI)),
          ...steps(12, t => spot(y + 0.5, 21.1, (1 - t) * Math.PI)),
        ],
        '#8b9082',
      )
    return drum(flat(7, 21), DARK) + line(-3.4) + line(0) + line(3.4) + face(7, 19.5, 12.5)
  },
  slick: () =>
    drum(flat(10, 21, 0.8), '#30352b') +
    shape(
      [...steps(8, t => spot(-6.5, 21, 0.75 + t)), ...steps(8, t => spot(-1, 21, 1.75 - t))],
      '#7d8376',
    ) +
    face(10, 20.2, 14.2, { ring: '#f2c414', thick: 1.7 }),
  rain: () =>
    drum(
      [
        [-8, 15.5],
        [-6.4, 18.4],
        [0, 19.6],
        [6.4, 18.4],
        [8, 15.5],
      ],
      '#1c4f86',
    ) +
    lugs(
      11,
      a =>
        both(s =>
          lug(
            a + (s > 0 ? TAU / 22 : 0),
            [
              [s * 0.9, 0.34, 21],
              [s * 4.2, 0.1, 20.6],
              [s * 7.8, -0.02, 17.6],
            ],
            0.37,
            18,
          ),
        ),
      0.1,
    ) +
    face(8, 16.4, 12, { ring: '#2b8fe6', thick: 1.8 }),
  cobble: () =>
    drum(flat(8.6, 19.6, 1), DARK) +
    lugs(
      15,
      a =>
        lug(
          a,
          [
            [-8.4, 0, 20.6],
            [-3.4, 0, 21.2],
          ],
          0.35,
          19,
        ) +
        lug(
          a + TAU / 30,
          [
            [-2.6, 0, 21.2],
            [2.6, 0, 21.2],
          ],
          0.35,
          19,
        ) +
        lug(
          a,
          [
            [3.4, 0, 21.2],
            [8.4, 0, 20.6],
          ],
          0.35,
          19,
        ),
    ) +
    face(8.6, 19, 11.5, { wall: '#c39c66' }),
  mud: () =>
    drum(flat(7, 16, 1.4), '#7a5638') +
    lugs(8, a =>
      both(s =>
        lug(
          a + (s > 0 ? TAU / 16 : 0),
          [
            [s * -1.2, -0.04, 21.2],
            [s * 7.4, 0.12, 20.8],
            [s * 8.4, 0.12, 17],
          ],
          0.26,
          15.6,
        ),
      ),
    ) +
    face(7.2, 15, 10.6, { wall: '#7a5638' }),
  terrain: () =>
    drum(flat(7.6, 17.8, 1.4), DARK) +
    lugs(10, a =>
      both(
        s =>
          lug(
            a + (s > 0 ? 0 : TAU / 20),
            [
              [s * 0.4, 0.06, 21],
              [s * 3.8, -0.05, 21],
            ],
            0.38,
            17.6,
          ) +
          lug(
            a + (s > 0 ? TAU / 20 : 0),
            [
              [s * 4.4, 0, 21],
              [s * 8.4, 0, 20.4],
              [s * 9, 0, 17],
            ],
            0.36,
            17.6,
          ),
      ),
    ) +
    face(8, 16.6, 10.8, { ring: '#fffdf2', thick: 1.1 }),
  tracks: () => {
    const long = `M4 8h26a11 11 0 0 1 0 30h-26a11 11 0 0 1 0-30z`
    return (
      `<g transform="translate(3.1 4.2) scale(.82)"><path d="${long}" fill="#15180f" stroke="${LUG}" stroke-width="3.4" stroke-dasharray="3.4 2.2"/>` +
      `<path d="${long}" fill="none" stroke="${DARK}" stroke-width="1"/>` +
      [2.5, 17, 31.5]
        .map(
          x =>
            `<circle cx="${x}" cy="25" r="6.4" fill="#4a4f43"/><circle cx="${x}" cy="25" r="2.4" fill="#15180f"/>`,
        )
        .join('') +
      '</g>'
    )
  },
  studs: () =>
    drum(flat(7, 17.8, 1.6), DARK) +
    lugs(11, a =>
      [
        [-5.4, 0],
        [-1.8, 1],
        [1.8, 0],
        [5.4, 1],
      ]
        .map(([y, k]) => {
          const b = a + (k * TAU) / 22
          return (
            lug(
              b,
              [
                [y - 1.5, 0, 20.8],
                [y + 1.5, 0, 20.8],
              ],
              0.28,
              17.6,
            ) + dot(y, 21, b, 1.15, PIN)
          )
        })
        .join(''),
    ) +
    face(7, 16.6, 11, { ring: '#d9372b', thick: 1.2 }),
  winter: () =>
    drum(flat(7, 19.4, 1.2), DARK) +
    lugs(17, a =>
      both(s =>
        lug(
          a + (s > 0 ? 0 : TAU / 34),
          [
            [s * 0.3, 0.16, 20.6],
            [s * 6.6, -0.12, 20],
          ],
          0.27,
          19,
        ),
      ),
    ) +
    lugs(9, a => both(s => needle(s * 3.6, 20.4, a + (s > 0 ? 0 : 0.35), 2.9, 1.2, PIN)), 0.05) +
    face(7, 18.4, 11.5, { ring: '#f4f4ee', thick: 2.8 }),
  balloon: () =>
    drum(
      [
        [-11, 13],
        [-10, 17.4],
        [-6.5, 20.3],
        [0, 21.2],
        [6.5, 20.3],
        [10, 17.4],
        [11, 13],
      ],
      '#3b4036',
    ) +
    shape(
      [...steps(8, t => spot(-6, 20.4, 0.6 + t)), ...steps(8, t => spot(-3, 21, 1.6 - t))],
      '#6d7265',
    ) +
    oval(10, 17.4, '#3b4036') +
    oval(11, 13, '#2c3027') +
    oval(10.4, 7.6, '#0b0d08', 'stroke="#7d8275" stroke-width="1"') +
    oval(11, 3.6, '#3a3f34'),
  paddle: () =>
    drum(flat(7.4, 15, 3), DARK) +
    lugs(
      7,
      a =>
        lug(
          a,
          [-1, -0.6, 0, 0.6, 1].map(v => [v * 8.6, 0.12 - 0.34 * v * v, 21.6 - 1.6 * v * v]),
          0.13,
          14.4,
        ),
      0.25,
    ) +
    face(7.4, 12.6, 9.8, { ring: '#ff7a1a', thick: 1.1 }),
  spikes: () =>
    drum(
      [
        [-4.6, 14.6],
        [-3, 17.4],
        [3, 17.4],
        [4.6, 14.6],
      ],
      '#30352b',
    ) +
    lugs(13, a =>
      [-2.8, 0.2, 3.2]
        .map((y, k) => needle(y, 17, a + (k % 2) * 0.24, 6, 1.7, k % 2 ? PIN : '#dfe3d6'))
        .join(''),
    ) +
    face(4.6, 15.4, 11, { ring: '#d9372b', thick: 1.3 }),
}
const frame = (art, name) =>
  `<svg class="${name}" viewBox="-6 -2 46 50" aria-hidden="true">${art}</svg>`

const ready = new Map()
const once = (key, make) => {
  if (!ready.has(key)) ready.set(key, make())
  return ready.get(key)
}
/** The icon of a tire. */
export const tread = id => once(id, () => frame((ART[id] ?? ART.road)(), 'tread'))

// ---- the wheels: seen more from the side, and each a size up ----
const SIDE = 1.12
function spokes(n, w, r0, r1, y0, y1, a0, a1, fill, twin = 0) {
  return Array.from({ length: n }, (_, k) => (k * TAU) / n + 0.2)
    .flatMap(a => (twin ? [a - twin, a + twin] : [a]))
    .map(a =>
      shape(
        [
          spot(w + y0, r0, a - a0, SIDE),
          spot(w + y1, r1, a - a1, SIDE),
          spot(w + y1, r1, a + a1, SIDE),
          spot(w + y0, r0, a + a0, SIDE),
        ],
        fill,
      ),
    )
    .join('')
}
const nuts = (n, y, r, size, fill) =>
  Array.from({ length: n }, (_, k) => {
    const [x, z] = spot(y, r, (k * TAU) / n, SIDE).split(' ')
    return `<circle cx="${x}" cy="${z}" r="${size}" fill="${fill}"/>`
  }).join('')
const RIMS = [
  // A plain cover.
  w =>
    oval(w, 9, '#30352b', '', SIDE) +
    oval(w, 5.6, '#1b1e16', 'stroke="#8b9082" stroke-width=".8"', SIDE),
  // Steel with slots and nuts.
  w =>
    oval(w, 10.4, '#dcd8ca', '', SIDE) +
    nuts(8, w, 7.4, 1.35, WALL) +
    oval(w, 4.2, '#4a4f43', '', SIDE) +
    nuts(5, w, 2.9, 0.65, PIN) +
    oval(w, 1.4, '#d9f000', '', SIDE),
  // Five spokes in two, bright.
  w =>
    oval(w, 13, WALL, 'stroke="#eef0ea" stroke-width="1.5"', SIDE) +
    spokes(5, w, 2, 12.4, 0, 0, 0.5, 0.075, '#eef0ea', 0.23) +
    oval(w, 2.8, '#4a4f43', '', SIDE),
  // Bronze in a deep bowl, bolts, a coloured caliper.
  w =>
    oval(w, 14.2, '#15180f', 'stroke="#5d6155" stroke-width="1"', SIDE) +
    nuts(12, w, 13.1, 0.7, PIN) +
    oval(w, 11.6, '#c9cdc4', '', SIDE) +
    oval(w - 2.6, 10.4, '#2c3027', '', SIDE) +
    shape(
      [
        ...steps(5, t => spot(w - 2.6, 9.6, 3.6 + t, SIDE)),
        ...steps(5, t => spot(w - 2.6, 5.4, 4.6 - t, SIDE)),
      ],
      '#d9f000',
    ) +
    spokes(6, w, 2, 10.6, -1.4, -2.4, 0.3, 0.07, '#c98d45', 0.15) +
    oval(w - 1.4, 2.8, '#30352b', '', SIDE),
  // The monster: a mirror bowl, thick spokes, a golden hub, a ring of bolts.
  w =>
    oval(w, 15.6, '#eef0ea', 'stroke="#5d6155" stroke-width=".8"', SIDE) +
    nuts(14, w, 14, 0.85, WALL) +
    oval(w, 12.2, '#8b9082', '', SIDE) +
    oval(w - 3, 11.2, WALL, '', SIDE) +
    spokes(8, w, 2.5, 11, -0.6, -2.8, 0.36, 0.19, '#d9f000') +
    spokes(8, w, 2.5, 10.8, -0.5, -2.7, 0.24, 0.12, '#eef0ea') +
    oval(w - 0.4, 4.6, '#a87420', '', SIDE) +
    oval(w + 1.4, 3.6, '#e9b949', '', SIDE) +
    oval(w + 2, 1.4, WALL, '', SIDE),
]
/** The icon of a step of the wheels, 0..4: each is larger and wider than the last. */
export const rimArt = step =>
  once('rim' + step, () => {
    const k = RIMS[step] ? step : 0
    const r = [15, 16.6, 18.2, 20, 21.8][k]
    const w = [4.6, 5.4, 6.4, 7.6, 9.2][k]
    const n = [0, 0, 26, 18, 13][k]
    return frame(
      drum(flat(w, r - (n ? 1 : 0), 1), DARK, SIDE) +
        (n
          ? Array.from({ length: n }, (_, q) => (q * TAU) / n)
              .map(a =>
                shape(
                  [
                    spot(w, r - 1.6, a - 1.9 / n, SIDE),
                    spot(w, r + 0.1, a - 1.6 / n, SIDE),
                    spot(w, r + 0.1, a + 1.6 / n, SIDE),
                    spot(w, r - 1.6, a + 1.9 / n, SIDE),
                  ],
                  FLANK,
                ),
              )
              .join('')
          : '') +
        oval(w, r - 1.2, '#1b1e16', '', SIDE) +
        RIMS[k](w),
      'tread rim',
    )
  })
