// Light and shadow: how things stand on the ground, reflections, edges, the final picture.
// Called once, after the hooks in pack.mjs exist. It may add hooks and wrap old ones.
import { COURIER } from './light/bake.mjs'
import { lightSlots, stand, surface } from './light/stand.mjs'
import { calmer, ground, lamps, near, skin } from './light/shade.mjs'
import { cone } from './light/cone.mjs'
import { evening, wordsOf } from './light/day.mjs'
import { glow } from './light/glow.mjs'
import { barFor, heads } from './light/heads.mjs'
import { spec } from './upgrades.mjs'
import { hours } from './light/hours.mjs'
import { tails } from './light/tails.mjs'
import { pool, widen } from './light/pool.mjs'
import { plate } from './light/plate.mjs'

export function light(host, pack) {
  const standing = stand(host.T, host.light3d.Data)
  const api = (pack.light = { standing })
  const behind = tails(host.T)
  Object.assign(standing.uniforms, behind.uniforms)
  /** Area parts: the light of a flame on the road, `flame(i, middle, along, wide, long, colour, strength)`. */
  api.flame = behind.flame
  const inGarage = () => document.documentElement.dataset.scene === 'pit'
  let track = null
  let height = null

  /**
   * A lamp of another area, given while the scenery is built: it lights road, walls and
   * rovers around it. Any number costs the same. `always`: also by day, as in a pipe.
   */
  const extra = []
  api.lamp = (x, y, z, colour, size = 0.6, always = false) =>
    extra.push({ at: [x, y, z], colour, size, always })

  /** The darkness under a rover. On a circuit the shader of the road makes it. */
  pack.contact = root =>
    inGarage()
      ? plate(host.T, root, standing, shapeOf(root.userData?.kind))
      : { update() {}, dispose() {} }

  // Uniforms that every material shares: headlights, lamps, the glitter of the sun.
  let world = null
  let day = null
  let beam = null
  let bulbs = null
  let mist = null
  const weak = () => (pack.perf?.level ?? 1) < 0.8
  /** One set for all circuits of a quality, because the rovers live longer than a circuit. */
  function worldOf(quality) {
    const precise = !!pack.perf?.ultra
    if (precise) quality = pack.perf.full ? 3 : pack.perf.budget.base
    if (world?.quality === quality && world.precise === precise) return world
    bulbs?.dispose()
    beam = heads(host.T, quality)
    bulbs = glow(host.T, host.light3d.Data)
    world = {
      quality,
      precise,
      count: beam.count,
      uniforms: {
        ...beam.uniforms,
        ...bulbs.uniforms,
        ltLampsOn: { value: 1 },
        ltLampsAll: { value: 1 },
        beamGlow: { value: new host.T.V3(0.68, 0.32, 0.13) },
        // Cool light without a direction: at night one still reads the road far ahead.
        moonFill: { value: new host.T.V3() },
      },
    }
    return world
  }
  /** The game puts lamps only on circuits that are dark. Those with an evening get them too. */
  pack.late = circuit => !circuit.sky && evening(circuit.id)
  /** The circuit goes: no lamp shines into the garage. */
  const leave = pack.unmount
  pack.unmount = () => {
    leave?.()
    day?.dispose()
    mist?.dispose()
    api.day = day = mist = track = height = null
    bulbs?.clear()
    behind.uniforms.tailOn.value = 0
    if (!beam) return
    beam.uniforms.headGlow.value = 0
    for (const v of beam.uniforms.headAt.value) v.w = 0
  }
  /** The light of a circuit in words, for the menus. */
  api.card = (id, { mode, sky } = {}) =>
    sky ? undefined : (wordsOf(id, mode === 'trial') ?? undefined)
  /** Clouds, fog and lightning of area weather are applied here, with the time of day. */
  api.weather = true
  /** The scenery is complete: `n` holds its meshes, materials and textures. */
  pack.lit = n => {
    track = n.track
    const road = n.root.getObjectByName('Rally course')
    height = road ? surface(track, road) : null
    api.count = 0
    const w = worldOf(n.quality)
    day?.dispose()
    day = hours(host, pack, n, w.uniforms)
    api.day = day
    mist?.dispose()
    mist = cone(host.T, w)
    n.root.add(mist.mesh)
    // The fair of circuit 50 makes a finer picture of its lamps itself (fair.mjs).
    if (!n.maps?.lamps)
      bulbs.take(n.root.getObjectByName('Lens scatter around bulbs'), track.nodes, extra)
    day.always = extra.some(l => l.always)
    extra.length = 0
    const air = n.air
    n.air = () => {
      air()
      day?.apply(n.clock.value)
    }
    const m = n.materials
    ground(m.road, standing, w)
    calmer(m.structure, w)
    lamps(m.light, w)
    // One material can stand under two names.
    for (const one of new Set(Object.values(m)))
      if (one.isMeshLambertMaterial && one !== m.distant) near(one, w)
    // Leaves and grass: the share of a pixel that a leaf covers, instead of yes or no.
    if (n.quality > 0)
      for (const name of ['foliage', 'groves']) if (m[name]) m[name].alphaToCoverage = true
    // Reflections come from the sky of this circuit, once its clouds are loaded.
    const own = day
    n.pending.push(
      Promise.all([...n.pending]).then(([first]) => {
        if (day === own) own.picture()
        return first
      }),
    )
  }
  /** The material of a rover. */
  pack.skin = material => skin(material, worldOf(host.stage()?.quality ?? 1))
  /** The picture that wet roads mirror. */
  pack.pool = quality => pool(host.T, pack.perf?.full ? 3 : quality)
  // The turbo opens the view by up to 12 degrees after the mirror is drawn (pack.paint).
  pack.widen = (matrix, camera) => widen(matrix, camera.fov, 2 + 12 * (pack.push ?? 0))
  /** Light bars on a roof (area parts): 0 = none, 1 = the longest beam. */
  api.bar = i => barsOf[i] ?? 0
  const barsOf = []
  const LAMP = [0.104, 0.406, -0.42]
  const lampsOf = []
  const closest = []
  api.lampOf = i => lampsOf[i] ?? LAMP
  /** The boxes of a kind of rover that darken the ground (area `types`). */
  const shapeOf = loadout => pack.types?.shade?.(loadout ?? {}) ?? COURIER
  /** A rival in front of the camera dissolves (area parts), and its light with it. */
  const left = i => pack.veil?.left?.(i) ?? 1
  let last = 0
  /** Before the rovers of a frame are placed. */
  pack.stand = (cars, me, cam) => {
    if (beam && track) {
      const time = performance.now() / 1000
      const dt = Math.min(1, time - last)
      last = time
      const level = day?.heads ?? 0
      const power = level * (0.35 + 0.65 * (day?.dark ?? 1))
      beam.update(cars, me, host.stage().camera.position, power, dt, api.lampOf, api.bar, left)
      beam.uniforms.headGlow.value = level
      if (cars[me])
        mist?.update(
          cars[me],
          weak() ? 0 : (day?.mist ?? 0) * (1 - 0.4 * api.bar(me)),
          cam === 0 || cam === 1,
        )
    }
    if (api.count !== cars.length) {
      api.count = cars.length
      const players = host.race()?.players ?? []
      standing.shapesOf(cars.map((_, i) => shapeOf(players[i]?.loadout)))
      for (let i = 0; i < cars.length; i++) {
        const { lamps = LAMP, up = 0 } = pack.types?.mounts?.(players[i]?.loadout ?? {}) ?? {}
        barsOf[i] = barFor(spec(players[i]?.loadout?.build).reach)
        lampsOf[i] = up ? lamps.map((v, k) => (k === 1 ? v + up : v)) : lamps
      }
    }
    const only = cam === 4 ? me : -1
    const slots = lightSlots(cars, me, host.stage().camera.position, closest)
    standing.place(cars, only, track, height, slots)
    const seconds = (host.race()?.race?.tick ?? 0) / 120
    behind.update(
      cars,
      me,
      only,
      host.stage().fx?.glow,
      day?.light.lamps ?? 0,
      seconds,
      left,
      slots,
    )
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
