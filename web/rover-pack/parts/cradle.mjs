// What carries the heavy things on top of a rover. An engine, bottles, a wing and
// a cage do not stand on the lid: a frame of steel tube in the cargo box holds
// them, bolted to its walls. They come up through the lid, which has an opening
// with a rubber lip for them. So a loose lid rattles around the engine, and when it
// is torn off the engine stays where it is.
import { climb } from '../kinds.mjs'
import { ALLOY, BLACK, DARK, IRON, RUBBER, STEEL } from './metal.mjs'

const FLOAT = 0.012 // how high the heavy things stand above the lid
const BACK = Math.PI / 2

// The room under the lid: height of its edge, half width, front, back, floor, and
// how the edge climbs. The same numbers as in the models of the bodies.
const ROOM = {
  courier: [0.549, 0.186, -0.112, 0.345, 0.28],
  rookie: [0.392, 0.177, -0.31, 0.045, 0.17, z => 0.052 * climb(z, -0.34, 0.2)],
  loaf: [0.4105, 0.182, -0.31, 0.058, 0.17, z => 0.112 * climb(z, -0.33, 0.14)],
  pebble: [0.439, 0.175, -0.3, 0.298, 0.25],
  picnic: [0.588, 0.189, -0.3, 0.3, 0.33],
  pip: [0.532, 0.165, -0.192, 0.264, 0.3],
  barrow: [0.574, 0.168, -0.284, 0.072, 0.33],
  cupid: [0.51, 0.177, -0.078, 0.274, 0.27],
  goose: [0.557, 0.144, -0.03, 0.237, 0.24],
}
export function room(p) {
  const [y, w, z0, z1, floor, up] = ROOM[p.id] ?? [
    p.hull.y1,
    p.hull.w - 0.045,
    p.hull.z0 + 0.05,
    p.hull.z1 - 0.05,
    p.hull.y0 + 0.08,
  ]
  return { w, z0, z1, floor, rim: z => y + (up?.(z) ?? 0) }
}

const raised = new WeakMap()
/** The places of the lid for things that stand on the frame: a little above it. */
export function above(p) {
  if (!raised.has(p))
    raised.set(p, {
      ...p,
      onLid(z) {
        const at = p.onLid(z)
        return { ...at, y: at.y + FLOAT }
      },
    })
  return raised.get(p)
}

/** What an engine needs in the lid, in its own size: half width, front, back. */
const SEATS = {
  petrol: [0.096, 0.137, 0.137],
  diesel: [0.111, 0.143, 0.142],
  v8: [0.127, 0.147, 0.147],
  v6: [0.122, 0.12, 0.12],
  v10: [0.122, 0.133, 0.133],
  v12: [0.122, 0.141, 0.141],
  motors: [0.081, 0.05, 0.05],
  motor: [0.134, 0.086, 0.13],
  blower: [0.092, 0.104, 0.104],
}

/**
 * The openings of a lid and the posts that go through it. An opening: { x, z,
 * w, l, r }: its middle, half width and half length, how much of its corners is
 * cut. x > 0 stands for both sides. A post: { x, z }, x with its side.
 */
export function openings(how, build, p) {
  const { roof: k, lid: l } = p
  const { block, engine, apart } = how
  const posts = []
  const pair = (x, z) => posts.push({ x: -x, z }, { x, z })
  let seat = null
  const what = block || (how.blown ? 'blower' : '')
  if (what) {
    let [half, front, back] = SEATS[what]
    if (what === 'motor' && how.beside) half = 0.115
    if (what === 'motors') front = back = apart / 2 / k + 0.05
    seat = {
      half: half * k,
      z0: engine - front * k,
      z1: engine + back * k,
    }
  }
  if (how.wingNose < 9)
    pair(how.foot, how.wingZ - 0.012 * (build.wing === 4 && how.foot < 0.1 ? 0.75 : 1))
  if (build.turbine && build.tank)
    if (!how.beside)
      for (const dz of build.tank === 1 ? [0] : [-0.053, 0]) pair(0.078 * k, how.across + dz * k)
    else
      for (const s of build.tank === 1 ? [-1] : [-1, 1])
        for (const q of how.count > 1 ? [-0.32, 0.26] : [-0.28, 0.26])
          posts.push({ x: s * how.rack, z: l.z1 - 0.036 + (q - 0.5) * 0.235 * k })
  if (how.caged) for (const z of how.hoops) pair(how.cage, z)
  const holes = []
  if (seat)
    holes.push({
      x: 0,
      z: (seat.z0 + seat.z1) / 2,
      w: seat.half + 0.004,
      l: (seat.z1 - seat.z0) / 2 + 0.004,
      r: 0.02 * k,
    })
  for (const { x, z } of posts) holes.push({ x, z, w: 0.0115, l: 0.0115, r: 0.007 })
  return { seat, posts, holes }
}
/** The corners of an opening, `more` metres wider, as [x, z]. */
export function outline({ x, z, w, l, r }, more = 0) {
  const [a, b] = [w + more, l + more]
  const c = Math.min(r + more * 0.6, a * 0.7, b * 0.7)
  return [
    [a, -b + c],
    [a, b - c],
    [a - c, b],
    [-a + c, b],
    [-a, b - c],
    [-a, -b + c],
    [-a + c, -b],
    [a - c, -b],
  ].map(([u, v]) => [x + u, z + v])
}

/** How high the skin of the lid is: it falls at its edges. */
export function skin(p, x, z) {
  const { lid, hull } = p
  const out = Math.max(0, Math.abs(x) - lid.w) / Math.max(0.02, hull.w - lid.w)
  return p.onLid(z).y - 0.038 * Math.min(1.4, out) ** 2
}

/** The frame in the box, and the posts up to what stands on it. */
export function cradle(body, build) {
  const { plan: how, places: p } = body
  const { seat, posts } = how
  if (!seat && !posts.length) return
  const { roof: k } = p
  const box = room(p)
  const line = how.block
    ? 'engine'
    : how.blown
      ? 'intake'
      : how.wingNose < 9
        ? 'wing'
        : how.caged
          ? 'frame'
          : 'tank'
  const thin = 0.0075
  const keep = z => Math.min(box.z1 - 0.012, Math.max(box.z0 + 0.012, z))
  body.part('cradle', { line, where: 'top', title: 'Steel frame', mass: 1, breaks: 99 }, () => {
    const f = body
    const high = z => box.rim(z) - 0.009
    // Beams from wall to wall, where something stands above them.
    const inside = posts.filter(o => Math.abs(o.x) < box.w - 0.004)
    const wanted = [
      ...(seat ? [seat.z0 + 0.03 * k, seat.z1 - 0.03 * k] : []),
      ...inside.map(o => o.z),
    ]
      .map(keep)
      .sort((a, b) => a - b)
    const beams = []
    for (const z of wanted) if (!beams.length || z - beams.at(-1) > 0.06) beams.push(z)
    if (beams.length === 1) beams.unshift(keep(beams[0] - 0.16))
    const near = z => beams.reduce((a, b) => (Math.abs(b - z) < Math.abs(a - z) ? b : a))
    const rail = Math.min(0.062 * k, box.w - 0.05)
    for (const [i, z] of beams.entries()) {
      const y = high(z)
      f.rod([-box.w - 0.006, y, z], [box.w + 0.006, y, z], thin, IRON, 9)
      f.both(s => {
        // A plate with two bolts on the wall.
        f.box(s * (box.w + 0.002), y - 0.012, z, 0.005, 0.05, 0.046, STEEL, 0.002)
        if (f.detail > 1)
          for (const q of [-1, 1])
            f.at(s * (box.w - 0.001), y - 0.027, z + q * 0.014, 0, 0, s * BACK, () =>
              f.drum(0, 0.0045, 0.005, DARK, 6),
            )
        // The first and the last beam stand on legs.
        if (i && i < beams.length - 1) return
        const x = s * (box.w - 0.016)
        const foot = [s * (box.w - 0.026), box.floor + 0.004, z + (i ? -0.012 : 0.012)]
        f.rod([x, y, z], foot, thin * 0.9, IRON, 8)
        f.box(foot[0], box.floor + 0.004, foot[2], 0.036, 0.005, 0.036, STEEL, 0.002)
      })
    }
    // Two rails along the box.
    f.both(s => {
      for (let i = 0; i + 1 < beams.length; i++)
        f.rod(
          [s * rail, high(beams[i]), beams[i]],
          [s * rail, high(beams[i + 1]), beams[i + 1]],
          thin,
          IRON,
          9,
        )
    })
    // The bed of the engine: a plate on four posts.
    if (seat) {
      const middle = (seat.z0 + seat.z1) / 2
      const at = p.onLid(how.burns ? how.engine : middle)
      const lean = how.burns ? 0 : at.lean
      const [half, long] = [seat.half - 0.004, (seat.z1 - seat.z0) / 2 - 0.004]
      const bed = z => at.y - 0.013 - (z - at.z) * Math.tan(lean)
      f.at(0, bed(middle), middle, lean, 0, 0, () => {
        f.box(0, 0, 0, half * 2, 0.007, long * 2, BLACK, 0.002)
        f.both(s => f.box(s * rail, -0.009, 0, 0.018, 0.013, long * 2, IRON, 0.002))
      })
      for (const z of [seat.z0 + 0.03 * k, seat.z1 - 0.03 * k])
        f.both(s =>
          f.rod([s * rail, bed(z) - 0.012, z], [s * rail, high(near(z)), near(z)], thin, IRON, 8),
        )
    }
    for (const { x, z } of posts) {
      const from = [x, p.onLid(z).y + FLOAT + (Math.abs(x) > p.lid.w ? -0.012 : 0.002), z]
      const under = skin(p, x, z) - 0.034
      const hold = Math.abs(x) < box.w - 0.004
      // Straight down through the lid, then to the beam or to the edge of the box.
      f.rod(from, [x, hold ? under : p.hull.y1 - 0.004, z], 0.0065, ALLOY, 8)
      if (!hold) {
        f.box(x, p.hull.y1 + 0.002, z, 0.022, 0.005, 0.032, STEEL, 0.002)
        continue
      }
      const to = near(keep(z))
      f.rod([x, under, z], [x, high(to), to], 0.0065, ALLOY, 8)
    }
  })
}

/** The edge of the openings: a rim of steel and a lip of rubber on the lid. */
export function lips(lid) {
  const { plan: how, places: p } = lid
  if (!how.holes.length) return
  const line = how.block ? 'engine' : 'lid'
  lid.part('lips', { line, where: 'top', title: 'Rubber lip', mass: 0.1, breaks: 99 }, () => {
    for (const hole of how.holes) {
      const big = hole.w > 0.03
      if (!big && (!lid.detail || Math.abs(hole.x) > p.lid.w)) continue
      const size = big ? 1 : 0.7
      // Long edges in pieces, so that they follow a lid that climbs.
      const path = more => {
        const corners = outline(hole, more)
        return corners.flatMap((a, i) => {
          const b = corners[(i + 1) % 8]
          const n = big && lid.detail && i % 2 === 0 ? 5 : 1
          return Array.from({ length: n }, (_, q) => a.map((v, c) => v + ((b[c] - v) * q) / n))
        })
      }
      const rows = [
        [0.0055, -0.001, DARK],
        [0.005, 0.0035, DARK],
        [0.0005, 0.0042, RUBBER],
        [-0.003, 0.002, RUBBER],
        [-0.003, -0.012, RUBBER],
        [0.0008, -0.03, RUBBER],
      ].map(([more, y, look]) => [
        path(more * size).map(([x, z]) => [x, skin(p, x, z) + y * size, z]),
        look,
      ])
      for (let k = 0; k + 1 < rows.length; k++) {
        const [[a, look], [b]] = [rows[k], rows[k + 1]]
        a.forEach((_, i) => {
          const j = (i + 1) % a.length
          lid.face([b[i], b[j], a[j], a[i]], look)
        })
      }
    }
  })
}

// ---- holes in a mesh ----
/**
 * The triangles `from`..`to` of a mesh without what lies in the openings, seen
 * from above. lists: { name: [array, size] }. Gives new lists and a new index.
 */
export function cut(lists, index, from, to, holes) {
  const names = Object.keys(lists)
  const position = lists.position[0]
  const out = Object.fromEntries(names.map(n => [n, []]))
  const faces = []
  const known = new Map()
  const old = i => {
    if (!known.has(i)) {
      known.set(i, out.position.length / 3)
      for (const n of names) {
        const [array, size] = lists[n]
        for (let c = 0; c < size; c++) out[n].push(array[i * size + c])
      }
    }
    return known.get(i)
  }
  const read = i =>
    names.map(n => Array.from({ length: lists[n][1] }, (_, c) => lists[n][0][i * lists[n][1] + c]))
  const place = names.indexOf('position')
  const edges = holes.map(h => {
    const c = outline(h)
    return {
      box: [h.x - h.w, h.x + h.w, h.z - h.l, h.z + h.l],
      // Points with a positive distance to any of these lines are outside.
      lines: c.map(([x, z], i) => {
        const [u, v] = c[(i + 1) % c.length]
        const l = Math.hypot(u - x, v - z)
        return [(v - z) / l, -(u - x) / l, -(x * (v - z) - z * (u - x)) / l]
      }),
    }
  })
  const emit = polygon => {
    const first = out.position.length / 3
    for (const point of polygon) names.forEach((n, k) => out[n].push(...point[k]))
    for (let k = 1; k + 1 < polygon.length; k++) faces.push(first, first + k, first + k + 1)
  }
  /** Both sides of a line: [outside, inside]. */
  const split = (polygon, [a, b, c]) => {
    const [far, near] = [[], []]
    const off = polygon.map(q => a * q[place][0] + b * q[place][2] + c)
    polygon.forEach((q, i) => {
      const j = (i + 1) % polygon.length
      if (off[i] >= 0) far.push(q)
      if (off[i] <= 0) near.push(q)
      if (off[i] * off[j] < 0) {
        const t = off[i] / (off[i] - off[j])
        const mid = q.map((list, k) => list.map((v, m) => v + (polygon[j][k][m] - v) * t))
        far.push(mid)
        near.push(mid)
      }
    })
    return [far.length > 2 ? far : null, near.length > 2 ? near : null]
  }
  for (let k = from; k < to; k += 3) {
    const three = [index[k], index[k + 1], index[k + 2]]
    const xs = three.map(i => position[i * 3])
    const zs = three.map(i => position[i * 3 + 2])
    const hit = edges.filter(
      ({ box }) =>
        Math.max(...xs) > box[0] &&
        Math.min(...xs) < box[1] &&
        Math.max(...zs) > box[2] &&
        Math.min(...zs) < box[3],
    )
    if (!hit.length) {
      faces.push(...three.map(old))
      continue
    }
    let list = [three.map(read)]
    for (const { lines } of hit)
      list = list.flatMap(polygon => {
        const left = []
        let rest = polygon
        for (const l of lines) {
          const [far, near] = split(rest, l)
          if (far) left.push(far)
          rest = near
          if (!rest) break
        }
        // Not touched after all: keep it in one piece.
        return rest ? left : [polygon]
      })
    list.forEach(emit)
  }
  return { lists: out, index: faces }
}

/** Openings in what lies flat on the lid: carbon, rails. */
export function pierce(lid, names) {
  const { holes } = lid.plan
  if (!holes.length || !lid.parts.some(q => names.includes(q.name))) return
  const next = { p: [], n: [], c: [], f: [], uv: [], i: [] }
  const parts = lid.parts.map(q => {
    const first = next.p.length / 3
    const start = next.i.length
    const lists = {
      position: [lid.p, 3],
      n: [lid.n, 3],
      c: [lid.c, 3],
      f: [lid.f, 4],
      uv: [lid.uv, 2],
    }
    const made = cut(lists, lid.i, q.start, q.end, names.includes(q.name) ? holes : [])
    for (const v of made.lists.position) next.p.push(v)
    for (const key of ['n', 'c', 'f', 'uv']) for (const v of made.lists[key]) next[key].push(v)
    for (const v of made.index) next.i.push(v + first)
    return { ...q, start, end: next.i.length, first, last: next.p.length / 3 }
  })
  Object.assign(lid, next, { parts: parts.filter(q => q.end > q.start) })
}

/** Adds what was made on its own to the body: from now on it stays there. */
export function absorb(body, top) {
  const [points, faces] = [body.count, body.i.length]
  for (const key of ['p', 'n', 'c', 'f', 'uv']) for (const v of top[key]) body[key].push(v)
  for (const v of top.i) body.i.push(v + points)
  for (const q of top.parts)
    body.parts.push({
      ...q,
      start: q.start + faces,
      end: q.end + faces,
      first: q.first + points,
      last: q.last + points,
    })
  body.nozzles.push(...top.nozzles)
  body.pipes.push(...top.pipes)
}

/** How far a loose lid can open, in radians, before it hits what stands on the frame. */
export function play(top, p, holes) {
  // The usual rover has its hinge at the front edge of the lid.
  const [hy, hz] = p.id === 'courier' ? [0.58, -0.155] : p.hinge
  const free = holes.map(h => [h.x, h.z, h.w + 0.002, h.l + 0.002])
  let most = holes.length ? 0.12 : 9
  const edge = Math.min(p.hull.w, p.lid.w + 0.036)
  for (let i = 0; i < top.p.length; i += 3) {
    const [x, y, z] = [top.p[i], top.p[i + 1], top.p[i + 2]]
    if (Math.abs(x) > edge || z < hz + 0.05 || z > p.lid.z1 + 0.03) continue
    if (free.some(([a, b, w, l]) => Math.abs(x - a) < w && Math.abs(z - b) < l)) continue
    const gap = y - skin(p, x, z)
    // What is lower than the skin runs past its round edge.
    if (gap <= 0) continue
    // A lid that climbs also comes closer because it moves forward.
    const climbs = (skin(p, x, z + 0.01) - skin(p, x, z - 0.01)) / 0.02
    most = Math.min(most, gap / (z - hz + Math.max(0, climbs * (y - hy))))
  }
  return most > 8 ? null : Math.max(0.012, most)
}
