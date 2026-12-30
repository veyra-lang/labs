// Races with the survival rule for the tests of web/rover-pack/survival.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { circuit } from '../web/rover-pack/course/index.mjs'
import { live } from '../web/rover-pack/course/live.mjs'
import { layout, tuned } from '../web/rover-pack/race.mjs'
import { rover } from '../web/rover-pack/sim/rover.mjs'
import { CIRCUITS } from '../web/rover-pack/survival/list.mjs'
import { lapsFor } from '../web/rover-pack/survival/road.mjs'
import { survival } from '../web/rover-pack/survival/rule.mjs'
import { winter, WINTER } from '../web/rover-pack/winter.mjs'

export const HZ = 120
export const binary = new WebAssembly.Module(
  readFileSync(new URL('../web/rover-pack/files/rover.wasm', import.meta.url)),
)
const roads = new Map()
export const road = id => {
  if (!roads.has(id)) roads.set(id, id === WINTER.id ? winter() : circuit(id))
  return roads.get(id)
}
/** The circuits of the list. */
export const ids = Object.keys(CIRCUITS).map(Number)
const TIRES = [0, 1, 1, 2, 0, 2]

export function start(
  track,
  { players = 6, skill = 1, seed = 1, laps = lapsFor(track, players) } = {},
) {
  const kits = Array.from({ length: players }, () => ({ tires: TIRES[track.region] }))
  const bare = rover(binary, track, { players: kits, laps, skill, seed })
  const race = survival(track.shapes ? live(bare, track, { skill, seed }) : bare, track, { laps })
  return tuned(race, track, { skill, items: race.survival.goods(layout(track)) })
}
export const mark = race => createHash('sha1').update(race.save()).digest('hex')
/** Drive to the end. `each` is called after every tick. */
export function drive(race, each, most = 420 * HZ) {
  while (!race.over && race.tick < most) {
    race.step([])
    each?.(race)
  }
  return race
}
