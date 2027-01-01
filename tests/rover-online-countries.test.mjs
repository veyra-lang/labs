import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtempSync, rmSync } from 'node:fs'
import path from 'node:path'
import { tmpdir } from 'node:os'
import { store } from '../web/rover-server/store.mjs'
import { connectionCountry } from '../web/rover-server/countries.mjs'
import { countryCode, regions } from '../web/rover-pack/regions.mjs'
import { countryName, flag, suggested } from '../web/rover-pack/country.mjs'
import { evening, lap } from './rover-online-kit.mjs'

const create = (db, n) => db.create(Buffer.alloc(32, n), 'Driver ' + n)
const finish = (db, owner, track, time = 30, kind = 'lap') =>
  db.record({
    player: owner.id,
    track,
    kind,
    time,
    laps: 1,
    loadout: { kind: 'courier' },
    inputs: new Uint8Array([1, 2, 3]),
  })
const top = (db, track, kind = 'lap', span = 'all') =>
  db.board({ track, kind, span, limit: 20, offset: 0 }).rows[0]

test('only an explicit local resolver may suggest a valid connection country', () => {
  assert.equal(regions.length, 249)
  assert.equal(new Set(regions).size, 249)
  const request = { headers: { 'x-country': 'FR' } }
  assert.equal(connectionCountry(request), '')
  assert.equal(
    connectionCountry(request, r => (r === request ? 'kz' : '')),
    'KZ',
  )
  assert.equal(
    connectionCountry(request, () => {
      throw Error('unavailable')
    }),
    '',
  )
  for (const code of [
    'EU',
    'XX',
    'ZZ',
    'QZ',
    '001',
    'UK',
    'дa',
    'ⓕⓡ',
    'US\n',
    'GB/UK',
    {},
    true,
    undefined,
    null,
  ]) {
    assert.equal(countryCode(code), '')
    assert.equal(flag(code), '')
  }
  assert.ok(countryName('FR'))
  assert.match(flag('KZ'), /🇰🇿/)
  assert.equal(suggested('en'), '')
  assert.equal(suggested('fa-IR'), 'IR')
  assert.equal(suggested('kk-KZ'), 'KZ')
  assert.equal(suggested('not a locale'), '')
})

test('automatic flag follows the verified connection and never overwrites a manual choice', t => {
  const db = store(':memory:', { rules: 1 })
  t.after(() => db.close())
  const a = create(db, 1)
  assert.equal(db.flags.attach(a, 'FR'), true)
  assert.equal(db.flags.attach(a, 'FR'), false)
  assert.equal(db.flags.attach(a, ''), true)
  assert.equal(db.profile(a.id).country, undefined)
  db.flags.set(a.id, 'manual', 'KZ')
  assert.equal(db.flags.attach(db.byId(a.id), 'US'), false)
  assert.equal(db.profile(a.id).country, 'KZ')
})

test('snapshot flags survive profile changes, use only faster times and never backfill', t => {
  const db = store(':memory:', { rules: 1 })
  t.after(() => db.close())
  const a = create(db, 1),
    b = create(db, 2)
  finish(db, a, 0)
  db.flags.attach(a, 'NL')
  db.flags.set(b.id, 'manual', 'BR')
  finish(db, b, 0, 31)
  assert.equal(top(db, 0).country, undefined)
  assert.deepEqual(db.flags.table(71), { rows: [], total: 0 })
  finish(db, a, 1)
  assert.equal(top(db, 1).country, 'NL')
  db.flags.set(a.id, 'manual', 'JP')
  assert.equal(db.flags.attach(db.byId(a.id), 'GB'), false)
  assert.equal(db.profile(a.id).country, 'JP')
  for (const n of [31, 30]) finish(db, a, 1, n)
  for (const span of ['all', 'week', 'day']) assert.equal(top(db, 1, 'lap', span).country, 'NL')
  finish(db, a, 2, 29)
  finish(db, a, 100, 36, 'daily')
  assert.equal(top(db, 100, 'daily').country, 'JP')
  db.finished({
    track: 3,
    whole: true,
    rows: [
      { player: a.id, place: 1, time: 52 },
      { player: b.id, place: 2, time: 58 },
    ],
  })
  assert.equal(top(db, 3, 'race').country, 'JP')
  assert.equal(db.flags.table(71).total, 2)
  assert.deepEqual(
    db.flags.table(71).rows.map(r => [r.country, r.rank, r.crowns]),
    [
      ['JP', 1, 1],
      ['NL', 1, 1],
    ],
  )
  assert.deepEqual(
    db.profile(a.id).records.map(r => r.country),
    [undefined, 'NL', 'JP'],
  )
  assert.equal(db.records(71).find(r => r.track === 1).country, 'NL')
  finish(db, a, 1, 28)
  assert.equal(top(db, 1).country, 'JP')
  assert.deepEqual(
    db.flags.table(71).rows.map(r => [r.country, r.crowns]),
    [['JP', 2]],
  )
  db.flags.set(a.id, 'hidden', 'DE')
  assert.equal(db.flags.attach(db.byId(a.id), 'PL'), false)
  assert.equal(top(db, 1).country, undefined)
  assert.equal(db.profile(a.id).country, undefined)
  assert.ok(db.profile(a.id).records.every(r => !r.country))
  assert.equal(db.flags.table(71).total, 0)
  finish(db, a, 2, 26)
  db.flags.set(a.id, 'manual', 'UA')
  assert.equal(top(db, 1).country, 'JP')
  assert.equal(top(db, 2).country, undefined)
  assert.equal(db.flags.table(71).total, 1)
  db.erase(a.id)
  assert.equal(db.flags.table(71).rows[0].tag, b.tag)
})

test('one country per world lap, tied times respect the board and the national leader changes', t => {
  const db = store(':memory:', { rules: 1, now: () => 1000 })
  t.after(() => db.close())
  const a = create(db, 1),
    b = create(db, 2),
    c = create(db, 3)
  db.flags.set(a.id, 'manual', 'DE')
  db.flags.set(b.id, 'manual', 'US')
  db.flags.set(c.id, 'manual', 'DE')
  finish(db, b, 0, 30)
  finish(db, a, 0, 30)
  assert.equal(top(db, 0).tag, a.tag)
  finish(db, a, 1)
  finish(db, c, 2)
  finish(db, b, 3)
  assert.equal(db.flags.table(71).rows[0].tag, a.tag)
  finish(db, c, 0, 27)
  assert.deepEqual(db.flags.table(71).rows[0], {
    country: 'DE',
    tag: c.tag,
    name: c.name,
    rank: 1,
    wins: 2,
    crowns: 3,
  })
  db.flags.set(c.id, 'hidden')
  assert.equal(db.flags.table(71).total, 2)
  assert.equal(db.flags.table(71).rows[0].tag, a.tag)
  finish(db, b, 0, 26)
  assert.equal(db.flags.table(71).rows[0].country, 'US')
})

test('community crowns require two human lap rows and exclude unpublished and moderated circuits', t => {
  const db = store(':memory:', { rules: 1 })
  t.after(() => db.close())
  const a = create(db, 1),
    b = create(db, 2)
  db.flags.attach(a, 'FI')
  db.flags.attach(b, 'BR')
  const publish = () => db.publish({ player: a.id, name: 'Wind', plan: {}, region: 0, length: 200 })
  const track = publish()
  finish(db, a, track, 33)
  finish(db, a, track, 32)
  finish(db, b, track, 38, 'race')
  assert.equal(db.flags.table(71, true).total, 0)
  finish(db, b, track, 31)
  assert.equal(db.flags.table(71, true).rows[0].tag, b.tag)
  assert.equal(db.flags.table(71, false).total, 0)
  for (let i = 3; i <= 7; i++) db.mark(track, 'flag', create(db, i).id, true)
  assert.equal(db.flags.table(71, true).total, 0)
  db.mark(track, 'flag', 7, false)
  assert.equal(db.flags.table(71, true).total, 1)
  db.unpublish(track)
  assert.equal(db.flags.table(71, true).total, 0)
})

test('optional country migration preserves legacy results across restart without assigning flags', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'rover-flags-'))
  const file = path.join(root, 'race.db')
  let db
  try {
    db = store(file, { rules: 1 })
    const a = create(db, 1)
    finish(db, a, 0)
    const version = db.db.prepare('PRAGMA user_version').get().user_version
    db.db
      .exec(`DROP TRIGGER flag_on_insert; DROP TRIGGER flag_on_improve; ALTER TABLE best DROP COLUMN country;
      ALTER TABLE players DROP COLUMN country; ALTER TABLE players DROP COLUMN flag_mode;`)
    db.close()
    db = store(file, { rules: 1 })
    assert.equal(db.db.prepare('PRAGMA user_version').get().user_version, version)
    assert.equal(top(db, 0).country, undefined)
    db.flags.set(a.id, 'manual', 'CN')
    finish(db, a, 1)
    db.close()
    db = store(file, { rules: 1 })
    assert.equal(top(db, 0).country, undefined)
    assert.equal(top(db, 1).country, 'CN')
    assert.equal(db.profile(a.id).country, 'CN')
    assert.deepEqual(db.db.prepare('PRAGMA foreign_key_check').all(), [])
  } finally {
    db?.close()
    rmSync(root, { recursive: true, force: true })
  }
})

test('two clients can change only their own flag. Rankings never transmit connection details', async t => {
  const e = evening()
  t.after(() => e.records.close())
  const a = e.person({ name: 'Bubbles' })
  const b = e.person({ name: 'Cloud' })
  await e.run(1)
  const { tag } = await a.wait(a.net.country())
  const other = await b.wait(b.net.country())
  await assert.rejects(b.wait(b.net.country({ tag, mode: 'manual', country: 'FR' })), {
    why: 'who',
  })
  await assert.rejects(b.wait(b.net.country({ tag: other.tag, mode: 'manual', country: 'XX' })), {
    why: 'country',
  })
  await a.wait(a.net.country({ tag, mode: 'manual', country: 'GB' }))
  await a.wait(a.net.submit(lap({ track: 1 })))
  await b.wait(b.net.follow(tag, true))
  await a.wait(a.net.friendship(b.net.me.tag, 'accept'))
  assert.equal((await b.wait(b.net.friends()))[0].country, 'GB')
  const world = await b.wait(b.net.countries())
  assert.equal(world.total, 1)
  assert.deepEqual(Object.keys(world.rows[0]).sort(), [
    'country',
    'crowns',
    'name',
    'rank',
    'tag',
    'wins',
  ])
  assert.equal((await b.wait(b.net.records())).rows[0].country, 'GB')
  const profile = await b.wait(b.net.player(tag))
  assert.equal(profile.country, 'GB')
  assert.equal(profile.detected, undefined)
  assert.equal(profile.flag_mode, undefined)
  await a.wait(a.net.country({ tag, mode: 'hidden' }))
  assert.equal((await b.wait(b.net.records())).rows[0].country, undefined)
  assert.equal((await b.wait(b.net.countries())).total, 0)
  assert.deepEqual(e.failures, [])
})
