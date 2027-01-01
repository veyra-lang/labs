// Local, deterministic archive exercise. No socket or existing database.
// node --expose-gc tools/rover-archive-report.mjs [--json]
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { setImmediate as pause } from 'node:timers/promises'
import { game, follow } from '../tests/rover-online-kit.mjs'
import { RULES, trial, loadout } from '../web/rover-pack/arena.mjs'
import { coarse, pack, unpack, LIMIT, putDrive, takeDrive } from '../web/rover-pack/wire.mjs'
import { MELT } from '../web/rover-pack/course/index.mjs'
import { plain } from '../web/rover-pack/upgrades.mjs'
import { blank } from '../web/rover-pack/driver.mjs'
import { collection, addVehicle } from '../web/rover-pack/collection.mjs'
import { career } from '../web/rover-pack/progress/model.mjs'
import { contactTrace, CONTACT_STEP } from '../web/rover-pack/replay/contact.mjs'
import { nitroTrace } from '../web/rover-pack/replay/nitro-log.mjs'
import { CODEC, pathBytes } from '../web/rover-pack/ghost-line.mjs'
import { store } from '../web/rover-server/store.mjs'
import { hashOf } from '../web/rover-server/hall.mjs'
import { inline } from '../web/rover-server/pool.mjs'
import { racer } from '../web/rover-server/racer.mjs'
import { asks } from '../web/rover-server/asks.mjs'
import { PRINT } from '../web/rover-server/game/print.mjs'
import { MAX_STATE } from '../web/rover-server/progress/store.mjs'
import {
  compactor,
  packed,
  packLine,
  packBytes,
  previews,
  publicLine,
  readBytes,
  readState,
} from '../web/rover-server/archive.mjs'

const day = 86400000,
  KiB = 1024
const bytes = x => Buffer.byteLength(x)
const ratio = (before, after) => ({
  before,
  after,
  saved: before - after,
  savedPct: +(100 * (1 - after / before)).toFixed(2),
})
const sum = items => items.reduce((a, b) => a + b, 0)
const fromText = text => Buffer.from(text, 'base64url')
const exact = (a, b) => assert.equal(Buffer.compare(a, b), 0, 'reconstructed bytes differ')
const jsonSize = x => bytes(JSON.stringify(x))

// Alternate precise controls at 60 Hz and quantized controls at 30 Hz,
// including actual turbo, steering, slopes and weather. Generate the inputs
// first, then play them through the same verifier used for public ghosts.
async function drive(track, cadence, wait = 0) {
  const own = loadout({ kind: 'courier', build: { ...plain(), turbine: 1 } })
  const legacy = track === MELT
  const run = {
    track,
    laps: 1,
    loadout: own,
    ...(legacy ? { legacyMelt: true, legacyCoins: true } : {}),
  }
  const desc = trial(run),
    road = game.track(desc),
    race = game.race(desc),
    car = race.cars[0]
  const tape = []
  let word
  while (!car.finished && race.tick < LIMIT) {
    if (race.tick % cadence === 0) {
      const input = follow(car, road)
      word = pack(
        race.tick < wait
          ? { brake: 1 }
          : { ...input, turbo: Math.abs(input.steer) < 0.14 && car.speed > 5 },
      )
      if (cadence === 4) word = coarse(word)
    }
    tape.push(word)
    race.step([unpack(word)])
  }
  assert.ok(car.finished > 0, 'driver did not finish ' + track)
  const inputs = putDrive(tape)
  const verifier = inline(racer, { world: game })
  const checked = await verifier.check({
    ...run,
    inputs,
    nitro: true,
    contact: true,
    path: true,
    canonical: true,
  })
  await verifier.close()
  assert.equal(checked?.time, car.finished)
  exact(checked.commands, inputs)
  assert.ok(checked.contact.length && checked.nitro.some(Boolean))
  const { time, path, contact, nitro, ticks } = checked
  const line = await packLine(path)
  const compressed = packBytes(inputs)
  exact(await pathBytes(line.data, line.encoding), path)
  exact(readBytes(compressed, 128 * KiB), inputs)
  return {
    track,
    legacy,
    time,
    ticks,
    path,
    contact,
    nitro,
    line,
    inputs,
    compressed,
    own,
    metres: road.length,
    cadence,
  }
}

const careerTables = [
  ['careers', 'player'],
  ['career_history', 'player,rev'],
]
const sizeOf = (db, table, field) =>
  db
    .prepare('SELECT coalesce(sum(length(CAST(' + field + ' AS BLOB))),0) AS bytes FROM ' + table)
    .get().bytes
function content(db) {
  const commands = sizeOf(db, 'runs', 'inputs'),
    current = sizeOf(db, 'careers', 'state'),
    history = sizeOf(db, 'career_history', 'state')
  return { commands, current, history, total: commands + current + history }
}
const count = (db, table) => db.prepare('SELECT count(*) AS n FROM ' + table).get().n
function footprint(records, folder, stage) {
  const { db } = records
  const copy = join(folder, stage + '.db')
  db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
  const free =
    db.prepare('PRAGMA freelist_count').get().freelist_count *
    db.prepare('PRAGMA page_size').get().page_size
  records.backup(copy)
  return { main: statSync(join(folder, 'sample.db')).size, free, vacuumCopy: statSync(copy).size }
}
function snapshot(records, samples, players) {
  const { db } = records
  const commands = db.prepare('SELECT id,track,time,player,print FROM runs ORDER BY id').all()
  for (const r of commands) {
    const tape = samples.find(row => row.track === r.track)
    const got = records.ghost(r.id)
    assert.equal(got.time, tape.time)
    exact(got.inputs, tape.inputs)
  }
  const boards = samples.map(
    ({ track }) =>
      records.board({
        track,
        kind: 'lap',
        span: 'all',
        limit: players.length,
        offset: 0,
        player: players[0].id,
      }).rows,
  )
  for (const rows of boards) {
    assert.equal(rows.length, players.length)
    rows.forEach((row, index) => assert.equal(row.rank, index + 1))
  }
  const careers = players.map(({ id }) => records.progress.current(id).state)
  const history = db
    .prepare('SELECT player,rev,state FROM career_history ORDER BY player,rev')
    .all()
    .map(({ state, ...keys }) => ({ ...keys, state: readState(state, MAX_STATE) }))
  return { commands, boards, careers, history }
}

function populate(records, samples, drivers) {
  const { db } = records
  const players = []
  for (let n = 0; n < drivers; n++) {
    const person = records.create(hashOf('synthetic-' + n), 'Driver' + n)
    const fleet = collection(),
      vehicle = addVehicle(fleet, 'courier')
    // addVehicle timestamps new chassis. Pin this field as well so no
    // wall-clock digit can perturb the compressed state lengths.
    fleet.fleet[vehicle].used = Date.UTC(2027, 0, 1, 10) + n
    fleet.fleet[vehicle].lines.turbine = 1
    fleet.fleet[vehicle].build.turbine = 1
    const me = { credits: 60, pace: {} }
    assert.ok(records.progress.begin(person.id, career(me, blank(), fleet)).ok)
    for (const r of samples) {
      const placed = records.record({
        track: r.track,
        laps: 1,
        kind: 'lap',
        player: person.id,
        time: r.time,
        loadout: r.own,
        inputs: r.inputs,
      })
      exact(records.ghost(placed.run).inputs, r.inputs)
      // A synthetic career with real lap lengths and finish times. The
      // production settlement code also writes the four historical states.
      const paid = records.progress.online(person.id, 'fixture/' + r.track, {
        mode: 'trial',
        field: 1,
        players: 0,
        place: 1,
        laps: 1,
        metres: r.metres,
        kind: 'courier',
        vehicle,
        track: r.track,
        finished: r.time,
        count: {},
        nuts: [],
      })
      assert.ok(paid.ok)
    }
    players.push(person)
  }
  assert.equal(count(db, 'runs'), drivers * samples.length)
  assert.equal(count(db, 'career_history'), drivers * Math.min(4, samples.length))
  return players
}

// Undo only the storage codec inside our temporary database. This gives
// the old column types, including TEXT (measured in UTF-8 bytes), with the
// exact same snapshots, indexes, names, timestamps and record IDs.
function makeLegacy(db) {
  const input = db.prepare('UPDATE runs SET inputs=? WHERE id=?')
  for (const r of db.prepare('SELECT id,inputs FROM runs').all())
    input.run(readBytes(r.inputs, 128 * KiB), r.id)
  for (const [table, key] of careerTables) {
    const names = key.split(',')
    const set = db.prepare(
      'UPDATE ' +
        table +
        ' SET state=? WHERE (' +
        key +
        ')=(' +
        names.map(() => '?').join(',') +
        ')',
    )
    for (const r of db.prepare('SELECT ' + key + ',state FROM ' + table).all())
      set.run(JSON.stringify(readState(r.state, MAX_STATE)), ...names.map(k => r[k]))
  }
  db.exec('VACUUM')
}

async function verifyPublic(records, samples, snap, clock) {
  const races = inline(racer, { world: game })
  const api = asks({ store: records, races, world: game, clock, print: PRINT })
  const fetch = (ghost, encoding) =>
    api.answer({ address: 'loopback' }, { what: 'ghost', ghost, encoding })
  for (const sample of samples) {
    const id = snap.commands.find(row => row.track === sample.track).id
    const { body: modern, why } = await fetch(id, CODEC)
    assert.ok(modern, why ?? 'missing ghost')
    assert.equal(modern.time, sample.time)
    assert.equal(modern.view.track, sample.track)
    if (sample.legacy) assert.equal(modern.view.legacyMelt, true)
    exact(await pathBytes(fromText(modern.path), modern.encoding), sample.path)
    exact(fromText(modern.view.contact), sample.contact)
    exact(fromText(modern.view.nitro), sample.nitro)
    assert.ok(contactTrace(modern.view.contact, modern.time))
    assert.ok(nitroTrace(modern.view.nitro, modern.time))
    const { body: old } = await fetch(id)
    exact(fromText(old.path), sample.path)
    assert.equal(old.encoding, undefined)
    assert.equal(old.view.contact, modern.view.contact)
    assert.equal(old.view.nitro, modern.view.nitro)
    assert.ok(!('inputs' in modern) && !('commands' in modern))
    sample.meta = {
      name: modern.name,
      tag: modern.tag,
      skin: modern.skin,
      time: modern.time,
      view: modern.view,
    }
  }
  await races.close()
}

function measure(iterations, samples, fn) {
  for (const sample of samples) fn(sample)
  const start = performance.now()
  for (let i = 0; i < iterations; i++) for (const s of samples) fn(s)
  return Math.round(((performance.now() - start) * 1e6) / (iterations * samples.length)) / 1000
}
async function costs(db, samples) {
  const states = careerTables.flatMap(([table]) =>
    db
      .prepare('SELECT state FROM ' + table + ' LIMIT 5')
      .all()
      .map(r => r.state),
  )
  const micros = {
    inflateCommands: measure(60, samples, r => readBytes(r.compressed, 128 * KiB)),
    unpackControls: measure(25, samples, r => takeDrive(readBytes(r.compressed, 128 * KiB))),
    careerInflateAndParse: measure(60, states, r => readState(r, MAX_STATE)),
    oldClientConversion: measure(25, samples, r => publicLine({ ...r.line, meta: r.meta })),
  }
  const start = performance.now()
  for (let k = 0; k < 3; k++) for (const r of samples) await pathBytes(r.line.data, r.line.encoding)
  micros.browserPath = Math.round(((performance.now() - start) * 1000) / (3 * samples.length))
  return micros
}

// Use a per-request copy, not hundreds of references to the same buffer.
// V8 accounts for ArrayBuffers within external. Never add them twice or
// assume that RSS must shrink when a cache releases its references.
async function memory() {
  if (!globalThis.gc) return null
  await pause()
  globalThis.gc()
  globalThis.gc()
  const { heapUsed, external } = process.memoryUsage()
  return heapUsed + external
}
const delta = (start, end) => (start === null ? null : end - start)
async function cacheReport(samples, requests) {
  const old = new Map()
  let now = 0
  const cache = previews(() => now)
  // Flush native objects left by the verifier before attributing any
  // change in external memory to the preview cache.
  await memory()
  const start = await memory()
  let equalCount = null
  for (let id = 0; id < requests; id++) {
    const row = samples[id % samples.length]
    const { contact, nitro, legacyMelt, legacyCoins, ...view } = row.meta.view
    // 2.8 checked its 300-entry limit before insertion with '>', and
    // retained a base64url path string, no tyre contact or nitro timeline.
    if (old.size > 300) old.delete(old.keys().next().value)
    old.set(id, {
      ...row.meta,
      tag: 'P' + String(id).padStart(4, '0'),
      view,
      path: Buffer.from(row.path).toString('base64url'),
    })
    if (old.size === 96) equalCount = delta(start, await memory())
  }
  const retained = await memory()
  const previous = {
    entries: old.size,
    responseBytes: sum([...old.values()].map(jsonSize)),
    retained: delta(start, retained),
  }
  old.clear()
  const empty = await memory()
  let peak = 0,
    peakCount = 0
  for (let id = 0; id < requests; id++) {
    const row = samples[id % samples.length]
    const meta = JSON.parse(JSON.stringify(row.meta))
    meta.tag = 'P' + String(id).padStart(4, '0')
    cache.set(id, { ...(await packLine(row.path)), meta })
    peak = Math.max(peak, cache.bytes)
    peakCount = Math.max(peakCount, cache.length)
  }
  const modern = await memory()
  const current = {
    entries: cache.length,
    budgeted: cache.bytes,
    peak,
    peakCount,
    retained: delta(empty, modern),
  }
  assert.ok(peakCount <= 96 && peak <= 2 * 1024 * KiB)
  assert.equal(cache.get(0), undefined)
  const oldest = requests - cache.length
  {
    const retainedBuffers = new Set()
    for (let id = oldest; id < requests; id++) retainedBuffers.add(cache.get(id).data.buffer)
    current.backingBytes = sum([...retainedBuffers].map(b => b.byteLength))
    retainedBuffers.clear()
  }
  // Touching the oldest refreshes both its eviction order and its expiry.
  now += 1000
  const tag = cache.get(oldest).meta.tag
  cache.set(requests, { ...samples[0].line, meta: samples[0].meta })
  assert.equal(cache.get(oldest + 1), undefined)
  assert.ok(cache.get(oldest))
  const active = cache.length
  cache.forget(tag)
  assert.equal(cache.get(oldest), undefined)
  assert.equal(cache.length, active - 1)
  assert.ok(cache.length > 0)
  current.remainingAfterRemoval = cache.length
  now += 120001
  cache.sweep()
  assert.equal(cache.length, 0)
  assert.equal(cache.bytes, 0)
  current.afterExpiry = cache.bytes
  current.retainedAfterExpiry = delta(empty, await memory())
  const largest = samples.reduce((a, b) => (a.line.data.length > b.line.data.length ? a : b))
  for (let k = 0; k < 130; k++) cache.set(k, { ...largest.line, meta: largest.meta })
  assert.ok(cache.bytes <= 2 * 1024 * KiB && cache.length <= 96)
  current.largeOnly = { entries: cache.length, budgeted: cache.bytes }
  return {
    requests,
    previous,
    current,
    same96: modern === null || current.entries !== 96 ? null : ratio(equalCount, current.retained),
    retainedDelta: modern === null ? null : ratio(previous.retained, current.retained),
  }
}

function restore(records, samples, snap) {
  const { db } = records
  for (const r of snap.commands) {
    const tape = samples.find(s => s.track === r.track)
    const raw = db.prepare('SELECT inputs FROM runs WHERE id=?').get(r.id).inputs
    exact(raw, tape.compressed)
  }
  const history = db.prepare('SELECT state FROM career_history ORDER BY player,rev').all()
  for (const [i, r] of history.entries())
    exact(readBytes(r.state, MAX_STATE), Buffer.from(JSON.stringify(snap.history[i].state)))
  const states = db.prepare('SELECT state FROM careers ORDER BY player').all()
  for (const [i, r] of states.entries())
    exact(readBytes(r.state, MAX_STATE), Buffer.from(JSON.stringify(snap.careers[i])))
}

async function lifecycle(records, players, samples, snap, advance, clock) {
  const { db, progress } = records
  const viewer = players.at(-1).id
  const old = snap.boards[0].at(-1)
  const better = await drive(0, 2)
  assert.equal(old.id, viewer)
  assert.ok(old.time > better.time)
  const races = inline(racer, { world: game })
  const api = asks({ store: records, races, world: game, clock, print: PRINT })
  const fetch = async ghost =>
    api.answer({ address: 'loopback' }, { what: 'ghost', ghost, encoding: CODEC })
  assert.ok((await fetch(old.ghost)).body)
  const submit = ({ time, track, inputs, own }) =>
    records.record({ player: viewer, kind: 'lap', track, laps: 1, time, inputs, loadout: own })
  const newer = submit(better)
  assert.equal(newer.rank, 1)
  assert.equal(newer.before, old.time)
  assert.ok(packed(db.prepare('SELECT inputs FROM runs WHERE id=?').get(newer.run).inputs))
  assert.equal(records.hasRun(old.ghost), false)
  assert.equal((await fetch(old.ghost)).why, 'gone')
  assert.equal(submit(samples[0]).run, null)
  const { body: publicBest } = await fetch(newer.run)
  exact(await pathBytes(fromText(publicBest.path), publicBest.encoding), better.path)
  assert.equal(publicBest.time, better.time)
  const digest = hashOf(better.path).toString('base64url')
  const publish = files => progress.publish(viewer, progress.head(viewer).rev, files, () => true)
  assert.ok(progress.stage(viewer, digest, better.path))
  assert.ok(publish({ 'ghost-0': digest }).ok)
  advance(day + 1)
  records.tidy()
  assert.equal(progress.byteSize(viewer, digest), better.path.length)
  assert.ok(publish({}).ok)
  records.tidy()
  assert.equal(progress.byteSize(viewer, digest), undefined)
  assert.ok(db.prepare('SELECT count(*) n FROM career_history WHERE player=?').get(viewer).n <= 4)
  const orphans = () =>
    count(db, 'runs WHERE NOT EXISTS (SELECT 1 FROM best WHERE best.run=runs.id)')
  assert.equal(orphans(), 0)
  records.erase(viewer)
  assert.equal((await fetch(newer.run)).why, 'gone')
  assert.equal(progress.current(viewer), null)
  assert.equal(orphans(), 0)
  assert.equal(db.prepare('PRAGMA foreign_key_check').all().length, 0)
  await races.close()
  return {
    previousPlace: old.rank,
    newPlace: newer.rank,
    superseded: 'gone',
    releasedFile: better.path.byteLength,
    erased: 'gone',
    orphans: 0,
  }
}

function statistics(samples, legacy, packedRows, drivers) {
  const laps = samples.map(r => {
    const old = publicLine({ data: r.path, meta: r.meta }),
      modern = publicLine({ ...r.line, meta: r.meta }, CODEC)
    const { contact, nitro, legacyMelt, legacyCoins, ...view } = old.view
    return {
      track: r.track,
      name: game.list[r.track].name,
      seconds: +r.time.toFixed(3),
      inputHz: 120 / r.cadence,
      commands: r.inputs.length,
      stored: r.compressed.length,
      path: r.path.length,
      encoded: r.line.data.length,
      contactRaw: (Math.floor(r.ticks / CONTACT_STEP) + 1) * 8,
      contact: r.contact.length,
      nitroRaw: r.ticks,
      nitro: r.nitro.length,
      wire28: jsonSize({ ...old, view }),
      wireRaw: jsonSize(old),
      wire29: jsonSize(modern),
    }
  })
  const tally = key => sum(laps.map(r => r[key]))
  const projected = n => {
    // Separate database payload from data sent for one view per record.
    // One driver per six times. No avatars, files, index or page padding.
    const rows = Math.ceil(n / samples.length)
    const control = s => Math.round((s.commands * n) / (drivers * samples.length))
    const career = s => Math.round(((s.current + s.history) * rows) / drivers)
    return {
      records: n,
      drivers: rows,
      commands: ratio(control(legacy), control(packedRows)),
      career: ratio(career(legacy), career(packedRows)),
      payload: ratio(control(legacy) + career(legacy), control(packedRows) + career(packedRows)),
    }
  }
  return {
    laps,
    publicReplay: {
      path: ratio(tally('path'), tally('encoded')),
      // Added after 2.8. Compare the same 8-byte contact samples and
      // boolean values to their current run-length and bit-packed formats.
      contact: ratio(tally('contactRaw'), tally('contact')),
      nitro: ratio(tally('nitroRaw'), tally('nitro')),
      prior28ContactAndNitro: 0,
      comparedWith28: ratio(tally('wire28'), tally('wire29')),
      sameContent: ratio(tally('wireRaw'), tally('wire29')),
    },
    projections: [1000, 10000].map(projected),
  }
}

export async function archiveReport({ drivers = 12, requests = 600, quick = false } = {}) {
  assert.ok(Number.isInteger(drivers) && drivers >= 2 && drivers <= 32)
  assert.ok(Number.isInteger(requests) && requests >= 302 && requests <= 2000)
  const folder = mkdtempSync(join(tmpdir(), 'rover-archive-'))
  let clock = Date.UTC(2027, 0, 1, 10)
  const now = () => clock
  const file = join(folder, 'sample.db')
  let records
  try {
    const samples = []
    const routes = quick
      ? [
          [0, 2],
          [MELT, 2],
        ]
      : [
          [0, 2],
          [4, 4],
          [31, 2],
          [MELT, 2],
          [53, 2],
          [70, 4],
        ]
    for (const [id, step] of routes) samples.push(await drive(id, step, id === 0 ? 120 : 0))
    // Different print deliberately exercises playback fallback on the
    // historical Grey Melt; no release fingerprint is forged.
    records = store(file, { now, rules: RULES, print: 'archive-fixture' })
    const players = populate(records, samples, drivers)
    const fresh = content(records.db)
    makeLegacy(records.db)
    const legacy = content(records.db)
    const baseline = footprint(records, folder, 'original')
    const snap = snapshot(records, samples, players)
    await verifyPublic(records, samples, snap, now)
    records.close()
    records = null
    records = store(file, { now, rules: RULES, print: PRINT })
    const { db } = records
    const job = compactor(db)
    const start = performance.now()
    while (job.step()) {}
    const workMs = +(performance.now() - start).toFixed(2)
    const packedRows = content(db)
    assert.deepEqual(packedRows, fresh)
    assert.equal(legacy.total - packedRows.total, job.metrics().saved)
    restore(records, samples, snap)
    assert.deepEqual(snapshot(records, samples, players), snap)
    await verifyPublic(records, samples, snap, now)
    const smaller = footprint(records, folder, 'packed')
    const changes = () => db.prepare('SELECT total_changes() n').get().n
    const idle = changes(),
      restart = compactor(db)
    while (restart.step()) {}
    for (let k = 0; k < 1000; k++) assert.equal(restart.step(), false)
    assert.equal(restart.metrics().converted, 0)
    const idleWrites = changes() - idle
    assert.equal(idleWrites, 0)
    assert.deepEqual(footprint(records, folder, 'idle'), smaller)
    assert.deepEqual(content(db), packedRows)
    const report = {
      print: PRINT,
      node: process.version,
      architecture: process.arch,
      drivers,
      records: snap.commands.length,
      history: snap.history.length,
      notes: {
        sample:
          samples.length +
          ' simulated single laps per driver, one distinct command tape per route. Original Grey Melt compatibility road included.',
        traffic:
          'Public replay body in JSON. 2.8 framing of the same verified path omitted contact and nitro. No socket framing or TLS.',
        projections:
          'Payload bytes only. ' +
          samples.length +
          ' records and ' +
          snap.history.length / drivers +
          ' history rows per career. Excludes SQLite indexes, page overhead, media and files.',
        memory:
          'Retained V8 heap + external after forced GC. Estimates the cache increment, not process RSS. Run with --expose-gc.',
      },
      ...statistics(samples, legacy, packedRows, drivers),
      sqlite: {
        payload: Object.fromEntries(
          Object.keys(legacy).map(k => [k, ratio(legacy[k], packedRows[k])]),
        ),
        baseline,
        after: smaller,
        compactBackup: ratio(baseline.vacuumCopy, smaller.vacuumCopy),
        migration: { ...job.metrics(), workMs, idleWrites },
      },
      decodeMicroseconds: await costs(db, samples),
      cleanup: await lifecycle(
        records,
        players,
        samples,
        snap,
        ms => {
          clock += ms
        },
        now,
      ),
    }
    records.close()
    records = null
    report.cache = await cacheReport(samples, requests)
    return report
  } finally {
    records?.close()
    rmSync(folder, { recursive: true, force: true })
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const report = await archiveReport()
  if (process.argv.includes('--json')) console.log(JSON.stringify(report, null, 2))
  else {
    console.log(
      'Rover Rally · synthetic SQLite · bytes · ' +
        report.drivers +
        ' profiles, ' +
        report.records +
        ' lap records, ' +
        report.history +
        ' prior career snapshots',
    )
    console.table(report.laps)
    console.table(report.sqlite.payload)
    console.log(report.notes.sample)
    console.log(report.notes.projections)
    console.log('Main file and compact backup', report.sqlite)
    console.log(report.notes.traffic, report.publicReplay)
    console.log('Mean decode time, µs per sample', report.decodeMicroseconds)
    console.log(report.notes.memory, report.cache)
    if (!globalThis.gc)
      console.log('Use node --expose-gc to measure retained heap and external memory.')
    console.log('Cleanup', report.cleanup)

    console.table(
      report.projections.map(r => ({ records: r.records, drivers: r.drivers, ...r.payload })),
    )
  }
}
