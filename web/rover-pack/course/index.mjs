// The circuits of the game: circuit(id) gives a built one and keeps it.
import { build } from './build.mjs'
import { plan } from './plans.mjs'

const kept = new Map()
export function circuit(id) {
  if (!kept.has(id)) kept.set(id, build(plan(id)))
  return kept.get(id)
}
