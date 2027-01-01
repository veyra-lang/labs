// Everybody gets round: a driver who only follows the middle of the road, six bots, and one
// rover alone. LONG=1 drives every speed and every seed, without it a part of them.
import assert from 'node:assert/strict'
import test from 'node:test'
import { loadout, trial } from '../web/rover-pack/arena.mjs'
import { COURSE_COUNT } from '../web/rover-pack/course/catalog.mjs'
import { circuit } from '../web/rover-pack/course/index.mjs'
import { pilots, prepare } from '../web/rover-pack/course/pilot.mjs'
import { game, lap } from './rover-online-kit.mjs'
import { jams, plain } from './rover-tracks-kit.mjs'

// PART=0, 1 or 2 takes every third circuit.
const PART = process.env.PART
const ALL = Array.from({ length: COURSE_COUNT }, (_, id) => id).filter(
  id => id !== 50 && (!PART || id % 3 === +PART),
)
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

test('a bot shares only identical lines and replans independently as the road dries', () => {
  const parts = loadout({ build: { tire: 'road', turbine: 2 } })
  for (const track of [0, 34, 53, 70]) {
    const race = game.race({ ...trial({ track, loadout: parts }), players: [parts, parts] })
    const { grip } = race.data.mood
    const initial = grip.slice(0, 9)
    const lines = race.base.plan(0)
    // Ice Channel has a choice between jumping and taking a lane to the side.
    assert.equal(lines[0] === lines[1], track !== 34, 'line choice on ' + track)
    const dry = lines.map(v => v.slice())
    const other = race.base.plan(1)
    assert.notEqual(lines[0], other[0])
    grip.fill(0.4, 0, 9)
    const wet = race.base.plan(0)
    for (const i of [0, 1]) assert.notDeepEqual(wet[i], dry[i])
    assert.deepEqual(other, dry)
    grip.set(initial)
    assert.deepEqual(race.base.plan(0), dry)
  }
})

test('skipping clear stretches gives the same steering as checking every wall', () => {
  const road = circuit(1)
  const [line, bold] = prepare(road)
  assert.equal(line, bold)
  assert.ok(line.barriers.includes(0) && line.barriers.includes(1))
  const all = { ...line, barriers: new Uint8Array(line.count).fill(1) }
  const race = game.race(trial({ track: 1, loadout: loadout({}) }))
  const drive = pilots(road, race)
  const always = pilots({ ...road, ways: [all, all] }, race)
  const { body } = race.data
  for (const row of line.rows)
    for (const speed of [1.5, 8]) {
      const d = speed > 3 ? 1.5 : -1.5
      const p = road.sample(row.s + line.step * 0.99, d)
      body.d[0] = d
      body.speed[0] = speed
      for (const k of ['s', 'x', 'z', 'yaw']) body[k][0] = p[k]
      assert.deepEqual(drive(0), always(0), 'at ' + p.s)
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

test('the event clock and inputs survive a replay, including the storm and the moving water', () => {
  const ids = LONG ? ALL.filter(id => id > 50) : [54, 70]
  for (const track of ids) {
    const road = circuit(track)
    const run = lap({ track, mode: 'daily', seconds: 360 })
    const checked = game.drive({ ...run, mode: 'daily', loadout: loadout(run.loadout) })
    assert.equal(checked?.time, run.time, road.name)
    assert.equal(checked.bestLap, run.bestLap, road.name)
    // Dropping a stretch of the race cannot still claim this finish.
    assert.equal(
      game.drive({
        ...run,
        mode: 'daily',
        loadout: loadout(run.loadout),
        inputs: run.inputs.slice(0, -180),
      }),
      null,
    )
  }
})

test('the complete solo grid finishes the new roads and restores an in-progress race', () => {
  const own = loadout({})
  for (const track of LONG ? ALL.filter(id => id > 50) : [55]) {
    const desc = trial({ track, mode: 'race', loadout: own, seed: track * 33 + 1, skill: 1 })
    desc.players = game.grid({ own, track, count: 31, seed: desc.seed, skill: desc.skill })
    const race = game.race(desc)
    while (race.tick < 480) race.step([])
    const replay = game.race(desc)
    replay.load(race.save())
    for (let k = 0; k < 120; k++) {
      race.step([])
      replay.step([])
    }
    assert.deepEqual(race.save(), replay.save())
    while (race.tick < 360 * 120 && race.cars.some(c => !c.finished)) race.step([])
    assert.equal(race.cars.filter(c => c.finished > 0).length, 31, circuit(track).name)
    assert.equal(new Set(race.cars.map(c => c.place)).size, 31)
  }
})
