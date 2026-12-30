// Everybody gets round: a driver who only follows the middle of the road, six bots, and one
// rover alone. LONG=1 drives every speed and every seed, without it a part of them.
import assert from 'node:assert/strict'
import test from 'node:test'
import { loadout, trial } from '../web/rover-pack/arena.mjs'
import { circuit } from '../web/rover-pack/course/index.mjs'
import { pilots } from '../web/rover-pack/course/pilot.mjs'
import { game } from './rover-online-kit.mjs'
import { jams, plain } from './rover-tracks-kit.mjs'

// PART=0, 1 or 2 takes every third circuit.
const PART = process.env.PART
const ALL = Array.from({ length: 50 }, (_, id) => id).filter(id => !PART || id % 3 === +PART)
const LONG = !!process.env.LONG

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

test('bots plan with the tires and parts they have, in every weather', () => {
  const pages = [
    [34, 'studs', 'clear'],
    [31, 'studs', 'clear'],
    [12, 'mud', 'clear'],
    [45, 'road', 'rain'],
  ]
  for (const [id, tire, sky] of pages) {
    const track = game.track({ track: id })
    const wear = tire => loadout({ build: { tire, turbine: 2, wing: 1 } })
    const start = tire => {
      const parts = wear(tire)
      const desc = trial({ track: id, laps: 1, loadout: parts, sky })
      return game.race({ ...desc, mode: 'race', players: [parts, parts, parts] })
    }
    const race = start(tire)
    const none = [null, null, null]
    const same = () => {
      const again = pilots(track, race, { skill: 2, seed: 7 })
      for (const i of [0, 1, 2]) assert.deepEqual(race.base.plan(i), again.plan(i), `${id} ${tire}`)
    }
    race.step(none)
    same()
    // The tires count: others on the same circuit ask for other speeds.
    const other = start(tire === 'road' ? 'studs' : 'road')
    other.step(none)
    assert.notDeepEqual(race.base.plan(0), other.base.plan(0))
    // Weather changes the grip as they drive, and the plan goes with it.
    while (race.tick < 1200) race.step(none)
    same()
  }
})

test('a race that was saved and loaded goes on in the same way', () => {
  const parts = loadout({ build: { tire: 'road', turbine: 2 } })
  const desc = trial({ track: 45, laps: 1, loadout: parts, sky: 'rain' })
  const start = () => game.race({ ...desc, mode: 'race', players: [parts, parts, parts, parts] })
  const none = [null, null, null, null]
  const first = start()
  while (first.tick < 900) first.step(none)
  const bytes = first.save()
  const second = start()
  second.load(bytes)
  for (let k = 0; k < 900; k++) {
    first.step(none)
    second.step(none)
  }
  assert.deepEqual(second.save(), first.save())
})
