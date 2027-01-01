// Public rooms: a circuit of one's choice, and the vote for the next one.
import assert from 'node:assert/strict'
import test from 'node:test'
import { plan as builtIn } from '../web/rover-pack/course/plans.mjs'
import { steps } from '../web/rover-pack/rivals.mjs'
import { full, plain } from '../web/rover-pack/upgrades.mjs'
import {
  REST,
  coarse,
  pack,
  putSpan,
  reader,
  stream,
  takeSpan,
  writer,
} from '../web/rover-pack/wire.mjs'
import { HOLD, LIGHT, LONG, SOLO, VOTE, light } from '../web/rover-server/hall.mjs'
import { streams } from '../web/rover-server/races.mjs'
import { room as capacity } from '../web/rover-server/racer.mjs'
import { evening, game, humans, lap } from './rover-online-kit.mjs'

const quick = (p, wish) => p.net.join({ kind: 'quick', ...(wish === undefined ? {} : { wish }) })
const people = async (e, ...names) => {
  const list = names.map(name => e.person({ name }))
  await e.run(1)
  return list
}
test('looking for people never starts solo, even if the only rival leaves at the lights', async () => {
  const e = evening()
  const [a, b, spectator] = await people(e, 'Ana', 'Bex', 'Max')
  const enter = p => p.wait(p.net.join({ rival: true, wish: 0 }))
  const first = await enter(a)
  await e.run(32)
  assert.ok(a.net.room.searching)
  assert.equal(spectator.net.state.activity.looking, 1)
  assert.equal(a.log.starts.length, 0)
  assert.equal((await enter(b)).code, first.code)
  await e.run(2)
  assert.ok(a.net.room.wait > 0 && a.net.room.wait < 4)
  b.net.leave()
  await e.run(8)
  assert.ok(a.net.room.searching)
  assert.equal(a.log.starts.length, 0)
  await enter(b)
  await e.until(() => a.log.starts.length && b.log.starts.length, 6)
  assert.equal(humans(a.net.room.players), 2)
  assert.equal(a.net.room.players.length, 6)
  await e.run(1.2)
  assert.equal(spectator.net.state.activity.looking, 0)
  assert.equal(spectator.net.state.activity.racing, 2)
  assert.deepEqual(e.failures, [])
})
/** Rooms are looked at here, not driving: the server's race ends two seconds after the start. */
function short(e) {
  e.races.open = ({ seats }, on) => {
    let open = true
    return {
      take() {},
      close: () => (open = false),
      welcome() {},
      go: at =>
        e.w.at(at + 2000, () => {
          const row = (_, k) => ({ index: k, place: k + 1, finished: 60 + k, bestLap: 30 })
          if (open) on.over(seats.map(row))
        }),
    }
  }
  return e
}
const over = async (e, ...list) => {
  const before = list.map(p => p.log.ends.length)
  await e.until(() => list.every((p, k) => p.log.ends.length > before[k]), 40)
  await e.run(0.3)
}

test('a wish: the same circuits meet, others get their own, nobody waits longer', async () => {
  const e = evening({ seed: 3 })
  const all = await people(e, 'Ana', 'Bob', 'Cem', 'Dia', 'Eli')
  const [a, b, c, d, any] = all
  assert.equal(a.net.state.features.choice, true)
  const from = e.w.now
  await a.wait(quick(a, 12))
  assert.equal(a.net.room.track, 12)
  assert.equal(a.net.room.laps, game.list[12].laps)
  await c.wait(quick(c, 30))
  await b.wait(quick(b, 12))
  await d.wait(quick(d, 0))
  assert.equal(b.net.room.code, a.net.room.code)
  assert.equal(c.net.room.track, 30)
  assert.equal(d.net.room.track, 0, 'the first circuit is a wish like any other')
  assert.equal(new Set(all.slice(0, 4).map(p => p.net.room.code)).size, 3)
  // Who does not mind joins one of them.
  await any.wait(quick(any))
  assert.ok([a, c, d].some(p => p.net.room.code === any.net.room.code))
  const shown = new Map(all.map(p => [p, p.net.room.track]))
  await e.until(() => all.every(p => p.log.starts.length), 30)
  for (const p of all) {
    assert.equal(p.log.starts[0].track.id, shown.get(p), 'the circuit that the room showed')
    const wait = p.log.states.find(s => s.status === 'loading')
    assert.ok(wait)
    assert.deepEqual(p.log.errors, [])
  }
  assert.ok(e.w.now - from <= LONG + 2000)
  assert.deepEqual(e.failures, [])
})

test('a room without a wish joins one with a wish, never two different wishes', async () => {
  const e = evening({ seed: 9 })
  const [a, b, c] = await people(e, 'Ana', 'Bob', 'Cem')
  // Too far apart to meet at once: rooms are put together a little later.
  const rate = (name, rating) =>
    e.records.db.prepare('UPDATE players SET rating = ? WHERE name = ?').run(rating, name)
  for (const p of [a, b, c]) await p.wait(p.net.rename(p === a ? 'Ann' : p === b ? 'Bee' : 'Cee'))
  rate('Ann', 700)
  rate('Bee', 1300)
  rate('Cee', 1000)
  // The lines know the players of before: look them up again.
  for (const p of [a, b, c]) p.sockets.at(-1).close()
  await e.run(5)
  await e.until(() => [a, b, c].every(p => p.net.state.link === 'on'), 20)
  await a.wait(quick(a))
  const first = a.net.room.code
  await b.wait(quick(b, 7))
  await c.wait(quick(c, 8))
  assert.equal(new Set([a, b, c].map(p => p.net.room.code)).size, 3)
  await e.until(() => [a, b, c].every(p => p.log.starts.length), 20)
  assert.equal(b.log.starts[0].track.id, 7)
  assert.equal(c.log.starts[0].track.id, 8)
  assert.ok([7, 8].includes(a.log.starts[0].track.id), 'the room without a wish went along')
  assert.notEqual(a.net.room.code, first)
})

test('a wish that nobody shares starts as fast as a race anywhere', async () => {
  const waits = []
  for (const wish of [undefined, 41]) {
    const e = evening({ seed: 2 })
    const [a] = await people(e, 'Ana')
    const from = e.w.now
    void quick(a, wish)
    await e.until(() => a.log.starts.length, 30)
    waits.push(e.w.now - from)
    assert.equal(humans(a.net.room.players), 1)
    assert.equal(a.net.room.players.length, 6)
  }
  assert.ok(Math.abs(waits[0] - waits[1]) <= 100, waits.join(' '))
  assert.ok(waits[1] <= SOLO + 1000)
})

test('after a public race: a vote, ties by chance, and on together', async () => {
  const e = short(evening({ seed: 4 }))
  const [a, b, c] = await people(e, 'Ana', 'Bob', 'Cem')
  await a.wait(quick(a, 22))
  await b.wait(quick(b))
  await c.wait(quick(c))
  const { code } = a.net.room
  await over(e, a, b, c)
  const { vote } = a.net.room
  assert.equal(vote.options.length, 4, 'three, and the circuit that somebody came for')
  assert.equal(vote.options[3].track, 22)
  assert.equal(new Set(vote.options.map(o => o.track)).size, 4)
  assert.equal(vote.left, null, 'no hurry before the first vote')
  await e.run(30)
  assert.equal(a.net.room.status, 'over')

  const [one, two] = vote.options.map(o => o.track)
  a.room.vote(one)
  await e.run(0.2)
  const seen = b.net.room.vote
  assert.ok(seen.left > 6 && seen.left <= VOTE / 1000)
  assert.equal(seen.votes[a.net.room.me], one)
  assert.equal(seen.mine, null)
  b.room.vote(two)
  await e.run(0.2)
  b.room.vote(one) // changed his mind
  const from = e.w.now
  await e.until(() => a.net.room.status === 'waiting', 10)
  assert.ok(e.w.now - from > 5000, 'Cem has time to vote')
  assert.equal(b.net.room.code, a.net.room.code)
  assert.notEqual(a.net.room.code, code)
  assert.equal(a.net.room.track, one)
  assert.equal(c.net.room.status, 'over', 'Cem looks at the results as long as he likes')
  assert.equal(c.net.room.vote.left, null)
  await e.until(() => a.log.starts.length > 1 && b.log.starts.length > 1, 12)
  assert.equal(a.log.starts[1].track.id, one)
  assert.equal(humans(a.net.room.players), 2)
  assert.equal(c.log.ends.length, 1)
  assert.equal(c.net.room.code, code)

  // Alone he does not wait for anybody.
  c.room.vote(-1)
  const late = e.w.now
  await e.until(() => c.log.starts.length > 1, 12)
  assert.ok(e.w.now - late < 6000)
  assert.notEqual(c.log.starts[1].track.id, 22)
  for (const p of [a, b, c]) assert.deepEqual(p.log.errors, [])
  assert.deepEqual(e.failures, [])
})

test('a tie is decided on the server, by chance', async () => {
  const won = new Set()
  for (const seed of [1, 2, 3, 5, 6]) {
    const e = short(evening({ seed }))
    const [a, b] = await people(e, 'Ana', 'Bob')
    await a.wait(quick(a))
    await b.wait(quick(b))
    await over(e, a, b)
    const [one, two] = a.net.room.vote.options.map(o => o.track)
    a.room.vote(one)
    b.room.vote(two)
    await e.until(() => a.net.room.status === 'waiting', 4)
    assert.equal(a.net.room.track, b.net.room.track)
    assert.ok([one, two].includes(a.net.room.track))
    won.add(a.net.room.track === one ? 'first' : 'second')
  }
  assert.equal(won.size, 2)
})

test('a page of before: no wish, no vote, a new search after the race', async () => {
  const e = short(evening({ seed: 8 }))
  const old = e.page({ name: 'Old' })
  const [a] = await people(e, 'Ana')
  old.client.quick({ track: 5, skill: 1 })
  await e.run(0.5)
  await a.wait(quick(a))
  assert.equal(old.client.state.code, a.net.room.code)
  await e.until(() => old.log.ends.length && a.log.ends.length, 400)
  const { code } = old.client.state
  old.client.rematch()
  await e.run(0.5)
  assert.equal(old.client.state.status, 'lobby')
  assert.notEqual(old.client.state.code, code)
  // Ana goes on alone and meets the other one in the next room.
  a.room.vote(-1)
  await e.until(() => a.log.starts.length > 1 && old.log.starts.length > 1, 20)
  assert.deepEqual(old.log.errors, [])
  assert.deepEqual(e.failures, [])
})

test('a server of before never hears of a wish', async () => {
  const e = evening({ look: {} })
  const [a] = await people(e, 'Ana')
  const heard = []
  const send = a.sockets[0].send
  a.sockets[0].send = data => (typeof data === 'string' && heard.push(JSON.parse(data)), send(data))
  await a.wait(quick(a, 9))
  assert.equal(heard.find(m => m.op === 'quick').wish, 9)
  const first = evening({ first: true })
  const [b] = await people(first, 'Bob')
  await b.wait(quick(b, 9)) // the kit fails on any word that this server does not know
  assert.deepEqual(first.failures, [])
})

test('a circuit of a player as a wish: its name comes along, a gone one is refused', async () => {
  if (!game.build) return
  const e = short(evening())
  const [a, b] = await people(e, 'Ana', 'Bob')
  const plan = { ...structuredClone(builtIn(12)), id: 1000, name: 'My loop' }
  const run = lap({ track: 1000, plan })
  const { id } = await a.wait(a.net.publish({ plan, run }))
  assert.ok(id >= 1000)
  await b.wait(quick(b, id))
  assert.equal(b.net.room.track, id)
  const { name, by } = b.net.room.circuit
  assert.deepEqual([name, by], ['My loop', 'Ana'])
  await e.until(() => b.log.starts.length, 12)
  assert.equal(b.log.starts[0].track.name, 'My loop')
  await over(e, b)
  assert.equal(b.net.room.vote.options.at(-1).circuit.name, 'My loop')
  assert.equal((await a.wait(quick(a, 987654))).ok, false)
  // Taken back while somebody waits for the start.
  await a.wait(quick(a, id))
  await a.wait(a.net.unpublish(id))
  await e.run(12)
  assert.equal(a.log.starts.length, 0)
  assert.deepEqual(e.failures, [])
})

// ---- private rooms ----
const host = async (e, name = 'Ana', settings = {}) => {
  const [a] = await people(e, name)
  await a.wait(a.net.host({ track: 3, laps: 2, ...settings }))
  a.room.configure(settings)
  await e.run(0.5)
  return a
}
const come = async (e, name, code) => {
  const [p] = await people(e, name)
  p.got = await p.wait(p.net.join({ kind: 'code', code }))
  await e.run(0.3)
  return p
}

test('a private room starts only when its host says so, and the start can be called off', async () => {
  const e = short(evening({ seed: 31 }))
  const a = await host(e)
  const b = await come(e, 'Bob', a.net.room.code)
  const c = await come(e, 'Cem', a.net.room.code)
  for (const p of [b, c]) p.room.ready(true)
  await e.run(60)
  assert.equal(a.net.room.status, 'waiting', 'everybody is ready and nothing happens')
  assert.equal(a.net.room.starting, null)
  b.room.start()
  await e.run(6)
  assert.equal(a.net.room.status, 'waiting', 'a guest cannot start it')
  a.room.start()
  await e.run(1)
  assert.ok(b.net.room.starting > 1 && b.net.room.starting <= HOLD / 1000)
  a.room.start(false)
  await e.run(6)
  assert.equal(b.net.room.starting, null)
  assert.equal(b.net.room.status, 'waiting')
  // A change by the host calls it off, too. Who is not ready does not stop the host.
  a.room.start()
  await e.run(0.5)
  a.room.configure({ laps: 4 })
  await e.run(5)
  assert.equal(b.net.room.status, 'waiting')
  assert.equal(b.net.room.players[1].ready, false)
  a.room.start()
  await over(e, a, b, c)
  assert.equal(a.log.starts[0].laps, 4)
  // Everybody is in the same room again, with the results of the race.
  for (const p of [a, b, c]) p.room.rematch()
  await e.run(0.5)
  assert.equal(b.net.room.status, 'waiting')
  assert.equal(b.net.room.last.rows.length, 6)
  assert.equal(b.net.room.last.track, 3)
  assert.deepEqual(
    b.net.room.players.map(p => p.name),
    ['Ana', 'Bob', 'Cem'],
  )
  assert.deepEqual(e.failures, [])
})

test('everything that the host sets reaches the guests and the race', async () => {
  const e = short(evening({ seed: 32 }))
  const a = await host(e)
  const b = await come(e, 'Bob', a.net.room.code)
  assert.deepEqual(b.net.room.set, {
    parts: 'own',
    tire: null,
    turbo: true,
    coins: true,
    sky: null,
    seats: 6,
    grid: 6,
    late: true,
    listed: false,
    random: false,
    skill: 1,
  })
  const wanted = {
    rule: 'nobrake',
    parts: 'light',
    tire: 'mud',
    turbo: false,
    coins: false,
    sky: 'night',
    seats: 3,
    grid: 4,
    late: false,
    listed: true,
    skill: 2,
  }
  a.room.configure({ ...wanted, laps: 1 })
  b.room.configure({ laps: 9, turbo: true })
  await e.run(0.5)
  const { set, rule, laps } = b.net.room
  assert.deepEqual({ rule, ...set, random: undefined }, { ...wanted, random: undefined })
  assert.equal(laps, 1, 'only the host changes something')
  a.room.configure({ seats: 99, grid: 'x', tire: 'gold', sky: 7, parts: 'best', laps: 0 })
  await e.run(0.5)
  assert.deepEqual(b.net.room.set, set, 'nonsense changes nothing')
  a.room.start()
  await e.until(() => b.log.starts.length, 30)
  const { desc } = b.log.starts[0]
  assert.equal(desc.turbo, false)
  assert.deepEqual(desc.items, { cells: false, nuts: false })
  assert.equal(desc.rule, 'nobrake')
  assert.equal(desc.sky, 'night')
  assert.equal(desc.skill, 2)
  assert.equal(desc.players.length, 4)
  for (const { build } of desc.players) {
    assert.equal(build.tire, 'mud')
    assert.ok(steps(build) <= LIGHT)
  }
  assert.deepEqual(e.failures, [])
})

test('a limit on upgrades takes the highest steps first', () => {
  const most = light(full('mud', 'v8'))
  assert.equal(steps(most), LIGHT)
  assert.equal(most.tire, 'mud')
  assert.ok(most.turbine >= 1)
  const small = { ...plain(), turbine: 2, wing: 1 }
  assert.deepEqual(light(small), small, 'a small build stays as it is')
})

test('survival has its own laps and at most six rovers', async () => {
  const e = short(evening({ seed: 33 }))
  const a = await host(e, 'Ana', { track: 0 })
  a.room.configure({ rule: 'survival' })
  await e.run(0.3)
  assert.equal(a.net.room.rule, 'survival')
  assert.equal(a.net.room.laps, game.survival[0])
  a.room.configure({ rule: null })
  await e.run(0.3)
  assert.equal(a.net.room.laps, game.list[0].laps)
  // A road that is not good for it.
  a.room.configure({ track: 4, rule: 'survival' })
  await e.run(0.3)
  assert.equal(a.net.room.rule, null)
})

test('the host sends somebody away, hands the room over, and leaves', async () => {
  const e = short(evening({ seed: 34 }))
  const a = await host(e)
  const { code } = a.net.room
  const b = await come(e, 'Bob', code)
  const c = await come(e, 'Cem', code)
  const d = await come(e, 'Dia', code)
  const id = name => a.net.room.players.find(p => p.name === name).id
  b.room.kick(id('Cem'))
  await e.run(0.3)
  assert.equal(a.net.room.players.length, 4, 'a guest cannot do that')
  a.room.kick(id('Cem'))
  await e.run(0.5)
  assert.equal(c.net.room, null)
  assert.match(c.log.errors.at(-1), /took you out/)
  const again = await c.wait(c.net.join({ kind: 'code', code }))
  assert.equal(again.ok, false)
  assert.equal(a.net.room.players.length, 3)
  a.room.crown(id('Dia'))
  await e.run(0.3)
  assert.equal(d.net.room.isHost, true)
  assert.equal(b.net.room.players.find(p => p.host).name, 'Dia')
  // The start of a host who leaves is off, and the oldest player goes on.
  d.room.start()
  await e.run(0.5)
  d.net.leave()
  await e.run(6)
  assert.equal(a.net.room.isHost, true)
  assert.equal(a.net.room.status, 'waiting')
  assert.deepEqual(e.failures, [])
})

test('who comes during a race waits as a guest and drives in the next one', async () => {
  const e = short(evening({ seed: 35 }))
  const a = await host(e)
  const { code } = a.net.room
  a.room.start()
  await e.until(() => a.log.starts.length, 30)
  const b = await come(e, 'Bob', code)
  assert.equal(b.got.ok, true)
  assert.equal(b.net.room.guest, true)
  assert.equal(b.net.room.me, -1)
  await over(e, a)
  b.room.rematch()
  a.room.rematch()
  await e.run(0.5)
  assert.equal(b.net.room.players.length, 2)
  assert.equal(b.net.room.me, 1)
  a.room.configure({ late: false })
  a.room.start()
  await e.until(() => b.log.starts.at(-1)?.me === 1, 30)
  const c = await come(e, 'Cem', code)
  assert.equal(c.got.ok, false)
  assert.match(c.got.text, /race is on/)
  assert.deepEqual(e.failures, [])
})

test('open rooms are in a list, others are not', async () => {
  const e = short(evening({ seed: 36 }))
  const a = await host(e, 'Ana', { listed: true, seats: 2 })
  await host(e, 'Bob')
  const [c, d] = await people(e, 'Cem', 'Dia')
  const rows = await c.wait(c.net.rooms())
  assert.equal(rows.length, 1)
  assert.deepEqual(rows[0], {
    code: a.net.room.code,
    host: { name: 'Ana', skin: rows[0].host.skin, tag: a.net.me.tag },
    track: 3,
    laps: 2,
    rule: null,
    seats: 2,
    grid: 6,
    parts: 'own',
    people: 1,
    racing: false,
  })
  await c.wait(c.net.join({ kind: 'code', code: rows[0].code }))
  assert.equal((await d.wait(d.net.rooms())).length, 0, 'it is full')
  const late = await d.wait(d.net.join({ kind: 'code', code: rows[0].code }))
  assert.match(late.text, /full/)
})

test('a random circuit: known before the race, and another one after it', async () => {
  const e = short(evening({ seed: 37 }))
  const a = await host(e)
  a.room.configure({ random: true })
  await e.run(0.3)
  const { track, seed } = a.net.room
  assert.notEqual(track, 3)
  a.room.start()
  await over(e, a)
  assert.equal(a.log.starts[0].track.id, track)
  assert.equal(a.log.starts[0].desc.seed, seed, 'the forecast was right')
  a.room.rematch()
  await e.run(0.3)
  assert.notEqual(a.net.room.track, track)
  a.room.configure({ track: 7 })
  await e.run(0.3)
  assert.equal(a.net.room.track, 7)
  assert.equal(a.net.room.set.random, false)
})

test('the real simulation drives a public room of 30 and both clients agree after reconnecting', async () => {
  const most = capacity(game)
  assert.equal(most, 30)
  const e = evening({ look: { most } })
  const a = e.person({
    name: 'Lou',
    loadout: { kind: 'pebble', skin: 4, build: full('mud', 'v8') },
  })
  const b = e.person({ name: 'Sam', delay: 86 })
  await e.run(1)
  const { code } = await a.wait(
    a.net.host({ track: 0, seats: 30, grid: 30, listed: true, laps: 1 }),
  )
  assert.equal(a.net.room.most, 30)
  assert.equal((await b.wait(b.net.rooms()))[0].seats, 30)
  await b.wait(b.net.join({ code, kind: 'code' }))
  a.room.start()
  await e.until(() => b.log.starts.length && a.log.starts.length, 8)
  const [race] = b.log.starts
  assert.equal(race.race.cars.length, 30)
  assert.equal(race.players[0].loadout.kind, 'pebble')
  assert.equal(race.players[0].loadout.build.tire, 'mud')
  assert.equal(race.players[0].loadout.build.engine, 'v8')
  await e.run(6)
  b.sockets.at(-1).close()
  await e.until(() => b.net.state.link === 'on' && b.room.race?.tick > 600, 12)
  await e.until(() => a.log.ends.length && b.log.ends.length, 100)
  assert.equal(a.log.ends[0].results.length, 30)
  assert.deepEqual(b.log.ends[0].results, a.log.ends[0].results)
  for (const p of [a, b]) {
    assert.equal(p.room.metrics.corrections, 0)
    assert.deepEqual(p.log.errors, [])
  }
  assert.deepEqual(e.failures, [])
})

test('packets for a large field carry everybody', () => {
  const n = 30
  const sent = []
  let tick = 0
  const cars = Array.from({ length: n }, () => ({ finished: 0, place: 1 }))
  const sim = {
    cars,
    get tick() {
      return tick
    },
    step: () => tick++,
    save: () => new Uint8Array(4096),
  }
  const seats = cars.map((_, k) => ({ bot: k > 27, name: 'P' + k }))
  const race = streams({ sim, seats, round: 5, send: data => sent.push(data) })
  race.go(0)
  for (let k = 0; k < 28; k++) {
    const line = stream(REST)
    line.set(0, pack({ throttle: 1, steer: (k - 14) / 14 }))
    const out = writer().byte(6).byte(5)
    putSpan(out, line, 0, 260)
    assert.ok(race.take(k, out.done(), 1500))
  }
  race.step(2200)
  assert.equal(sent.length, 1)
  const src = reader(sent[0])
  assert.equal(src.byte(), 9)
  assert.equal(src.byte(), 5)
  const mask = src.int()
  assert.equal(mask, 2 ** 28 - 1 + 2 ** 30)
  for (let k = 0; k < 28; k++) {
    const [span, changes] = takeSpan(src, 0, REST)
    assert.equal(span, 260)
    assert.equal(changes[0][1], coarse(pack({ throttle: 1, steer: (k - 14) / 14 })))
  }
  assert.equal(src.int(), 240)
  src.word()
  assert.equal(src.left, 0)
})
