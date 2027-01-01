import test from 'node:test'
import assert from 'node:assert/strict'
import { evening, lap } from './rover-online-kit.mjs'
import { store } from '../web/rover-server/store.mjs'
import { hashOf } from '../web/rover-server/hall.mjs'
import { confidence, receipt } from '../web/rover-server/community.mjs'
import { RULES } from '../web/rover-pack/arena.mjs'
import { begin } from '../web/rover-pack/editor-starts.mjs'
import { encode } from '../web/rover-pack/editor-link.mjs'
import { shelf } from '../web/rover-pack/editor-shelf.mjs'
import { planOf } from '../web/rover-pack/editor-sketch.mjs'
import { putDrive } from '../web/rover-pack/wire.mjs'
import { goals, targetLine } from '../web/rover-pack/community/goals.mjs'
import { invite, shared, mapNumber, noteOf } from '../web/rover-pack/community/meta.mjs'
import { outline, coordinates } from '../web/rover-pack/community/shape.mjs'

const template = begin(0)
const plan = { ...planOf(template), code: encode(template) }
const fixture = t => {
  let at = Date.UTC(2027, 0, 1)
  const db = store(':memory:', { rules: RULES, now: () => at++ })
  t.after(() => db.close())
  const drivers = [
    'Ada',
    'Zack',
    'Hana',
    'Moss',
    'June',
    'Will',
    'Jim',
    'Opal',
    'Tau',
    'Sky',
    'Sol',
  ].map(n => db.create(hashOf(n), n))
  const make = (i = 0) =>
    db.publish({
      player: drivers[0].id,
      name: 'Route ' + i,
      plan,
      region: 0,
      theme: 'sails',
      length: 194,
    })
  const finish = (track, index, time, extra = {}) =>
    db.record({
      player: drivers[index].id,
      track,
      kind: 'lap',
      laps: 1,
      time,
      inputs: new Uint8Array([1]),
      loadout: { kind: 'courier' },
      ...extra,
    })
  return { db, drivers, make, finish, advance: n => (at += n) }
}

test('public links include only a map number and an optional public challenge', () => {
  const clean = 'https://example.com/games/rover/?map=1537'
  assert.equal(
    invite('https://example.com/games/rover/?invite=private&secret=key#circuit=something', 1537),
    clean,
  )
  assert.equal(invite(clean, 1537, 'ABC23'), clean + '&challenge=ABC23')
  assert.equal(invite(clean, 1537, '12345-private'), clean)
  assert.equal(mapNumber('1e4'), 0)
  assert.equal(mapNumber(2 ** 40 + 1), 0)
  assert.equal(shared(clean).id, 1537)
  assert.equal(shared(clean.replace('?map=', '#world=')).id, 1537)
  assert.equal(shared(clean.replace('?map=1537', '#circuit=AAABBB')).code, 'AAABBB')
  assert.equal(noteOf('  E\u0301tape\n\u202efoyer   '), 'Étape foyer')
  assert.ok(coordinates(outline(plan)).length >= 60)
  assert.equal(coordinates('"><script>').length, 0)
})

test('clean first start, nearest faster ghost, personal leader and no cross-map or forged targets', () => {
  const mine = { tag: 'ANA23', name: 'Ana', ghost: 3, time: 28.1 }
  const next = { tag: 'NOVA2', name: 'Nova', ghost: 2, time: 27 }
  const champion = { tag: 'BEA23', name: 'Bea', ghost: 1, time: 23 }
  assert.equal(goals({ targets: { champion } }).pick.id, 'none')
  const g = goals({ targets: { me: mine, next, champion } })
  assert.equal(g.pick.tag, next.tag)
  assert.equal(goals({ targets: { me: champion, champion } }).pick.ghost, champion.ghost)
  const got = { ...next, view: { track: 1010, laps: 1 }, path: [[0, 0, 0, 0, 0, 0, 0]] }
  assert.equal(targetLine(g.pick, got, 1009, []), null)
  assert.equal(targetLine(g.pick, { ...got, tag: mine.tag }, 1010, []), null)
  assert.equal(targetLine(g.pick, { ...got, time: 23 }, 1010, []), null)
  assert.equal(targetLine(g.pick, got, 1010, []).line, got.path)
})

test('the store scores distinct non-author finishers, retains historical totals and rejects repeat receipts atomically', t => {
  const { db, drivers, make, finish } = fixture(t)
  const first = make(),
    second = make(2)
  const saved = putDrive(Uint32Array.from([1000, 2000, 3000]))
  const stamp = receipt(saved, 3)
  assert.deepEqual(stamp, receipt(putDrive([1000, 2000, 3000, 4000]), 3))
  assert.notDeepEqual(stamp, receipt(putDrive([1000, 2001, 3000]), 3))
  let credits = 0
  const onMapFinish = facts => {
    assert.equal(db.db.isTransaction, true)
    assert.equal(facts.proof, stamp.toString('hex'))
    credits++
    return { credits: 5 }
  }
  const win = finish(first, 1, 23, { stamp, onMapFinish })
  assert.equal(win.mapReward.credits, 5)
  assert.equal(finish(first, 1, 23, { stamp, onMapFinish }).duplicate, true)
  assert.equal(credits, 1)
  assert.equal(db.circuit(first).drives, 1)
  db.mark(first, 'like', drivers[1].id, true)
  finish(first, 1, 24)
  finish(first, 1, 24.1)
  finish(first, 0, 22)
  for (let index = 1; index <= 10; index++) {
    finish(second, index, 22 + index)
    if (index <= 9) db.mark(second, 'like', drivers[index].id, true)
  }
  const rating = db.maps.catalog(drivers[2].id, { sort: 'rated' })
  assert.deepEqual(
    rating.rows.map(r => [r.id, r.drivers, r.likes]),
    [
      [second, 10, 9],
      [first, 1, 1],
    ],
  )
  assert.equal(rating.rows[1].time, null)
  assert.equal(rating.rows[1].drives, 4)
  assert.equal(rating.rows[1].best.time, 22)
  assert.equal(confidence(0, 0), 0)
  assert.ok(confidence(9, 10) > confidence(1, 1))
  const prior = db.circuit(first).drives
  const bad = () =>
    finish(first, 1, 21, {
      stamp: Buffer.from([42]),
      onMapFinish: () => {
        throw Error('rollback')
      },
    })
  assert.throws(bad, /rollback/)
  assert.equal(db.circuit(first).drives, prior)
  assert.equal(db.maps.targets(first, drivers[1].id).targets.me.time, 23)
})

test('private favorites and calls are bounded, mutual, quiet, expiring and removed with the publication', t => {
  const { db, drivers, make, finish, advance } = fixture(t)
  const [owner, a, b, c] = drivers
  const id = make()
  db.maps.star(a.id, id, true)
  db.maps.star(a.id, id, true)
  assert.equal(db.maps.catalog(a.id, { section: 'saved' }).rows.length, 1)
  assert.equal(db.maps.catalog(b.id, { section: 'saved' }).rows.length, 0)
  finish(id, 0, 14)
  finish(id, 1, 25)
  db.follow(a.id, b.id, true)
  finish(id, 2, 23)
  assert.equal(db.maps.unread(a.id), 0)
  db.follow(b.id, a.id, true)
  finish(id, 1, 22)
  assert.equal(db.maps.unread(b.id), 1)
  const peer = db.maps.catalog(b.id, { section: 'calls' }).rows[0]
  assert.equal(peer.call.tag, a.tag)
  assert.equal(peer.call.crown, false)
  db.maps.seen(b.id, peer.call.id)
  finish(id, 1, 21)
  assert.equal(db.maps.unread(b.id), 0)
  db.follow(a.id, b.id, false)
  assert.equal(db.maps.catalog(b.id, { section: 'calls' }).rows.length, 0)
  finish(id, 3, 12)
  assert.equal(db.maps.unread(owner.id), 1)
  assert.equal(db.maps.catalog(owner.id, { section: 'calls' }).rows[0].call.crown, true)
  finish(id, 0, 11)
  assert.equal(db.maps.unread(owner.id), 0)
  db.unpublish(id)
  assert.equal(db.maps.catalog(a.id, { section: 'saved' }).rows.length, 0)
  for (let n = 0; n < 101; n++) {
    const track = make(n)
    assert.equal(db.maps.star(a.id, track, true).ok, n < 100)
    if (n < 27) {
      finish(track, 0, 15)
      finish(track, 3, 14)
    }
  }
  assert.equal(db.maps.unread(owner.id), 24)
  assert.equal(db.maps.unread(c.id), 0)
  advance(31 * 86400000)
  assert.equal(db.maps.unread(owner.id), 0)
  db.maps.tidy()
  assert.equal(db.db.prepare('select count(*) n from community_calls').get().n, 0)
})

test('publication does not require an author lap and never records a validation bot', async t => {
  const e = evening(),
    a = e.person({ name: 'Aster' }),
    b = e.person({ name: 'Bo' })
  t.after(() => e.records.close())
  await e.run(1)
  const publish = opt => a.wait(a.net.publish({ plan, ...opt }), 60)
  assert.equal((await publish({ description: 'a'.repeat(151) })).why, 'description')
  const created = await publish({ description: 'Cafe\u0301 \n over the hill' })
  assert.equal(created.ok, true)
  const id = created.id
  const open = () => b.wait(b.net.community({ action: 'map', circuit: id }))
  const blank = await open()
  assert.equal(blank.drives, 0)
  assert.equal(blank.best, null)
  assert.equal(blank.author, 0)
  assert.equal(blank.description, 'Café over the hill')
  assert.equal((await a.wait(a.net.like(id))).why, 'self')
  assert.equal((await b.wait(b.net.like(id))).why, 'drive')
  const run = lap({ track: id, plan })
  const first = await b.wait(b.net.submit(run), 60)
  assert.ok(first.mapFinish)
  assert.equal(first.mapFinish.track, id)
  assert.equal(first.mapFinish.before, null)
  assert.equal(first.mapFinish.rank, 1)
  assert.deepEqual(Object.keys(first.mapFinish).sort(), [
    'before',
    'best',
    'proof',
    'rank',
    'time',
    'track',
  ])
  assert.equal((await b.wait(b.net.submit(run))).mapFinish, undefined)
  const extra = Uint32Array.from([...run.inputs, 0, 0])
  assert.equal((await b.wait(b.net.submit({ ...run, inputs: extra }))).mapFinish, undefined)
  assert.equal((await open()).drives, 1)
  assert.equal((await b.wait(b.net.like(id))).likes, 1)
  assert.equal((await open()).targets.me.tag, b.net.me.tag)
  const other = await a.wait(
    a.net.community({ action: 'map', circuit: id, challenge: b.net.me.tag }),
  )
  assert.equal(other.targets.me, null)
  assert.equal(other.targets.rival.tag, b.net.me.tag)
  const result = await a.wait(a.net.community({ action: 'catalog', section: 'published' }))
  assert.equal(result.rows[0].id, id)
  assert.ok(!JSON.stringify(result).includes('inputs'))
  assert.ok(!JSON.stringify(result).includes('plan'))
  assert.deepEqual(e.failures, [])
})

test('an edited published map becomes its own draft even if only the scenery changes', () => {
  const db = new Map()
  const storage = { getItem: k => db.get(k), setItem: (k, v) => db.set(k, v) }
  const local = shelf(storage)
  const item = local.make(template)
  local.published(item, 1000)
  local.keep(item, { ...template, time: 2 })
  assert.equal(local.online(item), 0)
  const again = shelf(storage)
  const prior = again.list[0]
  assert.equal(again.online(prior), 0)
  again.keep(prior, template)
  assert.equal(again.online(prior), 1000)
})
