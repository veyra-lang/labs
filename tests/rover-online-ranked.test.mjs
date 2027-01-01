// A live page and server share the protocol. The tests use independent identities
// and virtual time, including the exact transition from the queue to the start.
import assert from 'node:assert/strict'
import test from 'node:test'
import { evening, TUNED } from './rover-online-kit.mjs'
import { full } from '../web/rover-pack/upgrades.mjs'
import { RULES } from '../web/rover-pack/arena.mjs'
import { READY_WINDOW } from '../web/rover-pack/match-rules.mjs'
import { store } from '../web/rover-server/store.mjs'
import { hashOf } from '../web/rover-server/hall.mjs'
const queue = p => p.wait(p.net.join({ ranked: true }))
const join = (p, code) => p.wait(p.net.join({ kind: 'code', code }))
const entrants = async e => {
  const a = e.person({
    name: 'Ana',
    loadout: { ...TUNED, skin: 3, kind: 'pebble', build: full('slick', 'v8') },
  })
  const b = e.person({ name: 'Ben', loadout: { kind: 'loaf', skin: 1 } })
  const other = e.person({ name: 'Liz' })
  await e.run(1)
  return [a, b, other]
}

test('ranked search waits for humans, rejects AFK starts and requires a new ready check after a dropout', async () => {
  const e = evening({ seed: 7 })
  const [a, b, other] = await entrants(e)
  const { code } = await queue(a)
  await e.run(36)
  assert.equal(a.net.room.searching, true)
  assert.equal(other.net.state.activity.queued, 1)
  assert.equal(a.log.starts.length, 0)
  a.room.ready()
  await e.run(0.3)
  assert.equal(a.net.room.players[0].ready, false)
  assert.equal((await queue(b)).code, code)
  assert.equal(a.net.room.confirming, true)
  a.room.ready()
  await e.run(READY_WINDOW / 1000 + 1)
  assert.equal(b.net.room, null)
  assert.equal(a.net.room.searching, true)
  assert.equal(a.net.room.players[0].ready, false)
  assert.equal(e.records.drivers({ limit: 6 }).total, 0)
  await queue(b)
  a.room.ready()
  b.room.ready()
  await e.run(0.4)
  assert.ok(!a.net.room.confirming && a.net.room.wait > 0)
  b.net.leave()
  await e.run(4)
  assert.ok(a.net.room.searching)
  assert.equal(a.log.starts.length, 0)
  assert.deepEqual(e.failures, [])
})

test('ranked races retain each installed kit without bots, award Elo once and publish both cards', async () => {
  const e = evening({ seed: 62 })
  const [a, b, other] = await entrants(e)
  await queue(a)
  const casual = await other.wait(other.net.join({ rival: true }))
  assert.notEqual(casual.code, a.net.room.code)
  await queue(b)
  a.room.ready()
  b.room.ready()
  await e.until(() => a.log.starts.length && b.log.starts.length, 10)
  const { players, desc } = a.log.starts[0]
  assert.equal(desc.ranked, true)
  assert.equal(players.length, 2)
  assert.deepEqual(
    players.map(s => s.loadout.kind),
    ['pebble', 'loaf'],
  )
  assert.deepEqual(players[0].loadout.build, full('slick', 'v8'))
  assert.equal(players[1].loadout.build.engine, 'electric')
  assert.deepEqual(desc.trims, ['garage', 'garage'])
  assert.ok(desc.laps >= 2)
  assert.notEqual(players[0].loadout.skin, players[1].loadout.skin)
  assert.deepEqual(players[0].loadout.damage.lost, ['lid'])
  await e.until(() => a.log.ends.length && b.log.ends.length, 310)
  assert.deepEqual(a.log.ends[0].results, b.log.ends[0].results)
  const card = await a.wait(a.net.player(a.net.me.tag))
  assert.equal(card.loadout.kind, 'pebble')
  assert.equal(card.loadout.build.engine, 'v8')
  assert.equal(card.history.length, 1)
  assert.equal(card.rated, 1)
  assert.equal(card.rating, a.net.me.rating)
  assert.equal(card.history[0].after, card.rating)
  assert.deepEqual(
    [a.net.me.rating, b.net.me.rating].sort((a, b) => a - b),
    [972, 1028],
  )
  assert.equal(card.total, 2)
  assert.equal(a.net.room.vote, null)
  assert.equal(other.log.starts.length, 0)
  assert.deepEqual(e.failures, [])
})

test('the same account cannot occupy a second seat and a reload can recover its disconnected seat', async () => {
  const e = evening()
  const key = 'same-browser'.padStart(40, 'k')
  const a = e.page({ key, name: 'Ana' }),
    b = e.page({ key, name: 'Ana' })
  await e.run(1)
  a.client.create({ seats: 2 })
  await e.run(0.5)
  const code = a.client.state.code
  b.client.join(code)
  await e.run(0.5)
  assert.match(b.log.errors.at(-1), /already in this room/)
  assert.equal(a.client.state.players.length, 1)
  const id = a.client.state.players[0].id
  a.cut()
  b.client.join(code)
  await e.run(0.2)
  assert.equal(b.client.state.players.length, 1)
  assert.equal(b.client.state.players[0].id, id)
  assert.equal(b.client.state.isHost, true)
  assert.deepEqual(e.failures, [])
})

test('room chat is scoped, rate limited, length limited and never includes a forged identity', async () => {
  const e = evening()
  const [a, b, c] = await entrants(e)
  const { code } = await a.wait(a.net.host({ listed: true }))
  await join(b, code)
  const lines = p => p.heard.filter(n => n.type === 'chat' && n.line)
  a.net.chat('  Привет\n  👋  ')
  a.net.chat(' ')
  a.net.chat('x'.repeat(161))
  await e.run(0.2)
  assert.equal(lines(b).length, 1)
  assert.equal(lines(b)[0].line.text, 'Привет 👋')
  assert.equal(lines(b)[0].line.name, 'Ana')
  for (let i = 0; i < 7; i++) a.net.chat('test ' + i)
  await e.run(0.2)
  assert.equal(lines(b).length, 4)
  assert.ok(a.heard.some(n => n.type === 'chat-limit'))
  assert.equal(lines(c).length, 0)
  await join(c, code)
  await e.run(0.4)
  const history = c.heard.find(n => n.type === 'chat' && n.history)
  assert.equal(history.history.length, 4)
  c.net.chat('', 'bonk')
  c.net.chat('', '__proto__')
  c.net.chat('spoof', 'no_such_sticker')
  c.net.chat('', { name: 'sus' })
  await e.run(0.3)
  assert.equal(lines(b).length, 5)
  assert.equal(lines(b).at(-1).line.sticker, 'bonk')
  assert.equal(lines(b).at(-1).line.text, 'BONK!')
  c.net.leave()
  await e.run(2)
  b.net.chat('<b>hello</b>')
  await e.run(0.3)
  assert.equal(lines(a).at(-1).line.text, '<b>hello</b>')
  assert.equal(lines(c).length, 1)
  assert.deepEqual(e.failures, [])
})

test('only ranked finishes change Elo. History is bounded, survives reopening and is removed with the driver', () => {
  const s = store(':memory:', { rules: RULES })
  const players = ['Ana', 'Bob'].map(n => s.create(hashOf(n), n))
  const rows = players.map((p, k) => ({
    player: p.id,
    place: k + 1,
    time: 50 + k,
    rover: 'courier',
  }))
  s.finished({ track: 2, rows })
  assert.equal(s.profile(players[0].id).rated, 0)
  for (let i = 0; i < 21; i++) s.finished({ track: i, rows, ranked: true })
  const card = s.profile(players[0].id)
  assert.equal(card.rated, 21)
  assert.equal(card.rankedWins, 21)
  assert.equal(card.streak, 21)
  assert.equal(card.rank, 1)
  assert.equal(card.history.length, 17)
  assert.ok(card.peak >= card.rating)
  assert.equal(card.history[0].track, 20)
  assert.equal(card.history[0].grid, 2)
  assert.equal(card.history[16].ranked, 0)
  s.erase(players[0].id)
  for (const table of ['driver_cards', 'finishes'])
    assert.equal(
      s.db.prepare('SELECT count(*) n FROM ' + table + ' WHERE player=?').get(players[0].id).n,
      0,
    )
  s.close()
})

// Complete the normal handshake, match, ready check and results protocol.
// Only the driving part of a long run of rematches is shortened.
function rankedEvening(t) {
  const e = evening({ seed: 62 })
  t.after(() => {
    e.lobby.cutAll()
    e.records.close()
  })
  return e
}

async function rankedFinish(e, drivers, impact, seconds) {
  await e.until(() => drivers.every(p => p.net.room?.confirming), 20)
  const events = drivers.map(p => p.log.ends.length)
  for (const p of drivers) {
    assert.equal(p.net.room.ranked, true)
    assert.equal(p.net.room.impact, impact, 'the driver sees the weight before accepting')
    assert.equal(p.net.room.players.length, drivers.length)
    p.room.ready()
  }
  await e.until(() => drivers.every((p, i) => p.log.ends.length > events[i]), seconds)
  const [a, ...others] = drivers
  const rows = a.heard.filter(event => event.type === 'results').at(-1).rows
  for (const p of others) {
    assert.deepEqual(rows, p.heard.filter(event => event.type === 'results').at(-1).rows)
    assert.deepEqual(a.log.ends.at(-1).results, p.log.ends.at(-1).results)
  }
  assert.equal(rows.length, drivers.length)
  assert.ok(
    rows.every(r => !Object.hasOwn(r, 'weights')),
    'internal pair identifiers stay on the server',
  )
  return rows
}

test('ranked rematches pay full, half, then no Elo for the same pair in either seat order', async t => {
  const e = rankedEvening(t)
  const [a, b, other] = await entrants(e)
  e.races.open = ({ seats }, on) => {
    let live = true
    return {
      take() {},
      welcome() {},
      close() {
        live = false
      },
      go(at) {
        e.w.at(at + 2000, () => {
          if (!live) return
          const order = ['Ana', 'Liz', 'Ben']
          const result = seats
            .map(({ name }, index) => ({ index, name }))
            .sort((x, y) => order.indexOf(x.name) - order.indexOf(y.name))
          on.over(
            result.map((r, k) => ({
              ...r,
              place: k + 1,
              finished: 60 + k,
              bestLap: 30,
              competed: true,
            })),
          )
        })
      },
    }
  }
  await queue(a)
  await queue(b)
  let expected = 1000
  for (const [k, weight] of [1, 1, 1, 0.5, 0.5, 0].entries()) {
    if (k) for (const p of k % 2 ? [b, a] : [a, b]) p.room.rematch()
    const [winner, loser] = await rankedFinish(e, [a, b], weight, 25)
    assert.equal(winner.player, a.log.starts.at(-1).me)
    assert.equal(loser.player, b.log.starts.at(-1).me)
    const before = expected
    // K=56 for the first ten placements. Work in unrounded ratings.
    expected += (56 * weight) / (1 + 10 ** ((2 * before - 2000) / 400))
    if (weight) {
      assert.deepEqual([winner.before, winner.after], [Math.round(before), Math.round(expected)])
      assert.deepEqual(
        [loser.before, loser.after],
        [Math.round(2000 - before), Math.round(2000 - expected)],
      )
      for (const row of [winner, loser]) {
        assert.equal(!!row.reduced, weight === 0.5)
        assert.equal(row.rated, k + 1)
        assert.equal(row.noElo, undefined)
      }
    } else {
      for (const row of [winner, loser]) {
        assert.equal(row.noElo, 'repeat')
        assert.equal(row.after, undefined)
      }
    }
    assert.equal(a.net.me.rating, Math.round(expected))
    assert.equal(b.net.me.rating, Math.round(2000 - expected))
  }
  assert.equal(new Set(a.log.starts.map(s => s.me)).size, 2, 'the winner used both seats')
  for (const p of [a, b]) {
    const card = await p.wait(p.net.player(p.net.me.tag))
    assert.equal(card.rated, 5)
    assert.equal(card.history.length, 5)
    assert.equal(card.rankedWins, p === a ? 5 : 0)
    assert.equal(card.rating, p.net.me.rating)
  }
  // With a third entrant only the two new pairings should count.
  a.room.rematch()
  b.room.rematch()
  await e.until(() => a.net.room?.confirming && b.net.room?.confirming, 20)
  await queue(other)
  const rows = await rankedFinish(e, [a, b, other], 1, 25)
  const winner = rows.find(row => row.player === a.log.starts.at(-1).me)
  expected += 28 / (1 + 10 ** ((expected - 1000) / 400))
  assert.equal(winner.after, Math.round(expected))
  assert.equal(winner.rated, 6)
  assert.equal(rows.find(row => row.player === other.log.starts.at(-1).me).rated, 1)
  assert.ok(rows.every(r => !r.reduced && !r.noElo))

  // A fresh queue outside the fifteen-minute window restores full Elo.
  for (const p of [a, b, other]) p.net.leave()
  await e.run(15 * 60 + 1)
  await queue(b)
  await queue(a)
  const [next] = await rankedFinish(e, [a, b], 1, 25)
  assert.equal(next.before, Math.round(expected))
  assert.equal(next.after, Math.round(expected + 56 / (1 + 10 ** ((2 * expected - 2000) / 400))))
  assert.equal(next.rated, 7)
  assert.equal(next.reduced, undefined)
  assert.equal(next.noElo, undefined)
  assert.deepEqual(e.failures, [])
})

test('a connected but parked ranked opponent cannot give the finisher Elo', async t => {
  const e = rankedEvening(t)
  const driver = e.person({ name: 'Ana' })
  const parked = e.person({ name: 'Ben', drive: () => ({ throttle: 0, steer: 0, brake: 0 }) })
  await e.run(1)
  await queue(parked)
  await queue(driver)
  const rows = await rankedFinish(e, [driver, parked], 1, 410)
  const [winner, afk] = driver.log.ends[0].results
  assert.equal(winner.index, driver.log.starts[0].me)
  assert.ok(winner.finished > 0 && winner.competed)
  assert.equal(afk.index, parked.log.starts[0].me)
  assert.equal(afk.dnf, true)
  assert.equal(afk.helped, false, 'the parked driver kept sending inputs')
  assert.equal(afk.competed, false)
  assert.ok(afk.progress < 25)
  for (const row of rows) {
    assert.equal(row.noElo, 'inactive')
    assert.equal(row.after, undefined)
  }
  for (const p of [driver, parked]) {
    const card = await p.wait(p.net.player(p.net.me.tag))
    assert.equal(card.rating, 1000)
    assert.equal(card.rated, 0)
    assert.equal(card.rankedWins, 0)
    assert.equal(card.streak, 0)
    assert.deepEqual(card.history, [])
    assert.deepEqual(p.log.errors, [])
  }
  assert.equal(e.records.drivers({ limit: 6 }).total, 0)
  assert.deepEqual(e.failures, [])
})
