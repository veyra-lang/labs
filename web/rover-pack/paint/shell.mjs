// The shell of the rover as five flat panels, in metres. Every picture, sticker
// and livery is drawn on these panels, and the points of the body know their
// place on them, so a drawing goes around the edges like vinyl.
//
// A place on a panel is [u, v]: u to the right and v up, as one sees the panel
// from outside. On the lid "up" is the nose, so it reads from behind.
//   left   u = z           v = height
//   right  u = -z          v = height
//   back   u = x           v = height
//   front  u = -x          v = height, then along the slope
//   lid    u = x           v = -z
// This file has no browser code.

export const SIDES = ['left', 'right', 'lid', 'back', 'front']

// What the drawing covers, with a little more than the body needs.
const SPAN = {
  left: [-0.395, 0.405, 0.172, 0.612],
  right: [-0.405, 0.395, 0.172, 0.612],
  lid: [-0.25, 0.25, -0.378, 0.398],
  back: [-0.247, 0.247, 0.172, 0.612],
  front: [-0.247, 0.247, 0.172, 0.615],
}
// The part that a player sees as the surface. Places of stickers are shares of it.
const FACE = {
  left: [-0.379, 0.379, 0.2, 0.598],
  right: [-0.379, 0.379, 0.2, 0.598],
  lid: [-0.236, 0.236, -0.362, 0.38],
  back: [-0.224, 0.224, 0.178, 0.598],
  front: [-0.222, 0.222, 0.2, 0.562],
}

/** Puts the five panels and the number plate on one sheet, twice as wide as high. */
function layout(span) {
  const gap = 0.012
  const size = side => [span[side][1] - span[side][0], span[side][3] - span[side][2]]
  const [[lw, lh], [rw, rh], [tw, th], [bw, bh], [fw, fh]] = SIDES.map(size)
  const cell = {}
  const put = (side, x, y, [w, h]) => {
    const [u0, u1, v0, v1] = span[side]
    cell[side] = { x, y, w, h, u0, u1, v0, v1 }
  }
  const second = gap * 2 + Math.max(lw, rw)
  const third = second + gap + Math.max(tw, 0.2)
  put('left', gap, gap, [lw, lh])
  put('right', gap, gap * 2 + lh, [rw, rh])
  put('lid', second, gap, [tw, th])
  put('back', third, gap, [bw, bh])
  put('front', third, gap * 2 + bh, [fw, fh])
  // The plate on the lid. Its left end stays blank for the edges.
  const plate = { x: second, y: gap * 2 + th, w: 0.16, h: 0.0871 }
  const wide = third + gap + Math.max(bw, fw)
  const high = Math.max(gap * 3 + lh + rh, plate.y + plate.h + gap, gap * 3 + bh + fh)
  const width = Math.max(wide, high * 2)
  return { cell, plate, sheet: { width, height: width / 2 } }
}

/** A place on a panel as a share of the sheet, from its top left corner. */
export function spot(side, u, v, shell = SIX) {
  const c = shell.cell[side]
  return [(c.x + u - c.u0) / shell.sheet.width, (c.y + c.v1 - v) / shell.sheet.height]
}
/** The other way: a share of the sheet to { side, u, v }, or null in a gap. */
export function unspot(x, y, shell = SIX) {
  x *= shell.sheet.width
  y *= shell.sheet.height
  for (const side of SIDES) {
    const c = shell.cell[side]
    if (x >= c.x && x <= c.x + c.w && y >= c.y && y <= c.y + c.h)
      return { side, u: c.u0 + x - c.x, v: c.v1 - (y - c.y) }
  }
  return null
}

const read = (table, y) => {
  if (y <= table[0][0]) return table[0][1]
  for (let i = 1; i < table.length; i++)
    if (y <= table[i][0]) {
      const [a, b] = [table[i - 1], table[i]]
      return a[1] + ((b[1] - a[1]) * (y - a[0])) / (b[0] - a[0])
    }
  return table.at(-1)[1]
}
// How much longer the way along the rounded edge is than its shadow.
const LID = {
  up: [
    [0.587, 0],
    [0.599, 0.0027],
    [0.607, 0.01],
    [0.609, 0.019],
  ],
  out: [
    [0.571, 0.0216],
    [0.587, 0.0088],
    [0.599, 0.0025],
    [0.607, 0.0002],
    [0.609, 0],
  ],
}
const NOSE = {
  up: [
    [0.533, 0],
    [0.56, 0.0005],
    [0.581, 0.003],
    [0.598, 0.0097],
    [0.608, 0.0182],
    [0.611, 0.0256],
  ],
  rise: [
    [0.498, 0],
    [0.533, 0.0007],
    [0.56, 0.0041],
    [0.581, 0.0173],
    [0.598, 0.0438],
    [0.608, 0.072],
    [0.611, 0.097],
  ],
  out: [
    [0.533, 0.0461],
    [0.56, 0.0236],
    [0.581, 0.0106],
    [0.598, 0.0034],
    [0.608, 0.0004],
    [0.611, 0],
  ],
  over: [
    [0.498, 0.0573],
    [0.533, 0.0286],
    [0.56, 0.0122],
    [0.581, 0.005],
    [0.598, 0.0015],
    [0.608, 0.0002],
    [0.611, 0],
  ],
}
const QUARTER = Math.PI / 2
const TAIL = { flat: 0.326, wide: 0.171, round: 0.064 }
const COVER = 0.3894 // whatever lies further back is the cover on the back wall
const HEAD = { flat: 0.331, wide: 0.173, round: 0.062 }

/**
 * The place on a panel of a point of the body as the game builds it. `part` is tub, lid, nose or face (a flat cover).
 */
function place(side, part, [x, y, z], [nx, , nz]) {
  const mirror = x < 0 ? -1 : 1
  const flat = Math.hypot(nx, nz)
  const turn =
    flat > 0.05
      ? Math.atan2(Math.abs(nz), Math.abs(nx))
      : Math.min(QUARTER, Math.max(0, Math.atan2(z - TAIL.flat, Math.abs(x) - TAIL.wide)))
  const [ax, az] = flat > 0.05 ? [Math.abs(nx) / flat, nz / flat] : [1, 0]
  if (part === 'nose') {
    if (side === 'lid')
      return [x + mirror * ax * read(NOSE.out, y), -z + (az < 0 ? -az * read(NOSE.over, y) : 0)]
    if (side === 'front')
      return [-mirror * (HEAD.wide + HEAD.round * (QUARTER - turn)), y + read(NOSE.rise, y)]
    const u = z > -HEAD.flat + 0.004 ? z : -HEAD.flat - HEAD.round * (nz < 0 ? turn : 0)
    return [side === 'left' ? u : -u, y + read(NOSE.up, y)]
  }
  if (part === 'face') return [side === 'front' ? -x : x, y]
  if (side === 'lid') {
    const out = read(LID.out, y)
    return [x + mirror * ax * out, -(z + az * out)]
  }
  if (side === 'back')
    return [
      z > COVER ? x : mirror * (TAIL.wide + TAIL.round * (QUARTER - turn)),
      y + read(LID.up, y),
    ]
  const round = nz > 0 && z > TAIL.flat - 0.03 ? TAIL.flat + TAIL.round * turn - z : 0
  const u = z + round
  return [side === 'left' ? u : -u, y + read(LID.up, y)]
}

const same = (a, b) => Math.abs(a - b) < 1e-4
/** What a point of the original body belongs to, by its finish. */
function partOf(f, i, z) {
  const [rough, metal, light, region] = [f[i], f[i + 1], f[i + 2], f[i + 3]]
  if (region === 1) return 'tub'
  if (region === 2) return 'lid'
  if (region === 3) return 'plate'
  if (region !== 0 || light) return null
  if (same(rough, 0.375) && same(metal, 0.08)) return 'nose'
  if (same(rough, 0.51) && !metal) return 'face'
  if (same(rough, 0.32) && same(metal, 0.02) && z > -0.2) return 'rim'
  return null
}
function panelOf(part, nx, ny, nz, x, z) {
  if (part === 'tub' && z > COVER * 3) return 'back'
  const flank = x < 0 ? 'left' : 'right'
  if (part === 'plate') return Math.abs(nz) > 2 ? (nz > 0 ? 'back' : 'front') : 'lid'
  if (part === 'face') return nz < 0 ? 'front' : 'back'
  if (part === 'rim') return flank
  if (part !== 'tub' && (ny > 2.1 || (part === 'lid' && nz < -1.5))) return 'lid'
  if (part === 'nose') return nz < 0 && -nz >= Math.abs(nx) ? 'front' : flank
  return nz > 0 && nz > Math.abs(nx) ? 'back' : flank
}

const WHITE = [0.85499, 0.82279, 0.7913] // the white of the shell, linear
const NOSE_INK = 0.01023

/** Gives every painted point of a mesh under construction its place on the sheet. */
export function wrap(mesh, shell = SIX) {
  const { points: p, normals: n, colours: c, finishes: f, uv, indices: t } = mesh
  const parts = []
  for (let i = 0; i < f.length; i += 4) parts.push(shell.partOf(f, i, p[(i / 4) * 3 + 2]))
  if (!parts.some(Boolean)) return mesh
  const raw = uv.slice()
  // The dark covers get their colour from the sheet, so that a picture can cover them.
  for (let i = 0; i < parts.length; i++) {
    if (parts[i] !== 'nose' && parts[i] !== 'face') continue
    const shade = parts[i] === 'nose' ? c[i * 3] / NOSE_INK : 1
    for (let a = 0; a < 3; a++) c[i * 3 + a] = WHITE[a] * shade
  }
  const { plate, sheet } = shell
  const done = new Map()
  const vertex = (i, side, part) => {
    const key = i * 8 + SIDES.indexOf(side) + 1
    let to = done.get(key)
    if (to !== undefined) return to
    if (done.has('v' + i)) {
      to = p.length / 3
      p.push(p[i * 3], p[i * 3 + 1], p[i * 3 + 2])
      n.push(n[i * 3], n[i * 3 + 1], n[i * 3 + 2])
      c.push(c[i * 3], c[i * 3 + 1], c[i * 3 + 2])
      f.push(f[i * 4], f[i * 4 + 1], f[i * 4 + 2], f[i * 4 + 3])
      uv.push(0, 0)
    } else to = i
    done.set('v' + i, true)
    done.set(key, to)
    if (!side) {
      uv[to * 2] = uv[to * 2 + 1] = -1
      return to
    }
    let x, y
    if (part === 'plate') {
      const [a, b] = [raw[i * 2], raw[i * 2 + 1]]
      const inner = side === 'back' ? a : side === 'front' ? 1 - a : -0.24
      const w = 0.123
      x = (plate.x + plate.w - w + (side === 'lid' ? -0.02 : inner * w)) / sheet.width
      y = (plate.y + 0.01 + b * 0.067) / sheet.height
    } else {
      const point = [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]]
      const normal = [n[i * 3], n[i * 3 + 1], n[i * 3 + 2]]
      const [u, v] = shell.place(side, part === 'rim' ? 'tub' : part, point, normal)
      // At a corner of three panels a point can lie outside: it takes the colour of the rim.
      const [u0, u1, v0, v1] = shell.span[side]
      const [a, b] = [Math.min(u1, Math.max(u0, u)), Math.min(v1, Math.max(v0, v))]
      ;[x, y] = spot(side, a, b, shell)
    }
    uv[to * 2] = x
    uv[to * 2 + 1] = 1 - y
    return to
  }
  for (let k = 0; k < t.length; k += 3) {
    const part = parts[t[k]]
    if (!part || parts[t[k + 1]] !== part || parts[t[k + 2]] !== part) continue
    let [nx, ny, nz, x, z] = [0, 0, 0, 0, 0]
    for (let j = 0; j < 3; j++) {
      const i = t[k + j] * 3
      nx += n[i]
      ny += n[i + 1]
      nz += n[i + 2]
      x += p[i]
      z += p[i + 2]
    }
    const side = shell.panelOf(part, nx, ny, nz, x, z)
    for (let j = 0; j < 3; j++) t[k + j] = vertex(t[k + j], side, part)
  }
  return mesh
}

// ---- around the edges ----
const half = Math.SQRT1_2
/** The edges between two panels: the same points of the body, seen on both. */
function sew(place, edges) {
  const seams = new Map()
  for (const [a, b, list] of edges) {
    const pair = list.map(([on, over = on]) => [place(a, ...on), place(b, ...over)])
    seams.set(a + b, pair)
    seams.set(
      b + a,
      pair.map(([x, y]) => [y, x]),
    )
  }
  return seams
}
export const NEXT = {
  left: ['back', 'front', 'lid'],
  right: ['back', 'front', 'lid'],
  lid: ['left', 'right', 'back', 'front'],
  back: ['left', 'right', 'lid'],
  front: ['left', 'right', 'lid'],
}

const ACROSS = [-0.18, -0.09, 0, 0.09, 0.18]
/** The body of the game: a box with a black nose. */
export const SIX = {
  name: 'courier',
  span: SPAN,
  face: FACE,
  ...layout(SPAN),
  partOf,
  panelOf,
  place,
}
SIX.seams = (() => {
  const levels = [0.21, 0.26, 0.3, 0.325, 0.4, 0.48, 0.54]
  const edges = []
  for (const [name, m] of [
    ['left', -1],
    ['right', 1],
  ]) {
    const tail = y => [
      [
        'tub',
        [m * (TAIL.wide + TAIL.round * half), y, TAIL.flat + TAIL.round * half],
        [m * half, 0, half],
      ],
    ]
    const head = y => [
      ['nose', [m * (0.173 + 0.062 * half), y, -0.331 - 0.062 * half], [m * half, 0, -half]],
    ]
    edges.push([name, 'back', levels.map(tail)], [name, 'front', levels.map(head)])
    edges.push([
      name,
      'lid',
      [
        ...[-0.32, -0.28, -0.24, -0.2].map(z => [['nose', [m * 0.2185, 0.581, z], [m, 0, 0]]]),
        ...[-0.12, 0, 0.1, 0.2, 0.3, 0.34].map(z => [['lid', [m * 0.231, 0.587, z], [m, 0, 0]]]),
      ],
    ])
  }
  const seams = sew(place, edges)
  // Across the back and the front the height is the same everywhere.
  const level = (side, part, y, z, m, sign) => {
    const [, v] = place(side, part, [0.18, y, z], [0, 0, m])
    const pair = ACROSS.map(x => [
      [sign * x, v],
      [x, place('lid', part, [x, y, z], [0, 0, m])[1]],
    ])
    seams.set(side + 'lid', pair)
    seams.set(
      'lid' + side,
      pair.map(([a, b]) => [b, a]),
    )
  }
  level('back', 'lid', 0.587, 0.384, 1, 1)
  level('front', 'nose', 0.56, -0.371, -1, -1)
  return seams
})()

/**
 * Any other body, from its painted box: { x, y: [bottom, top], z: [nose, tail] }
 * in metres. Slopes are fine. `round` is the usual radius of its edges.
 */
export function boxShell(name, { x, y, z, round = 0.05, dark = [], free = null }) {
  const [y0, y1, z0, z1] = [y[0], y[1], z[0], z[1]]
  const face = {
    left: [z0, z1, y0, y1],
    right: [-z1, -z0, y0, y1],
    lid: [-x, x, -z1, -z0],
    back: [-x, x, y0, y1],
    front: [-x, x, y0, y1],
  }
  const more = 0.02
  const span = Object.fromEntries(
    Object.entries(face).map(([k, [a, b, c, d]]) => [k, [a - more, b + more, c - more, d + more]]),
  )
  // The way along a rounded edge is longer than its shadow.
  const extra = (out, along) => {
    const turn = Math.min(1.2, Math.atan2(Math.abs(along), Math.abs(out)))
    return Math.sign(along) * round * (turn - Math.sin(turn))
  }
  const put = (side, part, [px, py, pz], [nx, ny, nz]) => {
    if (side === 'lid') return [px + extra(ny, nx), -(pz + extra(ny, nz))]
    if (side === 'left') return [pz + extra(nx, nz), py + extra(nx, ny)]
    if (side === 'right') return [-(pz + extra(nx, nz)), py + extra(nx, ny)]
    return [(side === 'front' ? -1 : 1) * (px + extra(nz, nx)), py + extra(nz, ny)]
  }
  const steps = (a, b) => [0, 0.25, 0.5, 0.75, 1].map(k => a + (b - a) * k)
  const cut = round * (1 - half)
  const edges = []
  for (const [side, m] of [
    ['left', -1],
    ['right', 1],
  ]) {
    for (const [end, at, k] of [
      ['back', z1 - cut, 1],
      ['front', z0 + cut, -1],
    ])
      edges.push([
        side,
        end,
        steps(y0, y1).map(h => [['tub', [m * (x - cut), h, at], [m * half, 0, k * half]]]),
      ])
    edges.push([
      side,
      'lid',
      steps(z0, z1).map(d => [['tub', [m * (x - cut), y1 - cut, d], [m * half, half, 0]]]),
    ])
  }
  for (const [end, at, k] of [
    ['back', z1 - cut, 1],
    ['front', z0 + cut, -1],
  ])
    edges.push([
      end,
      'lid',
      steps(-x, x).map(w => [['tub', [w, y1 - cut, at], [0, half, k * half]]]),
    ])
  return {
    name,
    span,
    face,
    free,
    dark,
    ...layout(span),
    partOf: (f, i) => ({ 1: 'tub', 2: 'lid', 3: 'plate' })[f[i + 3]] ?? null,
    panelOf(part, nx, ny, nz) {
      if (part === 'plate') return Math.abs(nz) > 2 ? (nz > 0 ? 'back' : 'front') : 'lid'
      const [ax, az] = [Math.abs(nx), Math.abs(nz)]
      if (Math.abs(ny) > Math.max(ax, az)) return ny > 0 ? 'lid' : null
      return ax >= az ? (nx < 0 ? 'left' : 'right') : nz > 0 ? 'back' : 'front'
    },
    place: put,
    seams: sew(put, edges),
  }
}

const kinds = new Map([['courier', SIX]])
/** Tells the paint the painted box of a kind of rover. */
export const addKind = (name, box) => kinds.set(name, boxShell(name, box))
export const shellOf = name => kinds.get(name) ?? SIX

/**
 * How a drawing on panel `from` goes on on panel `to`: { turn, cos, sin, x, y }.
 * A flat body is unfolded around the edge nearest to [u, v]. Null when the
 * panels do not touch.
 */
export function unfold(from, to, u, v, reach = 0.05, shell = SIX) {
  const line = shell.seams.get(from + to)
  if (!line) return null
  // The nearest place on the edge, as a number of steps along it.
  let best = Infinity
  let where = 0
  const last = line.length - 1
  for (let i = 0; i < last; i++) {
    const [a, b] = [line[i][0], line[i + 1][0]]
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]]
    const s = Math.min(1, Math.max(0, ((u - a[0]) * dx + (v - a[1]) * dy) / (dx * dx + dy * dy)))
    const d = Math.hypot(a[0] + dx * s - u, a[1] + dy * s - v)
    if (d < best) [best, where] = [d, i + s]
  }
  const pick = (k, w) => {
    const i = Math.min(last - 1, Math.max(0, Math.floor(w)))
    const s = w - i
    const [a, b] = [line[i][k], line[i + 1][k]]
    return [a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s]
  }
  const step = Math.hypot(line[last][0][0] - line[0][0][0], line[last][0][1] - line[0][0][1])
  const dw = Math.min(1.5, Math.max(0.2, (reach / step) * last))
  const [w0, w1] = [Math.max(0, where - dw), Math.min(last, where + dw)]
  const [a0, a1, b0, b1] = [pick(0, w0), pick(0, w1), pick(1, w0), pick(1, w1)]
  const turn = Math.atan2(b1[1] - b0[1], b1[0] - b0[0]) - Math.atan2(a1[1] - a0[1], a1[0] - a0[0])
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)]
  const [p, q] = [pick(0, where), pick(1, where)]
  return {
    turn: Math.atan2(sin, cos),
    cos,
    sin,
    x: q[0] - (p[0] * cos - p[1] * sin),
    y: q[1] - (p[0] * sin + p[1] * cos),
    // The way from [u, v] to the edge.
    far: best,
  }
}
export const carry = (t, u, v) => [u * t.cos - v * t.sin + t.x, u * t.sin + v * t.cos + t.y]

/** The same place on the other side of the rover. */
export const mirror = (side, u) => [
  side === 'left' ? 'right' : side === 'right' ? 'left' : side,
  -u,
]
