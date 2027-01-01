import assert from 'node:assert/strict'
import test from 'node:test'
import { pack, unpack } from '../web/rover-pack/paint/art.mjs'
import { driverRow, sharedRover } from '../web/rover-pack/roster.mjs'
import { full } from '../web/rover-pack/upgrades.mjs'
import { asks } from '../web/rover-server/asks.mjs'
import { hashOf } from '../web/rover-server/hall.mjs'
import { evening } from './rover-online-kit.mjs'

const kit = {
  kind: 'barrow',
  skin: 4,
  build: full('mud', 'v8'),
  flag: { ink: 'aqua', shape: 'heart' },
}
const design = pack({
  items: [
    { id: 'bolt', side: 'left', size: 0.45 },
    { id: '#custom', side: 'lid' },
  ],
})

test('a record cannot impersonate the active rover or inject another driver into the row', () => {
  const row = { tag: 'ABC2Z', name: 'A<b>', kind: 'courier', skin: 2 }
  const text = driverRow(row, '', 'Courier')
  assert.ok(text.includes('A&#60;b&#62;') && text.includes('Set with Courier'))
  assert.equal(sharedRover(row), null)
  assert.equal(sharedRover({ ...row, loadout: { kind: 'unknown' } }), null)
  assert.equal(sharedRover({ ...row, loadout: kit, tag: 'ABC2Z"><img' }), null)
  const last = sharedRover({ ...row, loadout: kit, wrap: 'B'.repeat(20) })
  assert.equal(last.kit.kind, 'barrow')
  assert.equal(last.active, false)
  assert.equal(last.stamp, '')
  assert.notEqual(last.key, sharedRover({ ...row, loadout: kit, stickers: design }).key)
  assert.notEqual(last.key, sharedRover({ ...row, loadout: { ...kit, skin: 3 } }).key)
})

test('one roster answer reads up to eight public outfits, with explicit legacy and missing drivers', async t => {
  const e = evening()
  t.after(() => e.records.close())
  const reader = e.person({ name: 'Viewer' })
  const db = e.records
  const all = Array.from({ length: 12 }, (_, i) =>
    db.create(hashOf('roster-fixture-' + i), 'Pilot ' + i),
  )
  for (const [i, p] of all.entries()) {
    if (i === 1) continue
    db.display(p.id, { ...kit, kind: 'pip', private: 'never', art: 'never', name: 'never' }, design)
    if (i > 2) db.showcase(p.id, { ...kit, wear: 'never' }, '', 'never', 'private-raster')
  }
  db.db.prepare("UPDATE driver_cards SET kit='invalid-json' WHERE player=?").run(all[2].id)
  await e.run(1)
  const look = tags => reader.wait(reader.net.roster(tags))
  const tags = all.map(p => p.tag)
  assert.deepEqual(await look(tags), [])
  assert.deepEqual(await look([tags[1], tags[2], null, {}, 1, [], 'X', 'bad']), [])
  const rows = await look([tags[0], tags[3], tags[0], tags[4], tags[5], tags[6], tags[7], tags[8]])
  assert.equal(rows.length, 7)
  const last = rows.find(row => row.tag === tags[0])
  assert.equal(last.showcase, false)
  assert.equal(last.loadout.kind, 'pip')
  assert.deepEqual(
    unpack(last.stickers).items.map(i => i.id),
    ['bolt'],
  )
  const active = rows.find(row => row.tag === tags[3])
  assert.equal(active.showcase, true)
  assert.deepEqual(active.loadout, kit)
  assert.equal(active.stickers, undefined)
  assert.ok(
    !/private|raster|never|binding|stamp|wear|avatar|history|records/.test(JSON.stringify(rows)),
  )
  assert.deepEqual(e.failures, [])
})

test('multiple published thumbnails on the same connection revoke independently and instantly', async t => {
  const e = evening()
  const db = e.records
  t.after(() => db.close())
  const a = e.person({ name: 'Aster' }),
    b = e.person({ name: 'Brook' }),
    viewer = e.person({ name: 'Casey' })
  await e.run(1)
  for (const p of [a, b, viewer]) await p.wait(p.net.self())
  const publish = (p, media) => db.showcase(db.byTag(p.net.me.tag).id, kit, design, 'slot', media)
  const aStamp = publish(a, 'A'),
    bStamp = publish(b, 'B')
  const inspect = async (p = viewer) => p.wait(p.net.roster([a.net.me.tag, b.net.me.tag]))
  const editions = async (p = viewer) =>
    (await inspect(p))
      .map(row => row.wrap)
      .filter(Boolean)
      .sort()
  assert.deepEqual(await editions(a), [])
  assert.deepEqual(await editions(), [])
  for (const other of [a, b]) await viewer.wait(viewer.net.follow(other.net.me.tag))
  assert.deepEqual(await editions(), [])
  for (const other of [a, b]) await other.wait(other.net.follow(viewer.net.me.tag))
  assert.deepEqual(await editions(), [aStamp, bStamp].sort())
  const resolve = (p, stamp) => viewer.wait(viewer.net.publicWrap(p.net.me.tag, stamp))
  assert.deepEqual(await resolve(a, aStamp), { image: 'A' })
  assert.deepEqual(await resolve(b, bStamp), { image: 'B' })
  const removed = () =>
    viewer.heard.filter(event => event.type === 'wrap-removed').map(event => event.stamp)
  await a.wait(a.net.showcase({ action: 'clear', tag: a.net.me.tag }))
  await e.run(0.2)
  assert.deepEqual(removed(), [aStamp])
  await assert.rejects(resolve(a, aStamp), error => error.why === 'gone')
  assert.deepEqual(await editions(), [bStamp])
  await viewer.wait(viewer.net.follow(b.net.me.tag, false))
  await e.run(0.2)
  assert.deepEqual(removed(), [aStamp, bStamp])
  await assert.rejects(resolve(b, bStamp), error => error.why === 'gone')
  assert.deepEqual(await editions(), [])
  assert.deepEqual(e.failures, [])
})

test('backpressure, stale clients and budget limits constrain roster work before reads', async t => {
  const e = evening()
  t.after(() => e.records.close())
  const db = e.records
  const player = db.create(hashOf('reader'), 'Reader')
  const c = {
    version: 2,
    same: true,
    open: true,
    key: hashOf('reader'),
    player,
    address: 'fixture',
    wire: { late: 0 },
  }
  const api = asks({ store: db, races: { waiting: 0 }, world: { list: [] }, clock: () => 0 })
  const call = () => api.answer(c, { what: 'roster', tags: [player.tag] })
  c.wire.late = 262145
  assert.equal((await call()).why, 'gone')
  c.wire.late = 0
  c.same = false
  assert.equal((await call()).why, 'gone')
  c.same = true
  for (let i = 0; i < 120; i++) assert.deepEqual((await call()).body, [])
  assert.equal((await call()).why, 'slow')
})
