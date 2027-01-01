import assert from 'node:assert/strict'
import test from 'node:test'
import { contactLog, contactTrace, CONTACT_STEP } from '../web/rover-pack/replay/contact.mjs'
import { coat, roadHistory } from '../web/rover-pack/replay/road.mjs'
import { HZ, LIMIT, putDrive } from '../web/rover-pack/wire.mjs'
import { evening, game, lap } from './rover-online-kit.mjs'
import { loadout } from '../web/rover-pack/arena.mjs'
import { dig, mix } from '../web/rover-pack/spray.mjs'
import { treadLog, nearMap, farMap } from '../web/rover-pack/treads.mjs'
const visual = bytes => Buffer.from(bytes).toString('base64url')
const car = (surface = 0) => ({
  x: 0,
  y: 0,
  z: 0,
  s: 0,
  d: 0,
  speed: 7,
  vx: 0,
  vz: -7,
  yaw: 0,
  wheels: Array.from({ length: 6 }, (_, k) => ({
    load: 1,
    omega: 70,
    radius: 0.1,
    turn: 0,
    surface,
    hub: [k % 2 ? 0.23 : -0.23, 0],
  })),
})
test('public wheel contact carries actual ground, pressure mask and separate side wear, never private inputs', () => {
  const log = contactLog()
  const original = car(5)
  for (const [i, w] of original.wheels.entries())
    Object.assign(w, { load: i === 2 ? 0 : 1, mud: i % 2 ? 0.6 : 0, archSnow: i % 2 ? 0 : 1 })
  for (let tick = 0; tick <= LIMIT; tick++) log.sample(original, tick)
  const view = car()
  const raw = log.trace()
  assert.ok(raw.length < 180)
  const rebuild = contactTrace(visual(raw), LIMIT / HZ)
  rebuild(view, 312, 7)
  assert.equal(view.wheels[2].load, 0)
  assert.equal(view.wheels[1].mud, 0.6)
  assert.equal(view.wheels[0].mud, 0)
  assert.equal(view.wheels[0].archSnow, 1)
  assert.equal(view.wheels[3].surface, 5)
  assert.equal(view.wheels[4].omega, 70)
  for (const text of [
    null,
    '!',
    'A'.repeat(50000),
    visual(raw.subarray(1)),
    visual(raw.subarray(9)),
    visual([0, 0, 5, 0, 0, 0, 0, 0, 0]),
  ])
    assert.equal(contactTrace(text, LIMIT / HZ), null)
  assert.equal(contactTrace(visual(raw), 1), null)
})
test('a real verified wet record reproduces server contact with a finite video-only payload', async t => {
  const e = evening()
  t.after(() => e.records.close())
  const reader = e.person()
  await e.run(1)
  const driver = e.records.create(Buffer.alloc(32, 85), 'Driver', 2)
  const run = lap({ track: 20, loadout: loadout({}) })
  const id = e.records.record({
    ...run,
    player: driver.id,
    kind: 'lap',
    inputs: putDrive(run.inputs),
  }).run
  const packet = await reader.wait(reader.net.ghost(id))
  const expected = game.drive({ ...run, contact: true }, { path: true })
  assert.equal(packet.view.contact, visual(expected.contact))
  assert.equal(game.drive(run, { path: true }).contact, undefined)
  assert.equal(game.drive({ ...run, contact: true }).contact, undefined)
  assert.ok(packet.view.contact.length <= 43212)
  assert.equal('inputs' in packet, false)
  assert.equal('inputs' in packet.view, false)
  assert.equal('damage' in packet.view, false)
  const apply = contactTrace(packet.view.contact, run.time)
  let wet = 0
  const pose = car()
  for (let tick = 0; tick < expected.ticks; tick += CONTACT_STEP) {
    apply(pose, tick, 7)
    for (const w of pose.wheels) wet = Math.max(wet, w.wet)
  }
  assert.ok(wet > 0.1)
  assert.deepEqual(e.failures, [])
})
test('a slow pan, a cut, a rewind and export use the same contacts from a 201-rover seek cursor', () => {
  const cars = Array.from({ length: 201 }, () => car(3))
  let seeks = 0
  const fake = {
    players: cars,
    replay: {
      seek(t) {
        seeks++
        for (let i = 0; i < cars.length; i++) {
          cars[i].s = t / 10
          cars[i].d = i * 0.001
          cars[i].wheels[0].mud = t / 1000
        }
        return { cars }
      },
    },
  }
  const state = { last: null, clock: { target: (_, manual) => manual } }
  const review = roadHistory(fake)
  const settings = { mode: 'manual', manual: 200 }
  let q = review(state, settings, 0, 261, true)
  assert.equal(q.focus, 200)
  assert.ok(q.samples.length > 5 && q.samples.length <= 12)
  assert.ok(
    q.samples.every(
      a => a.at < 261 && a.cars[0].s === a.at / 10 && a.cars[0].wheels[0].mud === a.at / 1000,
    ),
  )
  assert.equal(q.cars[0].s, 26.1)
  assert.ok(seeks <= 13)
  state.last = { ...q, angle: 0 }
  seeks = 0
  q = review(state, settings, 0, 262.5, false)
  assert.equal(q.step, 1.5 / HZ)
  assert.equal(q.samples, null)
  assert.equal(seeks, 1)
  state.last = { ...q, angle: 0 }
  q = review(state, { mode: 'manual', manual: 21 }, 0, 260, false)
  assert.equal(q.focus, 21)
  assert.ok(q.samples.every(s => s.cars[0].d === 0.021))
  assert.equal(q.cars[0].s, 26)
  const zero = review(state, settings, 0, 0, true)
  assert.equal(zero.samples.length, 0)
  assert.equal(zero.step, 0)
})
test('dry asphalt produces no dust, a weather patch changes only exposed pavement', () => {
  const d = dig(8, 8, 0, 1)
  assert.equal(mix(0, d, 0, 0, 0, 0, 0, 0), 0)
  for (const m of [3, 4, 5, 7]) assert.ok(mix(m, d, 0, 0, 0, 0, 0.05, 0) > 0)
  const r = car(0)
  r.wheels[0].surface = 4
  const sky = {
    road(s, d, t, out) {
      Object.assign(out, { snow: t === 1 ? 0.7 : 0, sand: 0, wet: t === 2 ? 0.8 : 0 })
    },
  }
  coat(r, 0, sky, {})
  assert.equal(r.wheels[2].surface, 0)
  coat(r, 2, sky, {})
  assert.equal(r.wheels[2].surface, 7)
  assert.equal(r.wheels[0].surface, 4)
})
test('changing the tread book actually clears both texture caches without deleting the live history', () => {
  const road = game.track({ track: 11 })
  const a = treadLog(road),
    b = treadLog(road)
  const source = car(3)
  for (let k = 0; k < 40; k++) {
    source.s = 5 + k / 8
    a.sample([source], k * 2)
  }
  const prior = a.count
  assert.ok(prior > 0)
  const near = nearMap(a, { cols: 512, rows: 384, cell: 0.025 })
  const far = farMap(a, { cols: 42, density: 3 })
  near.show(4, 84)
  far.show(84)
  assert.ok(near.data.some((x, i) => i % 4 === 0 && x !== 128))
  near.source(b)
  far.source(b)
  near.show(4, 84)
  far.show(84)
  assert.ok(!near.data.some((x, i) => i % 4 === 0 && x !== 128))
  assert.ok(!far.data.some(x => x > 0))
  assert.equal(a.count, prior)
})
