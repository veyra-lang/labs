import test from 'node:test'
import assert from 'node:assert/strict'
import { HZ, LIMIT, pack, unpack, putDrive } from '../web/rover-pack/wire.mjs'
import { loadout, trial } from '../web/rover-pack/arena.mjs'
import { pilots } from '../web/rover-pack/course/pilot.mjs'
import { evening, game } from './rover-online-kit.mjs'
import { nitroLog, nitroTrace } from '../web/rover-pack/replay/nitro-log.mjs'

test('a real burn is distinct from launch, pads, a depleted tank or a fast driver', () => {
  const active = (driver, tick) =>
    driver === 200
      ? tick > 7 && tick <= 16
      : driver === 0 && [1, 2, 31, 32, 33, 120, LIMIT].includes(tick)
  const sim = {
    tick: 0,
    cars: Array.from({ length: 201 }, () => ({ speed: 15, boost: 1.22 })),
    burning: i => active(i, sim.tick),
  }
  const log = nitroLog(201)
  for (; sim.tick <= 130; sim.tick++) log.sample(sim)
  for (const tick of [130, 0, 1, 1.9, 2, 3, 31, 32, 33, 34.8, 10, 16, 17, 120, 121]) {
    for (const i of [0, 1, 31, 32, 199, 200])
      assert.equal(log.active(i, tick), active(i, Math.floor(tick)))
  }
  assert.equal(log.active(0, 131), null)
  sim.tick = LIMIT
  log.sample(sim)
  assert.equal(log.active(0, LIMIT), true)
  const bytes = log.trace()
  assert.equal(bytes.length, Math.ceil(LIMIT / 8))
  const text = Buffer.from(bytes).toString('base64url')
  const view = nitroTrace(text, LIMIT / HZ)
  for (const t of [0, 1, 2, 2.2, 3.9, 31, 32.25, 33, 34, 99, 120, LIMIT])
    assert.equal(view(0, t), active(0, Math.floor(t)))
  assert.equal(view(1, 2), null)
  for (const invalid of [undefined, null, '', '@@', 'QQ', 'A'.repeat(7201)])
    assert.equal(nitroTrace(invalid, LIMIT / HZ), null)
  const unknown = nitroLog(1)
  unknown.sample({ tick: 0, cars: [{ speed: 21, boost: 1 }] })
  assert.equal(unknown.active(0, 0), null)
  assert.equal(unknown.trace(), undefined)
})

import { daily, DAY } from '../web/rover-pack/calendar.mjs'
import { timingFor, timeline } from '../web/rover-pack/replay/timing.mjs'
import { follow } from './rover-online-kit.mjs'

const kit = loadout({ kind: 'courier', skin: 2, build: { turbine: 3, tank: 2 } })
const oldDay = daily(20819, game.list.length)
function simulate(run) {
  const desc = trial(run)
  const sim = game.race(desc),
    first = sim.cars[0]
  const log = timingFor(sim, game.track(desc), desc.laps)
  const controls = pilots(game.track(desc), sim, { skill: 2 })
  const active = [false],
    words = []
  while (!first.finished && sim.tick < 180 * HZ) {
    const tick = sim.tick
    const intent = controls(0)
    intent.turbo = !tick || (tick >= 170 && tick < 239) || (tick >= 710 && tick <= 980)
    const word = pack(intent)
    words.push(word)
    sim.step([unpack(word)])
    active.push(sim.burning(0))
    assert.equal(log.nitro(0, sim.tick), sim.burning(0))
    if (sim.tick === 1) {
      assert.ok(first.boost > 0)
      assert.equal(log.nitro(0, 1), false)
    }
    if (sim.tick === 240) {
      assert.ok(first.boost > 0, 'boost timer naturally outlasts a burn')
      assert.equal(log.nitro(0, 240), false)
    }
  }
  assert.ok(first.finished > 0)
  assert.equal(active[170], false)
  assert.equal(active[171], true)
  assert.equal(active[239], true)
  assert.equal(active[240], false)
  for (const tick of [238.999, 240.5, 171, 170.5, 2.1])
    assert.equal(log.nitro(0, tick), active[Math.floor(tick)])
  const inputs = Uint32Array.from(words)
  const trace = game.drive({ ...run, inputs, nitro: true }, { path: true })
  assert.equal(trace.time, first.finished)
  assert.ok(trace.nitro instanceof Uint8Array)
  assert.equal(game.drive({ ...run, inputs, nitro: true }).nitro, undefined)
  return { active, time: first.finished, inputs }
}
test('only a public replay exposes bounded, verified burn flags on ordinary and archive roads', async t => {
  const e = evening({ from: 20819 * DAY + 100000 })
  t.after(() => e.records.close())
  const reader = e.person({ name: 'Kai' })
  await e.run(1)
  const driver = e.records.create(Buffer.alloc(32, 81), 'Wave', 2)
  for (const historic of [false, true]) {
    const run = historic
      ? { ...oldDay, mode: 'daily', loadout: kit }
      : { track: 0, laps: 1, loadout: kit }
    const { inputs, active, time } = simulate(run)
    const id = e.records.record({
      ...run,
      player: driver.id,
      kind: historic ? 'daily' : 'lap',
      track: historic ? oldDay.day : 0,
      real: run.track,
      inputs: putDrive(inputs),
      time,
    }).run
    if (historic)
      e.records.db.prepare('UPDATE runs SET print=? WHERE id=?').run('6352b3c7586aa724', id)
    const raw = e.records.ghost(id)
    const ghost = await reader.wait(reader.net.ghost(id))
    assert.ok(ghost.view.nitro.length <= 7200)
    assert.equal(!!ghost.view.legacyMelt, historic)
    const burn = nitroTrace(ghost.view.nitro, time)
    for (let i = 0; i < active.length; i++) assert.equal(burn(0, i), active[i], String(i))
    for (const key of ['inputs', 'kit', 'damage', 'loadout', 'driver', 'key', 'secret', 'how']) {
      assert.equal(key in ghost, false)
      assert.equal(key in ghost.view, false)
    }
    assert.deepEqual(e.records.ghost(id), raw)
  }
  assert.deepEqual(e.failures, [])
})
test('online fractional seeks select the confirmed whole tick for each driver before indexing', async t => {
  const e = evening({ seed: 17 })
  t.after(() => e.records.close())
  const person = (name, start) =>
    e.person({
      name,
      loadout: kit,
      drive: (car, track, tick) => ({
        ...follow(car, track),
        turbo: tick >= start && tick < start + 65,
      }),
    })
  const a = person('Hot', 170),
    b = person('Cool', 500)
  await e.run(1)
  const room = await a.wait(a.net.host({ track: 0, laps: 1, fill: false }))
  await b.wait(b.net.join({ kind: 'code', code: room.code }))
  b.room.ready(true)
  await e.run(0.3)
  a.room.start()
  await e.until(() => a.log.ends.length && b.log.ends.length, 200)
  const devices = []
  for (const peer of [a, b]) {
    const { replay } = peer.log.ends[0]
    assert.ok(replay.nitro)
    const times = [
      0, 157, 174.01, 174.9, 174, 176, 245, 245.1, 512.1, 512, 590, 410.2, 180.3, 181.8,
    ]
    const seen = times.map(time => {
      replay.seek(time)
      return [0, 1].map(i => replay.nitro(i))
    })
    const log = timeline(peer.log.starts[0].track, 1, 2)
    const it = replay.observe(log.sample)
    while (!it.next().done) {}
    for (const [k, time] of times.entries())
      for (const i of [0, 1]) assert.equal(seen[k][i], log.nitro(i, time), i + ' at ' + time)
    assert.ok(seen.some(([x, y]) => x && !y))
    assert.ok(seen.some(([x, y]) => y && !x))
    devices.push(seen)
  }
  assert.deepEqual(devices[0], devices[1])
  assert.deepEqual(e.failures, [])
})
