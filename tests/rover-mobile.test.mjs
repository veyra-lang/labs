import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { thumbs } from '../web/rover-pack/thumbs.mjs'
import { words } from '../web/rover-pack/teach.mjs'
import { botName, MOST } from '../web/rover-pack/arena.mjs'
import { CLOSING } from '../web/rover-pack/calendar.mjs'
import { blank, coinPay, LEVEL_PAY, placePay, revive, settle } from '../web/rover-pack/driver.mjs'
import { lightSlots } from '../web/rover-pack/light/stand.mjs'
import { statusLine } from '../web/rover-pack/match.mjs'
import { releasePath, VERSION } from '../web/rover-pack/version.mjs'
import { soloOptions, soloPlan } from '../web/rover-pack/solo.mjs'
import { tuned } from '../web/rover-pack/race.mjs'
import { MAX_ROVERS, rover } from '../web/rover-pack/sim/rover.mjs'
import { world } from '../web/rover-server/racer.mjs'
import { REST, unpack, pack, coarse } from '../web/rover-pack/wire.mjs'

const game = world()
const bin = new WebAssembly.Module(
  readFileSync(new URL('../web/rover-pack/files/rover.wasm', import.meta.url)),
)
const tick = pad => pad.read(unpack(REST), 0.1)
const box = { travel: 50, stroke: 40, turbo: true }

test('one thumb has a quiet centre and can change direction under power, coast, drift and reverse', () => {
  const pad = thumbs({ stick: true, latch: true, buttons: true })
  assert.ok(pad.down(1, 'stick', box, 140, 120))
  assert.equal(pad.down(2, 'stick', box, 80, 40), false)
  pad.move(1, 146, 126)
  assert.deepEqual(tick(pad), { ...unpack(REST), throttle: 1 })
  pad.move(1, 101, 108)
  const a = tick(pad)
  assert.ok(a.steer < -0.55 && a.steer > -1)
  assert.equal(a.throttle, 1)
  pad.move(1, 190, 84)
  tick(pad)
  const boost = tick(pad)
  assert.deepEqual(unpack(coarse(pack(boost))), {
    ...unpack(REST),
    steer: 1,
    throttle: 1,
    turbo: true,
  })
  pad.move(1, 190, 94)
  assert.equal(tick(pad).turbo, true)
  pad.move(1, 190, 142)
  assert.deepEqual(tick(pad), { ...unpack(REST), steer: 1 })
  pad.move(1, 190, 157)
  pad.move(1, 190, 120)
  assert.equal(tick(pad).brake, 1, 'a flick between frames still starts a slide')
  assert.equal(tick(pad).throttle, 1)
  pad.move(1, 190, 180)
  for (let i = 0; i < 5; i++) assert.equal(tick(pad).brake, 1)
  pad.up(1, true)
  assert.deepEqual(tick(pad), unpack(REST))
  assert.equal(pad.move(2, 180, 120), false)
  assert.equal(pad.state.locked, false)
  assert.match(words('stick', -1), /←/)
  pad.down(4, 'stick', { ...box, turbo: false }, 60, 90)
  pad.move(4, 60, 10)
  assert.equal(tick(pad).turbo, false)
  pad.clear()
  assert.deepEqual(tick(pad), unpack(REST))
})

test('the first tap is a local race, old profiles keep pedals, and only valid preferences are restored', () => {
  const base = blank().solo
  assert.deepEqual(soloOptions(revive('{}').solo, game.list), base)
  assert.equal(revive('{}').touch.stick, false)
  assert.deepEqual(
    soloOptions({ track: -9, count: 202, skill: NaN, laps: 1.2, rule: 'ghost' }, game.list),
    base,
  )
  const plan = soloPlan(base, game.list[0], 0.73)
  assert.deepEqual(
    [plan.track, plan.skill, plan.count, plan.rule, plan.mode],
    [0, 1, 21, null, 'bots'],
  )
  const large = { ...base, count: 30, laps: 1, skill: 2 }
  const saved = revive(JSON.stringify({ solo: large, touch: { stick: true } }))
  assert.equal(saved.touch.stick, true)
  assert.deepEqual(saved.solo, large)
  assert.equal(soloPlan(large, game.list[1], 0).count, MOST)
  const track = game.list[+Object.keys(CLOSING)[0]]
  const survival = soloPlan({ ...large, rule: 'survival' }, track, 1)
  assert.equal(survival.count, 6)
  assert.equal(survival.laps, CLOSING[track.id])
  assert.equal(new Set(Array.from({ length: 200 }, (_, i) => botName(142, i))).size, 200)
  assert.equal(revive('{"solo":{"count":31}}').solo.count, 21)
  assert.equal(revive('{"seen":{"botCount":true},"solo":{"count":31}}').solo.count, 31)
  assert.equal(soloOptions({ ...base, count: 201 }, game.list).count, 201)
})

test('solo rewards show only what is credited, with level gains and each coin paid at face value', () => {
  assert.equal(placePay(1), 60)
  assert.equal(placePay(6), 21)
  assert.equal(placePay(30), 15)
  assert.equal(coinPay(5), 5)
  assert.equal(coinPay(23), 23)
  assert.equal(coinPay(411), 411)
  const p = blank()
  p.xp = 480
  const result = settle(
    p,
    {
      mode: 'bots',
      track: 0,
      field: 30,
      place: 3,
      laps: 1,
      finished: 24,
      metres: 180,
      count: {},
      nuts: [],
    },
    { circuits: 51, region: () => 0, kinds: 10, full: () => false },
  )
  assert.equal(result.credits, (result.after.level - result.before.level) * LEVEL_PAY)
  assert.equal(
    result.payout.reduce((s, line) => s + line.credits, 0),
    result.credits,
  )
  assert.ok(result.credits > 0)
  assert.equal(statusLine('off', 4, { looking: 3 }), 'No connection')
  assert.equal(statusLine('on', 2, { looking: 1 }), '1 searching')
})

test('all 31 pickup bits survive a snapshot, including the first car when car 31 picks up the same coin', () => {
  const track = game.track({ track: 0 })
  const base = rover(bin, track, { players: Array(31).fill({}) })
  const race = tuned(base, track, {
    items: [{ kind: 'cell', s: 12, d: 0, up: 0, row: 0, step: 0, size: 6 }],
  })
  for (let k = 0; k < 31; k++) base.place(k, 12)
  race.step(Array(31).fill({}))
  assert.equal(race.takers(0), 2 ** 31 - 1)
  const save = race.save()
  base.place(30, 70)
  race.step([])
  assert.equal(race.takers(0), 2 ** 30 - 1)
  base.place(30, 12)
  race.step([])
  assert.equal(race.creditsOf(30), 1)
  base.place(30, 70)
  base.data.body.lap[30] = 1
  race.step([])
  base.place(30, 12)
  race.step([])
  assert.equal(race.creditsOf(30), 2)
  assert.equal(race.creditsOf(0), 1)
  race.load(save)
  assert.equal(race.creditsOf(30), 1)
  assert.equal(race.takers(0), 2 ** 31 - 1)
  assert.equal(race.ready(0), false)
  assert.throws(() => rover(bin, track, { players: Array(MAX_ROVERS + 1).fill({}) }), RangeError)
})

test('the fast frame reader matches every pose field. A small grid has a proportionally smaller replay.', () => {
  const track = game.track({ track: 0 })
  const race = rover(bin, track, { players: Array(30).fill({}) })
  const small = rover(bin, track)
  const view = game.sim.ps(race)
  for (let tick = 0; tick < 150; tick++) race.step([])
  for (const [i, c] of race.cars.entries()) {
    if (i === 29) race.data.body.lid[i] = 2
    game.sim.Fs(view.cars[i], c)
  }
  assert.deepEqual(view.cars, game.sim.ps(race).cars)
  assert.ok(small.save().length * 25 < race.save().length)
  const slots = lightSlots(
    Array.from({ length: 30 }, (_, x) => ({ x, z: 0 })),
    29,
    { x: 1, z: 0 },
    [],
  )
  assert.equal(slots[0], 29)
  assert.deepEqual(new Set(slots), new Set([29, 0, 1, 2, 3, 4]))
})

test('new audio modules and replaced photographs use one release, without changing unrelated files', () => {
  for (const name of [
    'pack/motors.js',
    'pack/motors.wasm',
    'pack/things.js',
    'assets/scout/07.jpg',
    'assets/pit/24-bay.jpg',
    'assets/pit/27-mobile-bay.jpg',
    'assets/pit/bay-body-tall.jpg',
    'pack/scout-50.jpg',
  ]) {
    assert.equal(releasePath(name), name + '?v=' + VERSION)
    assert.equal(releasePath(releasePath(name)), releasePath(name))
  }
  for (const name of ['rally.wasm', 'assets/road/matter.jpg', 'data:image/webp;base64,aQ=='])
    assert.equal(releasePath(name), name)
})
