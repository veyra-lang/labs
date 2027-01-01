import assert from 'node:assert/strict'
import test from 'node:test'
import { loadout, trial } from '../web/rover-pack/arena.mjs'
import { DAY, daily } from '../web/rover-pack/calendar.mjs'
import { MELT, archivedMelt, circuit, meltChase, version } from '../web/rover-pack/course/index.mjs'
import { renew } from '../web/rover-pack/tracks.mjs'
import { things } from '../web/rover-pack/rules.mjs'
import { snowField } from '../web/rover-pack/snowfield.mjs'
import { putDrive, putPath, takePath } from '../web/rover-pack/wire.mjs'
import { playback, matchesRecording } from '../web/rover-server/recording.mjs'
import { checkCareer } from '../web/rover-server/progress/replay.mjs'
import { evening, game, lap } from './rover-online-kit.mjs'

const DAY_ONE = 20819
const edition = '6352b3c7586aa724'
const course = daily(DAY_ONE, game.list.length)
const kit = loadout({ kind: 'courier', skin: 2 })
const oldLap = () => lap({ track: MELT, day: DAY_ONE, loadout: kit })
const dayLap = () => lap({ ...course, loadout: kit, mode: 'daily' })

test('Grey Melt has one level across every collision cell, with the original start, line, widths and boost', () => {
  const now = circuit(MELT),
    prior = archivedMelt()
  assert.equal(now.length, prior.length)
  assert.equal(now.length, 288.1877872596818)
  assert.equal(prior.rev, 1474135472)
  assert.notEqual(now.rev, prior.rev)
  assert.equal(now.nodes.length, prior.nodes.length)
  assert.deepEqual(now.boosts, prior.boosts)
  assert.equal(now.theme, 'slush')
  assert.equal(prior.items[0].type, 'moguls')
  assert.equal(prior.items[0].s, 10)
  assert.ok(now.items.every(item => item.type === 'patch'))
  assert.ok(things(prior).some(p => p.kind === 'snow'))
  for (const p of things(now)) {
    assert.notEqual(p.kind, 'snow')
    assert.ok(now.sample(p.s).width - Math.abs(p.d) < 0.75, p.kind + ' moving into the road')
  }
  const { columns, across, heights, codes } = now.grid
  const kinds = new Set()
  for (const [k, p] of now.nodes.entries()) {
    for (const key of ['x', 'z', 's', 'yaw', 'width', 'curve'])
      assert.equal(p[key], prior.nodes[k][key])
    assert.equal(p.bank, 0)
    assert.equal(p.grade, 0)
    for (let d = 0; d <= across; d++) {
      const i = k * columns + d
      kinds.add(codes[i])
      assert.equal(heights[i], heights[0])
    }
  }
  assert.deepEqual([...kinds].sort(), [0, 5, 6, 7])
  const fresh = snowField(now),
    older = snowField(prior)
  assert.ok(fresh.groomed && !older.groomed)
  assert.ok(older.at(15, 0) > 0)
  assert.ok(
    fresh.data.some((v, k) => k % 4 === 0 && v > 0),
    'snow colour coverage remains',
  )
  for (const { s, width } of now.nodes) {
    for (const d of [-width, 0, width]) assert.equal(fresh.at(s, d), 0)
  }
  assert.equal(game.track({ track: 35 }), now)
  assert.equal(game.track(course), prior)
  const next = Array.from({ length: game.list.length }, (_, i) =>
    daily(DAY_ONE + 1 + i, game.list.length),
  ).find(d => d.track === 35)
  assert.ok(next)
  assert.equal(game.track(next), now)
  assert.equal(game.track({ track: 34, day: DAY_ONE, legacyMelt: true }), circuit(34))
  assert.equal(trial({ track: 35, loadout: kit }).items.legacy, undefined)
  assert.equal(trial({ track: 35, loadout: kit, legacyCoins: true }).items.legacy, true)
})

test('an update leaves personal laps, races, Daily times and the source ghost untouched', () => {
  assert.equal(version(MELT), 318243591)
  for (const known of [false, true]) {
    const book = {
      roads: known ? { 35: 318243591 } : {},
      laps: { 35: 27.315 },
      times: { 35: [27.315, 28] },
      by: { 35: ['courier', 'pip'] },
      past: {},
      dailyBest: { 20819: 59.797 },
    }
    const save = { pace: { 35: 27.315 }, records: { 35: 61.125 } }
    const before = structuredClone({ book, save })
    assert.deepEqual(renew(book, save, version), [])
    before.book.roads = book.roads
    assert.deepEqual({ book, save }, before)
  }
  const run = oldLap()
  // A deterministic synthetic lap generated from the previous checkout.
  assert.equal(run.time, 44.92909240722656)
  const { path } = game.drive({ ...run, legacyMelt: true }, { path: true })
  const copy = structuredClone(path)
  const display = meltChase(circuit(MELT), path)
  assert.ok(display.every(p => p[1] === circuit(MELT).nodes[0].y))
  for (const [i, point] of display.entries()) {
    for (const col of [0, 2, 3, 6]) assert.equal(point[col], path[i][col])
  }
  assert.deepEqual(path, copy)
  assert.equal(meltChase(archivedMelt(), path), path)
  assert.equal(meltChase(circuit(MELT), display), display)
})

test('only stored replays get a bounded compatibility pass, and only a matching finish may be shown', async t => {
  const e = evening({ from: DAY_ONE * DAY + 150000 })
  t.after(() => e.records.close())
  const a = e.person({ name: 'Reader' })
  await e.run(1)
  const run = oldLap()
  const register = (index, base, old = true) => {
    const driver = e.records.create(Buffer.alloc(32, index), 'Racer' + index, 2)
    const id = e.records.record({
      ...base,
      kind: 'lap',
      player: driver.id,
      inputs: putDrive(base.inputs),
    }).run
    if (old) e.records.db.prepare('UPDATE runs SET print=? WHERE id=?').run(edition, id)
    return id
  }
  const id = register(78, run)
  const initial = e.records.ghost(id)
  const current = lap({ track: 35, loadout: kit })
  const fresh = register(79, current, false)
  const ghost = await a.wait(a.net.ghost(id))
  assert.equal(ghost.time, run.time)
  assert.equal(ghost.view.legacyMelt, true)
  assert.equal(ghost.view.legacyCoins, true)
  const result = game.drive({ ...run, legacyMelt: true }, { path: true })
  assert.deepEqual(ghost.path, takePath(putPath(result.path)))
  for (const field of ['inputs', 'damage', 'loadout', 'how', 'print', 'key', 'secret']) {
    assert.equal(field in ghost, false)
    assert.equal(field in ghost.view, false)
  }
  assert.deepEqual(e.records.ghost(id), initial)
  const live = await a.wait(a.net.ghost(fresh))
  assert.equal(live.time, current.time)
  assert.equal(live.view.legacyMelt, undefined)
  // Current clocks cannot opt into old handling with a print, day or flag.
  const rejected = await a.wait(
    a.net.submit({ ...run, legacyMelt: true, day: DAY_ONE, legacyCoins: true }),
  )
  assert.equal(rejected.why, 'time')
  assert.equal((await a.wait(a.net.submit(current))).ok, true)
  const board = await a.wait(a.net.board({ track: MELT }))
  assert.ok(board.rows.some(row => row.ghost === id && row.time === run.time))
  assert.equal(board.me.time, current.time)
  const bad = register(80, { ...run, time: run.time - 0.125 })
  await assert.rejects(a.wait(a.net.ghost(bad)), e => e.why === 'ghost')
  assert.deepEqual(e.failures, [])
})

test('an old daily record, including a midnight retry carrying the new print, still runs on the original road', async t => {
  const e = evening({ from: (DAY_ONE + 1) * DAY + 60000 })
  t.after(() => e.records.close())
  const a = e.person({ name: 'Midnight' })
  await e.run(1)
  const run = dayLap()
  assert.equal(run.time, 89.40103912353516)
  const dailyRun = { ...run, daily: DAY_ONE }
  const driver = e.records.create(Buffer.alloc(32, 90), 'Winter', 2)
  const id = e.records.record({
    ...dailyRun,
    player: driver.id,
    kind: 'daily',
    mode: 'daily',
    track: DAY_ONE,
    real: MELT,
    rule: course.rule,
    sky: course.sky,
    inputs: putDrive(run.inputs),
  }).run
  e.records.db.prepare('UPDATE runs SET print=? WHERE id=?').run(edition, id)
  const before = e.records.ghost(id)
  assert.equal(before.eventDay, DAY_ONE)
  const accepted = await a.wait(a.net.submit(dailyRun))
  assert.ok(accepted.ok)
  assert.equal((await a.wait(a.net.submit(dailyRun))).best, false)
  const board = await a.wait(a.net.board({ daily: DAY_ONE }))
  assert.equal(board.total, 2)
  for (const row of board.rows) {
    const replay = await a.wait(a.net.ghost(row.ghost))
    assert.equal(replay.time, run.time)
    assert.ok(replay.view.legacyMelt && replay.view.daily)
    assert.equal(replay.view.sky, course.sky)
    assert.equal(replay.view.laps, 2)
    assert.equal(replay.path.length, Math.floor(run.inputs.length / 4))
  }
  assert.deepEqual(e.records.ghost(id), before)
  assert.deepEqual(e.failures, [])
})

test('a fresh lap can beat the archived line for sectors, without choosing legacy physics for itself', async () => {
  const fresh = lap({ track: MELT, loadout: kit })
  const old = oldLap()
  assert.ok(fresh.time < old.time)
  const chase = {
    id: 'rival',
    earlier: true,
    time: old.time,
    inputs: putDrive(old.inputs),
    loadout: kit,
  }
  const claim = {
    run: { mode: 'trial', laps: 1, track: MELT, vehicle: 'courier', loadout: kit, count: 1, chase },
    time: fresh.time,
    bytes: putDrive(fresh.inputs),
  }
  const paid = await checkCareer(game, claim)
  assert.equal(paid.run.finished, fresh.time)
  assert.equal(paid.run.chase.time, old.time)
  assert.ok(paid.run.chase.gaps.length > 1)
  chase.time -= 0.2
  const wrong = await checkCareer(game, claim)
  assert.equal(wrong.run.finished, fresh.time)
  assert.equal(wrong.run.chase, null)
})

test('old coins are tried once for other records, never via a user-selected time or custom road', () => {
  const fresh = { track: 35 }
  assert.deepEqual([...playback(fresh, false)], [fresh])
  assert.deepEqual(
    [...playback(fresh, true)],
    [fresh, { track: 35, legacyMelt: true, legacyCoins: true }],
  )
  for (const k of [{ track: 36 }, { track: 1001, plan: { id: 35 } }]) {
    assert.deepEqual([...playback(k, true)], [k, { ...k, legacyCoins: true }])
  }
  for (const result of [null, {}, { time: NaN }, { time: 59.798 }])
    assert.equal(matchesRecording(result, 59.797), false)
  assert.equal(matchesRecording({ time: 59.7971 }, 59.797), true)
})
