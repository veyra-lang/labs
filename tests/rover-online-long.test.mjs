// The race server and the client of Rover Rally: whole races, old and new pages,
// bad networks. In virtual time, so hours of racing take seconds; only the last
// test starts a real server. Run it alone when the machine is busy.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { CLASSIC, RULES, classic, loadout, trial } from '../web/rover-pack/arena.mjs'
import { daily } from '../web/rover-pack/calendar.mjs'
import { network } from '../web/rover-pack/net.mjs'
import { pack, unpack } from '../web/rover-pack/wire.mjs'
import { GRID, LONG } from '../web/rover-server/hall.mjs'
import { things, weather } from '../web/rover-pack/rules.mjs'
import { suited } from '../web/rover-pack/rivals.mjs'
import { full } from '../web/rover-pack/upgrades.mjs'
import { still } from '../web/rover-server/picture.mjs'
import { PRINT } from '../web/rover-server/game/print.mjs'
import { evening, follow, game, lap, TUNED, root, humans, never } from './rover-online-kit.mjs'

test('a casual quick match: two players meet, bots fill up and Elo stays unchanged', async () => {
  const e = evening()
  const a = e.person({ name: 'Ana' })
  const b = e.person({ name: 'Bob', delay: 150 })
  await e.run(1)
  assert.equal(a.net.state.server, 2)
  const start = e.w.now
  const [one, two] = [a.net.join({ kind: 'quick' }), b.net.join({ kind: 'quick' })]
  assert.equal((await a.wait(one)).ok, true)
  assert.equal((await b.wait(two)).code, a.net.room.code)
  assert.equal(a.net.room.status, 'waiting')
  await e.until(() => a.log.starts.length && b.log.starts.length, 15)
  assert.ok(e.w.now - start <= LONG + 500, 'the wait is short')
  assert.equal(a.net.room.players.length, GRID)
  assert.equal(humans(a.net.room.players), 2)
  const { plan, local } = a.log.starts[0]
  assert.equal(plan.turbo, true)
  await e.until(() => a.room.race?.tick > 240, 20)
  assert.equal(typeof local.actual.tank(0), 'number')
  assert.equal(b.net.react(3), true)
  await e.until(() => a.log.ends.length && b.log.ends.length, 300)
  const { rows } = a.heard.find(x => x.type === 'results')
  const mine = rows.find(r => r.player === a.log.starts[0].me)
  const other = rows.find(r => r.player === b.log.starts[0].me)
  assert.equal(mine.after, undefined)
  assert.equal(other.after, undefined)
  assert.equal(e.records.drivers({ limit: 10 }).total, 0)
  assert.ok(a.heard.some(x => x.type === 'react' && x.k === 3))
  assert.deepEqual(a.log.ends[0].results, b.log.ends[0].results)
  // The whole race again from the inputs, as the replay of the page does it.
  const { replay, results } = a.log.ends[0]
  const last = replay.seek(replay.tick).cars[results[0].index]
  assert.equal(last.finished, results[0].finished)
  for (const p of [a, b]) assert.equal(p.log.errors.length, 0)
  assert.deepEqual(e.failures, [])
  const table = await a.wait(a.net.board({ track: a.log.starts[0].track.id, kind: 'race' }))
  assert.equal(table.total, 2)
})

test('nobody waits longer than ten seconds, whoever is there', async () => {
  const e = evening({ seed: 5 })
  const people = []
  const waits = []
  for (let k = 0; k < 14; k++) {
    const p = e.person({ name: 'Racer', delay: 20 + ((k * 77) % 400) })
    people.push(p)
    await e.run(1)
    // Ratings far apart, so that not everybody fits to everybody.
    p.rating = 700 + ((k * 211) % 900)
  }
  for (const p of people) {
    void p.net.join({ kind: 'quick' })
    p.from = e.w.now
    await e.run(0.7)
  }
  await e.until(() => people.every(p => p.log.starts.length), 30)
  for (const p of people) {
    const first = p.log.states.findIndex(s => s.status === 'loading')
    assert.ok(first >= 0)
    waits.push(
      p.log.states
        .slice(0, first)
        .filter(s => s.status === 'lobby')
        .at(-1).wait,
    )
  }
  assert.ok(Math.max(...waits) <= LONG / 1000)
  assert.ok(e.lobby.running < 14, 'people were put together')
})

test('a private room: code, settings, ready, start, again', async () => {
  const e = evening()
  const a = e.person({ name: 'Ana' })
  const b = e.person({ name: 'Bob' })
  const c = e.person({ name: 'Cat' })
  await e.run(1)
  const { code } = await a.wait(a.net.host({ track: 5, laps: 1, fill: false, equal: true }))
  assert.match(code, /^[A-Z2-9]{5}$/)
  assert.deepEqual(await c.wait(c.net.join({ kind: 'code', code: 'ZZZZZ' })), {
    ok: false,
    why: 'room',
    text: 'There is no room with this code.',
  })
  await b.wait(b.net.join({ kind: 'code', code: code.toLowerCase() }))
  assert.equal(a.net.room.isHost, true)
  await e.run(20)
  assert.equal(a.net.room.status, 'waiting', 'nothing starts by itself')
  b.room.start() // only the host may
  await e.run(1)
  assert.equal(a.net.room.starting, null)
  a.room.start() // Bob is not ready: the host decides
  await e.run(1)
  assert.equal(a.net.room.status, 'waiting')
  assert.ok(b.net.room.starting > 1 && b.net.room.starting <= 3, 'everybody sees the countdown')
  await e.until(() => a.log.ends.length && b.log.ends.length, 200)
  assert.equal(a.log.ends[0].results.length, 2)
  assert.equal(a.net.room.status, 'over')
  a.room.rematch()
  await e.run(0.5)
  assert.equal(a.net.room.status, 'waiting')
  assert.equal(b.net.room.status, 'over', 'Bob still looks at the results')
  assert.equal(a.net.room.players[1].away, true)
  b.net.leave()
  await e.run(0.5)
  assert.equal(a.net.room.players.length, 1)
})

test('a break in the connection: the seat stays, the race goes on, the picture is right', async () => {
  const e = evening()
  const a = e.person({ name: 'Ana' })
  const b = e.person({ name: 'Bob' })
  await e.run(1)
  await a.wait(a.net.host({ track: 2, laps: 2, fill: true }))
  await b.wait(b.net.join({ kind: 'code', code: a.net.room.code }))
  b.room.ready(true)
  await e.run(0.3)
  a.room.start()
  await e.until(() => a.room.race?.tick > 1200, 60)
  b.plug(false)
  await e.run(2)
  b.plug(true)
  await e.until(() => a.log.ends.length && b.log.ends.length, 200)
  assert.equal(b.room.metrics.corrections ?? 0, 0)
  assert.deepEqual(a.log.ends[0].results, b.log.ends[0].results)
  assert.equal(b.net.state.link, 'on')
})

test('a page of version 1.0 meets the new server: old rules, old circuits, its own rooms', async () => {
  const e = evening()
  const old = [e.page({ old: true, name: 'Old' }), e.page({ old: true, name: 'Older' })]
  const fresh = e.person({ name: 'New' })
  await e.run(1)
  old[0].client.quick({ track: 7, skill: 1 })
  old[1].client.quick({ track: 9, skill: 1 })
  void fresh.net.join({ kind: 'quick' })
  await e.run(2)
  assert.equal(old[0].client.state.code, old[1].client.state.code)
  assert.notEqual(old[0].client.state.code, fresh.net.room.code)
  assert.equal(old[0].client.state.track, 7)
  await e.until(() => old.every(p => p.log.ends.length), 300)
  assert.equal(old[0].log.starts[0].desc.rules, CLASSIC)
  assert.ok(old[0].client.metrics.checks > 10)
  for (const p of old) assert.equal(p.client.metrics.corrections, 0)
  assert.deepEqual(old[0].log.ends[0].results, old[1].log.ends[0].results)
})

test('the first server: a page of today races there with the old rules, and finds its successor', async () => {
  const e = evening({ first: true })
  // Everything that the first server does not know: a kind, upgrades, damage.
  const mine = { ...TUNED, skin: 3, tires: 1, damage: undefined }
  const a = e.person({ name: 'Ana', loadout: mine })
  const b = e.person({ name: 'Bob' })
  await e.run(1)
  assert.equal(a.net.state.link, 'on')
  assert.equal(a.net.state.server, 1)
  assert.ok(Object.values(a.net.state.features).every(v => v === false))

  // Records do not exist there. The lap is not lost, it waits.
  await assert.rejects(a.net.board({ track: 1 }), { why: 'old' })
  const run = lap({ track: 1 })
  await assert.rejects(a.net.submit(run), { why: 'old' })
  assert.equal(Object.keys(a.shelf).length, 1)

  // A private room with a rule of today: the page asks only for what is there.
  const room = await a.wait(
    a.net.host({ track: 5, laps: 1, fill: true, equal: false, rule: 'survival' }),
  )
  assert.equal(room.ok, true)
  assert.equal((await b.wait(b.net.join({ kind: 'code', code: room.code }))).ok, true)
  b.room.ready()
  await e.run(1)
  a.room.start()
  await e.until(() => a.log.ends.length && b.log.ends.length, 300)
  const [{ desc, track, plan, local }] = a.log.starts
  assert.equal(desc.rules, CLASSIC)
  assert.equal(track.shapes, undefined, 'the road of version 1.0')
  assert.equal(track.length, game.sim.classic(5).length)
  assert.deepEqual([plan, local], [undefined, undefined])
  for (const parts of desc.players) assert.deepEqual(parts, classic(parts))
  assert.equal(desc.players[0].skin, 3)
  for (const p of [a, b]) {
    assert.equal(p.room.metrics.corrections, 0)
    assert.ok(p.room.metrics.checks > 4)
    assert.deepEqual(p.log.errors, [])
  }
  assert.deepEqual(a.log.ends[0].results, b.log.ends[0].results)
  a.net.leave()
  b.net.leave()
  await e.run(1)

  // A quick match, too.
  const quick = a.wait(a.net.join({ kind: 'quick' }))
  assert.equal((await quick).ok, true)
  await e.until(() => a.log.starts.length > 1, 60)
  assert.equal(a.log.starts[1].desc.rules, CLASSIC)
  a.net.leave()
  await e.run(1)

  // The new server at the same address: the same page, no reload.
  e.upgrade()
  await e.run(1)
  a.net.connect()
  await e.until(() => a.net.state.server === 2 && !Object.keys(a.shelf).length, 90)
  assert.equal(a.net.state.features.boards, true)
  const table = await a.wait(a.net.board({ track: 1 }))
  assert.equal(table.me.time, run.time)
  const next = await a.wait(a.net.host({ track: 5, laps: 1, fill: true }))
  assert.equal(next.ok, true)
  await e.run(1)
  a.room.start()
  await e.until(() => a.log.starts.length > 2, 60)
  assert.equal(a.log.starts[2].desc.rules, RULES)
  assert.deepEqual(e.failures, [])
})

test('a page and a server of different builds: classic races, and never a silent correction', async () => {
  const e = evening({ print: 'of-the-server' })
  const mine = { ...TUNED, damage: undefined }
  const a = e.person({ name: 'Ana', loadout: mine })
  const b = e.person({ name: 'Bob' })
  const same = e.person({ name: 'Cem', print: 'of-the-server' })
  await e.run(1)
  assert.deepEqual([a.net.state.server, a.net.state.other], [1, 'of-the-server'])
  assert.ok(Object.values(a.net.state.features).every(v => v === false))
  assert.deepEqual([same.net.state.server, same.net.state.other], [2, null])

  // A lap waits: this server would judge it with another simulation.
  await assert.rejects(a.net.submit(lap({ track: 1 })), { why: 'old' })
  assert.equal(Object.keys(a.shelf).length, 1)

  // Pages of the same kind meet, pages of the server's kind have rooms of their own.
  const quick = [a, b, same].map(p => p.wait(p.net.join({ kind: 'quick' })))
  for (const got of await Promise.all(quick)) assert.equal(got.ok, true)
  assert.equal(a.net.room.code, b.net.room.code)
  assert.notEqual(a.net.room.code, same.net.room.code)
  await e.until(() => [a, b, same].every(p => p.log.ends.length), 300)
  assert.equal(a.log.starts[0].desc.rules, CLASSIC)
  assert.equal(same.log.starts[0].desc.rules, RULES)
  for (const p of [a, b, same]) {
    assert.ok(p.room.metrics.checks > 4)
    assert.equal(p.room.metrics.corrections, 0)
    assert.deepEqual(p.log.errors, [])
  }
  assert.deepEqual(a.log.ends[0].results, b.log.ends[0].results)

  // A page that speaks up all the same gets no room by the new rules.
  const heard = []
  const s = e.socket()
  s.onmessage = ({ data }) => typeof data === 'string' && heard.push(JSON.parse(data))
  await e.run(1)
  s.send(JSON.stringify({ op: 'speak', protocol: 2, rules: RULES, print: PRINT, name: 'Eve' }))
  s.send(JSON.stringify({ op: 'quick' }))
  await e.run(1)
  assert.equal(heard[0].print, 'of-the-server')
  assert.deepEqual(heard.find(m => m.op === 'ready').features, {})
  assert.ok(heard.some(m => /Reload the page/.test(m.message)))
  assert.ok(!heard.some(m => m.op === 'session'))

  // Then the server is replaced, and the page that stayed open goes on with everything.
  a.net.leave()
  e.upgrade(PRINT)
  await e.run(1)
  a.net.connect()
  await e.until(() => a.net.state.server === 2 && !Object.keys(a.shelf).length, 90)
  assert.equal(a.net.state.other, null)
  assert.equal((await a.wait(a.net.board({ track: 1 }))).total, 1)
  assert.deepEqual(e.failures, [])
})

test('upgrades, kinds, damage, things on the road and weather are the same for everybody', async () => {
  const e = evening({ seed: 4 })
  const a = e.person({ name: 'Ana', loadout: TUNED, delay: 120 })
  const b = e.person({ name: 'Bob', delay: 60 })
  await e.run(1)
  const { code } = await a.wait(a.net.host({ track: 13, laps: 1, fill: true }))
  await b.wait(b.net.join({ kind: 'code', code }))
  b.room.ready(true)
  await e.run(1)
  a.room.start()
  await e.until(() => a.log.starts.length && b.log.starts.length, 30)
  const [mine, theirs] = [a.log.starts[0], b.log.starts[0]]
  const seen = theirs.desc.players[mine.me]
  assert.equal(seen.kind, 'pebble')
  assert.equal(seen.build.engine, 'diesel')
  assert.deepEqual(seen.damage, TUNED.damage)
  const bots = mine.desc.players.slice(2)
  assert.ok(
    bots.every(p => p.build && p.kind),
    'bots have upgrades and bodies of their own',
  )
  assert.equal(bots.filter(p => p.kind === 'courier').length, Math.round((2 * bots.length) / 3))
  assert.equal(
    new Set(bots.filter(p => p.kind !== 'courier').map(p => p.kind)).size,
    Math.round(bots.length / 3),
  )
  const { actual, hits } = mine.local
  assert.equal(actual.harm.props.length, things(mine.track).length)
  assert.equal(actual.weather, weather(mine.track, mine.desc))
  assert.equal(mine.plan.weather, actual.weather)
  assert.ok(actual.harm.lost(mine.me).includes('lid'))
  const met = { events: 0, struck: 0 }
  await e.until(() => {
    const { events, struck } = hits()
    met.events += events.length
    met.struck += struck.splice(0).length
    return a.log.ends.length && b.log.ends.length
  }, 300)
  assert.ok(met.events > 0, 'hits arrive for the picture')
  assert.deepEqual(a.log.ends[0].results, b.log.ends[0].results)
  for (const p of [a, b]) assert.equal(p.room.metrics.corrections, 0)
  assert.deepEqual(e.failures, [])
})

test('survival in a private room: the road closes in, one is left', async () => {
  const e = evening({ seed: 9 })
  const a = e.person({ name: 'Ana', delay: 90 })
  const b = e.person({ name: 'Bob' })
  await e.run(1)
  assert.equal(a.net.state.features.survival, true)
  const track = Number(Object.keys(game.survival)[0])
  const { code } = await a.wait(a.net.host({ track, rule: 'survival', laps: 1, fill: true }))
  assert.equal(a.net.room.rule, 'survival')
  assert.equal(a.net.room.laps, game.survival[track], 'the circuit says how many laps')
  await b.wait(b.net.join({ kind: 'code', code }))
  b.room.ready(true)
  await e.run(1)
  a.room.start()
  await e.until(() => a.log.starts.length, 30)
  const { plan, local } = a.log.starts[0]
  assert.equal(plan.rule, 'survival')
  await e.until(() => a.log.ends.length && b.log.ends.length, 600)
  assert.ok(local.actual.survival.step > 0, 'the barriers rolled')
  const { results } = a.log.ends[0]
  assert.deepEqual(results, b.log.ends[0].results)
  assert.deepEqual(
    results.map(r => r.place),
    [1, 2, 3, 4, 5, 6],
  )
  assert.ok(results.at(-1).out > 0, 'the last one was out first')
  for (const p of [a, b]) assert.equal(p.room.metrics.corrections, 0)
  assert.deepEqual(e.failures, [])
})

test('a Saturday: a race against bots, and the server drives all six again', async () => {
  // The last legacy Saturday with an own rover. New days are all solo time trials.
  const day = 20813
  const { track, laps, rule, sky, loaner } = daily(day, game.list.length)
  assert.equal(rule, 'survival')
  assert.equal(loaner, -1)
  const e = evening({ from: day * 864e5 + 36e5 })
  const a = e.person({ name: 'Ana' })
  await e.run(1)
  const road = game.track({ track })
  const own = loadout({ build: full(suited(road)[0], 'v8') })
  const about = { track, laps, rule, sky, mode: 'daily', loadout: own, seed: day, skill: 1.2 }
  const players = game.grid({ track, own, seed: day, skill: 1.2, count: 6 })
  const race = game.race({ ...trial(about), players })
  const [car] = race.cars
  const inputs = []
  const list = players.map(() => null)
  while (!car.finished && !car.out && race.tick < 300 * 120) {
    const input = follow(car, road)
    const word = pack({ ...input, turbo: Math.abs(input.steer) < 0.25 && race.tank(0) > 0.2 })
    inputs.push(word)
    list[0] = unpack(word)
    race.step(list)
  }
  const run = { track, laps, loadout: own, inputs: Uint32Array.from(inputs), daily: day }
  const time = car.finished || 60
  const got = await a.wait(a.net.submit({ ...run, time }), 60)
  // Only a win has a time.
  if (car.finished) assert.deepEqual([got.ok, got.rank], [true, 1])
  else assert.equal(got.why, 'time')
  assert.deepEqual(e.failures, [])
})

test('many rooms: sixty races of people and bots at once', async () => {
  const e = evening()
  const people = []
  for (let k = 0; k < 60; k++) {
    const p = e.page({ name: 'P' + k, key: String(k).padStart(40, 'x'), fps: 10, light: true })
    people.push(p)
  }
  await e.run(1)
  for (const p of people) p.client.create({ track: people.indexOf(p) % 50, laps: 1, fill: true })
  await e.run(1)
  for (const p of people) p.client.start()
  await e.until(() => e.lobby.running === 60, 10)
  await e.run(20)
  assert.equal(e.lobby.running, 60)
  for (const p of people) assert.equal(p.log.errors.length, 0)
})

// ---- a real server ----
const cli = path.join(root, 'web/rover-server/server.mjs')
async function start(data, env = {}) {
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', cli], {
    env: {
      ...process.env,
      PORT: '0',
      ROVER_HOST: '127.0.0.1',
      ROVER_DATA: data,
      ROVER_THREADS: '1',
      ...env,
    },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  const port = await new Promise((resolve, reject) => {
    child.once('exit', () => reject(Error('The server did not start.')))
    child.stdout.on('data', text => {
      const found = /port (\d+)/.exec(text)
      if (found) resolve(+found[1])
    })
  })
  return { child, port, gone: new Promise(done => child.once('exit', done)) }
}
// Ten times the patience of a player, so that a busy machine changes nothing.
const patient = {
  setTimeout: (fn, ms) => setTimeout(fn, ms * 10),
  clearTimeout,
  setInterval,
  clearInterval,
  queueMicrotask,
}
function visitor(port, secret) {
  const net = network({
    print: PRINT,
    url: `ws://127.0.0.1:${port}/rally/ws`,
    game: game.sim,
    arena: game,
    keys: { get: () => secret, renew() {} },
    driver: () => ({ name: 'Ana', loadout: {} }),
    timers: patient,
    enter() {},
    quit() {},
  })
  net.connect()
  const on = new Promise(done => net.on(() => net.state.link === 'on' && done()))
  return { net, on }
}

test('a real server: records survive a crash, health, a calm end', async t => {
  const data = mkdtempSync(path.join(tmpdir(), 'rover-'))
  t.after(() => rmSync(data, { recursive: true, force: true }))
  const secret = 's'.repeat(43)
  const revision = 'ab'.repeat(20)
  const first = await start(data, { ROVER_REVISION: revision })
  t.after(() => first.child.kill('SIGKILL'))
  const a = visitor(first.port, secret)
  await a.on
  assert.equal(a.net.state.server, 2)
  const run = lap({ track: 1 })
  assert.equal((await a.net.submit(run)).rank, 1)
  const health = await fetch(`http://127.0.0.1:${first.port}/health`).then(r => r.json())
  assert.equal(health.ok, true)
  assert.equal(health.revision, revision)
  assert.equal(health.print, PRINT)
  assert.equal(health.online, 1)
  first.child.kill('SIGKILL')
  await first.gone
  a.net.disconnect()

  const second = await start(data, { ROVER_DRAIN: '1' })
  t.after(() => second.child.kill('SIGKILL'))
  const b = visitor(second.port, secret)
  await b.on
  const table = await b.net.board({ track: 1 })
  assert.equal(table.me.time, run.time)
  assert.equal((await b.net.ghost(table.me.ghost)).path.length > 100, true)
  second.child.kill('SIGTERM')
  assert.equal(await second.gone, 0)
  b.net.disconnect()
})

test('a menu in an online race: the rover rolls to a stop, the race goes on, and it drives on after', async () => {
  const e = evening({ seed: 4 })
  let open = false
  let car = null
  const drive = (c, track, tick) => {
    car = c
    open = tick > 5 * 120 && tick < 17 * 120
    return open ? null : follow(c, track)
  }
  const a = e.person({ name: 'Ana', drive })
  const b = e.person({ name: 'Bob' })
  await e.run(1)
  await a.wait(a.net.host({ track: 2, laps: 1, fill: true }))
  await b.wait(b.net.join({ kind: 'code', code: a.net.room.code }))
  b.room.ready(true)
  await e.run(0.3)
  a.room.start()
  await e.until(() => open, 60)
  const fast = Math.abs(car.speed)
  await e.run(3)
  assert.ok(open && Math.abs(car.speed) < 0.4, 'the menu brakes before the next bend')
  await e.run(6)
  assert.ok(open && fast > 2, `${fast}`)
  const slow = Math.abs(car.speed)
  assert.ok(slow < 0.4, `it still rolls with ${slow}`)
  await e.until(() => a.log.ends.length && b.log.ends.length, 400)
  const { results } = a.log.ends[0]
  assert.deepEqual(results, b.log.ends[0].results)
  assert.ok(results.find(r => r.index === a.log.starts[0].me).finished, 'and it still arrives')
  assert.deepEqual(a.log.errors, [])
  assert.deepEqual(b.log.errors, [])
})
