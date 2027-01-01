// A circuit as the editor keeps it: few numbers that a person has chosen.
//
//   sketch -> road (editor-line.mjs) -> plan (course/kinds.mjs) -> circuit (course/build.mjs)
//
// Everything on the road is tied to a place counted in points: 2.5 is half way from
// point 2 to point 3. So a jump stays where it is when a bend far away moves.
// `clean()` is the only door for sketches from outside: links, storage, the server.
import { KINDS, complete } from './course/kinds.mjs'
import { stamp, widths } from './course/build.mjs'
import { centre } from './course/line.mjs'
import { curve } from './course/math.mjs'
import {
  LIMITS,
  clamp,
  metresOf,
  mod,
  nearest,
  notch,
  placeOf,
  pose,
  road,
  startOf,
  tidy,
  trace,
} from './editor-line.mjs'

/** Where a circuit stands. The order is part of the links: only add at the end. */
export const PLACES = [
  { theme: 'sails', region: 0, name: 'Harbour', shot: 0 },
  { theme: 'park', region: 0, name: 'Park', shot: 5 },
  { theme: 'glass', region: 0, name: 'Glass houses', shot: 6 },
  { theme: 'pier', region: 0, name: 'Pier', shot: 3 },
  { theme: 'beach', region: 1, name: 'Beach', shot: 14 },
  { theme: 'pit', region: 1, name: 'Clay pit', shot: 15 },
  { theme: 'cliff', region: 1, name: 'Red cliffs', shot: 13 },
  { theme: 'forest', region: 2, name: 'Forest', shot: 22 },
  { theme: 'fern', region: 2, name: 'Fern garden', shot: 26 },
  { theme: 'tunnel', region: 2, name: 'Moss tunnel', shot: 27 },
  { theme: 'lights', region: 3, name: 'Snow town', shot: 33 },
  { theme: 'ice', region: 3, name: 'Frozen lake', shot: 31 },
  { theme: 'slush', region: 3, name: 'Melting snow', shot: 35 },
  { theme: 'dock', region: 4, name: 'Docks', shot: 43 },
  { theme: 'market', region: 4, name: 'Night market', shot: 41 },
]
/** Times of day and weather. The first is the usual one of the place. Only add at the end. */
export const TIMES = [
  { id: null, name: 'Day' },
  { id: 'gold', name: 'Golden hour' },
  { id: 'night', name: 'Night' },
  { id: 'mist', name: 'Mist' },
  { id: 'aurora', name: 'Northern lights' },
]
export const SKIES = [
  { id: 'clear', name: 'Clear' },
  { id: 'rain', name: 'Rain' },
  { id: 'storm', name: 'Storm' },
  { id: 'fog', name: 'Fog' },
  { id: 'snow', name: 'Snow' },
  { id: 'wind', name: 'Wind' },
]
// The simulation stores the distance from the centre. Display the full road
// in metres, adjustable one fifth of a metre at a time.
export const halfWidth = w => Math.round(clamp(Number.isFinite(w) ? w : 3, 2, 5) * 10) / 10
export const WIDTHS = [
  [2, 'Narrow'],
  [3, 'Normal'],
  [4, 'Wide'],
  [5, 'Very wide'],
]

/** The elements in the order of the links. Only add at the end. */
export const TYPES =
  'kicker gap table rhythm crest ledge washboard moguls logs steps patch ford narrow bowl halfpipe camber ditch deck split blocks pillar tunnel gate tram swing slider drawbridge waves tide belt wind'.split(
    ' ',
  )
/** Breakable things. Same rule. `r` is half of the room a thing takes. */
export const PROPS = [
  ['cone', 'Cone', 0.2],
  ['drum', 'Drum', 0.22],
  ['barrier', 'Barrier', 0.5],
  ['crate', 'Crate', 0.26],
  ['parcels', 'Parcels', 0.34],
  ['hay', 'Straw bale', 0.36],
  ['fruit', 'Fruit', 0.3],
  ['sign', 'Arrow', 0.45],
  ['snowman', 'Snowman', 0.3],
  ['tree', 'Tree', 0.3],
  ['gifts', 'Presents', 0.3],
  ['fence', 'Fence', 0.6],
  ['pallet', 'Pallet', 0.41],
  ['bin', 'Metal bin', 0.16],
  ['planter', 'Planter', 0.38],
  ['sandbags', 'Sandbags', 0.48],
  ['flag', 'Flag', 0.1],
  ['lantern', 'Lantern', 0.28],
  ['bush', 'Bush', 0.28],
  ['leaves', 'Leaves', 0.38],
  ['snow', 'Drift', 0.4],
  ['icicles', 'Icicles', 0.31],
  ['signLeft', 'Left arrow', 0.45],
]

/**
 * What the panel of an element shows: two or three numbers in plain words.
 * [key, label, unit]. `side`: it can be turned to the other side. `d`: it can be moved
 * across the road. Everything else keeps its usual value.
 */
export const SHOWN = {
  kicker: { rows: [['height', 'Height', 'm']], d: true, wide: true },
  gap: {
    rows: [
      ['hole', 'Hole', 'm'],
      ['height', 'Ramp', 'm'],
      ['lane', 'Way around', 'm'],
    ],
    side: 'side',
  },
  table: {
    rows: [
      ['height', 'Height', 'm'],
      ['top', 'Top', 'm'],
    ],
  },
  rhythm: {
    rows: [
      ['count', 'Bumps', ''],
      ['height', 'Height', 'm'],
    ],
  },
  crest: { rows: [['height', 'Height', 'm']] },
  ledge: { rows: [['height', 'Drop', 'm']] },
  washboard: {
    rows: [
      ['height', 'Ripples', 'm'],
      ['lane', 'Smooth strip', 'm'],
    ],
    side: 'side',
  },
  moguls: {
    rows: [
      ['height', 'Height', 'm'],
      ['pitch', 'Distance', 'm'],
    ],
  },
  logs: {
    rows: [
      ['count', 'Logs', ''],
      ['height', 'Thickness', 'm'],
    ],
  },
  steps: {
    rows: [
      ['count', 'Steps', ''],
      ['lane', 'Smooth strip', 'm'],
    ],
    side: 'side',
  },
  patch: { rows: [['width', 'Width', 'm']], ground: true, d: true },
  ford: {
    rows: [
      ['depth', 'Water', 'm'],
      ['bridge', 'Bridge', 'm'],
    ],
    d: true,
  },
  narrow: { rows: [['bridge', 'Bridge', 'm']], d: true },
  bowl: { rows: [['height', 'Height', 'm']], side: 'side' },
  halfpipe: { rows: [['height', 'Height', 'm']] },
  camber: { rows: [['slope', 'Lean', '%']], side: 'side' },
  ditch: { rows: [['depth', 'Depth', 'm']], d: true },
  deck: {
    rows: [
      ['height', 'Height', 'm'],
      ['width', 'Width', 'm'],
    ],
    d: true,
  },
  split: { rows: [['width', 'Island', 'm']], sides: true, d: true },
  blocks: {
    rows: [
      ['count', 'Blocks', ''],
      ['reach', 'Reach', 'm'],
    ],
    side: 'first',
  },
  pillar: {
    rows: [
      ['count', 'Posts', ''],
      ['d', 'From the middle', 'm'],
    ],
  },
  tunnel: { rows: [] },
  gate: {
    rows: [
      ['period', 'Every', 's'],
      ['phase', 'Begins', '%'],
    ],
  },
  tram: {
    rows: [
      ['period', 'Every', 's'],
      ['speed', 'Speed', 'm/s'],
      ['phase', 'Begins', '%'],
    ],
  },
  swing: {
    rows: [
      ['period', 'Every', 's'],
      ['reach', 'Reach', 'm'],
      ['phase', 'Begins', '%'],
    ],
  },
  slider: {
    rows: [
      ['period', 'Every', 's'],
      ['width', 'Width', 'm'],
      ['phase', 'Begins', '%'],
    ],
  },
  drawbridge: {
    rows: [
      ['period', 'Every', 's'],
      ['open', 'Time open', '%'],
      ['phase', 'Begins', '%'],
    ],
  },
  waves: {
    rows: [
      ['height', 'Waves', 'm'],
      ['period', 'Every', 's'],
    ],
  },
  tide: {
    rows: [
      ['depth', 'Water', 'm'],
      ['period', 'Every', 's'],
    ],
    side: 'side',
  },
  belt: {
    rows: [
      ['speed', 'Speed', 'm/s'],
      ['width', 'Width', 'm'],
    ],
    d: true,
  },
  wind: {
    rows: [
      ['force', 'Force', 'm/s²'],
      ['period', 'Every', 's'],
    ],
    side: 'side',
  },
}
/** Elements that cannot share a piece of road. */
export const LOUD = new Set(
  'kicker gap table rhythm steps ford narrow deck split blocks pillar gate tram swing slider drawbridge waves tide'.split(
    ' ',
  ),
)

export const MOST = { items: 40, props: 60, boosts: 4, knots: 40, name: 24 }
/** Metres at both ends of the lap that stay free of elements. */
export const CLEAR = { after: 4, before: 6 }

/** Names are shown to other people: letters, numbers and a few signs, nothing else. */
export const nameOf = (text, most = MOST.name) =>
  [
    ...String(text ?? '')
      .normalize('NFC')
      .replace(/[^\p{L}\p{M}\p{N}_.,!?&+() '’-]/gu, '')
      .replace(/\p{M}{3,}/gu, '')
      .replace(/\s+/g, ' ')
      .trim(),
  ]
    .slice(0, most)
    .join('')
    .trim()

// Preserve the canonical three-field tuple of v1. It is hashed for best times.
// The two optional fields store degrees and scale, independent of track heading.
export function scenery(k, u, d, degrees = 0, size = 1) {
  const ang = Number.isFinite(degrees) ? mod(Math.round(degrees / 5) * 5 + 180, 360) - 180 : 0
  const scale = Number.isFinite(size) ? Math.round(clamp(size, 0.6, 1.6) * 10) / 10 : 1
  return ang || scale !== 1 ? [k, u, d, ang, scale] : [k, u, d]
}
const byPlace = (a, b) => a[0] - b[0]

/** A tidy copy of anything that looks like a sketch. Throws when it is not one. */
export function clean(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.points)) throw Error('Not a circuit.')
  if (raw.points.length < LIMITS.fewest || raw.points.length > LIMITS.most)
    throw Error('Not a circuit.')
  const number = (v, least, most, or) => (Number.isFinite(v) ? clamp(v, least, most) : or)
  const list = (v, most) => (Array.isArray(v) ? v.slice(0, most) : [])
  const points = raw.points.map(p =>
    tidy({
      x: number(p?.x, -999, 999, 0),
      z: number(p?.z, -999, 999, 0),
      h: number(p?.h, 0, 99, 0),
    }),
  )
  const n = points.length
  const at = u => notch(number(u, -1e4, 1e4, 0), n)
  const knots = (v, fix) => {
    const all = new Map()
    for (const k of list(v, MOST.knots)) if (Array.isArray(k)) all.set(at(k[0]), fix(k[1]))
    if (!all.size) return [[0, fix(undefined)]]
    return [...all].sort(byPlace).filter(([, b], k, l) => l.length < 2 || l.at(k - 1)[1] !== b)
  }
  const some = (v, fix) => {
    const k = knots(v, fix)
    return k.length ? k : [[0, fix(v?.[0]?.[1])]]
  }
  const items = list(raw.items, MOST.items)
    .filter(a => TYPES.includes(a?.type) && KINDS[a.type])
    .map(a => {
      const { s, ...all } = complete({ ...a, s: 0 })
      void s
      return round(all, at(a.u))
    })
    .sort((a, b) => a.u - b.u)
  const spots = (v, most) =>
    list(v, most)
      .filter(Array.isArray)
      .map(a => a)
  return {
    v: 1,
    name: nameOf(raw.name) || 'Circuit',
    by: nameOf(raw.by, 16),
    place: Number.isInteger(raw.place) && PLACES[raw.place] ? raw.place : 0,
    time: Number.isInteger(raw.time) && TIMES[raw.time] ? raw.time : 0,
    sky: Number.isInteger(raw.sky) && SKIES[raw.sky] ? raw.sky : 0,
    laps: Math.round(number(raw.laps, 1, 5, 2)),
    points,
    start: at(raw.start),
    over: number(raw.over, 0, (1 << LIMITS.bridges) - 1, 0) | 0,
    width: some(raw.width, halfWidth),
    ground: some(raw.ground, g => (Number.isInteger(g) && g >= 0 && g <= 8 ? g : 0)),
    items,
    props: spots(raw.props, MOST.props)
      .filter(p => Number.isInteger(p[0]) && PROPS[p[0]])
      .map(p => scenery(p[0], at(p[1]), tenth(number(p[2], -6, 6, 0)), p[3], p[4]))
      .sort((a, b) => a[1] - b[1]),
    boosts: spots(raw.boosts, MOST.boosts)
      .map(p => [at(p[0]), tenth(number(p[1], -5, 5, 0))])
      .sort(byPlace),
  }
}
const tenth = v => Math.round(v * 10) / 10 + 0

/** Numbers of an element on the steps of its sliders, without rounding dust. */
function round(all, u) {
  const kind = KINDS[all.type]
  const out = { type: all.type, u, length: Math.round(all.length * 2) / 2 }
  for (const [key, rule] of Object.entries(kind.params)) {
    const v = all[key]
    out[key] = Array.isArray(rule) ? step(v, rule) : v
  }
  return out
}
export const step = (v, [least, most, by]) =>
  Math.round(clamp(Math.round(v / by) * by, least, most) * 1e4) / 1e4 + 0

/** The value of the last knot at or before a place. */
export function valueAt(knots, u) {
  let v = knots.at(-1)[1]
  for (const [from, value] of knots) {
    if (from > u) break
    v = value
  }
  return v
}

export const roadOf = sketch =>
  road(sketch.points, {
    start: sketch.start,
    over: sketch.over,
    wide: u => valueAt(sketch.width, u),
  })

const cm = v => Math.round(v * 100) / 100 + 0
const centreList = line =>
  Array.from({ length: line.count }, (_, k) => [cm(line.x[k]), cm(line.z[k])])

// Keep the original transition knots. Old links retain the exact same
// signed course, including their best times and published lap proofs.
function crossSections(sketch, line) {
  const { length } = line
  const width = []
  const w = sketch.width
  if (w.length === 1) width.push([0, w[0][1]])
  else
    for (let k = 0; k < w.length; k++) {
      const from = metresOf(line, w[k][0])
      const run = mod(metresOf(line, w[(k + 1) % w.length][0]) - from, length)
      const soft = Math.min(3, run / 3)
      width.push([cm(mod(from + soft / 2, length)), w[k][1]])
      width.push([cm(mod(from + run - soft / 2, length)), w[k][1]])
    }
  return width.sort(byPlace)
}

// The map, bot and tyres agree even on a narrowing curve. For a drag we
// need only the centre and both shoulders, not the entire terrain mesh.
const sections = new WeakMap()
export function halfAt(sketch, line, s, track) {
  let profile = sections.get(line)
  if (profile?.source !== sketch.width || (track && profile.nodes !== track.nodes)) {
    const road = track ?? centre({ line: centreList(line) })
    const { nodes, step, length } = road
    if (!track) widths(nodes, curve(crossSections(sketch, line), length), step)
    sections.set(line, (profile = { nodes, step, length, source: sketch.width }))
  }
  const { nodes, step, length } = profile
  const k = mod(s, length) / step
  const j = Math.min(nodes.length - 1, Math.floor(k))
  const a = nodes[j].width
  return a + (nodes[(j + 1) % nodes.length].width - a) * (k - j)
}

/** The plan for the builder. The numbers are short, so a server and a page read the same. */
export function planOf(sketch, line = roadOf(sketch)) {
  const { count, step: each, length } = line
  const place = PLACES[sketch.place]
  const s = u => cm(metresOf(line, u))
  const height = []
  for (let k = 0; k < count; k += 4) height.push([cm(k * each), cm(line.y[k])])
  const plan = {
    v: 1,
    id: 0,
    seed: 1,
    name: sketch.name,
    region: place.region,
    theme: place.theme,
    laps: sketch.laps,
    line: centreList(line),
    height,
    width: crossSections(sketch, line),
    ground: sketch.ground.map(([u, g]) => [s(u), g]).sort(byPlace),
    items: sketch.items.map(({ u, ...a }) => ({ ...a, s: s(u) })),
    props: sketch.props.map(([k, u, d, angle, scale]) =>
      angle === undefined
        ? [PROPS[k][0], s(u), d]
        : [PROPS[k][0], s(u), d, (angle * Math.PI) / 180, scale],
    ),
    boosts: sketch.boosts.map(([u, d]) => [s(u), d]),
  }
  if (TIMES[sketch.time].id) plan.sky = TIMES[sketch.time].id
  if (sketch.sky) plan.weather = SKIES[sketch.sky].id
  plan.id = idOf(plan)
  return plan
}
/** Same road, same number. So best times never belong to an older version of a circuit. */
export const idOf = plan =>
  1000 + (stamp({ ...plan, laps: 0, start: plan.weather ?? 0 }) % 999999000)

// ---- moving things from one line to another ----

/** Keep everything at its place on the map after the points changed. */
export function carry(sketch, from, to) {
  const move = u => {
    const p = pose(from, metresOf(from, u))
    return notch(nearest(to, p.x, p.z, p).u, to.span)
  }
  const knots = list => {
    const all = new Map(list.map(([u, v]) => [move(u), v]))
    return [...all].sort(byPlace)
  }
  return clean({
    ...sketch,
    width: knots(sketch.width),
    ground: knots(sketch.ground),
    items: sketch.items.map(a => ({ ...a, u: move(a.u) })),
    props: sketch.props.map(([k, u, ...rest]) => [k, move(u), ...rest]),
    boosts: sketch.boosts.map(([u, d]) => [move(u), d]),
  })
}

/** Drive the lap the other way round. */
export function reverse(sketch, line) {
  const n = sketch.points.length
  const back = u => notch(n - 1 - u, n)
  const turned = {
    ...sketch,
    points: [...sketch.points].reverse(),
    start: back(sketch.start),
    over: 0,
  }
  const other = roadOf(turned)
  // Which part goes over a bridge stays as it was.
  for (const b of other.bridges) {
    const was = line.bridges.find(a => Math.abs(a.x - b.x) + Math.abs(a.z - b.z) < 3)
    if (was && Math.abs(b.high + was.high - line.length) > Math.abs(b.low + was.high - line.length))
      turned.over |= 1 << b.k
  }
  const place = s => notch(placeOf(other, mod(line.length - s, line.length)), n)
  const flip = list => {
    // A knot says what comes after it: seen from the other side that is the one before.
    const out = list.map(([u], k) => [place(metresOf(line, u)), list.at(k - 1)[1]])
    return out.sort(byPlace)
  }
  turned.width = flip(sketch.width)
  turned.ground = flip(sketch.ground)
  turned.items = sketch.items
    .map(a => ({ ...mirror(a), u: place(metresOf(line, a.u) + a.length) }))
    .sort((a, b) => a.u - b.u)
  turned.props = sketch.props
    .map(([k, u, d, ...rest]) => [k, place(metresOf(line, u)), -d || 0, ...rest])
    .sort((a, b) => a[1] - b[1])
  turned.boosts = sketch.boosts
    .map(([u, d]) => [place(metresOf(line, u) + 1.5), -d || 0])
    .sort(byPlace)
  return clean(turned)
}
/** The same element for the other side of the road. */
export function mirror(item) {
  const out = { ...item }
  for (const key of ['side', 'first']) if (key in out) out[key] = -out[key]
  if (out.d && item.type !== 'pillar') out.d = -out.d
  if (item.type === 'split') {
    ;[out.left, out.right] = [item.right, item.left]
    ;[out.leftHill, out.rightHill] = [item.rightHill, item.leftHill]
  }
  return out
}

// ---- places for elements ----

const bent = (line, from, to) => {
  let most = 0
  for (let s = from; s < to; s += 0.5) most = Math.max(most, Math.abs(pose(line, s).bend))
  return most
}
/** How well an element fits at s: 0 is good, more is worse. Same rules as course/check.mjs. */
export function strain(line, type, s, length) {
  const { needs } = KINDS[type]
  let bad = 0
  if (needs.straight) {
    bad += Math.max(0, bent(line, s, s + length) - 0.065) * 20
    if (needs.runup) bad += Math.max(0, bent(line, s - needs.runup, s) - 0.11) * 8
  }
  return bad
}

/** The pieces of road where an element may begin: [from, to] in metres. */
export function openings(sketch, line, item) {
  const least = CLEAR.after
  const most = line.length - CLEAR.before - item.length
  if (most < least) return []
  let free = [[least, most]]
  if (LOUD.has(item.type))
    for (const b of sketch.items) {
      if (b === item || !LOUD.has(b.type)) continue
      const s = metresOf(line, b.u)
      const a = s - item.length - 0.6
      const e = s + b.length + 0.6
      free = free.flatMap(([p, q]) =>
        e <= p || a >= q
          ? [[p, q]]
          : [
              [p, Math.min(q, a)],
              [Math.max(p, e), q],
            ].filter(([x, y]) => y > x),
      )
    }
  return free
}
/** The closest place to s where an element may begin, or null. */
export function fit(sketch, line, item, s) {
  let best = null
  for (const [a, b] of openings(sketch, line, item)) {
    const at = clamp(s, a, b)
    if (best === null || Math.abs(at - s) < Math.abs(best - s)) best = at
  }
  return best
}
/** A good place near s: straight where the element wants it. */
export function goodPlace(sketch, line, item, s) {
  let best = null
  let least = 1e9
  for (const [a, b] of openings(sketch, line, item))
    for (let at = a; at <= b; at += 1) {
      const away = Math.abs(at - s)
      const cost = strain(line, item.type, at, item.length) * 40 + away * 0.25
      if (cost < least) {
        least = cost
        best = at
      }
    }
  return best
}

/** A new element with its usual numbers, fitted to the road at s. */
export function element(type, line, s, sketch) {
  const item = round(complete({ type, s: 0 }), 0)
  const p = pose(line, s)
  const wide = halfAt(sketch, line, s)
  // The high side of a bowl is outside of the bend, blocks leave a way of two metres.
  if (type === 'bowl') item.side = p.bend > 0 ? -1 : 1
  if (type === 'camber') item.side = p.bend > 0 ? 1 : -1
  if (type === 'blocks') item.reach = step(wide * 2 - 2.1, KINDS.blocks.params.reach)
  if (type === 'slider') item.width = step(wide * 0.8, KINDS.slider.params.width)
  return item
}

// ---- new circuits ----

/** Paint a stretch with one value: knots from u to v. The lap may begin inside. */
export function paint(knots, line, from, run, value) {
  if (run >= line.length - 1) return [[knots[0][0], value]]
  const to = from + run
  const u = s => notch(placeOf(line, s), line.span)
  const after = valueAt(sorted(knots, line), metresOf(line, u(to)))
  const out = knots.filter(([k]) => mod(metresOf(line, k) - from, line.length) > run + 0.3)
  out.push([u(from), value])
  if (!out.some(([k]) => k === u(to))) out.push([u(to), after])
  out.sort(byPlace)
  const slim = out.filter(([, v], k) => out.length < 2 || out.at(k - 1)[1] !== v)
  return slim.length ? slim : [[out[0][0], out[0][1]]]
}
/** Knots by metres of the lap instead of by points: the lap may begin between two points. */
export const sorted = (knots, line) => knots.map(([u, v]) => [metresOf(line, u), v]).sort(byPlace)

/** A circuit of the game as a sketch, to take apart and learn from. */
export function copyOf(track) {
  const { nodes, plan } = track
  const every = Math.max(1, Math.round(1 / track.step))
  const row = nodes.filter((_, k) => k % every === 0)
  const stroke = row.map(p => ({ x: p.x, z: p.z }))
  const xs = stroke.map(p => p.x)
  const zs = stroke.map(p => p.z)
  const mx = Math.round((Math.min(...xs) + Math.max(...xs)) / 2)
  const mz = Math.round((Math.min(...zs) + Math.max(...zs)) / 2)
  for (const p of stroke) {
    p.x -= mx
    p.z -= mz
  }
  const made = trace(stroke, 2)
  if (!made) throw Error('This circuit cannot be copied.')
  const { points } = made
  const line = made.road
  const place = s => {
    const p = track.sample(s, 0)
    const forward = { fx: Math.sin(p.yaw), fz: -Math.cos(p.yaw) }
    return notch(nearest(line, p.x - mx, p.z - mz, forward).u, points.length)
  }
  for (const [i, p] of points.entries()) {
    const at = pose(line, metresOf(line, i))
    const s = nearestNode(nodes, at.x + mx, at.z + mz, at)
    p.h = nodes[s].floor ?? nodes[s].y
  }
  const least = Math.min(...points.map(p => p.h))
  for (const p of points) p.h = tidy({ x: 0, z: 0, h: p.h - least }).h
  const width = []
  for (let k = 0; k < 24; k++) {
    const s = (k / 24) * track.length
    width.push([place(s), track.sample(s, 0).width])
  }
  const theme = PLACES.findIndex(p => p.theme === track.theme)
  const copy = clean({
    name: track.name,
    place: Math.max(0, theme),
    time: Math.max(
      0,
      TIMES.findIndex(t => t.id === plan.sky),
    ),
    sky: Math.max(
      0,
      SKIES.findIndex(t => t.id === plan.weather),
    ),
    laps: plan.laps,
    points,
    start: place(0),
    width: width.sort(byPlace),
    ground: (plan.ground ?? [[0, 0]]).map(([s, g]) => [place(s), g]).sort(byPlace),
    items: track.items.map(a => ({ ...a, u: place(a.s) })),
    boosts: track.boosts.map(b => [place(b.s), b.d]),
  })
  // The game builds a little closer than the editor: then the copy is narrower, or it
  // begins on a calmer piece of road.
  for (const start of [copy.start, made.start])
    for (const most of [5, 3, 2]) {
      const width = copy.width.map(([u, w]) => [u, Math.min(w, most)])
      const next = clean({ ...copy, start, width })
      if (!roadOf(next).wrong.length) return next
    }
  throw Error('This circuit cannot be copied.')
}
function nearestNode(nodes, x, z, way) {
  let best = 0
  let far = 1e18
  for (const [k, p] of nodes.entries()) {
    const same = Math.sin(p.yaw) * way.fx - Math.cos(p.yaw) * way.fz
    const e = (p.x - x) ** 2 + (p.z - z) ** 2 + (1 - same) * 8
    if (e < far) [far, best] = [e, k]
  }
  return best
}

export { startOf }
