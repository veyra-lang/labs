// The map of a circuit, drawn on a canvas: sea, island, road, elements. The editor, the
// small pictures in the lists and the picture to share all come from here.
//
// Everything is drawn in metres. x grows to the east, z to the south, as on the map of a race.
import { clamp, metresOf, mod, pose } from './editor-line.mjs'
import { PLACES, PROPS, TIMES, halfAt, valueAt } from './editor-sketch.mjs'

const REGIONS = [
  {
    sea: '#0e3d49',
    low: '#1f7f80',
    coast: '#6d7568',
    land: '#4a6a45',
    patch: '#577a4d',
    tree: ['#2f4d32', '#a4502f', '#b98435', '#3d6338'],
    wall: '#6a6a61',
  },
  {
    sea: '#0d5060',
    low: '#3aa6a4',
    coast: '#f0dfb2',
    land: '#d9bb80',
    patch: '#e3c993',
    tree: ['#8a8f4e', '#a99b58', '#8d8674', '#a39c88'],
    wall: '#a88555',
  },
  {
    sea: '#0e3a40',
    low: '#24665d',
    coast: '#5e6354',
    land: '#2f5236',
    patch: '#3a6240',
    tree: ['#1d3a27', '#28502f', '#4b7a3e', '#1f4430'],
    wall: '#4d4431',
  },
  {
    sea: '#12344c',
    low: '#4a86a5',
    coast: '#b9cfdf',
    land: '#e4edf3',
    patch: '#f2f7fa',
    tree: ['#2f5550', '#3f6a62', '#8ea3ad', '#345c55'],
    wall: '#8ea6b8',
  },
  {
    sea: '#0c2a38',
    low: '#1f5563',
    coast: '#5b5a55',
    land: '#474846',
    patch: '#525350',
    tree: ['#c65a2a', '#2f6f9c', '#8a8f91', '#d0a13a'],
    wall: '#33322f',
    boxes: true,
  },
]
/** Colours of the nine grounds, and of their marks. */
export const GROUND = [
  ['#4d5053', '#5d6164'],
  ['#a35a42', '#8a4835'],
  ['#b88b59', '#98703f'],
  ['#dfbd7c', '#c9a463'],
  ['#6a4a32', '#573b27'],
  ['#f3f7fa', '#cfdde8'],
  ['#a5d6ec', '#d8f0fa'],
  ['#3a4852', '#6d8b9b'],
  ['#9c9b92', '#807f77'],
]
const ACID = '#ebff00'
const PAPER = '#fffdf2'
const INK = '#0d100e'
const WATER = '#1b7f93'
const DEEP = '#0c4657'
const WOOD = '#c99a62'

const grain = (a, b) => {
  let h = Math.imul(a, 374761393) ^ Math.imul(b, 668265263)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/** What a picture needs to know about a road, worked out once. */
export function survey(sketch, road, track = null) {
  const { count, x, z, y, u, step } = road
  const half = Float64Array.from(u, (_, i) => halfAt(sketch, road, i * step, track))
  const nx = new Float64Array(count)
  const nz = new Float64Array(count)
  let [x0, z0, x1, z1] = [1e9, 1e9, -1e9, -1e9]
  for (let i = 0; i < count; i++) {
    const a = (i + count - 1) % count
    const b = (i + 1) % count
    const l = Math.hypot(x[b] - x[a], z[b] - z[a]) || 1
    nx[i] = -(z[b] - z[a]) / l
    nz[i] = (x[b] - x[a]) / l
    x0 = Math.min(x0, x[i])
    x1 = Math.max(x1, x[i])
    z0 = Math.min(z0, z[i])
    z1 = Math.max(z1, z[i])
  }
  const ground = Uint8Array.from(u, v => valueAt(sketch.ground, v))
  return {
    sketch,
    road,
    half,
    nx,
    nz,
    ground,
    box: [x0, z0, x1, z1],
    decor: decor(road, half, [x0, z0, x1, z1]),
    y,
  }
}

/** A soft hilly number from 0 to 1, for woods and clearings. */
function woods(x, z) {
  const [a, b] = [Math.floor(x), Math.floor(z)]
  const ease = t => t * t * (3 - 2 * t)
  const [u, v] = [ease(x - a), ease(z - b)]
  const mix = (p, q, t) => p + (q - p) * t
  return mix(mix(grain(a, b), grain(a + 1, b), u), mix(grain(a, b + 1), grain(a + 1, b + 1), u), v)
}

/** Trees and rocks in small woods, away from the road. The same circuit has the same ones. */
function decor(road, half, [x0, z0, x1, z1]) {
  const list = []
  const cell = 2.5
  for (let a = Math.floor((x0 - 12) / cell); a * cell < x1 + 12; a++)
    for (let b = Math.floor((z0 - 12) / cell); b * cell < z1 + 12; b++) {
      const x = (a + grain(b, a + 7) * 0.8) * cell
      const z = (b + grain(a + 3, b) * 0.8) * cell
      // Thick in the middle of a wood, a single tree now and then outside.
      const thick = woods(x / 15 + 40, z / 15 + 40)
      if (grain(a, b) > (thick - 0.42) * 2.6 && grain(a + 9, b) > 0.035) continue
      let far = 1e9
      for (let i = 0; i < road.count; i += 3) {
        const d = Math.hypot(road.x[i] - x, road.z[i] - z) - half[i]
        if (d < far) far = d
        if (far < 2) break
      }
      if (far < 2 || far > 10.5) continue
      const k = grain(a + 5, b + 5)
      list.push({
        x,
        z,
        r: 0.65 + grain(a, b + 11) * 0.85,
        k: k < 0.09 ? 1 : k < 0.17 ? 2 : k < 0.6 ? 0 : 3,
        a: grain(a, b),
      })
    }
  return list.sort((p, q) => p.z - q.z)
}

/**
 * The island around a road: a function (metres from the road) -> path of the line there.
 * The distance is kept on a grid, softened, and made a little uneven like a real coast.
 */
function shore(road, [x0, z0, x1, z1]) {
  const cell = 2
  const edge = 32
  const cols = Math.ceil((x1 - x0 + 2 * edge) / cell) + 1
  const rows = Math.ceil((z1 - z0 + 2 * edge) / cell) + 1
  const [left, top] = [x0 - edge, z0 - edge]
  let field = new Float32Array(cols * rows)
  const by = Math.max(1, Math.round(3 / road.step))
  const nodes = Math.ceil(road.count / by)
  const nx = Float32Array.from({ length: nodes }, (_, i) => road.x[i * by])
  const nz = Float32Array.from({ length: nodes }, (_, i) => road.z[i * by])
  for (let r = 0; r < rows; r++) {
    const z = top + r * cell
    // Where the road crosses this row, and which way it goes there.
    const cuts = []
    for (let i = 0; i < nodes; i++) {
      const k = (i + 1) % nodes
      if (nz[i] <= z !== nz[k] <= z)
        cuts.push([
          nx[i] + ((z - nz[i]) / (nz[k] - nz[i])) * (nx[k] - nx[i]),
          nz[k] > nz[i] ? 1 : -1,
        ])
    }
    for (let c = 0; c < cols; c++) {
      const x = left + c * cell
      let turns = 0
      for (const [at, way] of cuts) if (at < x) turns += way
      let far = turns ? 0 : 1e9
      if (!turns)
        for (let i = 0; i < nodes; i++) {
          const a = nx[i] - x
          const b = nz[i] - z
          const d = a * a + b * b
          if (d < far) far = d
        }
      field[r * cols + c] = Math.sqrt(far) + (woods(x / 11 + 9, z / 11 + 9) - 0.5) * 3.4
    }
  }
  for (let pass = 0; pass < 6; pass++) {
    const next = field.slice()
    const a = pass % 2 ? cols : 1
    for (let i = 2 * a; i < field.length - 2 * a; i++)
      next[i] = (field[i - 2 * a] + field[i - a] + field[i] + field[i + a] + field[i + 2 * a]) / 5
    field = next
  }
  const paths = new Map()
  return reach => {
    if (!paths.has(reach)) paths.set(reach, contour(field, cols, rows, reach, left, top, cell))
    return paths.get(reach)
  }
}
/** The line around all places of a grid that are lower than `level`, as a path. */
function contour(field, cols, rows, level, left, top, cell) {
  const next = new Map()
  const spot = new Map()
  // The number of a side of a cell: along the row, or down the column.
  const side = (c, r, down) => {
    const key = (r * cols + c) * 2 + down
    if (!spot.has(key)) {
      const a = field[r * cols + c]
      const b = field[(r + down) * cols + c + 1 - down]
      const t = (level - a) / (b - a)
      spot.set(key, [left + (c + (down ? 0 : t)) * cell, top + (r + (down ? t : 0)) * cell])
    }
    return key
  }
  const low = (c, r) =>
    c > 0 && r > 0 && c < cols - 1 && r < rows - 1 && field[r * cols + c] < level
  for (let r = 0; r < rows - 1; r++)
    for (let c = 0; c < cols - 1; c++) {
      const on = low(c, r) | (low(c + 1, r) << 1) | (low(c + 1, r + 1) << 2) | (low(c, r + 1) << 3)
      if (!on || on === 15) continue
      const sides = [
        () => side(c, r, 0),
        () => side(c + 1, r, 1),
        () => side(c, r + 1, 0),
        () => side(c, r, 1),
      ]
      // With the land on the same hand: from the side where one leaves it to the next.
      for (let k = 0; k < 4; k++) {
        if (!((on >> k) & 1) || (on >> ((k + 1) % 4)) & 1) continue
        let e = (k + 3) % 4
        while ((on >> e) & 1) e = (e + 3) % 4
        next.set(sides[k](), sides[e]())
      }
    }
  const path = new Path2D()
  for (const first of next.keys()) {
    if (!next.has(first)) continue
    let at = first
    const line = []
    while (next.has(at)) {
      line.push(spot.get(at))
      const to = next.get(at)
      next.delete(at)
      at = to
    }
    // Round corners: from middle to middle.
    const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
    path.moveTo(...mid(line.at(-1), line[0]))
    for (const [i, p] of line.entries())
      path.quadraticCurveTo(...p, ...mid(p, line[(i + 1) % line.length]))
    path.closePath()
  }
  return path
}

/** A view that shows the whole circuit in w x h points, with free room at the edges. */
export function frame(info, w, h, room = [12, 12, 12, 12]) {
  const [x0, z0, x1, z1] = info.box
  const wide = info.half.reduce((a, b) => Math.max(a, b), 0) + 1.5
  const [top, right, bottom, left] = room
  const scale = Math.min(
    (w - left - right) / (x1 - x0 + 2 * wide),
    (h - top - bottom) / (z1 - z0 + 2 * wide),
  )
  return {
    scale: clamp(scale, 0.4, 14),
    x: (x0 + x1) / 2 - (left - right) / 2 / scale,
    z: (z0 + z1) / 2 - (top - bottom) / 2 / scale,
  }
}

/**
 * Draw a circuit.
 *
 * view   { x, z, scale } the place in the middle and points per metre
 * more   { ratio, track, time, plain } the built circuit makes blocks, posts and moving things exact
 */
export function drawMap(ctx, w, h, view, info, more = {}) {
  const { sketch, road, half, nx, nz, ground } = info
  const { count, x, z, y } = road
  const { ratio = 1, track = null, time = 0 } = more
  const place = PLACES[sketch.place]
  const look = REGIONS[place.region]
  const k = view.scale
  const px = v => v / k
  const world = () =>
    ctx.setTransform(
      ratio * k,
      0,
      0,
      ratio * k,
      ratio * (w / 2 - view.x * k),
      ratio * (h / 2 - view.z * k),
    )

  ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
  ctx.fillStyle = look.sea
  ctx.fillRect(0, 0, w, h)
  world()
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'

  // ---- the island ----
  const coast = (info.coast ??= shore(road, info.box))
  const land = (color, reach, alpha = 1) => {
    ctx.globalAlpha = alpha
    ctx.fillStyle = color
    ctx.fill(coast(reach))
  }
  land(look.low, 22.5, 0.35)
  land(look.low, 17.5, 0.7)
  land('#eaf6f2', 14)
  land(look.coast, 13.5)
  land(look.land, 12)
  land(look.patch, 7, 0.55)
  ctx.globalAlpha = 1
  if (k > 1.6) plants(ctx, info.decor, look)

  // ---- the road ----
  const at = (s, d) => {
    const p = pose(road, s)
    return [p.x - p.fz * d, p.z + p.fx * d]
  }
  const edge = (i, d) => [x[i % count] + nx[i % count] * d, z[i % count] + nz[i % count] * d]
  /** A piece of the road between two nodes and between two parts of its width. */
  const piece = (from, to, a = -1, b = 1, dx = 0, dz = 0, more = 0) => {
    const path = new Path2D()
    for (let i = from; i <= to; i++) {
      const [p, q] = edge(i, half[i % count] * a - more)
      path.lineTo(p + dx, q + dz)
    }
    for (let i = to; i >= from; i--) {
      const [p, q] = edge(i, half[i % count] * b + more)
      path.lineTo(p + dx, q + dz)
    }
    path.closePath()
    return path
  }
  // Walls below a raised road, as if one looked a little from the south.
  const walls = (from, to) => {
    ctx.fillStyle = look.wall
    ctx.beginPath()
    for (let i = from; i < to; i++) {
      const a = y[i % count] * 0.42
      const b = y[(i + 1) % count] * 0.42
      if (a < 0.03 && b < 0.03) continue
      for (const side of [-1, 1]) {
        const [p, q] = edge(i, (half[i % count] + 0.22) * side)
        const [r, s] = edge(i + 1, (half[(i + 1) % count] + 0.22) * side)
        ctx.moveTo(p, q)
        ctx.lineTo(r, s)
        ctx.lineTo(r, s + b)
        ctx.lineTo(p, q + a)
        ctx.closePath()
      }
    }
    ctx.fill()
  }
  const surface = (from, to) => {
    ctx.fillStyle = PLACES[sketch.place].region === 3 ? '#7f93a3' : PAPER
    ctx.fill(piece(from, to, -1, 1, 0, 0, Math.max(0.2, px(1.3))))
    for (let i = from; i < to;) {
      let e = i + 1
      while (e < to && ground[e % count] === ground[i % count]) e++
      const g = ground[i % count]
      ctx.fillStyle = GROUND[g][0]
      ctx.fill(piece(i, e))
      if (k > 3.2) marks(g, i, e)
      i = e
    }
    // Higher parts are lighter.
    for (let i = from; i < to; i += 2) {
      const up = y[i % count]
      if (up < 0.4) continue
      ctx.fillStyle = `rgba(255,255,255,${Math.min(0.2, up * 0.045).toFixed(3)})`
      ctx.fill(piece(i, Math.min(to, i + 2)))
    }
  }
  /** Small signs of a ground: joints of planks, ruts, stones. */
  function marks(g, from, to) {
    ctx.strokeStyle = ctx.fillStyle = GROUND[g][1]
    ctx.lineWidth = Math.max(px(0.8), 0.07)
    ctx.beginPath()
    const each = road.step
    if (g === 2 || g === 1 || g === 8) {
      const gap = Math.max(1, Math.round((g === 2 ? 1 : 1.5) / each))
      for (let i = Math.ceil(from / gap) * gap; i < to; i += gap) {
        ctx.moveTo(...edge(i, -half[i % count]))
        ctx.lineTo(...edge(i, half[i % count]))
        if (g !== 2) {
          const off = (i / gap) % 2 ? 0.25 : -0.25
          for (let d = -0.5; d <= 0.5; d += 0.5) {
            ctx.moveTo(...edge(i, half[i % count] * (d + off)))
            ctx.lineTo(...edge(i + gap, half[(i + gap) % count] * (d + off)))
          }
        }
      }
      ctx.stroke()
    } else if (g === 3 || g === 4) {
      for (let i = from; i < to; i++)
        for (let q = 0; q < 2; q++) {
          const [a, b] = edge(i, half[i % count] * (grain(i, q) * 1.8 - 0.9))
          const r = 0.07 + grain(i, q + 9) * (g === 4 ? 0.2 : 0.08)
          ctx.moveTo(a + r, b)
          ctx.arc(a, b, r, 0, 7)
        }
      ctx.fill()
    } else if (g === 5) {
      for (const d of [-0.34, -0.1, 0.1, 0.34])
        for (let i = from; i <= to; i++) ctx[i === from ? 'moveTo' : 'lineTo'](...edge(i, d * 3))
      ctx.stroke()
    } else if (g === 6 || g === 7) {
      for (let i = from; i < to; i += 3) {
        const d = half[i % count] * (grain(i, 1) * 1.5 - 0.75)
        const [a, b] = edge(i, d)
        ctx.moveTo(a, b)
        ctx.lineTo(a + 0.5, b - 0.5)
      }
      ctx.stroke()
    }
    if (g === 0 || g === 7) {
      ctx.strokeStyle = '#ffffff40'
      ctx.lineWidth = 0.11
      ctx.beginPath()
      for (let i = Math.ceil(from / 6) * 6; i + 3 < to; i += 6) {
        ctx.moveTo(...edge(i, 0))
        ctx.lineTo(...edge(i + 3, 0))
      }
      ctx.stroke()
    }
  }
  const shadow = (from, to) => {
    ctx.fillStyle = '#04080a55'
    ctx.beginPath()
    const path = new Path2D()
    const line = side => {
      const row = []
      for (let i = from; i <= to; i++) {
        const [p, q] = edge(i, (half[i % count] + 0.3) * side)
        row.push([p + 0.25 + y[i % count] * 0.4, q + 0.35 + y[i % count] * 0.62])
      }
      return row
    }
    for (const [p, q] of [...line(-1), ...line(1).reverse()]) path.lineTo(p, q)
    path.closePath()
    ctx.fill(path)
  }
  shadow(0, count)
  walls(0, count)
  surface(0, count)
  start()
  const things = { ctx, info, at, px, k, track, time, road }
  for (const item of sketch.items) if (!over(item)) glyph(things, item)
  extras(things)
  // Bridges once more, above the road below them.
  for (const b of road.bridges) {
    const reach = (half[Math.round(b.low / road.step) % count] + 2.2) / Math.max(0.5, b.sine)
    const from = Math.floor((b.high - reach) / road.step)
    const to = Math.ceil((b.high + reach) / road.step)
    if (from < 0 || to > count + from) continue
    shadow(from, to)
    walls(from, to)
    surface(from, to)
    for (const item of sketch.items) if (over(item, b)) glyph(things, item)
  }
  function over(item, bridge) {
    const s = metresOf(road, item.u)
    return road.bridges.some(
      b => (!bridge || b === bridge) && b.high > s - 4 && b.high < s + item.length + 4,
    )
  }
  if (track) moving(things)
  function start() {
    // Two rows of squares across the road and an arrow in front.
    const wide = half[0]
    const cells = Math.max(6, Math.round(wide * 3))
    for (let r = 0; r < 2; r++)
      for (let c = 0; c < cells; c++) {
        ctx.fillStyle = (r + c) % 2 ? PAPER : INK
        const a = -wide + (c * 2 * wide) / cells
        quad(
          ctx,
          at(r * 0.55 - 0.55, a),
          at(r * 0.55, a),
          at(r * 0.55, a + (2 * wide) / cells),
          at(r * 0.55 - 0.55, a + (2 * wide) / cells),
        )
      }
    chevron({ ctx, at }, 1.6, 0, 1.5, PAPER, 0.28)
  }

  // ---- the light of the hour ----
  const hour = TIMES[sketch.time]?.id
  const tint = { gold: '#ff9a3c2e', night: '#0a1a4a78', mist: '#e8eef026', aurora: '#0f2a5a66' }[
    hour
  ]
  if (tint) {
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    ctx.fillStyle = tint
    ctx.fillRect(0, 0, w, h)
  }
  world()
}

function plants(ctx, list, look) {
  for (const t of list) {
    ctx.fillStyle = '#04080a3d'
    ctx.beginPath()
    if (look.boxes) {
      const [a, b] = t.a > 0.3 ? [2.4, 1] : [1, 2.4]
      ctx.fillRect(t.x - a / 2 + 0.25, t.z - b / 2 + 0.35, a, b)
      ctx.fillStyle = look.tree[t.k]
      ctx.fillRect(t.x - a / 2, t.z - b / 2, a, b)
      ctx.fillStyle = '#ffffff1f'
      ctx.fillRect(t.x - a / 2, t.z - b / 2, a, 0.18)
      continue
    }
    ctx.arc(t.x + 0.3, t.z + 0.45, t.r, 0, 7)
    ctx.fill()
    ctx.fillStyle = look.tree[t.k]
    ctx.beginPath()
    ctx.arc(t.x, t.z, t.r, 0, 7)
    ctx.fill()
    ctx.fillStyle = '#ffffff1c'
    ctx.beginPath()
    ctx.arc(t.x - t.r * 0.25, t.z - t.r * 0.3, t.r * 0.55, 0, 7)
    ctx.fill()
  }
}

const quad = (ctx, a, b, c, d) => {
  ctx.beginPath()
  ctx.moveTo(...a)
  ctx.lineTo(...b)
  ctx.lineTo(...c)
  ctx.lineTo(...d)
  ctx.closePath()
  ctx.fill()
}
function chevron({ ctx, at }, s, d, size, color, thick) {
  ctx.strokeStyle = color
  ctx.lineWidth = thick
  ctx.beginPath()
  ctx.moveTo(...at(s, d - size * 0.6))
  ctx.lineTo(...at(s + size * 0.55, d))
  ctx.lineTo(...at(s, d + size * 0.6))
  ctx.stroke()
}

/** Draw one element on the road. */
function glyph(t, item) {
  const { ctx, info, at, px, road, track } = t
  const s0 = metresOf(road, item.u)
  const L = item.length
  const halfAt = s => info.half[Math.round(mod(s, road.length) / road.step) % road.count]
  const w = halfAt(s0 + L / 2)
  const band = (from, to, a, b, color) => {
    const parts = Math.max(1, Math.ceil((to - from) / 0.8))
    const path = new Path2D()
    for (let i = 0; i <= parts; i++) path.lineTo(...at(s0 + from + ((to - from) * i) / parts, a))
    for (let i = parts; i >= 0; i--) path.lineTo(...at(s0 + from + ((to - from) * i) / parts, b))
    path.closePath()
    ctx.fillStyle = color
    ctx.fill(path)
    return path
  }
  const cross = (q, a, b, color, thick) => {
    ctx.strokeStyle = color
    ctx.lineWidth = thick
    ctx.beginPath()
    ctx.moveTo(...at(s0 + q, a))
    ctx.lineTo(...at(s0 + q, b))
    ctx.stroke()
  }
  const along = (from, to, d, color, thick, dash) => {
    ctx.strokeStyle = color
    ctx.lineWidth = thick
    ctx.setLineDash(dash ?? [])
    ctx.beginPath()
    const parts = Math.max(1, Math.ceil((to - from) / 0.8))
    for (let i = 0; i <= parts; i++) ctx.lineTo(...at(s0 + from + ((to - from) * i) / parts, d))
    ctx.stroke()
    ctx.setLineDash([])
  }
  /** Getting lighter means going up. */
  const slope = (from, to, a, b, up) => {
    const parts = 6
    for (let i = 0; i < parts; i++) {
      const v = up ? (i + 1) / parts : 1 - i / parts
      const q = (to - from) / parts
      band(
        from + i * q,
        from + (i + 1) * q + 0.02,
        a,
        b,
        `rgba(255,253,242,${(0.1 + v * 0.5).toFixed(2)})`,
      )
    }
  }
  const ramp = (from, to, a, b) => {
    slope(from, to, a, b, true)
    const size = Math.min(b - a, 2.2) * 0.62
    for (const q of [0.3, 0.62])
      chevron(t, s0 + from + (to - from) * q - size * 0.2, (a + b) / 2, size, INK + 'b0', 0.24)
    cross(to, a, b, ACID, Math.max(0.22, px(2)))
  }
  const lane = (side, wide) => (side > 0 ? [w - wide, w] : [-w, -w + wide])
  const rest = (side, wide) => (side > 0 ? [-w, w - wide] : [-w + wide, w])
  const d = item.d ?? 0
  switch (item.type) {
    case 'kicker': {
      const wide = item.width ? item.width / 2 : w
      ramp(0, L, Math.max(-w, d - wide), Math.min(w, d + wide))
      break
    }
    case 'gap': {
      const [a, b] = item.lane ? rest(item.side, item.lane) : [-w, w]
      const from = Math.max(1, (L - item.hole) / 2)
      ramp(0, from, a, b)
      band(from, from + item.hole, a, b, DEEP)
      band(from + 0.3, from + item.hole, a + 0.2, b - 0.2, WATER)
      slope(from + item.hole, L, a, b, false)
      if (item.lane) {
        band(0, L, ...lane(item.side, item.lane), GROUND[item.by][0])
        along(0, L, item.side * (w - item.lane), PAPER, Math.max(0.1, px(1)))
      }
      break
    }
    case 'table': {
      const up = Math.max(0.5, (L - item.top) / 2)
      ramp(0, up, -w, w)
      band(up, L - up, -w, w, '#fffdf299')
      slope(L - up, L, -w, w, false)
      break
    }
    case 'rhythm': {
      const each = L / item.count
      const [a, b] = item.lane ? rest(item.side, item.lane) : [-w, w]
      for (let i = 0; i < item.count; i++) {
        slope(i * each, (i + 0.5) * each, a, b, true)
        slope((i + 0.5) * each, (i + 1) * each, a, b, false)
      }
      break
    }
    case 'crest':
      slope(0, L / 2, -w, w, true)
      slope(L / 2, L, -w, w, false)
      break
    case 'ledge':
      slope(0, L, -w, w, true)
      cross(L, -w, w, INK, 0.35)
      cross(L - 0.3, -w, w, ACID, Math.max(0.2, px(2)))
      break
    case 'washboard': {
      const [a, b] = item.lane ? rest(item.side, item.lane) : [-w, w]
      band(0, L, a, b, '#0d100e38')
      for (let q = 0.3; q < L; q += 0.62) cross(q, a + 0.15, b - 0.15, '#fffdf28c', 0.17)
      break
    }
    case 'moguls':
      for (let q = item.pitch / 2, r = 0; q < L; q += item.pitch * 0.6, r++)
        for (let c = -w + 0.9 + (r % 2) * item.pitch * 0.5; c < w - 0.4; c += item.pitch) {
          const [a, b] = at(s0 + q, c)
          ctx.fillStyle = '#0d100e40'
          ctx.beginPath()
          ctx.arc(a + 0.12, b + 0.18, 0.72, 0, 7)
          ctx.fill()
          ctx.fillStyle = '#fffdf28c'
          ctx.beginPath()
          ctx.arc(a, b, 0.62, 0, 7)
          ctx.fill()
        }
      break
    case 'logs':
      for (let i = 0; i < item.count; i++) {
        const q = ((i + 0.5) * L) / item.count
        cross(q + 0.12, -w, w, '#0d100e66', 0.5)
        cross(q, -w, w, '#7a5230', 0.44)
        cross(q - 0.08, -w, w, '#a87a4c', 0.12)
      }
      break
    case 'steps': {
      const [a, b] = item.lane ? rest(item.side, item.lane) : [-w, w]
      const up =
        road.y[Math.round(mod(s0 + L, road.length) / road.step) % road.count] >=
        road.y[Math.round(s0 / road.step) % road.count]
      for (let i = 0; i < item.count; i++) {
        const v = up ? (i + 1) / item.count : 1 - i / item.count
        band(
          (i * L) / item.count,
          ((i + 1) * L) / item.count,
          a,
          b,
          `rgba(255,253,242,${(0.15 + v * 0.5).toFixed(2)})`,
        )
        cross((i * L) / item.count, a, b, INK + 'a0', 0.16)
      }
      break
    }
    case 'patch': {
      const a = Math.max(-w, d - item.width / 2)
      const b = Math.min(w, d + item.width / 2)
      const path = band(0, L, a, b, GROUND[item.ground][0])
      ctx.strokeStyle = GROUND[item.ground][1]
      ctx.lineWidth = 0.18
      ctx.stroke(path)
      break
    }
    case 'ford':
    case 'narrow': {
      const deep = item.type === 'narrow'
      band(0, L, -w, w, deep ? DEEP : '#2a93a5')
      for (let q = 1; q < L - 0.5; q += 1.5)
        for (const c of [-0.62, 0.55])
          along(q, q + 0.7, c * w + ((q * 7) % 3) * 0.2, '#ffffff45', 0.1)
      if (item.bridge) {
        const a = d - item.bridge / 2
        const b = d + item.bridge / 2
        band(0, L, a - 0.12, b + 0.12, '#0d100e55')
        band(0, L, a, b, WOOD)
        for (let q = 0.5; q < L; q += 0.7) cross(q, a, b, '#8f6638', 0.09)
      }
      break
    }
    case 'bowl':
    case 'halfpipe':
    case 'camber': {
      const sides = item.type === 'halfpipe' ? [-1, 1] : [item.side]
      for (const side of sides)
        for (let i = 0; i < 5; i++) {
          const from = item.type === 'camber' ? -w + (i * 2 * w) / 5 : (i * w) / 5
          const to = from + (item.type === 'camber' ? (2 * w) / 5 : w / 5)
          const [a, b] = side > 0 ? [from, to] : [-to, -from]
          band(0, L, a, b, `rgba(255,253,242,${(0.05 + i * 0.12).toFixed(2)})`)
        }
      for (const side of sides) along(0, L, side * (w - 0.1), ACID, Math.max(0.14, px(1.5)))
      break
    }
    case 'ditch':
      along(0.4, L - 0.4, d, '#0d100e55', item.width + 0.3)
      along(0.4, L - 0.4, d, '#0d100e88', item.width * 0.55)
      break
    case 'deck': {
      const a = d - item.width / 2
      const b = d + item.width / 2
      band(0, L, a + 0.35, b + 0.45, '#0d100e66')
      band(item.ramp, L, a, b, GROUND[item.ground][0])
      ramp(0, item.ramp, a, b)
      along(item.ramp, L, a, PAPER, Math.max(0.1, px(1)))
      along(item.ramp, L, b, PAPER, Math.max(0.1, px(1)))
      cross(L, a, b, INK, 0.3)
      break
    }
    case 'split': {
      const a = d - item.width / 2
      const b = d + item.width / 2
      if (item.left >= 0) band(1, L - 1, -w, a, GROUND[item.left][0])
      if (item.right >= 0) band(1, L - 1, b, w, GROUND[item.right][0])
      along(2.2, L - 2.2, d, '#0d100e66', item.width + 0.5)
      along(2.2, L - 2.2, d, '#7c8071', item.width)
      along(2.4, L - 2.4, d, '#5b7a4d', Math.max(0.2, item.width - 0.5))
      break
    }
    case 'blocks':
      if (track) break
      for (let i = 0; i < item.count; i++) {
        const q = ((i + 0.5) * L) / item.count
        const [a, b] = lane((i % 2 ? -1 : 1) * item.first, item.reach)
        band(q - 0.35, q + 0.35, a, b, '#e8562b')
      }
      break
    case 'pillar':
      if (track) break
      for (let i = 0; i < item.count; i++) {
        const [a, b] = at(s0 + ((i + 0.5) * L) / item.count, (i % 2 ? -1 : 1) * item.d)
        ctx.fillStyle = '#e8562b'
        ctx.beginPath()
        ctx.arc(a, b, item.width / 2, 0, 7)
        ctx.fill()
      }
      break
    case 'tunnel': {
      const path = band(0, L, -w - 0.6, w + 0.6, '#12161599')
      for (let q = 0.4; q < L; q += 1.6) cross(q, -w - 0.6, w + 0.6, '#fffdf233', 0.14)
      ctx.strokeStyle = PAPER + '99'
      ctx.lineWidth = Math.max(0.12, px(1))
      ctx.stroke(path)
      break
    }
    case 'gate':
      cross(L / 2, -w, w, '#0d100e55', 0.2)
      for (const side of [-1, 1])
        band(L / 2 - 0.3, L / 2 + 0.3, side * w, side * (w + 0.5), '#e8562b')
      if (!track) band(L / 2 - 0.12, L / 2 + 0.12, -w, 0, PAPER)
      break
    case 'tram':
    case 'slider': {
      const wide = item.type === 'tram' ? w + 4 : w
      for (const q of [L / 2 - 0.6, L / 2 + 0.6]) cross(q, -wide, wide, '#d8d5c8', 0.13)
      if (item.type === 'tram')
        for (let c = -wide; c < wide; c += 0.9) {
          ctx.strokeStyle = '#5b463480'
          ctx.lineWidth = 0.2
          ctx.beginPath()
          ctx.moveTo(...at(s0 + L / 2 - 0.9, c))
          ctx.lineTo(...at(s0 + L / 2 + 0.9, c))
          ctx.stroke()
        }
      if (!track) band(L / 2 - 0.8, L / 2 + 0.8, -1, 1.2, '#e8562b')
      break
    }
    case 'swing':
      cross(L / 2, -item.reach, item.reach, '#0d100e66', item.width * 0.9)
      cross(L / 2, -w, w, '#fffdf266', 0.1)
      break
    case 'drawbridge': {
      const m = L / 2
      band(1, L - 1, -w, w, WATER)
      band(1, m - 0.25, -w + 0.1, w - 0.1, WOOD)
      band(m + 0.25, L - 1, -w + 0.1, w - 0.1, WOOD)
      for (let q = 1.5; q < L - 1; q += 0.8) cross(q, -w + 0.1, w - 0.1, '#8f6638', 0.1)
      cross(m, -w, w, INK, 0.3)
      break
    }
    case 'waves':
      band(0, L, -w - 0.4, w + 0.4, WATER)
      band(0, L, -w, w, WOOD)
      for (let q = 0; q < L; q += item.wave / 2) {
        const move = mod(q + t.time * (item.wave / item.period), L)
        cross(move, -w, w, '#fffdf266', 0.5)
      }
      break
    case 'tide': {
      const level = 0.5 + 0.5 * Math.sin((t.time / item.period + item.phase) * 6.283)
      const [a, b] = item.lane ? rest(item.side, item.lane) : [-w, w]
      band(0, L, a, b, `rgba(27,127,147,${(0.25 + (track ? level : 0.6) * 0.6).toFixed(2)})`)
      along(0, L, a, '#ffffff80', 0.1)
      along(0, L, b, '#ffffff80', 0.1)
      break
    }
    case 'belt': {
      const a = Math.max(-w, d - item.width / 2)
      const b = Math.min(w, d + item.width / 2)
      band(0, L, a, b, '#23282a')
      const way = item.speed < 0 ? -1 : 1
      for (let q = 0; q < L; q += 1.8) {
        const m = mod(q + t.time * item.speed, L)
        const size = Math.min(1.1, item.width * 0.5) * way
        if (m + Math.abs(size) < L) chevron(t, s0 + m, (a + b) / 2, size, ACID, 0.18)
      }
      break
    }
    case 'wind':
      for (let q = 1, r = 0; q < L; q += 2.2, r++) {
        const move = mod(r * 1.7 + t.time * item.force * 0.6, 2 * w)
        const a = item.side > 0 ? w - move : -w + move
        cross(q, a, clamp(a - item.side * 1.5, -w - 1, w + 1), '#ffffff8c', 0.12)
      }
      break
  }
}

/** Things to break and turbo pads. */
function extras(t) {
  const { ctx, at, info, road } = t
  for (const [u, d] of info.sketch.boosts) pad(t, metresOf(road, u), d)
  for (const [kind, u, d, angle = 0, scale = 1] of info.sketch.props) {
    const s = metresOf(road, u)
    const [x, z] = at(s, d)
    ctx.save()
    ctx.translate(x, z)
    const p = pose(road, s)
    ctx.rotate(Math.atan2(p.fx, -p.fz) + (angle * Math.PI) / 180)
    ctx.scale(scale, scale)
    thing(ctx, PROPS[kind][0])
    ctx.restore()
  }
}
export function pad(t, s, d) {
  const { ctx, at } = t
  const w = 0.62
  ctx.fillStyle = '#0d100ecc'
  quad(ctx, at(s - 0.95, d - w), at(s + 0.95, d - w), at(s + 0.95, d + w), at(s - 0.95, d + w))
  for (const q of [-0.6, 0.05]) chevron(t, s + q, d, 0.95, ACID, 0.22)
}
/** A breakable thing seen from above, driving direction up, in metres. */
export function thing(ctx, kind) {
  const disc = (x, y, r, color) => {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(x, y, r, 0, 7)
    ctx.fill()
  }
  const box = (w, h, color, x = 0, y = 0) => {
    ctx.fillStyle = color
    ctx.fillRect(x - w / 2, y - h / 2, w, h)
  }
  ctx.fillStyle = '#04080a50'
  ctx.beginPath()
  ctx.arc(0.08, 0.14, 0.36, 0, 7)
  ctx.fill()
  switch (kind) {
    case 'cone':
      box(0.46, 0.46, '#b9400f')
      disc(0, 0, 0.17, '#ff7a2a')
      disc(0, 0, 0.09, '#fff3e8')
      break
    case 'drum':
      disc(0, 0, 0.28, '#e8562b')
      disc(0, 0, 0.17, '#fff3e8')
      break
    case 'barrier':
      box(1.1, 0.24, PAPER)
      for (const x of [-0.42, -0.06, 0.3]) box(0.18, 0.24, '#d8332a', x)
      break
    case 'crate':
      box(0.56, 0.56, '#a9793f')
      box(0.56, 0.08, '#7d5527')
      box(0.08, 0.56, '#7d5527')
      break
    case 'parcels':
      box(0.7, 0.62, '#c69a62')
      box(0.7, 0.07, '#8f6b3c')
      box(0.3, 0.3, '#ddb57f', -0.12, -0.1)
      break
    case 'hay':
      box(0.76, 0.5, '#d9b54a')
      box(0.05, 0.5, '#a98426', -0.18)
      box(0.05, 0.5, '#a98426', 0.18)
      break
    case 'fruit':
      box(0.62, 0.5, '#7b542c')
      for (const [x, y] of [
        [-0.16, -0.1],
        [0.04, -0.12],
        [0.18, 0.02],
        [-0.06, 0.08],
      ])
        disc(x, y, 0.1, x > 0 ? '#e23b2e' : '#ff9d2e')
      break
    case 'signLeft':
      ctx.scale(-1, 1)
    // fall through
    case 'sign':
      box(0.95, 0.2, '#f5c518')
      quad(ctx, [-0.23, -0.1], [0.13, -0.1], [0.26, 0], [-0.12, 0], INK)
      quad(ctx, [-0.12, 0], [0.26, 0], [0.13, 0.1], [-0.23, 0.1], INK)
      break
    case 'pallet':
      box(0.86, 0.24, '#8d5839')
      for (let i = -0.36; i < 0.41; i += 0.18) box(0.135, 0.24, '#d09b63', i, 0)
      break
    case 'bin':
      disc(0, 0, 0.24, '#495963')
      disc(0, 0, 0.18, '#a4b7c3')
      box(0.2, 0.05, '#3d5157')
      break
    case 'planter':
      box(0.72, 0.32, '#c68d52')
      for (const i of [-0.22, 0, 0.22]) disc(i, 0, 0.13, '#68ad4d')
      break
    case 'sandbags':
      for (const i of [-0.32, 0, 0.32]) box(0.295, 0.28, '#c5ad80', i, 0)
      for (const i of [-0.15, 0.15]) box(0.28, 0.2, '#e5c691', i, 0)
      break
    case 'flag':
      disc(0, 0, 0.13, INK)
      box(0.6, 0.28, '#f25426', 0.26, 0)
      box(0.57, 0.07, PAPER, 0.28, 0)
      break
    case 'lantern':
      disc(0.09, 0, 0.32, '#ffea694f')
      disc(0, 0, 0.15, INK)
      box(0.28, 0.1, INK, 0.1, 0)
      disc(0.23, 0, 0.12, '#fff48b')
      break
    case 'bush':
      disc(-0.14, 0.02, 0.23, '#32712f')
      disc(0.14, 0, 0.22, '#4c9641')
      disc(0, -0.13, 0.21, '#88b945')
      break
    case 'leaves':
      for (let i = 0; i < 12; i++)
        disc(
          0.28 * Math.cos(i * 2.24),
          0.24 * Math.sin(i * 1.42),
          0.12,
          ['#df6c20', '#fac31a', '#ba420d'][i % 3],
        )
      break
    case 'snow':
      disc(0, 0, 0.4, '#cbe5f4')
      disc(-0.05, -0.05, 0.31, PAPER)
      break
    case 'icicles':
      for (const i of [-0.22, 0, 0.22]) {
        disc(i, 0, 0.14, '#7bd4f2')
        disc(i, 0, 0.085, '#f2faff')
      }
      break
    case 'snowman':
      disc(0, 0, 0.34, '#ffffff')
      disc(0, 0, 0.2, '#dfeaf2')
      disc(0, 0, 0.12, '#22282b')
      break
    case 'tree':
      disc(0, 0, 0.42, '#2f5a34')
      disc(-0.1, -0.1, 0.24, '#4c8149')
      break
    case 'gifts':
      box(0.62, 0.62, '#d32f3f')
      box(0.62, 0.12, '#ffd34d')
      box(0.12, 0.62, '#ffd34d')
      break
    case 'fence':
      for (const x of [-0.5, -0.25, 0, 0.25, 0.5]) box(0.16, 0.2, '#c8b28d', x)
      box(1.2, 0.07, '#8f7a56')
      break
  }
}

/** Boxes of the built circuit: blocks, posts, and what moves, where it is now. */
function moving({ ctx, track, time }) {
  const box = (b, color, lid) => {
    ctx.save()
    ctx.translate(b.x, b.z)
    ctx.rotate(b.yaw)
    ctx.fillStyle = '#04080a55'
    ctx.fillRect(-b.hx + 0.2, -b.hz + 0.3, b.hx * 2, b.hz * 2)
    ctx.fillStyle = color
    ctx.fillRect(-b.hx, -b.hz, b.hx * 2, b.hz * 2)
    if (lid) {
      ctx.fillStyle = lid
      ctx.fillRect(-b.hx + 0.1, -b.hz + 0.1, b.hx * 2 - 0.2, Math.max(0.06, b.hz * 0.5))
    }
    ctx.restore()
  }
  for (const b of track.solids) if (b.look !== 'island' && b.look) box(b, '#d9d4c5', '#e8562b')
  for (const l of track.shapes) {
    if (!l.clock) continue
    l.view ??= { frame: track.sample(l.s + l.length / 2) }
    const p = l.view.frame
    const now = l.clock(time, p.width)
    for (const b of now.boxes ?? [])
      box(
        {
          x: p.x + Math.cos(p.yaw) * b.d,
          z: p.z + Math.sin(p.yaw) * b.d,
          yaw: p.yaw,
          hx: b.across,
          hz: b.along,
        },
        '#fffdf2',
        '#e8562b',
      )
  }
}

// ---- pictures ----

/** One element on a short straight road, for the buttons of the palette. */
export function sampleOf(canvas, item, w, h, ratio, more = {}) {
  const ends = 2.5
  const long = item ? item.length : 9
  const step = 0.5
  const count = Math.ceil((long + 2 * ends + 8) / step)
  const row = fn => Float64Array.from({ length: count }, (_, i) => fn(i))
  const width = more.width ?? 3
  const road = {
    count,
    step,
    length: count * step,
    span: count,
    x: row(i => i * step),
    z: row(() => 0),
    y: row(() => 0),
    u: row(i => i),
    bend: row(() => 0),
    bridges: [],
  }
  canvas.width = Math.round(w * ratio)
  canvas.height = Math.round(h * ratio)
  const ctx = canvas.getContext('2d')
  const k = Math.min(w / (long + 2 * ends), h / (2 * width + 1))
  ctx.setTransform(
    ratio * k,
    0,
    0,
    ratio * k,
    ratio * (w / 2 - (long / 2 + ends + 2) * k),
    (ratio * h) / 2,
  )
  const at = (s, d) => [s, d]
  ctx.fillStyle = PAPER
  ctx.fillRect(-20, -width - 0.2, 90, 2 * width + 0.4)
  ctx.fillStyle = GROUND[more.ground ?? 0][0]
  ctx.fillRect(-20, -width, 90, 2 * width)
  const info = { half: row(() => width), sketch: { boosts: [], props: [] } }
  const t = { ctx, info, at, px: v => v / k, k, track: null, time: 0.4, road }
  if (item) glyph(t, { ...item, u: (ends + 2) / step })
  return t
}
