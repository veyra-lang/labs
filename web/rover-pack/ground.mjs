// Surfaces, tracks of wheels, spray, confetti.
// Called once, after the hooks in pack.mjs exist. It may add hooks and wrap old ones.
import { paving, SOILS } from './paving.mjs'
import { prints } from './prints.mjs'
import { treadLog } from './treads.mjs'

export function ground(host, pack) {
  const T = { ...host.T, Data: host.Data }
  let book = null // the tracks of the race that is simulated here
  let maps = null
  let me = 0

  // ---- tracks ----
  // The race writes its tracks itself, step by step, so they do not depend on
  // the frame rate. The replay reads the same book.
  const wrap = pack.wrap
  pack.wrap = (race, track, plan, alive, skill) => {
    const all = wrap(race, track, plan, alive, skill)
    if (!alive) return all
    const log = treadLog(track)
    book = { race: all, log }
    const step = all.step
    all.step = inputs => {
      const result = step(inputs)
      if (all.tick % 2 === 0) log.sample(all.cars, all.tick)
      return result
    }
    return all
  }
  pack.prints = stage => {
    const race = host.race()
    const log = race && !race.net && race.local?.actual === book?.race ? book.log : null
    const made = prints(T, stage, log)
    maps = made
    stage.roadUniforms.soilTint = { value: new T.V3(...SOILS[stage.track.region]) }
    stage.resetTreads = () => made.reset()
    stage.recordTreads = (cars, time) => {
      const now = host.race()
      // The results show the last moment of the race. The rivals drive on in the book.
      const still = now?.results && host.screen() !== 'replay'
      made.update(cars, me, still ? now.race.tick : time * 120)
    }
  }
  pack.paving = stage => paving(stage.quality)
  const eye = pack.eye
  pack.eye = (camera, cars, index, ...rest) => {
    me = index
    return eye(camera, cars, index, ...rest)
  }

  pack.ground = {
    get maps() {
      return maps
    },
  }
}
