// The circuits of the game: circuit(id) gives a built one and keeps it.
import { build, stamp } from './build.mjs'
import { COURSE_COUNT, FIRST_GP, distanceOf, regionOf } from './catalog.mjs'
import { PAR } from './par.mjs'
import { known, note, plan } from './plans.mjs'

const kept = new Map()
export function circuit(id) {
  // A built road includes its height map and bot lines. Browsing every
  // island on a phone must not keep all of these alive. The server warms
  // the entire catalog and retains it on purpose.
  const road = kept.get(id) ?? build(plan(id))
  kept.delete(id)
  if (typeof document !== 'undefined' && kept.size >= 12) kept.delete(kept.keys().next().value)
  kept.set(id, road)
  return road
}

/** What the lists of the game know about a circuit. `old` is their entry of today. */
export function entry(id, old = {}) {
  if (!known(id)) return old
  const { name, theme, laps, idea, hint } = note(id)
  const distance = distanceOf(id)
  const par = PAR[id]?.[1] ?? old.par ?? Math.round((distance * laps) / 7.8)
  return {
    ...old,
    id,
    region: regionOf(id),
    name,
    theme,
    laps,
    par,
    idea,
    hint,
    ...(distance ? { distance } : {}),
  }
}
/** The version of a road, as a number that a save can keep. Best times belong to it. */
export const version = id => (known(id) ? (stamp(note(id)) % 999999937) + 1 : 0)
export const extraCourses = Array.from({ length: COURSE_COUNT - FIRST_GP }, (_, i) =>
  entry(i + FIRST_GP),
)
export { known }
