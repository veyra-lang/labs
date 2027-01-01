// Cheap shape and size checks before sampling an external plan. Both
// path corners (the original editor) and sampled lines are valid. The
// simulation performs the geometric and driving checks afterwards.
import { KINDS as THINGS } from '../props.mjs'
import { KINDS } from './kinds.mjs'

const within = (x, lo, hi) => Number.isFinite(x) && x >= lo && x <= hi
const coord = (v, limit = 2048) => within(v, -limit, limit)
const pair = p => Array.isArray(p) && p.length === 2 && coord(p[0])
const legal = {
  height: p => pair(p) && coord(p[1], 128),
  bank: p => pair(p) && coord(p[1], 1),
  width: p => pair(p) && within(p[1], 1, 6.5),
  ground: p => pair(p) && Number.isInteger(p[1]) && within(p[1], 0, 8),
}

// Bounds apply even to a copy that claims the ID of an official circuit.
export function issue(plan) {
  if (!plan || typeof plan !== 'object' || Array.isArray(plan)) return 'plan'
  const corners = plan.path != null
  const list = corners ? plan.path : plan.line
  if (
    !Array.isArray(list) ||
    list.length < (corners ? 3 : 16) ||
    list.length > (corners ? 256 : 1536)
  )
    return 'line'
  let x0,
    z0,
    lastX,
    lastZ,
    total = 0
  for (const p of list) {
    const x = p?.[0] ?? p?.x,
      z = p?.[1] ?? p?.z
    if (!coord(x) || !coord(z)) return 'line'
    if (
      corners &&
      (!Array.isArray(p) || p.length > 3 || (p[2] != null && !within(p[2], 0.01, 512)))
    )
      return 'line'
    if (!corners && (Array.isArray(p) ? p.length !== 2 : typeof p !== 'object')) return 'line'
    if (x0 === undefined) {
      x0 = x
      z0 = z
    } else total += Math.hypot(x - lastX, z - lastZ)
    lastX = x
    lastZ = z
  }
  total += Math.hypot(x0 - lastX, z0 - lastZ)
  if (!within(total, 25, 2048)) return 'length'
  if (plan.start != null && !coord(plan.start)) return 'start'
  if (plan.laps != null && (!Number.isInteger(plan.laps) || !within(plan.laps, 1, 9))) return 'laps'
  if (plan.region != null && (!Number.isInteger(plan.region) || !within(plan.region, 0, 7)))
    return 'region'
  if (
    plan.code != null &&
    (typeof plan.code !== 'string' || plan.code.length > 4000 || !/^[\w-]+$/.test(plan.code))
  )
    return 'code'
  for (const [field, ok] of Object.entries(legal)) {
    const rows = plan[field]
    if (rows != null && (!Array.isArray(rows) || !within(rows.length, 1, 1536) || !rows.every(ok)))
      return field
  }
  if (plan.items != null) {
    if (!Array.isArray(plan.items) || plan.items.length > 40) return 'items'
    for (const item of plan.items) {
      if (typeof item?.type !== 'string' || !Object.hasOwn(KINDS, item.type) || !coord(item.s))
        return 'items'
      if (item.length != null && !within(item.length, 0.1, 120)) return 'items'
      for (const key of Object.keys(KINDS[item.type].params))
        if (item[key] != null && !coord(item[key], 512)) return 'items'
    }
  }
  if (plan.props != null) {
    if (!Array.isArray(plan.props) || plan.props.length > 150) return 'props'
    for (const prop of plan.props) {
      if (!prop || typeof prop !== 'object') return 'props'
      const [kind, s, d, angle = 0, size = 1] = Array.isArray(prop)
        ? prop
        : [prop.kind, prop.s, prop.d, prop.turn, prop.scale]
      if (
        typeof kind !== 'string' ||
        !Object.hasOwn(THINGS, kind) ||
        !coord(s) ||
        !coord(d, 8) ||
        !coord(angle, 2 * Math.PI) ||
        !within(size, 0.6, 1.6)
      )
        return 'props'
    }
  }
  if (
    plan.boosts != null &&
    (!Array.isArray(plan.boosts) ||
      plan.boosts.length > 4 ||
      !plan.boosts.every(p => pair(p) && coord(p[1], 8)))
  )
    return 'boosts'
  return null
}
