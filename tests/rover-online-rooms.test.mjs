// Public rooms: a circuit of one's choice, and the vote for the next one.
import assert from 'node:assert/strict'
import test from 'node:test'
import { plan as builtIn } from '../web/rover-pack/course/plans.mjs'
import { LONG, SOLO, VOTE } from '../web/rover-server/hall.mjs'
import { evening, game, humans, lap } from './rover-online-kit.mjs'

const quick = (p, wish) => p.net.join({ kind: 'quick', ...(wish === undefined ? {} : { wish }) })
const people = async (e, ...names) => {
  const list = names.map(name => e.person({ name }))
  await e.run(1)
  return list
}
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
