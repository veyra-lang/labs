// The built-in circuits as plans. Frost Fair (50) has its own road generator.
import { COURSE_COUNT, FIRST_GP, regionOf } from './catalog.mjs'
import { compose } from './compose.mjs'
import { garden } from './plans/garden.mjs'
import { grandPrix } from './plans/grand-prix.mjs'
import { highPass } from './plans/high-pass.mjs'
import { hollow } from './plans/hollow.mjs'
import { hour } from './plans/hour.mjs'
import { port } from './plans/port.mjs'
import { sandbar } from './plans/sandbar.mjs'

export const islands = [garden, sandbar, hollow, hour, port, [], grandPrix, highPass]
/** The notes of a circuit as they stand in plans/, without any work. */
export const note = id => islands[regionOf(id)]?.[id < FIRST_GP ? id % 10 : (id - FIRST_GP) % 10]
export const known = id => Number.isInteger(id) && id >= 0 && id < COURSE_COUNT && !!note(id)
const kept = new Map()
export function plan(id) {
  if (kept.has(id)) return kept.get(id)
  if (!known(id)) throw RangeError(`There is no circuit ${id}.`)
  const made = compose({ id, region: regionOf(id), ...note(id) })
  made.fill ??= true // more things to break, see groups.mjs
  kept.set(id, made)
  return made
}
