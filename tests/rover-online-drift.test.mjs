// A steering correction on the descent of Blue Summit, lap two. The wire is
// ordered: when the uplink stalls, the release and the next turn arrive together.
import assert from 'node:assert/strict'
import test from 'node:test'
import { loadout, trial } from '../web/rover-pack/arena.mjs'
import { play } from '../web/rover-pack/play.mjs'
import {
  BOT,
  HZ,
  REST,
  pack,
  putSpan,
  reader,
  stream,
  takeSpan,
  unpack,
  writer,
} from '../web/rover-pack/wire.mjs'
import { world } from '../web/rover-server/racer.mjs'
import { QUIET, streams } from '../web/rover-server/races.mjs'
import { evening } from './rover-online-kit.mjs'

const game = world()
const desc = trial({ track: 39, laps: 2, mode: 'race', sky: 'fair', loadout: loadout({}) })
const road = game.track(desc)
const round = 5
const seats = [{ name: 'Racer' }]
const ms = tick => (1000 * tick) / HZ

// Glass Walk, the rain and the turn where the bot could choose turbo on the
// first tick after reconnecting. Put the rover one step before the snapshot.
function rain(tick, s = 71.47, d = 1.58) {
  const plan = trial({
    track: 2,
    laps: 2,
    seed: 17311232,
    skill: 1,
    mode: 'race',
    loadout: loadout({}),
  })
  const race = game.race(plan)
  const { body, wheel, hub } = race.data
  race.base.place(0, s, d)
  const yaw = game.track(plan).sample(s).yaw
  const speed = 5.78
  body.vx[0] = speed * Math.sin(yaw)
  body.vz[0] = -speed * Math.cos(yaw)
  body.speed[0] = speed
  for (let k = 0; k < race.cars[0].wheels.length; k++) wheel.omega[k] = speed / hub.radius[k]
  race.data.race.tick[0] = tick
  race.fill(0, 1)
  race.step([{ throttle: 0.4 }])
  return race
}

test('a bot keeps its turbo decision when a rainy race resumes on a wetter patch', () => {
  const server = rain(1543)
  const page = rain(1199, 52.88, 0.32)
  assert.ok(server.data.mood.grip[0] < page.data.mood.grip[0])
  page.load(server.save())
  server.step([null])
  page.step([null])
  assert.equal(server.burning(0), false)
  assert.equal(page.burning(0), server.burning(0))
  assert.deepEqual(page.save(), server.save())
})

test('rewinding a dry page to the last wet tick clears grip when the road dries', () => {
  const server = rain(6089)
  const page = rain(6092)
  assert.equal(page.data.mood.grip[0], 1)
  page.load(server.save())
  assert.ok(page.data.mood.grip[0] < 1)
  server.step([null])
  page.step([null])
  assert.equal(page.data.mood.grip[0], 1)
  assert.deepEqual(page.save(), server.save())
})

function summit() {
  const race = game.race(desc)
  const { body, wheel, hub } = race.data
  const s = 373.8
  const d = 2.38
  const speed = 6.88
  const slope = road.sample(s, d)
  const yaw = slope.yaw - 0.138
  race.base.place(0, s, d)
  body.lap[0] = 1
  body.progress[0] = road.length + s
  body.charge[0] = 0
  body.speed[0] = speed
  body.vx[0] = speed * Math.sin(yaw)
  body.vz[0] = -speed * Math.cos(yaw)
  body.vy[0] = speed * slope.grade
  body.steer[0] = -0.04
  body.wy[0] = 0.56
  body.yaw[0] = body.heading[0] = yaw
  body.qx[0] = body.qz[0] = 0
  body.qy[0] = -Math.sin(yaw / 2)
  body.qw[0] = Math.cos(yaw / 2)
  for (let k = 0; k < race.cars[0].wheels.length; k++) wheel.omega[k] = speed / hub.radius[k]
  return race
}

function send(server, line, from, to, now) {
  const packet = writer().byte(6).byte(round)
  putSpan(packet, line, from, to)
  assert.ok(server.take(0, packet.done(), now))
}

test('Blue Summit: a delayed steering release follows the same line as the local driver', () => {
  const sim = summit()
  const local = summit()
  const page = play({
    make: summit,
    copy: game.sim,
    length: road.length,
    count: 1,
    me: 0,
    timer: () => 0,
  })
  const down = []
  const turns = [
    [0, -1],
    [12, 1],
    [70, 0],
    [102, -1],
    [142, 1],
    [188, -1],
  ]
  let tick = 0
  let sent = 0
  const server = streams({
    sim,
    seats,
    round,
    send: packet => down.push({ at: tick + 36, bytes: packet.slice() }),
  })
  server.go(0)
  let error = 0
  let slide = 0
  let last = null
  for (; tick <= 288; tick += 2) {
    // At 60 fps, send every 50 ms except for a 1.25 s queue before the bend.
    if (tick > 0 && tick % 6 === 0 && (tick <= 54 || tick >= 210)) {
      send(server, page.mine, sent, page.ahead.tick, ms(tick))
      sent = page.ahead.tick
    }
    server.step(ms(tick))
    while (down.length && down[0].at <= tick) {
      const packet = reader(down.shift().bytes)
      assert.equal(packet.byte(), 7)
      assert.equal(packet.byte(), round)
      assert.ok(packet.byte() & 1)
      const s = page.known[0]
      page.learn(0, ...takeSpan(packet, s.end, s.last))
    }
    const [, steer] = turns.findLast(([at]) => tick >= at)
    const input = { throttle: 1, steer }
    const car = page.advance(tick, 1 / 60, pack(input)).cars[0]
    while (local.tick < tick) local.step([input])
    error = Math.max(error, Math.hypot(car.x - local.cars[0].x, car.z - local.cars[0].z))
    if (last) {
      const across = (car.x - last.x) * Math.cos(car.yaw) + (car.z - last.z) * Math.sin(car.yaw)
      slide = Math.max(slide, Math.abs(across) * 60)
    }
    last = { x: car.x, z: car.z }
  }
  assert.ok(error < 0.001, 'distance from the local line: ' + error + ' m')
  assert.ok(slide < 1, 'sideways speed: ' + slide + ' m/s')
  assert.ok(local.cars[0].s > 390 && local.cars[0].speed > 6, 'passed the narrowing at speed')
  send(server, page.mine, sent, page.ahead.tick, ms(tick))
  server.step(ms(tick))
  assert.equal(sim.tick, local.tick)
  assert.deepEqual(sim.save(), local.save())
})

test('a silent driver gives way to a bot without replaying a stuck steering input', () => {
  const server = streams({ sim: summit(), seats, round, send() {} })
  const line = stream(pack({ steer: 1, throttle: 1 }))
  server.go(0)
  send(server, line, 0, 12, 100)
  server.step(1000)
  server.step(100 + QUIET + 20)
  const accepted = server.lines[0].line
  assert.ok(accepted.end > 12)
  assert.equal(accepted.at(11), line.last)
  assert.equal(accepted.at(12), BOT)
  assert.ok(server.results()[0].helped)
})

test('a packet past the deadline cannot prolong a turn or rewrite confirmed ticks', () => {
  const server = streams({ sim: summit(), seats, round, send() {} })
  const line = stream(pack({ steer: -1, throttle: 1, turbo: true }))
  server.go(0)
  send(server, line, 0, 12, 100)
  server.step(1400)
  send(server, line, 12, 16, 1450)
  server.step(1900)
  const accepted = server.lines[0].line
  assert.equal(accepted.end, 48)
  assert.equal(accepted.at(16), REST)
  line.set(18, pack({ steer: 1, throttle: 1 }))
  send(server, line, 16, 30, 1920)
  send(server, line, 30, 228, 1940)
  assert.equal(accepted.at(47), REST)
  assert.equal(unpack(accepted.at(48)).steer, 1)
  assert.equal(unpack(accepted.at(48)).turbo, false)
})

test('six players: turns survive a reconnect, the other five keep driving through a longer break', async () => {
  const e = evening()
  const inputs = Array.from({ length: 6 }, () => ({ throttle: 1, steer: 0 }))
  const players = inputs.map((input, i) =>
    e.person({ name: 'Racer ' + i, drive: () => input, delay: i === 1 ? 1000 : 40 }),
  )
  const [driver, ...others] = players
  await e.run(0.5)
  await driver.wait(driver.net.host({ track: 39, laps: 2, seats: 6, fill: false }))
  for (const p of others) {
    await p.wait(p.net.join({ kind: 'code', code: driver.net.room.code }))
    p.room.ready(true)
  }
  await e.run(1)
  driver.room.start()
  await e.until(() => players.every(p => p.room.race?.tick > HZ), 20)
  const own = driver.room.play
  const seat = driver.log.starts[0].me
  const pages = others.map(p => p.room.play)
  async function agree() {
    const mark = (Math.floor(own.ahead.tick / 240) + 1) * 240
    await e.until(() => players.every(p => p.room.play.checks.has(mark)), 10)
    for (const p of pages) assert.deepEqual(p.checks.get(mark), own.checks.get(mark))
  }

  inputs[0].steer = 1
  await e.run(0.2)
  driver.plug(false)
  const queued = []
  for (const steer of [0, -1, 0]) {
    queued.push([own.ahead.tick, steer])
    inputs[0].steer = steer
    await e.run(0.1)
  }
  driver.plug(true)
  await e.until(() => pages.every(p => p.known[seat].end > queued.at(-1)[0]), 3)
  for (const p of pages) {
    for (const [tick, steer] of queued) assert.equal(unpack(p.known[seat].at(tick)).steer, steer)
  }
  await agree()

  inputs[0].steer = -1
  await e.run(0.2)
  driver.plug(false)
  const before = pages.map(p => p.known.map(s => s.end))
  await e.run(1.2)
  for (const [i, p] of pages.entries()) {
    for (const [j, s] of p.known.entries()) {
      if (j !== seat) assert.ok(s.end > before[i][j] + HZ)
    }
  }
  // 1.5 s to takeover plus a slow round trip. The far player is still
  // connected and must not freeze at the disconnected driver's limit.
  const far = pages[0]
  for (let k = 0; k < 12; k++) {
    const from = far.ahead.tick
    await e.run(0.1)
    assert.ok(far.ahead.tick >= from + 10)
  }
  assert.equal(own.ahead.tick - own.known[seat].end, 2 * HZ)
  for (const p of pages) assert.equal(p.known[seat].last, BOT)
  driver.plug(true)
  await e.until(() => driver.room.state.status === 'racing', 8)
  await e.run(0.9)
  for (const p of pages) assert.equal(unpack(p.known[seat].last).steer, -1)
  await agree()
  assert.deepEqual(e.failures, [])
  for (const p of players) assert.equal(p.room.metrics.corrections, 0)
})
