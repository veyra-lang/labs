// The winter circuit and the things to pick up.
// Called once, after the hooks in pack.mjs exist. It may add hooks and wrap old ones.
import { WINTER, winter } from './winter.mjs'
import { decorate, terrain } from './fair.mjs'
import { fest } from './fest.mjs'

/** The picture of the winter circuit in menus. */
export const SCOUT = 'pack/scout-50.jpg'
/** The sky of the winter circuit when a race does not ask for another. */
export const SKY = 'fair'

export function world(host, pack) {
  const track = winter()
  Object.assign(track, terrain(track))
  // A race sets `sky` to null when it has no wish. Then the fair keeps its own.
  let sky = null
  Object.defineProperty(track, 'sky', {
    get: () => sky ?? SKY,
    set: value => (sky = value),
    enumerable: false,
    configurable: true,
  })
  let show = null // the moving parts of the fair while its scenery stands
  let lap = 0
  pack.world = {
    id: WINTER.id,
    /** The game calls this while it builds the scenery of a circuit. */
    decorate(scene) {
      show = null
      if (scene.track.id !== WINTER.id) return
      show = fest(host.T, host.W, scene, decorate(scene, host.W))
      lap = 0
    },
    show: () => show,
  }

  const { effects } = pack
  pack.effects = (cars, me, time, dt) => {
    effects(cars, me, time, dt)
    if (!show) return
    const race = host.race()
    const car = cars[me]
    if (race?.results) {
      if (lap < 99) show.celebrate(30)
      lap = 99
    } else if (car.lap !== lap) {
      // A salute over the square when the last lap begins.
      if (race && car.lap > 0 && car.lap === race.laps - 1)
        for (let k = 0; k < 3; k++)
          show.rocket(car.x - 14 + k * 9, car.z - 26 - k * 5, 15 + k * 2, k * 0.45)
      lap = car.lap
    }
    show.update(cars, me, dt)
  }
}
