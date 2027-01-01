import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { addVehicle, collection } from '../web/rover-pack/collection.mjs'
import { blank } from '../web/rover-pack/driver.mjs'
import { career, readCareer } from '../web/rover-pack/progress/model.mjs'
import { toText, putDrive } from '../web/rover-pack/wire.mjs'
import { nearest } from '../web/rover-pack/shop.mjs'
import { PART_BYTES } from '../web/rover-pack/account-code.mjs'
import { hashOf } from '../web/rover-server/hall.mjs'
import { evening, lap } from './rover-online-kit.mjs'
const nonce = () => randomBytes(16).toString('hex')
function original(credits = 2400) {
  const all = collection()
  addVehicle(all, 'courier')
  return readCareer(career({ credits }, blank(), all))
}
async function device(t, credits) {
  const e = evening()
  t.after(() => e.records.close())
  const a = e.person({ name: 'Ari' })
  await e.run(1)
  const me = await a.wait(a.net.self())
  const send = (p, task, fields = {}) => p.wait(p.net.progress({ task, tag: me.tag, ...fields }))
  const initial = original(credits)
  const first = await send(a, 'begin', { state: initial })
  assert.equal(first.rev, 1)
  // Use the second synthetic socket credential from evening().
  assert.ok(e.records.addDevice(me.id, hashOf('2000'.padStart(40, 'k'))))
  const b = e.person({ name: 'Test device' })
  await e.run(0.5)
  assert.equal(b.net.me.tag, me.tag)
  const act = (p, entry) => send(p, 'action', { entry })
  return { e, a, b, me, send, act, initial }
}

test('same balance on two sockets: no duplicate grant, no negative wallet, no delayed payment', async t => {
  const { a, b, send, act, initial } = await device(t, 1100)
  const op = { nonce: nonce(), type: 'rover', id: 'pip', kind: 'pip', price: -99999 }
  const first = await act(a, op)
  assert.equal(first.spent, 1000)
  assert.equal((await act(b, op)).again, true)
  const next = { ...op, nonce: nonce() }
  assert.equal((await act(b, next)).why, 'funds')
  assert.equal((await send(a, 'begin', { state: initial })).why, 'exists')
  assert.equal((await send(b, 'publish', { rev: 2, patch: { credits: 9999999 } })).why, 'change')
  const read = await send(b, 'read')
  assert.equal(read.state.credits, 100)
  assert.equal(read.rev, 2)
  assert.equal((await act(a, next)).again, true)
  assert.equal(Object.keys(read.state.garage.fleet).length, 2)
  assert.equal(b.heard.filter(x => x.type === 'progress').length, 1)
})

test('two independent purchases of the same model reserve separate chassis even across retries', async t => {
  const { a, b, send, act } = await device(t)
  const buy = () => ({ nonce: nonce(), type: 'rover', id: 'courier-2', kind: 'courier' })
  const one = buy(),
    two = buy()
  assert.equal((await act(a, one)).vehicle, 'courier-2')
  assert.equal((await act(b, two)).vehicle, 'courier-3')
  assert.equal((await act(b, two)).vehicle, 'courier-3')
  assert.equal((await send(b, 'publish', { rev: 2, patch: { current: 'courier' } })).why, 'stale')
  const v = await act(b, { type: 'part', id: 'courier-3', key: 'turbine:1', nonce: nonce() })
  const read = await send(a, 'read')
  assert.equal(read.state.credits, 400 - v.spent)
  assert.equal(read.state.garage.fleet['courier-3'].build.turbine, 1)
  assert.equal(read.state.garage.fleet['courier-2'].build.turbine, 0)
  assert.equal(
    (await send(b, 'publish', { rev: read.rev, patch: { 'courier-2/build/turbine': 5 } })).why,
    'change',
  )
})

test('only bound full device keys can read a career, publish a file, or erase a driver', async t => {
  const { e, a, b, me, send } = await device(t)
  const c = e.person({ name: 'Ali' })
  const d = e.person({ name: 'Bea' })
  await e.run(0.3)
  await c.wait(c.net.self())
  await assert.rejects(send(c, 'read'), e => e.why === 'who')
  const { code } = await a.wait(a.net.recovery())
  await d.wait(d.net.recover(code))
  assert.equal(d.net.me.tag, me.tag)
  await assert.rejects(send(d, 'read'), e => e.why === 'who')
  await assert.rejects(d.wait(d.net.erase()), e => e.why === 'who')
  await assert.rejects(a.wait(a.net.erase('WRONG')), e => e.why === 'who')
  assert.equal((await send(a, 'head')).rev, 1)
  assert.equal((await send(a, 'head')).linked, true)
  const data = randomBytes(PART_BYTES + 33)
  const digest = hashOf('an opaque test file').toString('base64url')
  await send(a, 'start', { digest, size: data.length })
  await assert.rejects(send(b, 'push', { index: 0, data: 'xxx' }), e => e.why === 'request')
  await send(a, 'push', { index: 0, data: toText(data.subarray(0, PART_BYTES)) })
  assert.equal(
    (await send(b, 'publish', { rev: 1, patch: {}, files: { 'pic-1': digest } })).why,
    'missing-file',
  )
  await send(a, 'push', { index: 1, data: toText(data.subarray(PART_BYTES)) })
  await assert.rejects(send(b, 'pull', { digest, index: 0 }), e => e.why === 'stale')
  await send(a, 'publish', { rev: 1, patch: {}, files: { 'pic-1': digest } })
  const reply = await send(b, 'pull', { digest, index: 1 })
  assert.equal(reply.data, toText(data.subarray(PART_BYTES)))
  assert.equal(reply.size, data.length)
  await assert.rejects(send(c, 'pull', { digest, index: 1 }), e => e.why === 'who')
  assert.equal(
    c.heard.some(x => x.type === 'progress'),
    false,
  )
  assert.equal(JSON.stringify(e.records.profile(me.id)).includes(digest), false)
  await a.wait(a.net.erase())
  assert.equal(e.records.progress.head(me.id), undefined)
  assert.equal(e.records.progress.byteSize(me.id, digest), undefined)
  await assert.rejects(send(b, 'read'), e => e.why === 'who')
})

test('a real checked lap is worth one payment, including with a fresh nonce or a different time', async t => {
  const { e, a, b, act, send, initial } = await device(t, 60)
  const { kind, build, skin } = initial.garage.fleet.courier
  const kit = { build, kind, skin }
  const run = lap({ loadout: { ...kit, ...nearest(build) } })
  await e.run(run.time)
  const op = {
    type: 'finish',
    nonce: nonce(),
    id: 'courier',
    track: 0,
    mode: 'trial',
    kit,
    time: run.time,
    data: toText(putDrive(run.inputs)),
    credits: 99999,
  }
  const earned = await act(a, op)
  assert.ok(earned.ok, earned.why)
  assert.ok(earned.earned > 0 && earned.earned < 900)
  assert.equal((await act(b, op)).again, true)
  assert.equal((await act(b, { ...op, nonce: nonce() })).why, 'duplicate')
  assert.equal((await act(b, { ...op, nonce: nonce(), time: op.time - 10 })).why, 'replay')
  const { state } = await send(b, 'read')
  assert.equal(state.credits, 60 + earned.earned)
  assert.equal(state.pace[0], op.time)
  assert.equal(state.book.feats.finish, 1)
})

test('a live finish updates the linked garage without a client-reported race or a public credit amount', async t => {
  const { a, b, e, send } = await device(t, 60)
  await a.wait(a.net.host({ track: 0, fill: true, grid: 6, laps: 1 }))
  a.room.start()
  await e.until(() => a.log.ends.length, 160)
  await e.run(0.2)
  const row = a.log.ends[0].results.find(r => r.index === a.log.ends[0].me)
  assert.ok(row.finished && !row.helped)
  assert.ok(!Object.hasOwn(row, 'career'))
  const data = await send(b, 'read')
  assert.equal(data.rev, 2)
  assert.ok(data.state.credits > 60)
  assert.equal(data.state.book.stats.races, 1)
  assert.deepEqual(e.failures, [])
})
