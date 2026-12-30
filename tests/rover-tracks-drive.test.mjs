// Everybody gets round: a driver who only follows the middle of the road, six bots, and one
// rover alone. LONG=1 drives every speed and every seed, without it a part of them.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { trial, loadout as tidy } from '../web/rover-pack/arena.mjs'
import { circuit } from '../web/rover-pack/course/index.mjs'
import { live } from '../web/rover-pack/course/live.mjs'
import { around } from '../web/rover-pack/course/math.mjs'
import { rover } from '../web/rover-pack/sim/rover.mjs'
import { pack, unpack } from '../web/rover-pack/wire.mjs'
import { follow, game } from './rover-online-kit.mjs'

// PART=0, 1 or 2 takes every third circuit.
const PART = process.env.PART
const ALL = Array.from({ length: 50 }, (_, id) => id).filter(id => !PART || id % 3 === +PART)
const LONG = !!process.env.LONG
const HZ = 120

/** One lap in the middle of the road, never on the brake, not faster than `top`. */
function plain(id, top) {
  const race = game.race(trial({ track: id, laps: 1, loadout: tidy({}) }))
  const road = game.track({ track: id })
  const [car] = race.cars
  let [presses, falls, held, best, since] = [0, 0, false, 0, 0]
  while (!car.finished && race.tick < 170 * HZ && race.tick - since < 25 * HZ) {
    const input = follow(car, road)
    if (car.speed > top) input.throttle = 0
    if (input.recover && !held) presses++
    held = input.recover
    const { x, z } = car
    race.step([unpack(pack(input))])
    if (race.tick > 2 && !held && Math.hypot(car.x - x, car.z - z) > 1.2) falls++
    if (car.progress < best + 0.5) continue
    best = car.progress
    since = race.tick
  }
  return { done: !!car.finished, at: best, presses, falls }
}

test('who keeps to the middle of the road and never brakes gets round every circuit', () => {
  const bad = []
  for (const id of ALL)
    for (const [k, top] of [99, 6.3, 4.2].entries()) {
      if (!LONG && k === 1 && id % 3) continue
      const run = plain(id, top)
      if (run.done && run.presses <= 2 && run.falls <= 2) continue
      const { name } = circuit(id)
      bad.push(
        `${name} at ${top} m/s: ${run.done ? 'round' : `stuck at ${run.at.toFixed(0)} m`}, ` +
          `${run.presses} times Recover, ${run.falls} falls`,
      )
    }
  assert.deepEqual(bad, [])
})

const binary = new WebAssembly.Module(
  readFileSync(new URL('../web/rover-pack/files/rover.wasm', import.meta.url)),
)
/** A race of bots: where one needs more than 6 s for 10 m or stands for more than 3 s. */
function jams(track, { n, skill, seed }) {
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
  while (race.cars.some(c => !c.finished) && race.tick < 130 * HZ) {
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

test('nobody jams the road, and at least half of the bots take every jump: six bots', () => {
  const bad = []
  for (const id of ALL) {
    const track = circuit(id)
    const over = []
    let races = 0
    for (const [k, seed] of [7, 3, 5].entries()) {
      if (!LONG && k !== id % 3 && !track.shapes.some(l => l.air)) continue
      const run = jams(track, { n: 6, skill: 1, seed })
      if (run.bad.length) bad.push(`${id} ${track.name}, seed ${seed}: ${run.bad.join(', ')}`)
      for (const [h, { took }] of run.holes.entries())
        over[h] = (over[h] ?? 0) + took.filter(a => a === 'over').length
      races++
    }
    for (const [h, count] of over.entries())
      if (count < 3 * races)
        bad.push(`${id} ${track.name}: ${count} of ${6 * races} take jump ${h + 1}`)
  }
  assert.deepEqual(bad, [])
})

test('nobody jams the road: one rover alone', () => {
  const bad = []
  for (const id of ALL) {
    const track = circuit(id)
    const { bad: list } = jams(track, { n: 1, skill: 2, seed: 7 })
    if (list.length) bad.push(`${id} ${track.name}: ${list.join(', ')}`)
  }
  assert.deepEqual(bad, [])
})
