// The survival rule gives everybody the same race: from the seed, from a
// snapshot, with fewer rovers, with one that never moves.
import assert from 'node:assert/strict'
import test from 'node:test'
import { CIRCUITS } from '../web/rover-pack/survival/list.mjs'
import { WARN } from '../web/rover-pack/survival/rule.mjs'
import { HZ, drive, ids, mark, road, start } from './rover-survival-kit.mjs'

test('the lamps blink for three seconds before anything moves', () => {
  const race = start(road(5))
  const { survival: rule } = race
  let was = null
  drive(
    race,
    () => {
      if (!rule.step) return
      const since = race.tick - rule.since
      if (since > WARN) return
      const now = [0, 40, 90, 130, 200].map(s => rule.open(s))
      if (was) assert.deepEqual(now, was)
      was = since === WARN ? null : now
    },
    100 * HZ,
  )
  assert.ok(rule.step > 0)
})

test('the same seed gives the same race, also from a snapshot', () => {
  const track = road(ids[1])
  const a = start(track, { seed: 9 })
  const b = start(track, { seed: 9 })
  const saves = []
  const marks = []
  drive(a, () => {
    if (a.tick % 1200 === 0) saves.push(a.save())
    if (a.tick % 1200 === 600) marks.push(mark(a))
  })
  let k = 0
  drive(b, () => {
    if (b.tick % 1200 === 600) assert.equal(mark(b), marks[k++], 'tick ' + b.tick)
  })
  assert.equal(b.tick, a.tick)
  // Jump about in the race, back and forth, as a replay and a correction do.
  for (const from of [saves.length - 2, 1, saves.length >> 1, 3]) {
    b.load(saves[from])
    while (b.tick % 1200 !== 600) b.step([])
    assert.equal(mark(b), marks[from + 1], 'from ' + from)
  }
  // The history of the whole race answers for every moment of it.
  const { survival: rule } = a
  for (let i = 1; i <= rule.step; i++) {
    assert.equal(rule.stepAt(rule.closedAt(i)), i)
    assert.equal(rule.stepAt(rule.closedAt(i) - 1), i - 1)
  }
})

test('two or three rovers have a shorter race', () => {
  for (const players of [2, 3]) {
    const race = drive(start(road(2), { players, laps: CIRCUITS[2] }))
    assert.ok(race.over)
    assert.ok(race.survival.laps < CIRCUITS[2])
    assert.ok(race.tick < 150 * HZ, `${race.tick / HZ} s`)
  }
})

test('a rover that stands still is out without holding up the others', () => {
  const track = road(ids[0])
  const race = start(track)
  const parked = [{ steer: 0, throttle: 0, brake: 1, recover: false }]
  while (!race.over && race.tick < 300 * HZ) race.step(parked)
  assert.ok(race.over)
  assert.equal(race.survival.placeOf(0), 6)
})
