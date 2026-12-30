// Bends where a driver has to brake, and jumps worth to watch. Plain numbers from
// the circuit, so that the race, the server and the scenery find the same places.
import { FEEL, prepare } from './pilot.mjs'
import { around } from './math.mjs'

const G = 9.81
// A rover on road tires: its grip on the nine grounds, its top speed and its push.
const GRIP = [1.06, 0.94, 0.82, 0.53, 0.42, 0.48, 0.29, 0.72, 0.89]
const TOP = 10
const PUSH = 4.6
const LEAST = 0.4 // radians: a kink is not a bend
const FALL = 0.14 // a bend that takes less than this share of the speed needs no brake
const MOST = 4
const APART = 11 // metres between two boards

const kept = new WeakMap()

/** The careful line of the pilot: for each row how much it bends, its grip and its lean. */
function line(track) {
  if (track.shapes) {
    const w = prepare(track)[0]
    return { ...w, k: w.rows.map(r => r.k) }
  }
  // The New Year circuit has no pilot of the new kind. A driver cuts its corners a little.
  const { nodes, step } = track
  const count = nodes.length
  const k = nodes.map(n => n.curve || 0)
  const bend = nodes.map((n, i) => 1 / (1 / Math.max(1e-3, Math.abs(k[i])) + n.width * 0.5))
  return { count, step, k, bend, ground: nodes.map(n => n.surface), lean: k.map(() => 0) }
}

/**
 * All bends that need a brake, the hardest first:
 * { s, from, to, way, arrive, allow, angle }. `way` is 1 for a bend to the right,
 * `s` is its tightest place, `arrive` and `allow` are speeds in m/s.
 */
export function braking(track) {
  if (kept.has(track)) return kept.get(track)
  const { count, step, k, bend, ground, lean } = line(track)
  const cap = new Float64Array(count)
  for (let r = 0; r < count; r++) {
    const side = FEEL.corner * GRIP[ground[r]] + G * 0.75 * Math.max(-0.5, Math.min(0.8, lean[r]))
    cap[r] = Math.min(TOP, Math.sqrt(Math.max(1.4, side) / (0.004 + bend[r])))
  }
  // How fast a rover gets from one place to the next, when it brakes only at the last moment.
  const fast = new Float64Array(count)
  let v = 0
  for (let q = 0; q < 2 * count; q++) {
    const r = q % count
    const push = PUSH * Math.min(1, GRIP[ground[r]]) * Math.max(0, 1 - v / (TOP * 1.12))
    v = Math.sqrt(v * v + 2 * push * step)
    fast[r] = v
    v = Math.min(v, cap[r])
  }
  const found = []
  let one = null
  for (let r = 0; r < count; r++) {
    const curve = k[r]
    if (one && (Math.sign(curve) !== one.way || Math.abs(curve) < 0.035)) one = null
    if (!one && Math.abs(curve) > 0.05) {
      one = { from: r * step, way: Math.sign(curve), angle: 0, arrive: 0, allow: 99, s: 0 }
      found.push(one)
    }
    if (!one) continue
    one.to = r * step
    one.angle += Math.abs(curve) * step
    if (cap[r] < one.allow - 1e-6) {
      one.allow = cap[r]
      one.s = r * step
    }
    one.arrive = Math.max(one.arrive, fast[r])
  }
  const { length } = track
  const list = found
    .filter(b => b.angle > LEAST && b.allow < b.arrive * (1 - FALL))
    .filter(b => b.from > 8 && b.to < length - 4)
    .sort((a, b) => b.arrive ** 2 - b.allow ** 2 - (a.arrive ** 2 - a.allow ** 2) || a.s - b.s)
  kept.set(track, list)
  return list
}

/** The bends that get a board: the hardest ones, at most four, in the order of the lap. */
export function marked(track) {
  const apart = (a, b) => {
    const d = around(a - b, track.length)
    return Math.min(d, track.length - d)
  }
  const list = []
  for (const b of braking(track))
    if (list.length < MOST && list.every(o => apart(o.from, b.from) > APART)) list.push(b)
  return list.sort((a, b) => a.s - b.s)
}

// What a jump is worth to those who watch, beside its height.
const SHOW = { gap: 2, kicker: 1.2, table: 1, ledge: 0.4, jump: 1 }

/** The jumps of a circuit, the best to watch first: { s, type }. `s` is where the wheels leave the road. */
export function jumps(track) {
  const list = []
  for (const l of track.shapes ?? []) {
    const lip = SHOW[l.type] && l.marks?.find(m => m.kind === 'lip')
    if (lip)
      list.push({
        s: around(l.s + lip.q, track.length),
        type: l.type,
        show: SHOW[l.type] + (l.flights?.[0]?.rise ?? l.item?.height ?? 0),
      })
  }
  for (const f of track.features ?? [])
    if (f.type === 'jump') list.push({ s: f.s, type: 'jump', show: SHOW.jump })
  return list.sort((a, b) => b.show - a.show || a.s - b.s)
}
