import test from 'node:test'
import assert from 'node:assert/strict'
import { evening, lap } from './rover-online-kit.mjs'
import { RULES } from '../web/rover-pack/arena.mjs'
import { begin } from '../web/rover-pack/editor-starts.mjs'
import { planOf } from '../web/rover-pack/editor-sketch.mjs'
import { encode } from '../web/rover-pack/editor-link.mjs'
import { addVehicle, collection } from '../web/rover-pack/collection.mjs'
import { blank, revive } from '../web/rover-pack/driver.mjs'
import { career, readCareer } from '../web/rover-pack/progress/model.mjs'
import { plain } from '../web/rover-pack/upgrades.mjs'
import { recordQueue } from '../web/rover-pack/record-queue.mjs'
import { CLAIMS, claimId } from '../web/rover-pack/map-claims.mjs'
import { wallet } from '../web/rover-pack/wallet.mjs'
import { store } from '../web/rover-server/store.mjs'
import { hashOf } from '../web/rover-server/hall.mjs'
import { CLAIM_LIFETIME } from '../web/rover-server/map-claims.mjs'

const sketch = begin(0)
const plan = { ...planOf(sketch), code: encode(sketch) }
const turn = () => new Promise(setImmediate)
const account = ({ credits = 60, profile = blank() } = {}) => {
  const me = { credits }
  const pack = { profile, acts: {}, save() {} }
  wallet(
    {
      profile: () => me,
      credit: n => {
        me.credits += n
      },
    },
    pack,
  )
  return { me, pack }
}

for (const linked of [false, true])
  test(
    'a lost community finish acknowledgement on a ' +
      (linked ? 'linked' : 'single-device') +
      ' profile',
    async t => {
      const e = evening()
      t.after(() => e.records.close())
      const owner = e.person({ name: 'Owner' }),
        driver = e.person({ name: 'Visitor', delay: 600 })
      await e.run(2.5)
      const { tag, id } = await driver.wait(driver.net.self())
      const sync = (task, data = {}) => driver.wait(driver.net.progress({ task, tag, ...data }))
      const head = await sync('head')
      assert.equal(head.rev, 0)
      assert.equal(head.linked, false)
      if (linked) {
        const all = collection()
        addVehicle(all, 'courier')
        assert.ok(
          (await sync('begin', { state: readCareer(career({ credits: 60 }, blank(), all)) })).ok,
        )
      }
      const { id: track } = await owner.wait(owner.net.publish({ plan }))
      const run = lap({ track, plan, loadout: { kind: 'courier', build: plain() } })
      const { me, pack } = account()
      const accepted = []
      driver.net.on(event => {
        if (event.type !== 'map-finish') return
        accepted.push(event)
        pack.onMapFinish(event.answer, null)
      })
      const outgoing = driver.net.submit(run).catch(error => ({ why: error.why }))
      // Disconnect after committing the lap but before the answer can arrive.
      for (let k = 0; k < 320 && e.records.circuit(track).drives === 0; k++) {
        await e.run(0.02)
        await turn()
      }
      assert.equal(e.records.circuit(track).drives, 1)
      driver.plug(false)
      await e.run(1)
      assert.equal((await outgoing).why, 'offline')
      assert.equal(accepted.length, 0)
      const queued = Object.values(driver.shelf)
      assert.equal(queued.length, 1)
      assert.ok(claimId(queued[0].claim))
      driver.plug(true)
      driver.net.connect()
      for (let k = 0; k < 400 && driver.net.pendingRun({ track }); k++) {
        await e.run(0.04)
        await turn()
      }
      assert.equal(driver.net.pendingRun({ track }), null)
      const state = linked ? (await sync('read')).state : null
      const book = state?.book ?? pack.profile
      const balance = state?.credits ?? me.credits
      assert.equal(book.history.length, 1)
      const row = book.history[0]
      assert.equal(row.track, track)
      assert.equal(row.time, Math.round(run.time * 1000))
      assert.equal(balance, 60 + row.credits)
      assert.equal(book.xp, row.gained)
      assert.ok(row.credits > 0 && row.gained > 0)
      if (linked) {
        assert.equal(accepted.length, 0)
        assert.equal((await sync('head')).rev, 2)
      } else {
        assert.equal(accepted.length, 1)
        assert.equal(accepted[0].retry, true)
        // A browser can close after the local save but before removing a
        // queued request. The reloaded wallet must ignore the same proof.
        const fromDisk = account({ credits: balance, profile: revive(JSON.stringify(book)) })
        fromDisk.pack.onMapFinish(accepted[0].answer, null)
        assert.equal(fromDisk.me.credits, balance)
        assert.equal(fromDisk.pack.profile.history.length, 1)
        assert.equal(fromDisk.pack.profile.xp, row.gained)
      }
      const repeated = await driver.wait(driver.net.submit(run))
      assert.equal(repeated.mapFinish, undefined)
      assert.equal(repeated.mapReward, undefined)
      assert.equal(e.records.circuit(track).drives, 1)
      assert.ok(!(await driver.wait(driver.net.community({ action: 'map', circuit: track }))).claim)
      assert.equal(e.records.maps.catalog(id, { section: 'browse' }).rows[0].time, run.time)
      if (linked) assert.deepEqual((await sync('read')).state, state)
    },
  )

function queueTest() {
  let selected = 'Original'
  let active = 'Original'
  let data = {},
    lock = Promise.resolve()
  const shelf = {
    tag: () => selected,
    read: () => structuredClone(data),
    write: value => {
      data = structuredClone(value)
    },
    lock: fn => (lock = lock.then(fn, fn)),
  }
  const packets = [],
    events = []
  const timer = { setTimeout: () => 1, clearTimeout() {} }
  const create = () =>
    recordQueue({
      shelf,
      capacity: CLAIMS,
      player: () => active,
      ready: () => true,
      timers: timer,
      send: wire => new Promise(resolve => packets.push({ wire, resolve })),
      tell: event => {
        if (event.type === 'map-finish') events.push(event)
      },
    })
  return {
    create,
    shelf,
    packets,
    events,
    select: tag => {
      selected = tag
    },
    connect: tag => {
      active = tag
    },
  }
}
const record = { track: 1400, v: 2, p: 'race', inputs: 'test-commands', time: 41 }
const paid = {
  ok: true,
  mapFinish: { track: record.track, proof: 'a'.repeat(32), time: record.time },
  mapReward: { local: true },
}

test('changing profile before or during a retry never sends or applies another driver’s receipt', async () => {
  const q = queueTest()
  const owner = q.create()
  const first = owner.submit(record)
  await turn()
  const token = q.packets[0].wire.claim
  q.packets[0].resolve({ ok: false, why: 'offline' })
  await first
  q.select('Other')
  q.connect('Other')
  const other = q.create()
  assert.equal(other.pendingRun(record), null)
  other.deliver()
  await turn()
  assert.equal(q.packets.length, 1)
  q.select('Original')
  q.connect('Original')
  owner.deliver()
  await turn()
  assert.equal(q.packets[1].wire.claim, token)
  q.select('Other')
  q.connect('Other')
  q.packets[1].resolve(paid)
  await turn()
  assert.equal(q.events.length, 0)
  assert.equal(Object.keys(q.shelf.read()).length, 1)
  q.select('Original')
  q.connect('Original')
  // Two live tabs can redeliver the same shelf entry. They share one lock.
  owner.deliver()
  q.create().deliver()
  await turn()
  assert.equal(q.packets.length, 4)
  for (const { wire, resolve } of q.packets.slice(2)) {
    assert.equal(wire.claim, token)
    resolve(paid)
  }
  await turn()
  assert.equal(q.events.length, 1)
  assert.equal(owner.pendingRun(record), null)
  assert.equal(Object.keys(q.shelf.read()).length, 0)
})

test('independent community finishes on one route do not displace each other', async () => {
  const q = queueTest(),
    page = q.create()
  const submit = async data => {
    const promise = page.submit(data)
    await turn()
    q.packets.at(-1).resolve({ ok: false, why: 'offline' })
    await promise
    return q.packets.at(-1).wire.claim
  }
  const first = await submit(record)
  const two = await submit({ ...record, time: 22, inputs: 'faster' })
  const three = await submit({ ...record, time: 22, inputs: 'same-time-different-commands' })
  assert.equal(new Set([first, two, three]).size, 3)
  assert.equal(await submit(record), first)
  assert.equal(Object.keys(q.shelf.read()).length, 3)
  assert.deepEqual(page.pendingRun(record), { time: 22 })
})

test('only the same map, proof, player and delivery ID recover the original amount until expiry', t => {
  let at = Date.UTC(2027, 0, 1)
  const db = store(':memory:', { rules: RULES, now: () => at })
  t.after(() => db.close())
  const driver = db.create(hashOf('test-map-driver'), 'Visitor')
  const owner = db.create(hashOf('test-map-owner'), 'Owner')
  const track = db.publish({ player: owner.id, plan, length: 194, region: 0, name: 'Test map' })
  const original = (i, extra = {}) => {
    const stamp = Buffer.alloc(16)
    stamp.writeUInt32LE(i)
    return db.record({
      player: driver.id,
      kind: 'lap',
      track,
      laps: 1,
      time: 20 + i / 1000,
      stamp,
      loadout: { kind: 'courier' },
      inputs: new Uint8Array([1]),
      claim: i.toString(16).padStart(32, '0'),
      onMapFinish: () => ({ local: true, award: { credits: 11, xp: 95 } }),
      ...extra,
    })
  }
  const initial = original(1)
  assert.deepEqual(
    original(1, { onMapFinish: () => assert.fail('must never regrant') }).mapReward,
    initial.mapReward,
  )
  assert.equal(original(1, { claim: 'f'.repeat(32) }).mapReward, undefined)
  assert.equal(original(1, { claim: 'wrong' }).mapReward, undefined)
  assert.equal(original(1, { onMapFinish: undefined }).mapReward, undefined)
  assert.equal(db.circuit(track).drives, 1)
  for (let i = 2; i <= CLAIMS + 1; i++) original(i)
  const count = () => db.db.prepare('SELECT count(*) n FROM community_delivery').get().n
  assert.equal(count(), CLAIMS)
  assert.equal(original(1).mapReward, undefined)
  assert.ok(original(2).mapReward)
  at += CLAIM_LIFETIME
  assert.equal(original(2).mapReward, undefined)
  db.tidy()
  assert.equal(count(), 0)
  assert.equal(original(2).duplicate, true)
  assert.equal(db.circuit(track).drives, CLAIMS + 1)
  assert.ok(original(CLAIMS + 2).mapReward)
  db.unpublish(track)
  assert.equal(count(), 0)
})
