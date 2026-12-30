// The winter circuit and the things to pick up.
// Called once, after the hooks in pack.mjs exist. It may add hooks and wrap old ones.
import { WINTER, winter } from './winter.mjs'
import { decorate, terrain } from './fair.mjs'
import { fest } from './fest.mjs'
import { DARK } from './skies.mjs'
import { bends, boardSpots, signs } from './signs.mjs'
import { reserve, startgate } from './startgate.mjs'
import { motion } from './motion.mjs'
import { crowd } from './crowd.mjs'
import { quarters } from './quarters.mjs'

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
  // What every circuit has: a start gate, boards at bends, moving things, people.
  let gate = null
  let moving = null
  let people = null
  let town = null
  let light = 1
  let turns = []
  pack.world = {
    id: WINTER.id,
    /** The first step of the scenery: the places that must stay free. */
    begin(scene) {
      gate = people = null
      light = DARK.has(scene.track.sky) ? 0 : 1
      turns = bends(scene.track)
      moving = motion(host.T, host.W, scene)
      town = quarters(host.T, host.W, scene)
      reserve(scene, boardSpots(scene.track, turns))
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
    behind: () => town.behind(),
    /** All still scenery stands. */
    finish(scene) {
      town.finish()
      moving.finish()
      people = crowd(host.T, host.W, scene, { dark: !light })
    },
    wire: (...a) => moving.wire(...a),
    flag: (...a) => moving.flag(...a),
    boat: (...a) => moving.boat(...a),
    gondola: (...a) => moving.gondola(...a),
    crane: (...a) => moving.crane(...a),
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
    const race = host.race()
    const car = cars[me]
    gate?.update(race, car, light)
    moving?.update(time, dt)
    people?.update(cars, me, time, dt)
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
