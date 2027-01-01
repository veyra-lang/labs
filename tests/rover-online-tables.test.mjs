// The tables: drivers by rating, the records of all circuits, friends and their rooms.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { RULES, loadout, trial } from '../web/rover-pack/arena.mjs'
import { full } from '../web/rover-pack/upgrades.mjs'
import { hashOf } from '../web/rover-server/hall.mjs'
import { frames, streams } from '../web/rover-server/races.mjs'
import { store } from '../web/rover-server/store.mjs'
import { TUNED, evening, game, lap } from './rover-online-kit.mjs'

const rows = p =>
  p.map(({ player, place }) => ({ player, place, time: 60 + place, rover: 'courier' }))
/** Races of these players, always with the same end. */
const race = (s, times, ...order) => {
  for (let k = 0; k < times; k++)
    s.finished({
      track: 3,
      ranked: true,
      whole: true,
      rows: rows(order.map((p, i) => ({ player: p.id, place: i + 1 }))),
    })
}
const crowd = (s, ...names) => names.map(n => s.create(hashOf(n.padStart(40, 'k')), n))

test('drivers: by rating, with a division first, and nobody without a race', () => {
  const s = store(':memory:', { rules: RULES })
  const [a, b, c, d, idle] = crowd(s, 'Ana', 'Bob', 'Cat', 'Dan', 'Eve')
  race(s, 6, a, b, c)
  race(s, 1, d, c) // one lucky race is not the top of the table
  race(s, 1, idle) // alone with bots: no rating
  const all = s.drivers({ limit: 50 })
  assert.deepEqual(
    all.rows.map(r => r.name),
    ['Ana', 'Bob', 'Cat', 'Dan'],
  )
  assert.deepEqual(
    all.rows.map(r => r.rank),
    [1, 2, 3, 4],
  )
  assert.equal(all.total, 4)
  assert.equal(all.me, null)
  assert.ok(all.rows[0].division && all.rows[3].division === null)
  assert.ok(all.rows[3].rating > all.rows[2].rating)
  assert.equal(all.rows[0].wins, 6)
  assert.equal(JSON.stringify(all).includes('look'), false, 'only what a table shows')
  // The own line, also when it is not on this page.
  for (const [k, p] of [a, b, c, d].entries())
    assert.equal(s.drivers({ player: p.id, limit: 1 }).me.rank, k + 1)
  assert.equal(s.drivers({ player: idle.id, limit: 5 }).me, null)
  assert.deepEqual(
    s.drivers({ player: d.id, limit: 2, around: true }).rows.map(r => r.name),
    ['Cat', 'Dan'],
  )
  assert.deepEqual(
    s.drivers({ limit: 2, offset: 1 }).rows.map(r => r.rank),
    [2, 3],
  )
  s.close()
})

test('a long table: every place is counted once and the index does the work', () => {
  const s = store(':memory:', { rules: RULES })
  const n = 400
  const list = crowd(s, ...Array.from({ length: n }, (_, k) => 'P' + k))
  const put = s.db.prepare('UPDATE players SET rated = ?, rating = ? WHERE id = ?')
  // Many with the same rating.
  list.forEach((p, k) => put.run(1 + (k % 9), 900 + (k % 40) * 10, p.id))
  const seen = []
  for (let offset = 0; offset < n; offset += 50) seen.push(...s.drivers({ limit: 50, offset }).rows)
  assert.equal(new Set(seen.map(r => r.id)).size, n)
  for (const r of seen.filter((_, k) => k % 37 === 0))
    assert.equal(s.drivers({ player: r.id, limit: 1 }).me.rank, r.rank)
  const how = s.db
    .prepare(
      'EXPLAIN QUERY PLAN SELECT * FROM players WHERE rated > 0 ORDER BY (rated < 5), (-rating), id LIMIT 50',
    )
    .all()
  assert.ok(
    how.some(r => /player_order/.test(r.detail)),
    JSON.stringify(how),
  )
  assert.ok(!how.some(r => /TEMP B-TREE/.test(r.detail)), JSON.stringify(how))
  s.close()
})

test('a file of the server before opens with everything in it', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rover-file-'))
  const file = path.join(dir, 'rally.db')
  try {
    const s = store(file, { rules: RULES, print: 'old' })
    const [a, b] = crowd(s, 'Ana', 'Bob')
    race(s, 5, a, b)
    s.record({
      player: a.id,
      kind: 'lap',
      track: 7,
      laps: 1,
      time: 31.5,
      loadout: { kind: 'pip' },
      inputs: new Uint8Array([1, 2, 3]),
    })
    s.follow(a.id, b.id, true)
    s.setRecovery(b.id, hashOf('code'))
    s.publish({ player: b.id, name: 'Ring', plan: { a: 1 }, region: 2, length: 210 })
    s.close()
    // As version 2.0 left it: the same tables, without what came later.
    const db = new DatabaseSync(file)
    db.exec(
      'DROP TABLE finishes; DROP TABLE driver_cards; DROP INDEX player_order; PRAGMA user_version=2;',
    )
    const tables = db
      .prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")
      .all()
    const dump = d => tables.map(({ name }) => [name, d.prepare(`SELECT * FROM "${name}"`).all()])
    const before = dump(db)
    assert.ok(before.filter(([, all]) => all.length).length >= 7)
    db.close()
    const t = store(file, { rules: RULES, print: 'new' })
    assert.deepEqual(dump(t.db), before)
    assert.equal(t.db.prepare('PRAGMA user_version').get().user_version, 5)
    assert.equal(t.db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok')
    assert.equal(t.drivers({ limit: 5 }).rows[0].name, 'Ana')
    t.close()
    // And once more: the step runs once.
    const u = store(file, { rules: RULES })
    assert.deepEqual(dump(u.db), before)
    u.close()
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('records: the best lap of every circuit, of all time and of this week, and the own places', async () => {
  const e = evening()
  const a = e.person({ name: 'Ana' })
  const b = e.person({ name: 'Bob' })
  await e.run(1)
  assert.deepEqual(await a.wait(a.net.records()), { rows: [], mine: [] })
  assert.equal(a.net.me, null)
  const c = e.person({ name: 'Cat' })
  await e.run(1)
  const self = await c.wait(c.net.self())
  assert.equal(self.name, 'Cat')
  assert.equal(c.net.me.tag, self.tag, 'the page hears its tag at once')
  await e.run(11)
  await a.wait(a.net.submit(lap({ track: 1 })))
  await b.wait(b.net.submit(lap({ track: 1, hold: 0.9 })))
  await b.wait(b.net.submit(lap({ track: 4 })))
  const got = await b.wait(b.net.records())
  assert.deepEqual(
    got.rows.map(r => [r.track, r.name, r.drivers]),
    [
      [1, 'Ana', 2],
      [4, 'Bob', 1],
    ],
  )
  assert.deepEqual(
    got.mine.map(m => m.slice(0, 2)),
    [
      [1, 2],
      [4, 1],
    ],
  )
  assert.equal((await b.wait(b.net.records({ span: 'week' }))).rows.length, 2)
  assert.deepEqual(e.failures, [])
})

test('friends: a division, who added me, and a room only for those who may know it', async () => {
  const e = evening()
  const [a, b, c] = ['Ana', 'Bob', 'Cat'].map(name => e.person({ name }))
  await e.run(1)
  for (const [k, p] of [a, b, c].entries())
    await p.wait(p.net.submit(lap({ track: 1, hold: 1 - k / 20 })))
  await a.wait(a.net.follow(b.net.me.tag))
  assert.deepEqual(
    (await b.wait(b.net.fans())).map(f => f.name),
    ['Ana'],
  )
  assert.deepEqual(await a.wait(a.net.fans()), [])
  assert.deepEqual(await a.wait(a.net.friends()), [])
  await b.wait(b.net.friendship(a.net.me.tag, 'accept'))
  const { code } = await b.wait(b.net.host({ track: 5, laps: 1, fill: false, equal: true }))
  const seen = async () => (await a.wait(a.net.friends()))[0]
  assert.equal((await seen()).room, undefined, 'a private room stays private')
  // On the list it is no secret.
  b.room.configure({ listed: true })
  await e.run(0.5)
  assert.deepEqual((await seen()).room, { code, track: 5 })
  b.room.configure({ listed: false })
  await e.run(0.5)
  assert.equal((await seen()).room, undefined)
  // An invitation-only room doesn't expose its code, even to mutual friends.
  await b.wait(b.net.follow(a.net.me.tag))
  assert.equal((await seen()).room, undefined)
  assert.deepEqual(await b.wait(b.net.fans()), [])
  // No place left.
  b.room.configure({ seats: 2, listed: true })
  await c.wait(c.net.join({ kind: 'code', code }))
  await e.run(0.5)
  assert.equal((await seen()).room, undefined)
  assert.equal((await seen()).online, true)
  assert.deepEqual(e.failures, [])
})

test('the table after a race has the time of every bot, though people do not wait for them', () => {
  for (const make of [streams, frames]) {
    const own = loadout({ ...TUNED, build: full() })
    const players = Array.from({ length: 6 }, (_, k) => (k === 3 ? own : loadout({})))
    const desc = { ...trial({ track: 0, laps: 3, loadout: own, seed: 7, skill: 0.2 }), players }
    const race = make({
      sim: game.race({ ...desc, mode: 'race' }),
      seats: players.map((_, k) => ({ bot: k !== 3, name: 'R' + k })),
      round: 1,
      send() {},
    })
    race.go(0)
    let now = 0
    let calls = 0
    let ended = 0
    while (!race.over && now < 200000) {
      now += 7
      const before = race.tick
      race.step(now)
      if (race.tick === before && now > 5000) calls++
      ended = race.tick
    }
    const rows = race.results()
    const first = rows.find(r => r.index === 3)
    assert.ok(race.over)
    assert.ok(first.finished > 0)
    assert.ok(
      rows.every(r => r.finished > 0 && !r.dnf),
      JSON.stringify(rows.map(r => r.finished)),
    )
    for (let k = 1; k < 6; k++) assert.ok(rows[k].finished >= rows[k - 1].finished)
    // The race on the pages ends soon after the person, not after the last bot.
    assert.ok(ended / 120 < first.finished + 2, `${ended / 120} ${first.finished}`)
    assert.ok(rows[5].finished > ended / 120, 'the last bot was still on the road')
    assert.ok(race.welcome({}).length > 0)
  }
})
