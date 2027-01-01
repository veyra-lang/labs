import assert from 'node:assert/strict'
import test from 'node:test'
import { DAILY_GRID, DAILY_RIVALS, DAY, SKIES, daily, dayKit } from '../web/rover-pack/calendar.mjs'
import { FIRST_GP, COURSE_COUNT } from '../web/rover-pack/course/catalog.mjs'
import { full, plain } from '../web/rover-pack/upgrades.mjs'
import { dailyRelay, readDayPoint } from '../web/rover-server/daily-relay.mjs'
import { evening, game, lap } from './rover-online-kit.mjs'

test('the daily rotation keeps historical records on the original circuit, then offers every track as a non-contact trial', () => {
  assert.deepEqual(daily(20819, COURSE_COUNT), {
    day: 20819,
    track: 35,
    sky: 'aurora',
    rule: 'two',
    laps: 2,
    loaner: -1,
  })
  for (let i = 1; i < 31; i++)
    assert.deepEqual(daily(DAILY_GRID - i, COURSE_COUNT), daily(DAILY_GRID - i, 51))
  const deck = Array.from({ length: COURSE_COUNT }, (_, i) => daily(DAILY_GRID + i, COURSE_COUNT))
  assert.equal(new Set(deck.map(d => d.track)).size, COURSE_COUNT)
  for (const d of deck) {
    assert.equal(d.loaner, -1)
    assert.notEqual(d.rule, 'survival')
    if (d.track >= FIRST_GP) {
      assert.equal(d.sky, null)
      assert.equal(d.laps, 1)
    } else assert.ok(SKIES[d.sky])
  }
})

test('the daily kit keeps the chosen rover and appearance while normalising all performance parts', () => {
  const d = daily(DAILY_GRID, game.list.length)
  const own = {
    kind: 'pebble',
    skin: 3,
    flag: { ink: 'sky' },
    damage: { hits: 12 },
    build: { ...full('slick', 'v8'), module: 'surprise' },
  }
  const road = game.track(d)
  const event = dayKit(d, own, road)
  assert.equal(event.kind, own.kind)
  assert.equal(event.skin, 3)
  assert.deepEqual(event.flag, own.flag)
  assert.equal(event.damage, undefined)
  assert.equal(event.build.module, undefined)
  assert.equal(own.build.module, 'surprise')
  assert.deepEqual(event.build, dayKit(d, { kind: 'pip', skin: 2, build: plain() }, road).build)
})

test('daily records are reconstructed from input with event tuning and a retry never counts twice', async () => {
  const e = evening({ from: DAILY_GRID * DAY + 180000 })
  const a = e.person({ name: 'Sam' })
  await e.run(1)
  const d = daily(DAILY_GRID, game.list.length)
  const own = { kind: 'pebble', skin: 2, build: full('slick', 'v8') }
  const real = dayKit(d, own, game.track(d))
  const run = { ...lap({ ...d, loadout: real, mode: 'daily' }), daily: d.day, loadout: own }
  assert.equal((await a.wait(a.net.submit({ ...run, time: run.time - 0.25 }))).why, 'time')
  assert.equal((await a.wait(a.net.submit({ ...run, track: d.track + 1 }))).why, 'day')
  assert.equal((await a.wait(a.net.submit({ ...run, daily: d.day + 1 }))).why, 'day')
  const got = await a.wait(a.net.submit(run))
  assert.ok(got.ok)
  assert.equal(got.rank, 1)
  const copy = await a.wait(a.net.submit(run))
  assert.equal(copy.best, false)
  const board = await a.wait(a.net.board({ daily: d.day }))
  assert.equal(board.total, 1)
  assert.equal(board.me.kind, 'pebble')
  assert.equal(board.live, 0)
  assert.equal(
    e.records.db.prepare('SELECT count FROM drives WHERE player=?').get(a.net.me.id).count,
    1,
  )
  assert.equal(e.records.drivers({ limit: 50 }).total, 0)
  assert.ok((await a.wait(a.net.ghost(board.me.ghost))).path.length > 100)
  assert.deepEqual(e.failures, [])
  e.records.close()
})

test('the visual relay sends only peers from today and never creates a race, record or Elo change', async () => {
  const e = evening({ from: DAILY_GRID * DAY + 360000 })
  const a = e.person({ name: 'Ada' }),
    b = e.person({ name: 'Sam' }),
    c = e.person({ name: 'Observer' })
  await e.run(1)
  const d = daily(DAILY_GRID, game.list.length)
  const point = { day: d.day, track: d.track, skin: 1, kind: 2, pose: [60, 500, 0, 0, 15, 0, 0] }
  const live = p => p.heard.filter(m => m.type === 'day-live')
  assert.ok(a.net.dayCast({ ...point, name: 'Spoofed' }))
  b.net.dayCast({ ...point, day: d.day - 1 })
  c.net.dayCast({ ...point, pose: [0, 1e14, 0, 0, 0, 0, 0] })
  await e.run(0.5)
  assert.equal(e.lobby.dayCount(d.day), 1)
  assert.equal(b.net.me, null)
  assert.equal(c.net.me, null)
  b.net.dayCast({ ...point, kind: 3 })
  await e.run(0.5)
  assert.deepEqual(
    live(b)[0].roster.map(row => row[1]),
    ['Ada', 'Sam'],
  )
  assert.deepEqual(live(a).at(-1).frame, live(b).at(-1).frame)
  assert.equal(live(c).length, 0)
  const table = await c.wait(c.net.board({ daily: d.day }))
  assert.equal(table.live, 2)
  assert.equal(table.total, 0)
  assert.equal(e.lobby.running, 0)
  assert.equal(e.records.drivers({ limit: 50 }).total, 0)
  b.net.dayCast({ leave: true })
  await e.run(0.5)
  assert.equal(e.lobby.dayCount(d.day), 1)
  await e.run(3)
  assert.equal(e.lobby.dayCount(d.day), 0)
  assert.deepEqual(e.failures, [])
  e.records.close()
})

test('the server accepts ordinary driving and restarts but drops floods, impossible motion and malformed poses', () => {
  const road = game.track({ track: 0 })
  const pose = [300, 1500, 10, 5, 50, 0, 0]
  const a = readDayPoint(pose, road, null, 1000)
  assert.ok(a)
  assert.ok(readDayPoint([330, 1660, 12, 2, 60, 0, 0], road, a, 1250))
  assert.ok(readDayPoint([0, 0, 0, 0, 0, 0, 0], road, a, 1250))
  assert.ok(!readDayPoint(pose, road, a, 1001))
  assert.ok(!readDayPoint([330, 9000, 0, 0, 0, 0, 0], road, a, 1250))
  assert.ok(!readDayPoint([330, 1800, 1150, 0, 0, 0, 0], road, a, 1250))
  for (const bad of [
    [],
    null,
    {},
    [0],
    ['0', 0, 0, 0, 0, 0, 0],
    [1, 0, 0, 0, NaN, 0, 0],
    [1, 0, 0, 2 ** 31, 0, 0, 0],
  ])
    assert.equal(readDayPoint(bad, road, a, 1500), undefined)
})

test('101 simultaneous daily drivers share one bounded frame, duplicate tabs are ignored and overflow gets another group', () => {
  const d = daily(DAILY_GRID, game.list.length)
  const relay = dailyRelay({
    world: game,
    date: () => d.day * DAY,
    need: c => c.player,
    busy: () => false,
    put: (c, m) => c.got.push(m),
  })
  const person = id => ({
    id,
    open: true,
    key: true,
    same: true,
    version: 2,
    wire: { late: 0 },
    got: [],
    player: { id, name: 'Driver' + id, tag: 'P' + String(id).padStart(4, '0') },
  })
  const all = Array.from({ length: DAILY_RIVALS + 1 }, (_, i) => person(i + 1))
  const send = (c, i) =>
    relay.receive(
      c,
      {
        day: d.day,
        track: d.track,
        skin: i % 8,
        kind: i % 9,
        pose: [i * 5, i * 60, 0, 0, 0, 0, 0],
      },
      1000,
    )
  all.forEach(send)
  const extra = person(204),
    duplicate = person(1)
  send(extra, 4)
  send(duplicate, 3)
  relay.step(1000)
  const frame = JSON.parse(all[0].got[0]).event
  assert.equal(frame.roster.length, 101)
  assert.equal(frame.frame.length, 101)
  assert.equal(new Set(frame.roster.map(p => p[0])).size, 101)
  assert.ok(all.every(c => c.got[0] === all[0].got[0]))
  assert.equal(JSON.parse(extra.got[0]).event.frame.length, 1)
  assert.equal(duplicate.got.length, 0)
  all[1].wire.late = 6e4
  relay.step(1250)
  assert.equal(all[1].got.length, 1)
  assert.equal(JSON.parse(all[0].got[1]).event.roster, undefined)
  assert.ok(Buffer.byteLength(all[0].got[1]) < 4096)
  relay.step(4000)
  assert.equal(relay.count(d.day), 0)
})
