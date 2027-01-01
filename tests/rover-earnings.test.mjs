import test from 'node:test'
import assert from 'node:assert/strict'
import { raceQuote, communityQuote, effort } from '../web/rover-pack/earnings.mjs'
import { settle, earnings, blank, jobOf, levelOf, revive, work } from '../web/rover-pack/driver.mjs'
import { remember, withRoom } from '../web/rover-pack/pay-history.mjs'
import { receipt } from '../web/rover-pack/tally.mjs'
import { COURSE_COUNT } from '../web/rover-pack/course/catalog.mjs'

const world = { circuits: COURSE_COUNT, kinds: 9, region: () => 0, full: () => 0 }
const lap = {
  mode: 'bots',
  track: 0,
  finished: 72,
  metres: 558,
  field: 21,
  place: 10,
  players: 0,
  laps: 3,
  skill: 1,
  count: { cell: 4 },
}
const quote = extra => raceQuote({ ...lap, ...extra })
test('Every course has a benchmark. Waiting cannot increase the payout, even in extreme fields.', () => {
  assert.equal(effort.length, world.circuits)
  for (let track = 0; track < world.circuits; track++) {
    const first = quote({ track, place: 1 })
    assert.deepEqual(first, quote({ track, place: 1, finished: 359 }))
    assert.ok(first.credits > quote({ track, place: 21 }).credits)
    assert.ok(first.credits < quote({ track, place: 1, skill: 2 }).credits)
    assert.ok(first.credits > quote({ track, place: 1, skill: 0 }).credits)
    assert.ok(
      quote({ track, field: 201, place: 1 }).credits <
        1.28 * quote({ track, field: 2, place: 1 }).credits,
    )
  }
  const racing = quote({ mode: 'online', players: 1 })
  const ranked = quote({ mode: 'online', players: 1, ranked: true })
  assert.ok(ranked.credits > racing.credits && ranked.credits < 1.15 * racing.credits)
  assert.deepEqual(racing, quote({ mode: 'online', ranked: true, players: 0 }))
  assert.deepEqual(quote({ mode: 'online', skill: 0 }), quote({ mode: 'online', skill: 2 }))
})
test('First two short finishes reach level 2. Later progress and past receipts survive a reload.', () => {
  const p = blank()
  let balance = 60,
    last
  for (let i = 0; i < 20; i++) {
    const run = {
      ...lap,
      mode: 'trial',
      field: 1,
      place: 1,
      laps: 1,
      metres: 186,
      finished: 21,
      count: { cell: 0 },
    }
    const settled = settle(p, run, world, 20820)
    const payout = earnings(p, run, world, settled)
    balance += payout.reduce((s, x) => s + x.credits, 0)
    last = remember(p, run, payout, settled, balance)
    if (i === 1) assert.ok(levelOf(p.xp).level >= 2)
  }
  assert.deepEqual(revive(JSON.stringify(p)).history, p.history)
  assert.equal(p.history.length, 12)
  assert.match(receipt({ receipt: last }), /data-pay-bank/)
  assert.deepEqual(
    withRoom(
      [
        { name: 'a', credits: 3 },
        { name: 'b', credits: 6 },
      ],
      5,
    ),
    [
      { name: 'a', credits: 3 },
      { name: 'b', credits: 2 },
    ],
  )
})
test('Survival keeps the actual distance and gold once. No podium or reward on takeover or quit.', () => {
  const out = { ...lap, finished: 0, out: 1, place: 2, metres: 120 }
  const result = raceQuote(out)
  assert.ok(result.credits > 4 && result.credits < quote({}).credits)
  assert.ok(!result.lines.some(l => l.id === 'place'))
  assert.equal(result.lines.find(l => l.id === 'coins').credits, 4)
  for (const n of [
    { ...lap, helped: true },
    { ...out, out: 0 },
    { ...lap, mode: 'test' },
  ]) {
    assert.equal(raceQuote(n).credits, 0)
  }
  assert.equal(receipt({ notice: 'Finish' }), '')
  const p = blank()
  const before = structuredClone(p)
  assert.equal(settle(p, { ...lap, helped: true }, world, 20820).gained, 0)
  assert.deepEqual(p, before)
})
test('Two podiums can be replaced by a continuous distance goal, also after reload', () => {
  const p = blank()
  p.jobs = { first: true, index: 4, tracks: {}, count: 0, distance: 0 }
  const trial = { ...lap, mode: 'trial', field: 1, place: 1, metres: 901 }
  assert.equal(work(p, trial, world), null)
  const again = revive(JSON.stringify(p))
  assert.equal(jobOf(again).distance, 901)
  assert.ok(work(again, { ...trial, field: 2, mode: 'online' }, world)?.credits)
  assert.equal(jobOf(again).id, 'laps')
})
test('Repeated community improvements cannot mint more bonus than one clean jump', () => {
  const pay = (before, time) => communityQuote({ before, time, length: 850 })
  assert.equal(pay(95, 85).bonus + pay(85, 70).bonus, pay(95, 70).bonus)
  assert.equal(pay(null, 85).bonus, 0)
  assert.equal(pay(60, 97).bonus, 0)
  assert.equal(pay(null, 160).credits, pay(null, 330).credits)
})
