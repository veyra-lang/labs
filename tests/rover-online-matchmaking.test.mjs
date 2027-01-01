// Virtual evenings exercise real protocol clients, the real race model and
// disposable local databases only. No wall-clock or internet dependencies.
import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { evening, game, TUNED } from './rover-online-kit.mjs'
import { RULES } from '../web/rover-pack/arena.mjs'
import { COURSE_COUNT, maxLaps, RACE_METRES } from '../web/rover-pack/course/catalog.mjs'
import {
  AREAS,
  WIDEN,
  area,
  eligible,
  options,
  rankedLaps,
  limits,
  READY_WINDOW,
} from '../web/rover-pack/match-rules.mjs'
import { addVehicle, collection } from '../web/rover-pack/collection.mjs'
import { blank } from '../web/rover-pack/driver.mjs'
import { career } from '../web/rover-pack/progress/model.mjs'
import { spec, full, TIRES } from '../web/rover-pack/upgrades.mjs'
import { briefing, entrant, fit, ticket } from '../web/rover-server/matchmaker.mjs'
import { WINDOW } from '../web/rover-server/rematches.mjs'
import { rate, result, project } from '../web/rover-server/rating.mjs'
import { store } from '../web/rover-server/store.mjs'

function server(t, settings) {
  const e = evening({ seed: 44, ...settings })
  t.after(() => {
    e.lobby.cutAll()
    e.records.close()
    assert.deepEqual(e.failures, [])
  })
  return e
}
const queue = (p, ranked = true, match = {}) =>
  p.wait(p.net.join({ kind: 'quick', rival: true, ranked, match }))
const field = (n = 2) =>
  Array.from({ length: n }, (_, i) => ({
    player: i + 1,
    rating: 1000,
    place: i + 1,
    rated: 0,
    played: 0,
  }))
const trials = (e, n = 2) =>
  Array.from({ length: n }, (_, i) =>
    e.person({ name: ['Ana', 'Ben', 'Cem', 'Duke', 'Eve', 'Fred'][i] }),
  )

test('every selectable group offers a 2 or 3 lap ranked event in the replay budget, including weather and real surfaces', () => {
  const groups = new Set()
  for (let track = 0; track < COURSE_COUNT; track++) {
    const laps = rankedLaps(track)
    assert.ok(eligible(track, false))
    assert.equal(eligible(track, true), !!laps)
    if (!laps) continue
    groups.add(area(track))
    assert.ok(laps >= 2 && laps <= 3 && laps <= maxLaps(track))
    const room = { settings: { track, laps }, seed: track + 30 }
    const brief = briefing(game, room)
    const road = game.track({ rules: RULES, track })
    assert.equal(brief.metres, Math.round(road.length * laps))
    assert.ok(brief.metres <= RACE_METRES)
    assert.ok(
      brief.surface && brief.forecast && brief.tires.every(id => TIRES.some(t => t.id === id)),
    )
    assert.equal(briefing(game, room), brief)
  }
  assert.deepEqual(
    [...groups].sort(),
    AREAS.map(a => a.bit),
  )
  assert.equal(rankedLaps(60), 0)
  assert.equal(rankedLaps(70), 0)
  assert.equal(rankedLaps(-1), 0)
  assert.equal(rankedLaps(COURSE_COUNT), 0)
})

test('mutual Elo and ping limits start narrow, widen on time and ignore builds and soft client estimates', () => {
  const close = options({ zones: 7, priority: 'close', fill: true }, true)
  assert.equal(close.fill, false)
  assert.equal(options({ zones: 16 }).zones, 15)
  assert.deepEqual(limits(close, 0), { elo: 80, ping: 100 })
  assert.deepEqual(limits(close, 10 * WIDEN), { elo: 160, ping: 260 })
  const t = (rating, ping, search = close, ms = 0, loadout) =>
    ticket({ line: { wire: { latency: ping }, rtt: 1 }, search, rating, since: 0, loadout }, ms)
  const a = t(1000, 15),
    b = t(1090, 40, options())
  assert.equal(fit(a, b), Infinity)
  assert.equal(fit(b, a), Infinity)
  assert.equal(fit(t(1000, null), b), Infinity)
  assert.equal(fit(t(1000, 1), t(1000, 102)), Infinity)
  assert.ok(Number.isFinite(fit(t(1000, 15, close, WIDEN), b)))
  assert.equal(fit(t(1000, 10, close, WIDEN), b), fit(t(1000, 10, close, WIDEN, TUNED), b))
  assert.equal(fit(t(1000, 114, options({ lowPing: true })), t(1000, 121)), Infinity)
  assert.equal(fit(t(1000, 121, options({ lowPing: true })), t(1000, 119)), Infinity)
  assert.equal(fit(t(1000, 119, options({ lowPing: true })), t(1000, 120)), 1 / 150)
  assert.equal(
    fit(t(1000, 25, close, 500000), t(1161, 25, options({ priority: 'open' }), 500000)),
    Infinity,
  )
})

test('Quick Play never starts solo, keeps opt-in bot fill separate, changes filters and never charges Elo', async t => {
  const e = server(t)
  const [a, b, c, d] = trials(e, 4)
  await e.run(1)
  await queue(a, false, { zones: 4, fill: false })
  await queue(b, false, { zones: 4, fill: true })
  await queue(c, false, { zones: 8, fill: false })
  await e.run(16)
  assert.equal(d.net.state.activity.casual, 3)
  for (const x of [a, b, c]) assert.ok(x.net.room.searching && !x.log.starts.length)
  c.room.refine({ zones: 4, fill: false })
  await e.until(() => !a.net.room.searching, 3)
  assert.equal(a.net.room.code, c.net.room.code)
  assert.notEqual(a.net.room.code, b.net.room.code)
  await queue(d, false, { zones: 4, fill: true })
  await e.until(() => [a, b, c, d].every(p => p.log.starts.length), 10)
  for (const [p, n] of [
    [a, 2],
    [b, 6],
    [c, 2],
    [d, 6],
  ]) {
    const { desc, players, plan } = p.log.starts[0]
    assert.equal(players.length, n)
    assert.equal(players.filter(s => !s.bot).length, 2)
    assert.equal(area(desc.track), 4)
    assert.equal(plan.ranked, false)
    assert.equal(plan.quick, true)
  }
  await e.until(() => [a, b, c, d].every(p => p.log.ends.length), 420)
  for (const p of [a, b, c, d]) {
    assert.equal(p.net.me.rated, 0)
    assert.equal(p.net.me.rating, 1000)
    assert.ok(p.heard.find(h => h.type === 'results').rows.every(row => !row.elo))
  }
})

test('waiting drivers can match after mutual widening, but no third driver can bypass one member’s limit', async t => {
  const e = server(t)
  const people = trials(e, 3)
  await e.run(1)
  const names = ['Aurora', 'Birch', 'Cedar']
  for (const [i, p] of people.entries()) {
    await p.wait(p.net.rename(names[i]))
    e.records.db
      .prepare('UPDATE players SET rating=? WHERE name=?')
      .run([1090, 1000, 1180][i], names[i])
    p.sockets.at(-1).close()
  }
  await e.run(5)
  await e.until(() => people.every(p => p.net.state.link === 'on'))
  for (const p of people) await queue(p, true, { priority: 'close' })
  assert.equal(new Set(people.map(p => p.net.room.code)).size, 3)
  await e.run(11)
  assert.ok(people.every(p => p.net.room.searching))
  await e.run(2)
  const matched = people.filter(p => p.net.room.confirming)
  assert.equal(matched.length, 2)
  assert.equal(matched[0].net.room.players.length, 2)
  assert.ok(people.find(p => p.net.room.searching))
  const ids = matched.map(p => p.net.me.rating)
  assert.ok(Math.abs(ids[0] - ids[1]) <= 100)
})

test('ranked setup persists across reconnect, resets readiness and keeps all owned hardware on both simulations', async t => {
  const e = server(t)
  const original = { ...TUNED, build: { ...full('mud', 'v8'), module: 'launch' } }
  const a = e.person({
    name: 'Ana',
    loadout: original,
    vehicle: { id: 'pebble', tires: ['mud', 'road', 'studs'] },
  })
  const b = e.person({ name: 'Ben', loadout: { kind: 'goose', build: { tire: 'road' } } })
  await e.run(1)
  await queue(a, true, { zones: 4 | 8 })
  await queue(b, true, { zones: 4 })
  await e.run(0.2)
  assert.equal(area(a.net.room.track), 4)
  assert.deepEqual(a.net.room.match.setup, { frame: 'garage', tire: 'mud' })
  assert.equal(a.net.room.match.verified, false)
  assert.equal(b.net.room.match.vehicle, 'goose')
  assert.ok(a.net.room.match.brief.tires.includes('studs'))
  assert.ok(!b.net.room.match.brief.tires.includes('studs'))
  a.room.tune({ frame: 'sprint' })
  a.room.tune({ tire: 'studs' })
  await e.run(0.4)
  a.room.ready()
  await e.run(0.3)
  assert.equal(a.net.room.players[0].ready, true)
  a.room.tune({ frame: 'garage' })
  await e.run(0.3)
  assert.deepEqual(a.net.room.match.setup, { frame: 'sprint', tire: 'studs' })
  b.plug(false)
  await e.run(1)
  assert.equal(a.net.room.searching, true)
  assert.equal(a.net.room.players[0].ready, false)
  b.plug(true)
  await e.until(() => a.net.room?.confirming && b.net.room?.confirming, 16)
  assert.deepEqual(a.net.room.match.setup, { frame: 'sprint', tire: 'studs' })
  a.room.ready()
  b.room.ready()
  await e.until(() => a.log.starts.length && b.log.starts.length, 10)
  const [one, two] = [a, b].map(p => p.log.starts[0])
  assert.deepEqual(one.desc, two.desc)
  assert.deepEqual(one.plan.trims, ['sprint', 'garage'])
  assert.equal(one.plan.modules, true)
  assert.equal(one.plan.ranked, true)
  assert.deepEqual(one.players[0].loadout.build, { ...original.build, tire: 'studs' })
  assert.equal(one.players[1].loadout.kind, 'goose')
  assert.equal(original.build.tire, 'mud')
  const s = spec(one.players[0].loadout.build, 'pebble')
  const values = one.play.sure.base.data.kit
  assert.ok(Math.abs(values.free[0] / s.free - 1.03) < 0.00001)
  await e.until(() => a.log.ends.length && b.log.ends.length, 410)
  assert.deepEqual(a.log.ends[0].results, b.log.ends[0].results)
  assert.ok(a.heard.find(h => h.type === 'results').rows.every(row => row.elo.active === 1))
  assert.deepEqual([...a.log.errors, ...b.log.errors], [])
})

test('setup rejects unavailable tire or frame, timeouts return unconfirmed seats and clear Elo risk', async t => {
  const e = server(t)
  const [a, b] = trials(e)
  await e.run(1)
  await queue(a)
  await queue(b)
  await e.run(0.2)
  const old = a.net.room.match.setup
  a.room.tune({ frame: 'absent' })
  b.room.tune({ tire: 'paddle' })
  await e.run(0.2)
  assert.deepEqual(a.net.room.match.setup, old)
  assert.deepEqual(b.net.room.match.setup, old)
  assert.match(a.log.errors.at(-1), /available/)
  assert.match(b.log.errors.at(-1), /available/)
  a.room.ready()
  await e.run(READY_WINDOW / 1000 + 1)
  assert.ok(a.net.room.searching)
  assert.equal(b.net.room, null)
  assert.equal(a.net.me.rating, 1000)
  assert.equal(b.net.me.rated, 0)
})

test('linked garage resolves a specific instance, validates tier and private ownership, and never borrows another instance’s module', () => {
  const s = store(':memory:', { rules: RULES })
  try {
    const key = Buffer.alloc(32, 9),
      other = Buffer.alloc(32, 3)
    const p = s.create(key, 'Ana')
    s.create(other, 'Ben')
    const all = collection()
    addVehicle(all, 'pebble')
    addVehicle(all, 'pebble')
    const g = all.fleet['pebble-2']
    g.modules.launch = true
    g.lines.springs = 1
    g.build.module = 'launch'
    g.build.springs = 1
    g.tires.push('rain')
    assert.ok(s.progress.begin(p.id, career({ credits: 60 }, blank(), all)).ok)
    const get = (k, id, car, changed = {}) =>
      entrant(s.progress, p.id, k, {
        vehicle: { id, tires: ['paddle'] },
        loadout: { kind: car.kind, build: { ...car.build, ...changed } },
      })
    const valid = get(key, 'pebble-2', g)
    assert.ok(valid.rev > 0)
    assert.equal(valid.base.build.module, 'launch')
    assert.deepEqual(valid.tires, ['road', 'rain'])
    assert.equal(get(other, 'pebble-2', g), null)
    assert.equal(get(key, 'pebble', g), null)
    assert.equal(get(key, 'pebble-2', g, { springs: 3 }), null)
    assert.equal(get(key, 'pebble-2', g, { module: 'stretch' }), null)
    assert.equal(get(key, 'pebble-2', g, { tire: 'paddle' }), null)
    assert.equal(get(key, 'pebble-3', g), null)
    assert.equal(get(key, 'goose', g), null)
    assert.equal(s.progress.current(p.id).state.garage.fleet.pebble.build.module, undefined)
  } finally {
    s.close()
  }
})

test('Elo comparisons are monotone from two to six racers, with upsets, placements, ties and protected floor', () => {
  const rivals = { weight: () => 1 }
  for (let n = 2; n <= 6; n++) {
    const players = field(n)
    const earned = rate(players)
    assert.equal(earned[0], 1028)
    assert.equal(earned.at(-1), 972)
    for (let i = 1; i < n; i++) assert.ok(earned[i] < earned[i - 1])
    assert.ok(Math.abs(earned.reduce((a, b) => a + b) - n * 1000) < 1e-8)
    for (const who of players)
      assert.deepEqual(project(who, players, rivals), {
        first: 28,
        last: -28,
        k: 56,
        full: n - 1,
        half: 0,
        count: n - 1,
      })
  }
  const [a, b, c] = field(3)
  assert.equal(result([a, b, c], b).value, 1000)
  b.rating = 950
  c.rating = 1260
  assert.ok(result([a, b, c], b).value > b.rating, 'a low-rated midfield finisher can gain Elo')
  b.rating = 1600
  assert.ok(result([a, b, c], b).value < b.rating, 'a favorite can lose Elo in midfield')
  b.rating = 1400
  assert.ok(rate([a, b])[0] > 1028)
  b.rating = 600
  assert.ok(rate([a, b])[0] < 1028)
  b.rating = 1000
  b.place = a.place
  assert.deepEqual(rate([a, b]), [1000, 1000])
  b.place = 2
  a.played = a.rated = 10
  assert.equal(rate([a, b])[0], 1016)
  assert.equal(project(a, [a, b], rivals).first, 16)
  b.rating = 100
  assert.equal(rate([a, b])[1], 100)
})

test('the rolling 15 minute repeat window survives a restart, discloses lower stakes and erases both sides', t => {
  const dir = mkdtempSync(join(tmpdir(), 'rr-stakes-'))
  const file = join(dir, 'local.db')
  let time = 10000000
  const connect = () => store(file, { rules: RULES, now: () => time })
  let s = connect()
  t.after(() => {
    s.close()
    rmSync(dir, { recursive: true, force: true })
  })
  const people = ['Ana', 'Ben', 'Cam'].map((name, i) => s.create(Buffer.alloc(32, i + 1), name))
  const [a, b, c] = people.map(p => p.id)
  const rows = [a, b].map((player, k) => ({ player, time: 50 + k, place: k + 1 }))
  const record = () =>
    s.finished({
      ranked: true,
      track: 0,
      pairs: [[b, a]],
      rows: rows.map(r => ({
        ...r,
        weights: { [a]: s.rivals.weight(b, a), [b]: s.rivals.weight(a, b) },
      })),
    })
  for (let i = 0; i < 3; i++) {
    record()
    time += 1000
  }
  s.close()
  s = connect()
  assert.equal(s.rivals.weight(a, b), 0.5)
  assert.equal(s.rivals.weight(b, a), 0.5)
  assert.equal(s.rivals.weight(a, c), 1)
  const seats = field()
  assert.deepEqual(project(seats[0], seats, s.rivals), {
    first: 14,
    last: -14,
    k: 56,
    count: 1,
    full: 0,
    half: 1,
  })
  for (let i = 0; i < 2; i++) {
    record()
    time += 1000
  }
  assert.equal(s.rivals.weight(a, b), 0)
  assert.equal(project(seats[0], seats, s.rivals).first, 0)
  const fresh = field(3)
  assert.equal(project(fresh[0], fresh, s.rivals).first, 14)
  for (let i = 0; i < 6; i++) record()
  assert.equal(s.db.prepare('SELECT count(*) n FROM ranked_pairs').get().n, 5)
  assert.equal(s.profile(a).rated, 5)
  time += WINDOW - 1
  assert.equal(s.rivals.weight(a, b), 0)
  time++
  assert.equal(s.rivals.weight(a, b), 1)
  s.rivals.sweep()
  assert.equal(s.db.prepare('SELECT count(*) n FROM ranked_pairs').get().n, 0)
  record()
  s.erase(b)
  assert.equal(s.db.prepare('SELECT count(*) n FROM ranked_pairs').get().n, 0)
  assert.equal(s.rivals.weight(a, c), 1)
})

test('a repeat estimate is visible before Ready, stays fixed at the boundary and excludes unrelated pair ids', async t => {
  const e = server(t)
  const [a, b, c] = trials(e, 3)
  await e.run(1)
  for (const [i, p] of [a, b, c].entries()) await p.wait(p.net.rename(['Amber', 'Blu', 'Cee'][i]))
  const [x, y, z] = [a, b, c].map(p => p.net.me.id)
  for (let i = 0; i < 3; i++) e.records.rivals.record(x, y, e.date() - WINDOW + 1500)
  for (let i = 0; i < 5; i++) e.records.rivals.record(x, z, e.date() - WINDOW + 1500)
  for (const p of [a, b, c]) await queue(p)
  await e.run(0.4)
  assert.deepEqual(a.net.room.match.projection, {
    first: 7,
    last: -7,
    k: 56,
    count: 2,
    full: 0,
    half: 1,
  })
  assert.deepEqual(b.net.room.match.projection, {
    first: 21,
    last: -21,
    k: 56,
    count: 2,
    full: 1,
    half: 1,
  })
  assert.deepEqual(c.net.room.match.projection, {
    first: 14,
    last: -14,
    k: 56,
    count: 2,
    full: 1,
    half: 0,
  })
  await e.run(2)
  assert.equal(e.records.rivals.weight(x, y), 1)
  b.room.tune({ frame: 'corners' })
  await e.run(0.25)
  assert.equal(a.net.room.match.projection.first, 7)
  for (const p of [a, b, c]) p.room.ready()
  await e.until(() => a.log.starts.length, 8)
  assert.ok(a.log.starts[0].desc.trims.includes('corners'))
})

test('an active retirement loses to valid finishers, parked and double-DNF pairs transfer no points', async t => {
  const e = server(t)
  const drivers = trials(e, 6)
  await e.run(1)
  let done
  e.races.open = ({ seats }, on) => ({
    take() {},
    welcome() {},
    close() {},
    go() {
      done = () =>
        on.over(
          seats.map(({ name }, index) => ({
            name,
            index,
            place: index + 1,
            finished: index <= 2 ? 60 + index : 0,
            competed: index !== 5,
            dnf: index > 2,
            helped: index === 1,
          })),
        )
    },
  })
  for (const p of drivers) await queue(p)
  await e.until(() => drivers.every(p => p.net.room?.players.length === 6))
  for (const p of drivers) p.room.ready()
  await e.until(() => done !== undefined, 9)
  await e.run(3.2) // explicit retirement after the green light
  drivers[2].net.leave()
  await e.run(0.3)
  const attempt = await queue(drivers[2])
  assert.equal(attempt.ok, false)
  done()
  await e.until(() => drivers[0].log.ends.length, 4)
  const rows = drivers[0].heard.find(h => h.type === 'results').rows
  const row = i => rows.find(r => r.player === i)
  assert.equal(row(0).elo.active, 4)
  assert.equal(row(0).elo.opponents, 5)
  assert.equal(row(0).after, 1022)
  for (const i of [1, 2, 3, 4]) {
    assert.equal(row(i).time, 0)
    assert.equal(row(i).after, 994)
    assert.equal(row(i).elo.active, 1)
  }
  assert.equal(row(5).noElo, 'inactive')
  assert.equal(row(5).after, undefined)
  assert.ok(rows.every(r => !('weights' in r)))
  assert.equal(e.records.db.prepare('SELECT count(*) n FROM ranked_pairs').get().n, 4)
})

test('a two-player room reserved behind an occupied grid survives the client timeout', async t => {
  const e = server(t, { gridLimit: 30, look: { most: 30 } })
  const [a, c, d] = trials(e, 3)
  e.races.open = () => ({ take() {}, welcome() {}, close() {}, go() {} })
  await e.run(1)
  await a.wait(a.net.host({ track: 0, fill: true, grid: 30, seats: 30, laps: 1 }))
  a.room.start()
  await e.until(() => a.log.starts.length, 9)
  assert.equal(e.lobby.activeRovers, 30)
  for (const p of [c, d]) await queue(p, true, { zones: 1 })
  c.room.ready()
  d.room.ready()
  await e.until(() => c.net.room?.waitingForGrid, 8)
  await e.run(45)
  assert.ok(!c.heard.some(h => h.type === 'late'))
  assert.ok(c.net.room.waitingForGrid || c.log.starts.length)
  a.net.leave()
  await e.until(() => c.log.starts.length && d.log.starts.length, 10)
})

test('changing linked duplicate models selects the right career instance without exposing ownership to peers', async t => {
  const e = server(t)
  const all = collection()
  const first = addVehicle(all, 'pebble')
  const second = addVehicle(all, 'pebble')
  const g = all.fleet[second]
  g.tires.push('rain')
  g.lines.springs = 2
  g.build.springs = 2
  g.modules.launch = true
  g.build.module = 'launch'
  const loadout = { kind: 'pebble', build: all.fleet[first].build }
  const vehicle = { id: first, tires: ['road'] }
  const a = e.person({ name: 'Ana', loadout, vehicle }),
    b = e.person({ name: 'Ben' })
  await e.run(1)
  await a.wait(a.net.rename('Agate'))
  const saved = e.records.progress.begin(a.net.me.id, career({ credits: 60 }, blank(), all))
  assert.ok(saved.ok)
  const receipts = []
  const online = e.records.progress.online
  e.records.progress.online = (id, ref, run) => {
    receipts.push({ id, vehicle: run.vehicle, ranked: run.ranked })
    return online(id, ref, run)
  }
  await queue(a)
  await queue(b)
  await e.run(0.2)
  assert.equal(a.net.room.match.verified, true)
  assert.equal(a.net.room.match.vehicle, first)
  vehicle.id = second
  loadout.build = g.build
  assert.ok(a.net.selectRover(second))
  await e.run(0.3)
  assert.equal(a.net.room.match.vehicle, second)
  assert.equal(a.net.room.players[0].loadout.build.module, 'launch')
  assert.equal(b.net.room.players[0].loadout.build.module, 'launch')
  assert.ok(!JSON.stringify(b.net.room).includes(second))
  a.room.tune({ tire: 'rain' })
  await e.run(0.3)
  assert.equal(b.net.room.players[0].loadout.build.tire, 'rain')
  a.room.ready()
  b.room.ready()
  await e.until(() => a.log.starts.length && b.log.starts.length, 8)
  await e.until(() => a.log.ends.length && b.log.ends.length, 420)
  assert.deepEqual(receipts, [{ id: a.net.me.id, vehicle: second, ranked: true }])
  assert.equal(
    e.records.progress.current(a.net.me.id).state.garage.fleet[second].build.tire,
    'road',
  )
})

test('a Quick Play drop during loading cannot launch a race against only bots', async t => {
  const e = server(t)
  const [a, b] = trials(e)
  let launched = 0
  e.races.open = () => {
    e.w.at(e.w.now + 1, () => b.plug(false))
    return {
      take() {},
      welcome() {},
      close() {},
      go() {
        launched++
      },
    }
  }
  await e.run(1)
  await queue(a, false)
  await queue(b, false)
  await e.until(() => a.log.starts.length, 7)
  await e.run(42)
  assert.equal(launched, 0)
  assert.equal(a.net.room, null)
})
