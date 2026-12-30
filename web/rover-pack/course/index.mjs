// The circuits of the game: circuit(id) gives a built one and keeps it.
import { build, stamp } from './build.mjs'
import { known, note, plan } from './plans.mjs'

const kept = new Map()
export function circuit(id) {
  if (!kept.has(id)) kept.set(id, build(plan(id)))
  return kept.get(id)
}

/** What the lists of the game know about a circuit. `old` is their entry of today. */
export function entry(id, old = {}) {
  if (!known(id)) return old
  const { name, theme, laps, par = old.par, idea, hint } = note(id)
  return { ...old, id, region: Math.floor(id / 10), name, theme, laps, par, idea, hint }
}
/** The version of a road, as a number that a save can keep. Best times belong to it. */
export const version = id => (known(id) ? (stamp(note(id)) % 999999937) + 1 : 0)
export { known }
