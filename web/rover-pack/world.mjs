// The winter circuit and the things to pick up.
// Called once, after the hooks in pack.mjs exist. It may add hooks and wrap old ones.
import { WINTER, winter } from './winter.mjs'
import { decorate, terrain } from './fair.mjs'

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
  pack.world = {
    id: WINTER.id,
    /** The game calls this while it builds the scenery of a circuit. */
    decorate(scene) {
      if (scene.track.id === WINTER.id) decorate(scene, host.W)
    },
  }
}
