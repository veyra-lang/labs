// Who drives the circuits in the tests: somebody who only follows the middle of the road, and
// bots whose every metre is watched.
import { readFileSync } from 'node:fs'
import { trial, loadout as tidy } from '../web/rover-pack/arena.mjs'
import { FIRST_GP } from '../web/rover-pack/course/catalog.mjs'
import { live } from '../web/rover-pack/course/live.mjs'
import { around } from '../web/rover-pack/course/math.mjs'
import { rover } from '../web/rover-pack/sim/rover.mjs'
import { pack, unpack } from '../web/rover-pack/wire.mjs'
import { follow, game } from './rover-online-kit.mjs'

const HZ = 120

/** One lap in the middle of the road, never on the brake, not faster than `top`. */
export function plain(id, top) {
  const race = game.race(trial({ track: id, laps: 1, loadout: tidy({}) }))
  const road = game.track({ track: id })
  const [car] = race.cars
  let [presses, falls, held, best, since] = [0, 0, false, 0, 0]
  const where = [] // metres at which Recover was pressed
  while (
    !car.finished &&
    race.tick < (id >= FIRST_GP ? 360 : 170) * HZ &&
    race.tick - since < 25 * HZ
  ) {
    const input = follow(car, road)
    if (car.speed > top) input.throttle = 0
    if (input.recover && !held) {
      presses++
      where.push(Math.round(car.s))
    }
    held = input.recover
    const { x, z } = car
    race.step([unpack(pack(input))])
    if (race.tick > 2 && !held && Math.hypot(car.x - x, car.z - z) > 1.2) falls++
    if (car.progress < best + 0.5) continue
    best = car.progress
    since = race.tick
  }
  return { done: !!car.finished, at: best, presses, falls, where }
}

const binary = new WebAssembly.Module(
  readFileSync(new URL('../web/rover-pack/files/rover.wasm', import.meta.url)),
)
/** A race of bots: where one needs more than 6 s for 10 m or stands for more than 3 s. */
export function jams(track, { n, skill, seed }) {
  const soft = [0, 1, 1, 2, 0][track.region] ?? 0
  const players = Array.from({ length: n }, (_, k) => ({
    ...{ skin: 0, battery: 0, gear: 0.5, springs: 0.5, bias: 0.5 },
    tires: k && k !== 1 ? soft : 0,
    motor: 0,
  }))
  const race = live(rover(binary, track, { players, laps: 1, skill, seed }), track, { skill, seed })
  const none = Array(n).fill(null)
  // How each one passed each hole: in the air, or in the lane beside it.
  const holes = track.shapes.filter(l => l.air).map(l => ({ l, a: l.air[0], took: [] }))
  // At a gate, a tram and the like drivers stop on purpose.
  const stops = track.shapes.filter(l => l.wait || l.least)
  const planned = s => stops.some(l => around(s - l.s + 14, track.length) < l.length + 26)
  const marks = race.cars.map(() => [])
  const still = []
  const bad = new Map()
  const note = (car, text) => {
    const place = `${text} at ${(Math.round(car.s / 10) * 10) % Math.round(track.length)} m`
    if (!planned(car.s)) bad.set(place, 1)
  }
  while (race.cars.some(c => !c.finished) && race.tick < (track.id >= FIRST_GP ? 360 : 130) * HZ) {
    race.step(none)
    if (race.tick < HZ) continue
    for (const [i, car] of race.cars.entries()) {
      if (car.finished) continue
      for (const { l, a, took } of holes) {
        const q = car.s - l.s
        if (q < a.lip || q > a.far) continue
        const node = track.nodes[Math.floor(car.s / track.step)]
        const lane = a.side * car.d > node.width - a.lane - 0.1
        took[i] ||= lane || car.y < node.floor - 0.2 ? 'round' : 'over'
        if (car.y < node.floor - 0.2) took[i] = 'round'
      }
      const cell = Math.floor(car.progress)
      while (marks[i].length <= cell) marks[i].push(race.tick)
      if (cell >= 10 && race.tick - marks[i][cell - 10] > 6 * HZ) note(car, 'slow')
      const old = still[i]
      if (!old || Math.hypot(car.x - old.x, car.z - old.z) > 0.4)
        still[i] = { x: car.x, z: car.z, tick: race.tick }
      else if (race.tick - old.tick > 3 * HZ) note(car, 'stands')
    }
  }
  for (const c of race.cars)
    if (!c.finished) bad.set(`never came, last seen at ${c.s.toFixed()}`, 1)
  return { bad: [...bad.keys()], holes }
}
