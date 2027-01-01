import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { evening, lap } from './rover-online-kit.mjs'
import { begin } from '../web/rover-pack/editor-starts.mjs'
import { encode } from '../web/rover-pack/editor-link.mjs'
import { store } from '../web/rover-server/store.mjs'
import { shelf } from '../web/rover-pack/editor-shelf.mjs'
import { planOf } from '../web/rover-pack/editor-sketch.mjs'
import { RULES } from '../web/rover-pack/arena.mjs'

test('the published list is scoped by tag and the author cannot vote on either endpoint or in storage', async () => {
  const e = evening()
  const a = e.person({ name: 'North' }),
    b = e.person({ name: 'South' })
  await e.run(1)
  const sketch = begin(0)
  const plan = { ...planOf(sketch), code: encode(sketch) }
  const run = lap({ track: plan.id, plan })
  const first = await a.wait(a.net.publish({ plan, run }), 60)
  const second = await b.wait(b.net.publish({ plan: { ...plan, name: 'South bend' }, run }), 60)
  assert.equal(first.ok, true)
  assert.equal(second.ok, true)
  const who = e.records.byTag(a.net.me.tag).id
  const { rows, total } = await a.wait(a.net.circuits({ by: a.net.me.tag, sort: 'new' }))
  assert.equal(total, 1)
  assert.equal(rows[0].id, first.id)
  assert.equal(rows[0].mine, true)
  for (const call of [a.net.like(first.id), a.net.flag(first.id)]) {
    const response = await a.wait(call)
    assert.equal(response.ok, false)
    assert.equal(response.why, 'self')
  }
  assert.equal(e.records.mark(first.id, 'like', who, true), 0)
  assert.equal(e.records.mark(first.id, 'flag', who, true), 0)
  assert.equal((await a.wait(a.net.circuit(first.id))).liked, false)
  assert.equal((await b.wait(b.net.flag(first.id))).ok, true)
  assert.equal((await b.wait(b.net.submit({ ...run, track: first.id }), 60)).ok, true)
  assert.deepEqual(await b.wait(b.net.like(first.id)), { ok: true, likes: 1 })
  assert.equal((await a.wait(a.net.circuit(first.id))).likes, 1)
  assert.equal(e.records.mark(first.id, 'flag', who, true), 1)
  assert.deepEqual(e.failures, [])
})

test('old self-votes are excluded from visible totals without losing other players’ marks', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rover-posted-'))
  const file = join(dir, 'local.db')
  const options = { rules: RULES, print: 'test' }
  try {
    const s = store(file, options)
    const owner = s.create(Buffer.alloc(32, 1), 'North', 0)
    const guest = s.create(Buffer.alloc(32, 2), 'South', 0)
    const id = s.publish({ player: owner.id, name: 'Old road', plan: {}, region: 0, length: 220 })
    s.mark(id, 'like', guest.id, true)
    s.close()
    const db = new DatabaseSync(file)
    for (const kind of ['like', 'flag'])
      db.prepare('INSERT INTO marks(circuit,kind,player) VALUES(?,?,?)').run(id, kind, owner.id)
    db.prepare('UPDATE circuits SET likes=2,flags=1 WHERE id=?').run(id)
    db.close()
    const fresh = store(file, options)
    assert.equal(fresh.circuit(id, owner.id).liked, false)
    assert.equal(fresh.circuit(id, guest.id).liked, true)
    assert.equal(fresh.circuit(id).likes, 1)
    fresh.close()
    const verify = new DatabaseSync(file)
    const actual = verify.prepare('SELECT flags FROM circuits WHERE id=?').get(id)
    assert.equal(actual.flags, 0)
    verify.close()
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('lighting and location keep the same best. Rain is timed separately and dry times remain visible.', () => {
  const items = new Map()
  const library = shelf({ getItem: k => items.get(k) ?? null, setItem: (k, v) => items.set(k, v) })
  const start = begin(0)
  const entry = library.make(start)
  library.finish(entry, planOf(start).id, 41.007)
  const dark = { ...start, place: 10, time: 2 }
  library.keep(entry, dark)
  assert.equal(library.best(entry), 41.007)
  const rain = { ...dark, sky: 1 }
  library.keep(entry, rain)
  assert.equal(library.best(entry), 0)
  assert.deepEqual(library.otherWeather(entry, planOf(rain)), { weather: 'Clear', time: 41.007 })
  library.finish(entry, planOf(rain).id, 44.555)
  library.keep(entry, dark)
  assert.equal(library.best(entry), 41.007)
  assert.equal(library.best(entry, planOf(rain).id), 44.555)
})
