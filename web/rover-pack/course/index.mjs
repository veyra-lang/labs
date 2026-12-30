// The circuits of the game: circuit(id) gives a built one and keeps it.
import { build } from './build.mjs'
import { known, plan } from './plans.mjs'

const kept = new Map()
export function circuit(id) {
  if (!kept.has(id)) kept.set(id, build(plan(id)))
  return kept.get(id)
}

/** What the lists of the game know about a circuit. `old` is their entry of today. */
export function entry(id, old = {}) {
  if (!known(id)) return old
  const { name, theme, laps, par = old.par, idea, hint } = plan(id)
  return { ...old, id, region: Math.floor(id / 10), name, theme, laps, par, idea, hint }
}
export { known }
