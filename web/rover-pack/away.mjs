// Who drives while the player of an online race looks at a menu: the race does not wait
// for anybody, so a calm driver keeps the rover on the road. It gives the same pedals
// and wheel as a player, no turbo, and the server cannot tell them apart.
import { pilots } from './course/pilot.mjs'

const REST = { steer: 0, throttle: 0, brake: 0, recover: false }

/** away(track, race) gives drive(i). It keeps its notes here and never in the race. */
export function away(track, race) {
  if (!race.data || !track.shapes) return () => REST
  const notes = new Map()
  const drive = pilots(track, race, {
    skill: 0,
    bold: -1,
    memo: (i, k, v) => (v === undefined ? (notes.get(k) ?? 0) : (notes.set(k, v), v)),
  })
  let tick = -1
  let last = REST
  return i => {
    // Its notes count ticks, and pictures come less often: ask once for each tick at most.
    if (race.tick === tick) return last
    tick = race.tick
    return (last = i < 0 ? REST : drive(i))
  }
}
