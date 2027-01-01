// The winter circuit and the things to pick up.
// Called once, after the hooks in pack.mjs exist. It may add hooks and wrap old ones.
import { EVENTS } from './course/events.mjs'
import { GP } from './course/scenery/grand-prix.mjs'
import { massif, paddock } from './course/scenery/land.mjs'
import { PASS } from './course/scenery/pass.mjs'
import { stage } from './course/scenery/stage.mjs'
import { WINTER, winter } from './winter.mjs'
import { decorate, terrain } from './fair.mjs'
import { fest } from './fest.mjs'
import { DARK } from './skies.mjs'
import { bends, boardSpots, signs } from './signs.mjs'
import { reserve, startgate } from './startgate.mjs'
import { motion } from './motion.mjs'
import { birds } from './birds.mjs'
import { quarters } from './quarters.mjs'
import { blossom } from './blossom.mjs'
import { boulder, cliffs } from './cliffs.mjs'

/** The picture of the winter circuit in menus. */
export const SCOUT = 'pack/scout-50.jpg'
/** The sky of the winter circuit when a race does not ask for another. */
export const SKY = 'fair'

const ease = v => ((v = Math.max(0, Math.min(1, v))), v * v * (3 - 2 * v))
/** Do two rectangles on the ground meet? { x, z, yaw, half: [across, along] } */
export function meet(a, b) {
  for (const { yaw } of [a, b])
    for (const turn of [0, Math.PI / 2]) {
      const [x, z] = [Math.cos(yaw + turn), Math.sin(yaw + turn)]
      const reach = o => {
        const c = Math.abs(x * Math.cos(o.yaw) + z * Math.sin(o.yaw))
        const s = Math.abs(-x * Math.sin(o.yaw) + z * Math.cos(o.yaw))
        return o.half[0] * s + o.half[1] * c
      }
      if (Math.abs((a.x - b.x) * x + (a.z - b.z) * z) > reach(a) + reach(b)) return false
    }
  return true
}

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
  // What every circuit has: a start gate, boards at bends, moving things, birds.
  let special = null
  let gate = null
  let moving = null
  let flocks = null
  let town = null
  let flowers = null
  let rocks = []
  let houses = []
  let light = 1
  let turns = []
  pack.world = {
    id: WINTER.id,
    /** The first step of the scenery: the places that must stay free. */
    begin(scene) {
      gate = flocks = special = null
      rocks = []
      houses = []
      flowers = blossom(host.T, host.W, scene)
      light = DARK.has(scene.track.sky) ? 0 : 1
      turns = bends(scene.track)
      moving = motion(host.T, host.W, scene)
      town = quarters(host.T, host.W, scene)
      const spots = boardSpots(scene.track, turns)
      if (scene.track.region === 6)
        for (const side of [-1, 1])
          for (const at of [-4, 4, 12]) {
            const p = host.W.turn(scene.track.sample(at), side * 8.3, 0, 0)
            spots.push([p.x, p.z, 4.8])
          }
      reserve(scene, spots)
    },
    /** Boards at bends and the gate over the start, in place of the old ones. */
    signs(scene) {
      signs(scene, host.W, turns)
      gate = startgate(host.T, host.W, scene)
    },
    /** Buildings that take the place of the ones of the game. True: nothing else goes there. */
    house: (s, side) => town.house(s, side),
    backs: (frame, high) => town.backs(frame, high),
    pavilion: (s, side) => town.pavilion(s, side),
    stall: (s, count, colour) => town.stall(s, count) || (town.named(s, 1, colour), false),
    tree: p => town.tree(p),
    /** Is this place free of other houses? Then the house stands there. */
    built(p, wide, deep) {
      const house = { x: p.x, z: p.z, yaw: p.yaw, half: [wide / 2, deep / 2] }
      if (houses.some(o => meet(o, house))) return false
      houses.push(house)
      return true
    },
    /** A big rock. It waits until all houses stand. */
    rock(scene, p, wide, high, snowy) {
      if (snowy || scene.style.snow) return false
      const fit = Math.min(1, (Math.max(0.08, scene.nearest(p.x, p.z).distance) * 1.41) / wide)
      rocks.push({ p: p.clone(), wide: wide * fit, high: high * fit })
      return true
    },
    /** Flowers in place of the paper stars: `size` is the size of the plant below them. */
    bloom: (scene, p, size) => flowers.add(p, size),
    /** The ground that the sea washes is dark. */
    wet: (up, region) =>
      region === 3 || region === 5 ? 1 : 1 - 0.46 * (1 - ease((up - 0.1) / 0.34)),
    behind(scene) {
      const { W } = host
      rocks.forEach(({ p, wide, high }, k) => {
        const r = wide * 0.45
        const here = { x: p.x, z: p.z, yaw: 0, half: [r, r] }
        if (!houses.some(o => meet(o, here))) boulder(W, scene, p, wide, high, k)
      })
      cliffs(W, scene)
      town.behind()
    },
    /** All still scenery stands. */
    finish(scene) {
      town.finish()
      flowers.finish()
      moving.finish()
      flocks = birds(host.T, host.W, scene, { dark: !light, snow: pack.ground?.snow })
    },
    wire: (...a) => moving.wire(...a),
    flag: (...a) => moving.flag(...a),
    boat: (...a) => moving.boat(...a),
    gondola: (...a) => moving.gondola(...a),
    crane: (...a) => moving.crane(...a),
    /** The game calls this while it builds the scenery of a circuit. */
    decorate(scene) {
      show = null
      const id = scene.track.id
      const event = EVENTS[id]
      if (event) {
        const kit = stage(host.W, scene, pack, event)
        if (GP[id]) {
          paddock(kit)
          GP[id](kit)
        } else {
          massif(kit)
          PASS[id](kit)
        }
        special = kit.update
      }
      if (id !== WINTER.id) return
      show = fest(host.T, host.W, scene, decorate(scene, host.W))
      lap = 0
    },
    show: () => show,
  }

  // Release scene references as soon as the garage replaces this route.
  const unmount = pack.unmount
  pack.unmount = () => {
    unmount?.()
    special = show = moving = flocks = gate = town = flowers = null
    houses = []
    rocks = []
    turns = []
  }
  const { effects } = pack
  pack.effects = (cars, me, time, dt) => {
    effects(cars, me, time, dt)
    const race = host.race()
    const car = cars[me]
    gate?.update(race, car, light)
    moving?.update(time, dt)
    if (special && car) special(time, car)
    flocks?.update(cars, time)
    if (!show) return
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
