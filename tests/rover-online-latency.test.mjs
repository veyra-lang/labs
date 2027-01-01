// Real protocol 2, virtual time. The uplink and downlink are ordered like
// WebSockets, including the packet burst that follows a lost segment.
import assert from 'node:assert/strict'
import test from 'node:test'
import { loadout, trial } from '../web/rover-pack/arena.mjs'
import { link, replay } from '../web/rover-pack/link.mjs'
import { motionSync } from '../web/rover-pack/motion-sync.mjs'
import { full } from '../web/rover-pack/upgrades.mjs'
import { BOT, HZ, pack, coarse, stream, putSpan, unpack, writer } from '../web/rover-pack/wire.mjs'
import { world } from '../web/rover-server/racer.mjs'
import { streams } from '../web/rover-server/races.mjs'

const game = world()
const throttle = { throttle: 1 }
const round = 4

function makeField(count, flip) {
  const kit = loadout({ kind: 'courier', build: full('road', 'v8') })
  const desc = trial({
    mode: 'race',
    track: 60,
    laps: 2,
    seed: 124,
    skill: 1,
    sky: 'fair',
    loadout: kit,
  })
  desc.players = Array(count).fill(kit)
  const track = game.track(desc)
  const players = desc.players.map((loadout, i) => ({ name: 'Driver ' + i, loadout, bot: i > 1 }))
  function make() {
    const race = game.race(desc)
    const { body, wheel, hub } = race.data
    for (let i = 0; i < 2; i++) {
      const s = i === 0 ? 12 : flip ? 45 : 14.15
      const speed = i === 0 ? 9.4 : 9.1
      const yaw = track.sample(s, 0.12).yaw
      race.base.place(i, s, 0.12)
      body.vx[i] = speed * Math.sin(yaw)
      body.vz[i] = -speed * Math.cos(yaw)
      body.speed[i] = speed
      for (let w = 0; w < race.cars[i].wheels.length; w++)
        wheel.omega[8 * i + w] = speed / hub.radius[8 * i + w]
    }
    if (flip) {
      body.qx[0] = body.qy[0] = 0
      body.qz[0] = body.qw[0] = Math.SQRT1_2
      body.down[0] = 0.45
      body.tipped[0] = 1
      body.ghost[0] = 0
      body.vx[0] = body.vy[0] = body.vz[0] = body.speed[0] = 0
      body.gy[0] += 0.22
      race.base.reset()
    }
    return race
  }
  return { make, track, players, desc }
}

function lane() {
  const queue = []
  let due = 0,
    at = 0
  return {
    add(data, now, trip, first, last) {
      const jitter = Math.round(5 * Math.sin((queue.length + 1) * 1.913))
      due = Math.max(due, now + Math.max(1, Math.round((trip * HZ) / 2000) + jitter))
      if (queue.length % 37 === 18) due += 9
      if (due >= first && due < last) due = last
      queue.push({ due, data })
    },
    deliver(now, fn) {
      while (at < queue.length && queue[at].due <= now) fn(queue[at++].data)
    },
  }
}

async function drive({ count = 2, rtt = 80, stall = 0, flip = false, restore = false }) {
  const { make, track, players, desc } = makeField(count, flip)
  const start = 30000
  let t = -30
  const now = () => start + (1000 * t) / HZ
  const first = flip ? 10 : 120
  const last = first + Math.round((stall * HZ) / 1000)
  const end = restore ? 20 * HZ : Math.max(7 * HZ, last + 4 * HZ)
  const delay = () => (restore && t >= 10 * HZ ? 75 : rtt)
  const up = lane(),
    down = lane()
  let refresh = 0
  const socket = {
    readyState: 1,
    bufferedAmount: 0,
    close() {
      assert.fail('unexpected disconnect')
    },
    send(data) {
      if (typeof data === 'string') {
        if (JSON.parse(data).op !== 'sync') return
        refresh++
        up.add(null, t, delay(), first, last)
      } else up.add(data.slice(), t, delay(), first, last)
    },
  }
  const server = streams({
    sim: make(),
    seats: players,
    round,
    send: bytes => down.add(bytes.slice(), t, delay(), first, last),
  })
  server.go(start)
  const timers = {
    setInterval: () => ({}),
    clearInterval() {},
    setTimeout() {},
    clearTimeout() {},
    queueMicrotask: fn => fn(),
  }
  const client = link({
    url: 'ws://evening',
    socket: () => socket,
    game: game.sim,
    arena: { track: () => track, race: make },
    now,
    timers,
    print: 'local',
    key: 'a'.repeat(43),
    onError: msg => assert.fail(msg),
    tune: { timer: () => client.play.stats.ticks * (0.024 * count + 0.027) },
  })
  const inject = data =>
    socket.onmessage({ data: data instanceof Uint8Array ? data.buffer : JSON.stringify(data) })
  const ping = ms => inject({ op: 'pong', stamp: now() - ms, now: now() - ms / 2 })
  inject({ op: 'hello', protocol: 1, upto: 2, print: 'local' })
  inject({ op: 'ready', features: {} })
  ping(rtt)
  inject({
    op: 'begin',
    wire: 2,
    round,
    me: 0,
    players,
    desc,
    track: 60,
    laps: 2,
    seed: 124,
    skill: 1,
  })
  await new Promise(resolve => setImmediate(resolve))
  for (const packet of server.welcome()) inject(packet)
  inject({ op: 'schedule', round, at: start })

  const peer = stream(pack(throttle))
  const packet = writer()
  let prev = null,
    stepped = 0
  const data = { extra: 0, frozen: 0, peak: 0, curtain: 0, following: 0, impacts: 0, jump: 0 }
  for (; t <= end; t++) {
    if (restore && t === Math.ceil(HZ * 10 + (rtt * HZ) / 2000 + 15)) ping(75)
    if (t > 0 && t % 4 === 0) {
      const at = t - 4
      const input = at >= 1.2 * HZ && at < 2.04 * HZ ? { brake: 1 } : throttle
      peer.set(at, coarse(pack(input)))
      packet.clear().byte(6).byte(round)
      putSpan(packet, peer, at, t)
      assert.ok(server.take(1, packet.done(), now()))
    }
    up.deliver(t, bytes => {
      if (bytes) assert.ok(server.take(0, bytes, now()))
      else for (const b of server.welcome()) down.add(b.slice(), t, delay(), first, last)
    })
    server.step(now())
    down.deliver(t, inject)
    if (t % 4) continue
    const page = client.play
    const input = flip && t < 72 ? { recover: t >= 12 && t < 24 } : throttle
    const before = page.ahead.tick
    const view = client.advance(1 / 30, input)
    if (view.tick <= 1) continue
    const car = view.cars[0]
    const { x, y, z, vx, vy, vz } = car
    const speed = Math.hypot(vx, vy, vz)
    const hidden = client.state.resyncFade > 0.5
    if (hidden) data.curtain++
    if (client.state.resyncKind === 'following') {
      assert.equal(page.known[0].last, BOT)
      data.following++
    }
    data.jump = Math.max(data.jump, car.hop)
    data.peak = Math.max(data.peak, page.stats.ticks - stepped)
    stepped = page.stats.ticks
    if (prev && !hidden && !prev.hidden) {
      if (before === page.ahead.tick) data.frozen++
      const step = Math.hypot(x - prev.x, y - prev.y, z - prev.z)
      data.extra = Math.max(data.extra, step - Math.max(speed, prev.speed) / 30)
    }
    assert.ok(Math.abs(Math.hypot(car.qx, car.qy, car.qz, car.qw) - 1) < 0.0001)
    for (const e of page.hits().events)
      if (e.kind === 'blow' && e.with === 'rover' && e.rover === 0) data.impacts++
    prev = { x, y, z, speed, hidden }
  }
  const page = client.play
  page.settle(43200)
  assert.equal(client.metrics.corrections, 0)
  const reference = make()
  while (reference.tick < page.sure.tick) {
    const tick = reference.tick
    reference.step(server.lines.map(s => unpack(s.line.at(tick))))
    if (page.checks.has(reference.tick))
      assert.deepEqual(page.checks.get(reference.tick), reference.save())
  }
  assert.deepEqual(page.sure.save(), reference.save())
  const show = replay(game.sim, { play: page, me: 0, make, track, players }, server.results())
  const final = show.seek(show.tick)
  for (const [j, car] of final.cars.entries()) {
    assert.equal(car.x, reference.cars[j].x)
    assert.equal(car.z, reference.cars[j].z)
  }
  return { ...data, refresh, page, line: server.lines[0].line }
}

test('slow links preserve the local line and emit the confirmed collision once', async () => {
  for (const rtt of [260, 420, 800, 1500, 3100]) {
    const result = await drive({ rtt })
    assert.equal(result.frozen, 0)
    assert.equal(result.curtain, 0)
    assert.equal(result.impacts, 1)
    assert.ok(result.extra < 0.15, 'unexpected displacement at ' + rtt + 'ms')
    assert.equal(result.refresh, 0)
  }
})

test('a full grid slices long rewinds without blocking the controls', async () => {
  const result = await drive({ count: 30, rtt: 1500 })
  assert.ok(result.peak < 64, 'one frame must not replay a full RTT')
  assert.equal(result.frozen, 0)
  assert.equal(result.impacts, 1)
  assert.equal(result.curtain, 0)
})

test('the recover press and release survive an outage during the roll', async () => {
  const result = await drive({ stall: 800, flip: true })
  assert.ok(result.jump > 0.5)
  assert.equal(unpack(result.line.at(12)).recover, true)
  assert.equal(unpack(result.line.at(24)).recover, false)
  assert.equal(result.curtain, 0)
  assert.equal(result.refresh, 0)
  assert.ok(result.page.view.cars[0].upright > 0.9)
})

test('a burst after server takeover returns on the road with a single fresh snapshot', async () => {
  const result = await drive({ stall: 8200 })
  assert.equal(result.refresh, 1)
  assert.ok(result.curtain > 0)
  assert.ok(result.extra < 0.15)
  assert.equal(result.frozen, 0)
  assert.equal(result.page.view.resyncKind, '')
  assert.equal(result.page.view.resyncFade, 0)
})

test('a connection slower than takeover follows the server, then accepts input again', async () => {
  const result = await drive({ rtt: 8200, restore: true })
  assert.ok(result.following > 10)
  assert.equal(result.page.view.resyncKind, '')
  assert.ok(result.extra < 0.2)
  assert.equal(result.line.last, pack(throttle))
})

test('a correction cannot carry a rover through a concrete divider', () => {
  const gap = [new Float64Array(13)]
  const track = { length: 40, sample: (s, d) => ({ x: d, y: 0, z: -s, yaw: 0, width: 3 }) }
  const solid = { count: [1], x: [0], z: [-5], yaw: [0], hx: [0.25], hz: [3], y0: [0], y1: [1] }
  const sync = motionSync({ count: 1, me: 0, track, gap, view: {}, ahead: { data: { solid } } })
  const car = { x: -0.75, z: -5, y: 0, s: 5, d: -0.75, yaw: 0 }
  gap[0][0] = 1.5
  sync.prepare(0)
  sync.show(car, 0)
  assert.ok(car.x <= -0.49)
  assert.ok(car.d <= -0.49)
})
