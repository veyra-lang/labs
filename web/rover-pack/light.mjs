// Light and shadow: how things stand on the ground, reflections, edges, the final picture.
// Called once, after the hooks in pack.mjs exist. It may add hooks and wrap old ones.
import { COURIER } from './light/bake.mjs'
import { stand, surface } from './light/stand.mjs'
import { calmer, ground, lamps, skin } from './light/shade.mjs'
import { sky } from './light/sky.mjs'
import { pool, widen } from './light/pool.mjs'
import { plate } from './light/plate.mjs'

export function light(host, pack) {
  const standing = stand(host.T, host.light3d.Data)
  const api = (pack.light = { standing })
  const inGarage = () => document.documentElement.dataset.scene === 'pit'
  let track = null
  let height = null

  /** The darkness under a rover. On a circuit the shader of the road makes it. */
  pack.contact = root =>
    inGarage()
      ? plate(host.T, root, standing, shapeOf(root.userData?.kind))
      : { update() {}, dispose() {} }

  /** The scenery is complete: `n` holds its meshes, materials and textures. */
  pack.lit = n => {
    track = n.track
    const road = n.root.getObjectByName('Rally course')
    height = road ? surface(track, road) : null
    api.count = 0
    ground(n.materials.road, standing)
    calmer(n.materials.structure)
    lamps(n.materials.light)
    airOf(n)
    // Leaves and grass: the share of a pixel that a leaf covers, instead of yes or no.
    if (n.quality > 0)
      for (const name of ['foliage', 'groves'])
        if (n.materials[name]) n.materials[name].alphaToCoverage = true
  }
  let air = null
  /** Reflections and soft light come from the sky of this circuit. */
  function airOf(n) {
    air?.dispose()
    air = null
    const mesh = n.root.getObjectByName('Ocean sky')
    if (!mesh || !n.renderer?.isWebGLRenderer) return
    const pictures = [...n.pending]
    n.pending.push(
      Promise.all(pictures).then(([first]) => {
        if (n.scene.environment === null || !mesh.parent) return first
        air = sky(host.T, host.light3d.Room, n.renderer)
        const land = new host.T.Color(n.hemi.groundColor.getHex()).multiplyScalar(0.55)
        n.scene.environment = air.take(mesh, land)
        n.scene.environmentIntensity = shareOf(n.style)
        return first
      }),
    )
  }
  const luma = c => c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722
  /** A picture of a night sky is so dark that black tires would vanish: keep a mean brightness. */
  function shareOf(style) {
    const of = hex => luma(new host.T.Color(hex))
    const sky = 0.73 * of(style.horizon) + 0.54 * of(style.zenith)
    const want = style.late ? 0.34 : 0.5
    return Math.max(0.3, Math.min(3.4, want / (sky * (style.late ? 0.72 : 1.04))))
  }
  /** The boxes of a kind of rover that darken the ground (area `types`). */
  const shapeOf = kind => pack.types?.SHADES?.[kind || 'courier'] ?? COURIER
  const kindOf = loadout => (loadout && pack.types?.kindOf?.(loadout)) || 'courier'
  /** The material of a rover. */
  pack.skin = material => skin(material)
  /** The picture that wet roads mirror. */
  pack.pool = quality => pool(host.T, quality)
  // The turbo opens the view by up to 12 degrees after the mirror is drawn (pack.paint).
  pack.widen = (matrix, camera) => widen(matrix, camera.fov, 2 + 12 * (pack.push ?? 0))
  /** Before the rovers of a frame are placed. */
  pack.stand = (cars, me, cam) => {
    if (api.count !== cars.length) {
      api.count = cars.length
      const players = host.race()?.players ?? []
      standing.shapesOf(cars.map((_, i) => shapeOf(kindOf(players[i]?.loadout))))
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
