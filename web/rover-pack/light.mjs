// Light and shadow: how things stand on the ground, reflections, edges, the final picture.
// Called once, after the hooks in pack.mjs exist. It may add hooks and wrap old ones.
import { COURIER } from './light/bake.mjs'
import { stand, surface } from './light/stand.mjs'
import { ground } from './light/shade.mjs'
import { plate } from './light/plate.mjs'

export function light(host, pack) {
  const standing = stand(host.T, host.light3d.Data)
  const api = (pack.light = { standing })
  const inGarage = () => document.documentElement.dataset.scene === 'pit'
  let track = null
  let height = null

  /** The darkness under a rover. On a circuit the shader of the road makes it. */
  pack.contact = root =>
    inGarage() ? plate(host.T, root, standing) : { update() {}, dispose() {} }

  /** The scenery is complete: `n` holds its meshes, materials and textures. */
  pack.lit = n => {
    track = n.track
    const road = n.root.getObjectByName('Rally course')
    height = road ? surface(track, road) : null
    ground(n.materials.road, standing)
  }
  /** Before the rovers of a frame are placed. */
  pack.stand = (cars, me, cam) => {
    if (api.count !== cars.length) {
      api.count = cars.length
      standing.shapesOf(cars.map(() => COURIER))
    }
    standing.place(cars, cam === 4 ? me : -1, track, height)
  }

  const x = new host.T.V3()
  const y = new host.T.V3()
  const up = new host.T.V3(0, 1, 0)
  /**
   * Point the sun at a place. The shadow map moves in whole texels, so that the
   * edges of shadows stay still while the rover drives.
   */
  pack.sun = (sun, place, dir) => {
    const camera = sun.shadow.camera
    const texel = (camera.right - camera.left) / sun.shadow.mapSize.x
    x.crossVectors(up, dir).normalize()
    y.crossVectors(dir, x)
    const a = place.dot(x)
    const b = place.dot(y)
    place.addScaledVector(x, Math.round(a / texel) * texel - a)
    place.addScaledVector(y, Math.round(b / texel) * texel - b)
    sun.target.position.copy(place)
    sun.position.copy(place).addScaledVector(dir, 24)
  }
}
