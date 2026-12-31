// The built-in circuits as plans: plan(id) for 0 to 49. The notes stand in plans/, one file
// for each island.
import { compose } from './compose.mjs'
import { garden } from './plans/garden.mjs'
import { hollow } from './plans/hollow.mjs'
import { hour } from './plans/hour.mjs'
import { port } from './plans/port.mjs'
import { sandbar } from './plans/sandbar.mjs'

export const islands = [garden, sandbar, hollow, hour, port]
/** The notes of a circuit as they stand in plans/, without any work. */
export const note = id => islands[Math.floor(id / 10)]?.[id % 10]
export const known = id => !!note(id)
const kept = new Map()
export function plan(id) {
  if (kept.has(id)) return kept.get(id)
  if (!known(id)) throw RangeError(`There is no circuit ${id}.`)
  const made = compose({ id, region: Math.floor(id / 10), ...note(id) })
  made.fill = true // more things to break, see groups.mjs
  kept.set(id, made)
  return made
}
