// Everything a hand can do to a circuit, without a page.
//
// An edit takes { sketch, line } and returns a new pair, or { no, at } with the reason and
// the place when the road does not allow it. Nothing is changed in place, so undo is a list
// of old pairs, and a drag is the same edit again and again on the pair it began with.
import { KINDS } from './course/kinds.mjs'
import { build } from './course/build.mjs'
import { check } from './course/check.mjs'
import {
  LIMITS,
  clamp,
  fromStroke,
  lengthOf,
  metresOf,
  mod,
  nearest,
  notch,
  patch,
  placeOf,
  pose,
  tidy,
} from './editor-line.mjs'
import {
  MOST,
  PROPS,
  CLEAR,
  halfAt,
  halfWidth,
  scenery,
  startOf,
  carry,
  element,
  fit,
  goodPlace,
  mirror,
  paint,
  planOf,
  reverse,
  roadOf,
  step,
} from './editor-sketch.mjs'

/** Why something does not work, for the player. */
export const WHY = {
  short: 'Too short',
  long: 'Too long',
  outside: 'Too far out',
  tight: 'Too tight',
  bridges: 'Four bridges are the most',
  angle: 'Cross it more squarely',
  start: 'Too close to the start',
  touch: 'Too close to the road',
  low: 'Too low for a bridge',
  steep: 'Too steep',
  full: 'No room for it',
  many: 'That is the most',
  few: 'Four points are the least',
  stroke: 'Try a larger loop with gentler corners',
  section: 'Start and end on the road',
}
const no = (kind, at = null) => ({ no: kind, at })

/** A sketch with its road, or the reason why it is none. */
export function open(sketch) {
  const line = roadOf(sketch)
  return line.wrong.length ? no(line.wrong[0].kind, line.wrong[0]) : { sketch, line }
}
/** A changed sketch whose elements are put in order again. */
const redo = sketch => {
  const now = open(sketch)
  return now.no ? now : arrange(now)
}

/** Elements that lie on each other or on the start line move to the next free place. */
export function arrange({ sketch, line, ...more }) {
  const items = []
  let lost = 0
  let same = true
  for (const a of sketch.items) {
    const s = metresOf(line, a.u)
    const at = fit({ ...sketch, items }, line, a, s)
    if (at === null) {
      lost++
      continue
    }
    const stays = Math.abs(at - s) < 0.3
    items.push(stays ? a : { ...a, u: notch(placeOf(line, at), line.span) })
    same &&= stays
  }
  // A narrower road or a moved grid must not leave a prop beyond the wall
  // or under the rover. Re-anchor only what no longer fits.
  const props = sketch.props
    .map(([k, u, d, angle, size = 1]) => {
      const [where, side] = spot(sketch, line, metresOf(line, u), d, PROPS[k][2] * size + 0.08)
      return scenery(k, where, side, angle, size)
    })
    .sort((a, b) => a[1] - b[1])
  const boosts = sketch.boosts
    .map(([u, d]) => spot(sketch, line, metresOf(line, u), d, 0.8))
    .sort((a, b) => a[0] - b[0])
  const fixed = props.length || boosts.length ? { ...sketch, props, boosts } : sketch
  if (same && !lost) return { sketch: fixed, line, ...more }
  return { sketch: { ...fixed, items: byU(items) }, line, lost, ...more }
}
const byU = list => [...list].sort((a, b) => a.u - b.u)

/** Build and check: { plan, track, notes, stop }. `stop` is the first reason not to drive. */
export function prove({ sketch, line }) {
  const plan = planOf(sketch, line)
  const track = build(plan)
  const notes = check(plan, track)
  return { plan, track, notes, stop: notes.find(n => n.stop) ?? null }
}

// ---- the line ----
export function movePoint({ sketch }, k, x, z) {
  const points = sketch.points.map((p, i) => (i === k ? tidy({ ...p, x, z }) : p))
  return redo({ ...sketch, points })
}
/** A new point on the road at s. Returns also its number. */
export function addPoint({ sketch, line }, s, to) {
  if (sketch.points.length >= LIMITS.most) return no('many')
  const u = placeOf(line, s)
  const k = Math.floor(u) + 1
  const p = pose(line, s)
  const points = [...sketch.points]
  points.splice(k, 0, tidy({ x: to?.x ?? p.x, z: to?.z ?? p.z, h: to?.h ?? p.y }))
  return changed(sketch, line, points, k)
}
export function dropPoint({ sketch, line }, k) {
  if (sketch.points.length <= LIMITS.fewest) return no('few')
  return changed(
    sketch,
    line,
    sketch.points.filter((_, i) => i !== k),
  )
}
/** Other points, the same places on the map. */
function changed(sketch, line, points, pick) {
  const home = pose(line, 0)
  const raw = { ...sketch, points, start: 0 }
  const trial = roadOf(raw)
  if (trial.wrong.some(w => ['short', 'long'].includes(w.kind))) return no(trial.wrong[0].kind)
  raw.start = notch(nearest(trial, home.x, home.z, home).u, points.length)
  raw.over = sameBridges(raw, line)
  const other = roadOf(raw)
  if (other.wrong.length) return no(other.wrong[0].kind, other.wrong[0])
  // The widths moved as well, so the road is made once more.
  return { ...redo(carry(raw, line, other)), pick }
}
/** Which part of the lap goes over: as it was at the same place of the map. */
function sameBridges(raw, line) {
  let over = 0
  for (const b of roadOf(raw).bridges) {
    const was = line.bridges.find(a => Math.abs(a.x - b.x) + Math.abs(a.z - b.z) < 9)
    if (was && was.high < was.low) over |= 1 << b.k
  }
  return over
}

/** A stroke from road to road replaces that part. Any other stroke is a new line. */
export function draw({ sketch, line }, stroke, section = false) {
  if (stroke.length < 2 || stroke.length > 8000 || lengthOf(stroke) > 1800) return no('stroke')
  const [a, b] = [stroke[0], stroke.at(-1)]
  const ends = [a, b].map(p => nearest(line, p.x, p.z).off)
  // One that comes back to where it began is a whole lap, wherever that is.
  const loop = Math.hypot(a.x - b.x, a.z - b.z) < Math.min(14, lengthOf(stroke) * 0.12)
  if (loop || Math.max(...ends) > 7) return section ? no('section') : drawNew(sketch, stroke)
  const made = patch(line, sketch.points, stroke, { over: sketch.over })
  if (!made) return no('stroke')
  const raw = { ...sketch, points: made.points, start: made.start }
  return redo(carry(raw, line, made.road))
}
/** Begin again with another line. Place, light and name stay. */
export function drawNew(sketch, stroke, smooth = 0) {
  const made = lengthOf(stroke) > 14 && fromStroke(stroke, { smooth })
  if (!made) return no('stroke')
  return {
    sketch: {
      ...sketch,
      points: made.points,
      start: made.start,
      over: 0,
      width: [[0, 3]],
      ground: [[0, sketch.ground[0][1]]],
      items: [],
      props: [],
      boosts: [],
    },
    line: made.road,
  }
}
export function moveStart({ sketch, line }, s) {
  const start = notch(placeOf(line, s), line.span)
  const proposed = metresOf(line, start)
  // The objects don't move just because the driver dragged the flag.
  const offset = u => mod(metresOf(line, u) - proposed, line.length)
  const blocks = (at, length) => at < CLEAR.after || at + length > line.length - CLEAR.before
  if (
    sketch.items.some(a => blocks(offset(a.u), a.length)) ||
    sketch.props.some(([, u]) => blocks(offset(u), 0.6)) ||
    sketch.boosts.some(([u]) => blocks(offset(u), 1))
  )
    return no('start', pose(line, proposed))
  if (Math.abs(pose(line, proposed).bend) > 0.17) return no('tight', pose(line, proposed))
  return redo({ ...sketch, start })
}

export function bestStart(now) {
  const { sketch, line } = now
  const calm = startOf(sketch.points, {
    over: sketch.over,
    wide: u => sketch.width.findLast(k => k[0] <= u)?.[1] ?? sketch.width.at(-1)[1],
  })
  if (calm) {
    const use = moveStart(now, metresOf(line, calm.start))
    if (!use.no) return use
  }
  const choices = []
  for (let at = 0; at < line.length; at += 2) {
    let curvature = 0
    for (let d = -6; d < 8; d += 1)
      curvature = Math.max(curvature, Math.abs(pose(line, at + d).bend))
    choices.push({ at, curvature })
  }
  for (const { at } of choices.sort((a, b) => a.curvature - b.curvature)) {
    const use = moveStart(now, at)
    if (!use.no) return use
  }
  return no('full')
}

export function smoothPoint(now, k) {
  const list = now.sketch.points
  const a = list.at(k - 1),
    b = list[k],
    c = list[(k + 1) % list.length]
  const p = Math.hypot(b.x - a.x, b.z - a.z)
  const q = Math.hypot(c.x - b.x, c.z - b.z)
  const t = p / (p + q || 1)
  const adjust = axis => clamp(a[axis] + (c[axis] - a[axis]) * t - b[axis], -5, 5) * 0.32 + b[axis]
  return movePoint(now, k, adjust('x'), adjust('z'))
}
export function swapBridge({ sketch }, k) {
  return redo({ ...sketch, over: sketch.over ^ (1 << k) })
}
export function turnRound({ sketch, line }) {
  const next = redo(reverse(sketch, line))
  if (!next.no) return next
  // Where parts of the road lie close together the points stand off the road that came out.
  // Pull them onto it, then it comes out the same from the other side.
  const points = sketch.points.map((p, k) => {
    const q = pose(line, metresOf(line, k))
    return tidy({ x: q.x, z: q.z, h: p.h })
  })
  const calm = redo({ ...sketch, points })
  return calm.no ? next : redo(reverse(calm.sketch, calm.line))
}

// ---- heights ----
/** The point that carries the height at s: a near one, or none. */
export function pointAt({ sketch, line }, s, reach = 4.5) {
  let best = -1
  let far = reach
  for (let k = 0; k < sketch.points.length; k++) {
    const d = Math.abs(mod(metresOf(line, k) - s + line.length / 2, line.length) - line.length / 2)
    if (d < far) [far, best] = [d, k]
  }
  return best
}
export function lift({ sketch }, k, h) {
  const points = sketch.points.map((p, i) => (i === k ? tidy({ ...p, h }) : p))
  return redo({ ...sketch, points })
}
export function flatten({ sketch }) {
  return redo({ ...sketch, points: sketch.points.map(p => ({ ...p, h: 0 })) })
}

// ---- surface and width ----
/** Metres of the lap from one place to another, the short way: [from, run]. */
export function between(line, a, b) {
  const ahead = mod(b - a, line.length)
  return ahead <= line.length / 2 ? [a, ahead] : [b, line.length - ahead]
}
export function paintRoad({ sketch, line }, what, from, run, value) {
  if (what === 'width') value = halfWidth(value)
  const list = paint(sketch[what], line, mod(from, line.length), run, value)
  if (list.length > MOST.knots) return no('many')
  return redo({ ...sketch, [what]: list })
}

// ---- elements ----
/** How far from the middle an element may lie on this piece of road. */
function sideways(sketch, line, item) {
  const w = halfAt(sketch, line, metresOf(line, item.u) + item.length / 2)
  const size = item.type === 'ford' || item.type === 'narrow' ? item.bridge : item.width || 0
  return Math.max(0, w - size / 2 - (item.type === 'split' ? 1.1 : 0))
}
function put(sketch, line, item, old = null) {
  if (typeof item.d === 'number' && item.type !== 'pillar') {
    const most = sideways(sketch, line, item)
    item = { ...item, d: step(clamp(item.d, -most, most), KINDS[item.type].params.d) }
  }
  const items = byU([...sketch.items.filter(a => a !== old), item])
  return { sketch: { ...sketch, items }, line, pick: items.indexOf(item) }
}
/** A new element: near s where it fits well, or exactly there. */
export function addItem({ sketch, line }, type, s, exact = false, d = null) {
  if (sketch.items.length >= MOST.items) return no('many')
  const item = element(type, line, s, sketch)
  // A long element on a small circuit: take a shorter one before giving up.
  const [least, , by] = KINDS[type].length
  for (;;) {
    const at = (exact ? fit : goodPlace)(sketch, line, item, exact ? s - item.length / 2 : s)
    if (at !== null) {
      if (d !== null && 'd' in item && type !== 'pillar') item.d = d
      return put(sketch, line, { ...item, u: notch(placeOf(line, at), line.span) })
    }
    if (item.length - by * 4 < least) return no('full')
    item.length -= by * 4
    if ('hole' in item)
      item.hole = Math.min(item.hole, step(item.length * 0.5, KINDS.gap.params.hole))
  }
}
export function moveItem({ sketch, line }, k, s, d = null) {
  const old = sketch.items[k]
  const at = fit(sketch, line, old, clamp(s, 0, line.length))
  if (at === null) return no('full')
  const item = { ...old, u: notch(placeOf(line, at), line.span) }
  if (d !== null && 'd' in item && old.type !== 'pillar') item.d = d
  return put(sketch, line, item, old)
}
export function stretchItem({ sketch, line }, k, length) {
  const old = sketch.items[k]
  const s = metresOf(line, old.u)
  let room = 1e9
  for (const b of sketch.items) {
    if (b === old) continue
    const at = metresOf(line, b.u)
    if (at > s) room = Math.min(room, at - s - 0.6)
  }
  const [least, most, by] = KINDS[old.type].length
  const free = fit(sketch, line, { ...old, length: step(length, [least, most, by]) }, s)
  let long = step(length, [least, most, by])
  if (free === null || Math.abs(free - s) > 0.3)
    long = step(Math.floor(Math.min(room, line.length - 6 - s) / by) * by, [least, most, by])
  return put(sketch, line, { ...old, length: long }, old)
}
export function setItem({ sketch, line }, k, key, value) {
  const old = sketch.items[k]
  const rule = KINDS[old.type].params[key]
  const item = { ...old, [key]: Array.isArray(rule) ? step(value, rule) : value }
  return put(sketch, line, item, old)
}
export function flipItem({ sketch, line }, k) {
  return put(sketch, line, mirror(sketch.items[k]), sketch.items[k])
}
export function copyItem({ sketch, line }, k) {
  if (sketch.items.length >= MOST.items) return no('many')
  const { u, ...item } = sketch.items[k]
  const at = goodPlace(sketch, line, item, metresOf(line, u) + item.length + 1)
  if (at === null) return no('full')
  return put(sketch, line, { ...item, u: notch(placeOf(line, at), line.span) })
}
export function dropItem({ sketch, line }, k) {
  return { sketch: { ...sketch, items: sketch.items.filter((_, i) => i !== k) }, line }
}

// ---- things to break and turbo pads ----
const free = (line, s) => clamp(s, CLEAR.after + 0.15, line.length - CLEAR.before - 1)
function spot(sketch, line, s, d, room) {
  const at = free(line, mod(s, line.length))
  const w = Math.max(0, halfAt(sketch, line, at) - room)
  return [notch(placeOf(line, at), line.span), Math.round(clamp(d, -w, w) * 10) / 10 + 0]
}
export function addThing({ sketch, line }, kind, s, d) {
  if (sketch.props.length >= MOST.props) return no('many')
  return setThing({ sketch, line }, -1, s, d, kind)
}
export function setThing(
  { sketch, line },
  k,
  s,
  d,
  kind = sketch.props[k][0],
  angle = sketch.props[k]?.[3] ?? 0,
  scale = sketch.props[k]?.[4] ?? 1,
) {
  if (!Number.isInteger(kind) || !PROPS[kind]) return no('full')
  const [where, side] = spot(sketch, line, s, d, PROPS[kind][2] * scale + 0.08)
  const thing = scenery(kind, where, side, angle, scale)
  const props = sketch.props.filter((_, i) => i !== k)
  props.push(thing)
  props.sort((a, b) => a[1] - b[1])
  return { sketch: { ...sketch, props }, line, pick: props.indexOf(thing) }
}
export function transformThing(now, k, { angle, size, side } = {}) {
  const [kind, u, d] = now.sketch.props[k]
  return setThing(now, k, metresOf(now.line, u), side ?? d, kind, angle, size)
}
export function copyThing(now, k) {
  const { sketch, line } = now
  if (sketch.props.length >= MOST.props) return no('many')
  const [kind, u, d, angle, size = 1] = sketch.props[k]
  const spacing = Math.ceil(10 * (2 * PROPS[kind][2] * size + 0.35)) / 10
  for (let n = 1; n <= MOST.props + 1; n++) {
    const next = setThing(now, -1, metresOf(line, u) + n * spacing, d, kind, angle, size)
    const [, newU, newD] = next.sketch.props[next.pick]
    const at = metresOf(line, newU)
    if (
      !sketch.props.some(
        ([other, where, side, , scale = 1]) =>
          Math.hypot(at - metresOf(line, where), newD - side) <
          PROPS[kind][2] * size + PROPS[other][2] * scale + 0.05,
      )
    )
      return next
  }
  return no('full')
}
export function dropThing({ sketch, line }, k) {
  return { sketch: { ...sketch, props: sketch.props.filter((_, i) => i !== k) }, line }
}
export function addPad({ sketch, line }, s, d) {
  if (sketch.boosts.length >= MOST.boosts) return no('many')
  return setPad({ sketch, line }, -1, s, d)
}
export function setPad({ sketch, line }, k, s, d) {
  const pad = spot(sketch, line, s, d, 0.8)
  const boosts = sketch.boosts.filter((_, i) => i !== k)
  boosts.push(pad)
  boosts.sort((a, b) => a[0] - b[0])
  return { sketch: { ...sketch, boosts }, line, pick: boosts.indexOf(pad) }
}
export function dropPad({ sketch, line }, k) {
  return { sketch: { ...sketch, boosts: sketch.boosts.filter((_, i) => i !== k) }, line }
}
