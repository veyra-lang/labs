// The circuits: their shape, their ideas, what moves on them.
// Called once, after the hooks in pack.mjs exist. It may add hooks and wrap old ones.
import { circuit, entry, known } from './course/index.mjs'
import { live } from './course/live.mjs'
import { guide } from './course/pilot.mjs'

export { circuit, entry, known }

export function tracks(host, pack) {
  pack.tracks = {}

  /** Water, walls and moving things of a circuit act on a race; its bots know the way. */
  pack.road = (race, track, options) =>
    track.shapes && !race.fallen ? live(race, track, options) : race
  const wrap = pack.wrap
  pack.wrap = (race, track, plan, alive, skill, players, seed, laps) =>
    wrap(
      plan ? pack.road(race, track, { skill, seed, from: plan.from }) : race,
      track,
      plan,
      alive,
      skill,
      players,
      seed,
      laps,
    )

  /** Where the help with steering aims, in metres from the middle of the road. */
  pack.lead = (track, s, d) => {
    if (!track.shapes) return 0
    const w = Math.max(0.3, track.sample(s).width - 0.9)
    return guide(track, s, Math.max(-w, Math.min(w, d)))
  }
}
