// Verification worker only. A successful bot pass is not a driver, a run,
// an author time or a source of credits. It never calls store.record.
import { loadout, trial } from '../rover-pack/arena.mjs'
import { author } from '../rover-pack/rivals.mjs'
import { HZ } from '../rover-pack/wire.mjs'

export function inspectRoad(game, plan) {
  const track = game.track({ track: 1000, plan })
  const kit = loadout({ kind: 'courier', build: author(track) })
  const ride = game.race(trial({ track: 1000, plan, loadout: kit }))
  const car = ride.cars[0],
    inputs = [null]
  let far = car.progress,
    since = 0
  while (!car.finished && !car.out && ride.tick < 360 * HZ) {
    ride.step(inputs)
    ride.harm?.events()
    ride.harm?.struck()
    if (car.progress > far + 1) {
      far = car.progress
      since = ride.tick
    }
    if (ride.tick - since > 9 * HZ) return { stuck: Math.max(0, Math.round(car.s)) }
  }
  return car.finished ? { clear: true } : { stuck: Math.max(0, Math.round(car.s)) }
}
