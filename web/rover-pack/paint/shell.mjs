// The shell of the rover as five flat panels, in metres. Every picture, sticker
// and livery is drawn on these panels, and the points of the body know their
// place on them, so a drawing goes around the edges like vinyl.
//
// A place on a panel is [u, v]: u to the right and v up, as one sees the panel
// from outside. On the top "up" is the nose, so it reads from behind.
//   left   u = z           v = height
//   right  u = -z          v = height
//   back   u = x           v = height
//   front  u = -x          v = height, then along the slope
//   top    u = x           v = -z
// This file has no browser code.
import { bend } from '../hull.mjs'

export const SIDES = ['left', 'right', 'top', 'back', 'front']

// What the drawing covers, with a little more than the body needs.
export const SPAN = {
  left: [-0.395, 0.405, 0.172, 0.612],
  right: [-0.405, 0.395, 0.172, 0.612],
  top: [-0.25, 0.25, -0.378, 0.398],
  back: [-0.247, 0.247, 0.172, 0.535],
  front: [-0.247, 0.247, 0.172, 0.578],
}
// The part that a player sees as the panel: for "fill" and for the outline.
export const FACE = {
  left: [-0.379, 0.379, 0.2, 0.598],
  right: [-0.379, 0.379, 0.2, 0.598],
  top: [-0.236, 0.236, -0.362, 0.38],
  back: [-0.224, 0.224, 0.178, 0.518],
  front: [-0.222, 0.222, 0.2, 0.562],
}
const GAP = 0.012
export const SHEET = { width: 1.842, height: 0.921 }
const at = (name, x, y) => {
  const [u0, u1, v0, v1] = SPAN[name]
  return { x, y, w: u1 - u0, h: v1 - v0, u0, u1, v0, v1 }
}
export const CELL = {
  left: at('left', GAP, GAP),
  right: at('right', GAP, GAP * 2 + 0.44),
  top: at('top', GAP * 2 + 0.8, GAP),
  back: at('back', GAP * 3 + 1.3, GAP),
  front: at('front', GAP * 3 + 1.3, GAP * 2 + 0.363),
}
// The number plate on the lid. Its left end stays blank for the edges.
export const PLATE = { x: GAP * 2 + 0.8, y: GAP * 2 + 0.776, w: 0.16, h: 0.0871 }

/** A place on a panel as a share of the sheet, from its top left corner. */
export function spot(side, u, v) {
  const c = CELL[side]
  return [(c.x + u - c.u0) / SHEET.width, (c.y + c.v1 - v) / SHEET.height]
}
/** The other way: a share of the sheet to { side, u, v }, or null in a gap. */
export function unspot(x, y) {
  x *= SHEET.width
  y *= SHEET.height
  for (const side of SIDES) {
    const c = CELL[side]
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
const TAIL = { flat: 0.34, wide: 0.185, round: 0.05 }
const HEAD = { flat: 0.331, wide: 0.173, round: 0.062 }

/**
 * The place on a panel of a point of the body as the game builds it, before
 * its back is lowered. `part` is tub, lid, nose or face (a flat cover).
 */
export function place(side, part, [x, y, z], [nx, ny, nz]) {
  void ny
  const mirror = x < 0 ? -1 : 1
  const flat = Math.hypot(nx, nz)
  const turn =
    flat > 0.05
      ? Math.atan2(Math.abs(nz), Math.abs(nx))
      : Math.min(QUARTER, Math.max(0, Math.atan2(z - TAIL.flat, Math.abs(x) - TAIL.wide)))
  const [ax, az] = flat > 0.05 ? [Math.abs(nx) / flat, nz / flat] : [1, 0]
  if (part === 'nose') {
    if (side === 'top')
      return [
        x + mirror * ax * read(NOSE.out, y),
        -z + (az < 0 ? -az * read(NOSE.over, y) : 0),
      ]
    if (side === 'front')
      return [-mirror * (HEAD.wide + HEAD.round * (QUARTER - turn)), y + read(NOSE.rise, y)]
    const u = z > -HEAD.flat + 0.004 ? z : -HEAD.flat - HEAD.round * (nz < 0 ? turn : 0)
    return [side === 'left' ? u : -u, y + read(NOSE.up, y)]
  }
  const [height, depth] = z > -0.12 ? bend(y, z) : [y, z]
  if (part === 'face') return [side === 'front' ? -x : x, height]
  if (side === 'top') {
    const out = read(LID.out, y)
    return [x + mirror * ax * out, -(depth + az * out)]
  }
  if (side === 'back')
    return [mirror * (TAIL.wide + TAIL.round * (QUARTER - turn)), height + read(LID.up, y)]
  const round = nz > 0 && z > TAIL.flat - 0.03 ? TAIL.flat + TAIL.round * turn - z : 0
  const u = depth + round
  return [side === 'left' ? u : -u, height + read(LID.up, y)]
}

const WHITE = 15657702
void WHITE
const same = (a, b) => Math.abs(a - b) < 1e-4
/** What a point of the body belongs to, by its finish: [part, painted anew]. */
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

const SHELL = [0.85499, 0.82279, 0.7913] // the white of the shell, linear
const NOSE_INK = 0.01023

/** Gives every painted point of a mesh under construction its place on the sheet. */
export function wrap(mesh) {
  const { points: p, normals: n, colours: c, finishes: f, uv, indices: t } = mesh
  const parts = []
  for (let i = 0; i < f.length; i += 4) parts.push(partOf(f, i, p[(i / 4) * 3 + 2]))
  if (!parts.some(Boolean)) return mesh
  const raw = uv.slice()
  // The dark covers get their colour from the sheet, so that a picture can cover them.
  for (let i = 0; i < parts.length; i++) {
    if (parts[i] !== 'nose' && parts[i] !== 'face') continue
    const shade = parts[i] === 'nose' ? c[i * 3] / NOSE_INK : 1
    for (let a = 0; a < 3; a++) c[i * 3 + a] = SHELL[a] * shade
  }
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
    let x, y
    if (part === 'plate') {
      const [a, b] = [raw[i * 2], raw[i * 2 + 1]]
      const inner = side === 'back' ? a : side === 'front' ? 1 - a : -0.24
      const w = 0.123
      x = (PLATE.x + PLATE.w - w + (side === 'top' ? -0.02 : inner * w)) / SHEET.width
      y = (PLATE.y + 0.01 + b * 0.067) / SHEET.height
    } else {
      const point = [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]]
      const normal = [n[i * 3], n[i * 3 + 1], n[i * 3 + 2]]
      const [u, v] = place(side, part === 'rim' ? 'tub' : part, point, normal)
      ;[x, y] = spot(side, u, v)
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
    const side = panelOf(part, nx, ny, nz, x, z)
    for (let j = 0; j < 3; j++) t[k + j] = vertex(t[k + j], side, part)
  }
  return mesh
}

function panelOf(part, nx, ny, nz, x, z) {
  const flank = x < 0 ? 'left' : 'right'
  if (part === 'plate') return Math.abs(nz) > 2 ? (nz > 0 ? 'back' : 'front') : 'top'
  if (part === 'face') return z < 0 ? 'front' : 'back'
  if (part === 'rim') return Math.abs(nx) >= Math.abs(nz) || z < 0.9 ? flank : 'back'
  if (part !== 'tub' && (ny > 2.1 || (part === 'lid' && nz < -1.5))) return 'top'
  if (part === 'nose') return nz < 0 && -nz >= Math.abs(nx) ? 'front' : flank
  return nz > 0 && nz > Math.abs(nx) ? 'back' : flank
}

// ---- around the edges ----
const LEVELS = [0.21, 0.26, 0.3, 0.325, 0.4, 0.48, 0.54]
const half = Math.SQRT1_2
const seams = new Map()
/** One edge between two panels: the same points of the body on both. */
function seam(a, b, list) {
  const pair = list.map(([part, p, n]) => [place(a, part, p, n), place(b, part, p, n)])
  seams.set(a + b, pair)
  seams.set(
    b + a,
    pair.map(([x, y]) => [y, x]),
  )
}
for (const [name, m] of [
  ['left', -1],
  ['right', 1],
]) {
  const tail = y => ['tub', [m * (0.185 + 0.05 * half), y, 0.34 + 0.05 * half], [m * half, 0, half]]
  seam(name, 'back', LEVELS.map(tail))
  const head = y => [
    'nose',
    [m * (0.173 + 0.062 * half), y, -0.331 - 0.062 * half],
    [m * half, 0, -half],
  ]
  seam(name, 'front', LEVELS.map(head))
  seam(
    name,
    'top',
    [
      ...[-0.32, -0.28, -0.24, -0.2].map(z => ['nose', [m * 0.2185, 0.581, z], [m, 0, 0]]),
      ...[-0.12, 0, 0.1, 0.2, 0.3, 0.34].map(z => ['lid', [m * 0.231, 0.587, z], [m, 0, 0]]),
    ],
  )
}
const across = [-0.18, -0.09, 0, 0.09, 0.18]
{
  const back = across.map(x => {
    const [, v] = place('back', 'lid', [0.18, 0.587, 0.384], [0, 0, 1])
    const [, w] = place('top', 'lid', [x, 0.587, 0.384], [0, 0, 1])
    return [
      [x, v],
      [x, w],
    ]
  })
  seams.set('backtop', back)
  const front = across.map(x => {
    const [, v] = place('front', 'nose', [0.18, 0.56, -0.371], [0, 0, -1])
    const [, w] = place('top', 'nose', [x, 0.56, -0.371], [0, 0, -1])
    return [
      [-x, v],
      [x, w],
    ]
  })
  seams.set('fronttop', front)
  for (const k of ['back', 'front'])
    seams.set(
      'top' + k,
      seams.get(k + 'top').map(([x, y]) => [y, x]),
    )
}
export const NEXT = {
  left: ['back', 'front', 'top'],
  right: ['back', 'front', 'top'],
  top: ['left', 'right', 'back', 'front'],
  back: ['left', 'right', 'top'],
  front: ['left', 'right', 'top'],
}

/**
 * How a drawing on panel `from` goes on on panel `to`: { turn, cos, sin, x, y }.
 * A flat body is unfolded around the edge nearest to [u, v]. Null when the
 * panels do not touch.
 */
export function unfold(from, to, u, v, reach = 0.05) {
  const line = seams.get(from + to)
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
  const step = Math.hypot(
    line[last][0][0] - line[0][0][0],
    line[last][0][1] - line[0][0][1],
  )
  const dw = Math.min(1.5, Math.max(0.2, (reach / step) * last))
  const [w0, w1] = [Math.max(0, where - dw), Math.min(last, where + dw)]
  const [a0, a1, b0, b1] = [pick(0, w0), pick(0, w1), pick(1, w0), pick(1, w1)]
  const turn =
    Math.atan2(b1[1] - b0[1], b1[0] - b0[0]) - Math.atan2(a1[1] - a0[1], a1[0] - a0[0])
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
export const mirror = (side, u) => [side === 'left' ? 'right' : side === 'right' ? 'left' : side, -u]
