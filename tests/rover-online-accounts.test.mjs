import assert from 'node:assert/strict'
import test from 'node:test'
import {
  PART_BYTES,
  SEALED_BYTES,
  TRANSFER_TTL,
  codeFromLink,
  codeOf,
  freshCode,
  grouped,
  legacyCode,
  lookup,
  newDevice,
  seal,
  transferLink,
  unseal,
} from '../web/rover-pack/account-code.mjs'
import { unpack } from '../web/rover-pack/account-save.mjs'
import { saveGroup } from '../web/rover-pack/saves.mjs'
import { library, preset } from '../web/rover-pack/sound/presets.mjs'
import { revive } from '../web/rover-pack/driver.mjs'
import { driverName } from '../web/rover-pack/driver-name.mjs'
import {
  BASE,
  SOUNDS,
  readProgress,
  BOOK,
  DEVICE,
  FLEET,
  LEGACY,
  PILOT,
  activate,
  freshSlot,
  indexOfSlots,
  remembered,
  slotName,
  stageSlot,
  swapSaved,
  INDEX,
} from '../web/rover-pack/slots.mjs'
import { hashOf } from '../web/rover-server/hall.mjs'
import { toText } from '../web/rover-pack/wire.mjs'
import { evening } from './rover-online-kit.mjs'

const snap = () => ({
  version: 1,
  tag: 'RACE2',
  files: [
    ['run-c1000', { inputs: toText(new Uint8Array(new Uint32Array([4, 15, 4294967295]).buffer)) }],
    ['ghost-daily', { day: 20819, line: [[1, 2, 3, 0, 0, 0, 1]] }],
  ],
  saves: {
    [LEGACY]: {
      credits: 1960,
      name: 'Driver',
      settings: { touch: true, quality: -1 },
      kit: { skin: 4 },
      choices: [],
    },
    [BOOK]: {
      xp: 1835,
      stats: { races: 32 },
      flags: { 'ink:blue': true },
      jobs: { index: 2, count: 1, tracks: { 4: true }, first: true },
      modules: { boost: true },
      victories: { 8: true },
    },
    [FLEET]: { kind: 'loaf', fleet: { loaf: { skin: 3 } } },
  },
})

test('an encrypted account link is private to one fragment and authenticates the driver', async () => {
  const code = freshCode()
  const href = transferLink('https://example.test/play?room=ABC#duel=abc', code)
  assert.equal(new URL(href).search, '')
  assert.ok(code === codeFromLink(href))
  assert.ok(code === codeOf(grouped(code).toLowerCase()))
  assert.equal(codeOf('not a real code'), null)
  assert.equal(codeFromLink('https://example.test/?driver=' + code), null)
  const saved = snap()
  const encrypted = await seal(saved, code, saved.tag)
  assert.deepEqual(await unseal(encrypted, code, saved.tag), saved)
  await assert.rejects(unseal(encrypted, code, 'OTHER'))
  await assert.rejects(unseal(encrypted, freshCode(), saved.tag))
  encrypted[15] ^= 1
  await assert.rejects(unseal(encrypted, code, saved.tag))
})

test('one save is a strict allowlist of Rover Rally records, no other game or device keys', () => {
  const who = { tag: 'RACE2', name: 'Nova' }
  const read = save => unpack(save, who, { touch: false, quality: 2 })
  const good = read(snap())
  assert.equal(good.entries.length, 3)
  const base = JSON.parse(good.entries[0][1])
  const driver = revive(new Map(good.entries).get(BOOK))
  // Saves from before the distance alternative start it at zero, preserving podiums.
  assert.deepEqual(driver.jobs, { ...snap().saves[BOOK].jobs, distance: 0 })
  for (const field of ['modules', 'victories'])
    assert.deepEqual(driver[field], snap().saves[BOOK][field])
  assert.deepEqual(
    [base.name, base.credits, base.settings.touch, base.settings.quality],
    ['Nova', 1960, false, 2],
  )
  assert.deepEqual(good.files.get('run-c1000').inputs, new Uint32Array([4, 15, 4294967295]))
  for (const key of ['other-app', DEVICE, '__proto__', 'accessToken']) {
    const bad = snap()
    bad.saves = Object.fromEntries([...Object.entries(bad.saves), [key, {}]])
    assert.throws(() => read(bad))
  }
  for (const pair of [
    ['other-app', {}],
    ['pic-q', { src: 'https://example.test/picture' }],
    ['ghost-1', [[1, 2, 3, 4, 5, null, 7]]],
    ['run-c1', { inputs: 'YQ' }],
    ['art-q', { items: [{ constructor: 'x' }] }],
  ]) {
    const bad = snap()
    bad.files.push(pair)
    assert.throws(() => read(bad))
  }
  assert.throws(() => read({ ...snap(), tag: 'RACE3' }))
})

test('old and new local slots remain independent, including an already-open tab', () => {
  const kept = new Map()
  const storage = { setItem: (k, v) => kept.set(k, v), getItem: k => kept.get(k) ?? null }
  const original = indexOfSlots(storage).active
  assert.equal(original, BASE)
  storage.setItem(slotName(LEGACY, original), 'first')
  const id = freshSlot()
  storage.setItem(slotName(LEGACY, id), 'next')
  storage.setItem(slotName(PILOT, id), 'RACE2')
  activate(storage, id, true)
  assert.equal(remembered(storage, 'RACE2'), id)
  storage.setItem(slotName(LEGACY, original), 'first updated')
  assert.equal(storage.getItem(slotName(LEGACY, indexOfSlots(storage).active)), 'next')
  activate(storage, original)
  assert.equal(storage.getItem(LEGACY), 'first updated')
  assert.equal(indexOfSlots(storage).ids.length, 2)
  assert.throws(() => activate(storage, 'unregistered'))
})

const transfer = (person, proof) => (task, body) =>
  person.wait(person.net.transfer({ proof, task, ...body }))
async function setup() {
  const e = evening()
  const a = e.person({ name: 'Ana', address: 'sender' })
  const b = e.person({ name: 'Bob', address: 'receiver' })
  const c = e.person({ name: 'Another', address: 'third' })
  await e.run(1)
  for (const p of [a, b, c]) await p.wait(p.net.self())
  const proof = await lookup(freshCode())
  const bytes = crypto.getRandomValues(new Uint8Array(450))
  const send = transfer(a, proof)
  const use = transfer(b, proof)
  const other = transfer(c, proof)
  const publish = async () => {
    await send('begin', { size: bytes.length })
    await send('push', { index: 0, data: toText(bytes) })
  }
  return { e, a, b, c, proof, send, use, other, publish, bytes }
}
const why = w => err => err.why === w

test('a one-use transfer binds a fresh key only after a complete download and never merges players', async () => {
  const { e, a, b, send, use, other, publish, bytes } = await setup()
  const own = a.net.me,
    original = b.net.me
  const device = await newDevice()
  const find = () => e.records.byKey(hashOf(device.key))
  await publish()
  assert.equal((await use('peek')).tag, own.tag)
  await assert.rejects(send('claim', { device: device.device }), why('same'))
  await use('claim', { device: device.device })
  await assert.rejects(other('claim', { device: (await newDevice()).device }), why('code'))
  await assert.rejects(other('pull', { index: 0 }), why('code'))
  await assert.rejects(use('commit'), why('part'))
  assert.equal(find(), null)
  assert.ok((await use('pull', { index: 0 })).data === toText(bytes))
  await assert.rejects(use('pull', { index: 0 }), why('part'))
  await use('commit')
  assert.equal(find().id, own.id)
  assert.equal(a.net.me.tag, own.tag)
  assert.equal(e.records.byId(original.id).tag, original.tag)
  assert.equal(b.net.me.tag, original.tag)
  assert.equal(e.records.counts().players, 3)
  assert.equal((await send('state')).active, false)
  await assert.rejects(other('peek'), why('code'))
  await assert.rejects(use('commit'), why('code'))
  assert.deepEqual(e.failures, [])
  e.records.close()
})

test('expires, replaces and revokes codes without accepting foreign, partial or oversized saves', async () => {
  const { e, a, send, use, other, bytes, publish } = await setup()
  await assert.rejects(send('begin', { size: SEALED_BYTES + 1 }), why('size'))
  await send('begin', { size: PART_BYTES + 30 })
  await assert.rejects(send('push', { index: 0, data: toText(bytes) }), why('part'))
  await assert.rejects(other('push', { index: 0, data: toText(bytes) }), why('code'))
  await assert.rejects(use('peek'), why('code'))
  await send('cancel')
  await publish()
  const fresh = transfer(a, await lookup(freshCode()))
  await fresh('begin', { size: bytes.length })
  await assert.rejects(use('peek'), why('code'))
  await fresh('cancel')
  await publish()
  await e.run(TRANSFER_TTL / 1000 + 2)
  await assert.rejects(use('peek'), why('code'))
  assert.deepEqual(e.failures, [])
  e.records.close()
})

test('transfer claim limits guessing and cannot link an existing device key', async () => {
  const { e, a, publish, use } = await setup()
  await publish()
  const old = await newDevice()
  assert.equal(e.records.addDevice(a.net.me.id, hashOf(old.key)), true)
  await assert.rejects(use('claim', { device: old.device }), why('device'))
  for (let n = 0; n < 18; n++) await use('peek')
  await assert.rejects(use('peek'), why('slow'))
  await e.run(61)
  assert.equal((await use('peek')).tag, a.net.me.tag)
  await a.wait(a.net.erase())
  await assert.rejects(use('peek'), why('code'))
  assert.deepEqual(e.failures, [])
  e.records.close()
})

test('legacy account recovery cannot destroy or merge a second driver', async () => {
  const { a, b, e } = await setup()
  const old = b.net.me
  const { code } = await a.wait(a.net.recovery())
  const reply = await b.wait(b.net.recover(code))
  assert.equal(reply.ok, false)
  assert.equal(e.records.byId(old.id).tag, old.tag)
  assert.equal(e.records.counts().players, 3)
  assert.deepEqual(e.failures, [])
  e.records.close()
})

// Two separate browser keys linked to the same player. This exercises the
// real connection state, including a socket which goes away before resuming.
async function paired(t) {
  const e = evening()
  const first = e.person({ name: 'Nova', address: 'phone' })
  const second = e.person({ name: 'Echo', address: 'desktop' })
  await e.run(1)
  const { code } = await first.wait(first.net.recovery())
  assert.ok((await second.wait(second.net.recover(code))).ok)
  assert.equal(first.net.me.tag, second.net.me.tag)
  const seats = () =>
    [...e.lobby.rooms.values()]
      .flatMap(r => r.seats)
      .filter(s => s.player === first.net.me.id && !s.left && s.line)
  t.after(() => {
    e.lobby.cutAll()
    e.records.close()
    assert.deepEqual(e.failures, [])
  })
  return { first, second, seats, e }
}
const raceQueue = (driver, ranked = true) => driver.wait(driver.net.join({ ranked, rival: true }))
const codeRoom = (driver, code) => driver.wait(driver.net.join({ kind: 'code', code }))
async function reconnect(driver, e) {
  driver.plug(true)
  driver.net.connect()
  await e.run(3)
}

function named(driver, name, saved = '{}') {
  const own = { name }
  const messages = []
  const host = {
    profile: () => own,
    ui: { querySelector: () => null },
    notice: text => messages.push(text),
  }
  const pack = {
    net: driver.net,
    profile: revive(saved),
    garage: { canWrite: () => true },
    save() {},
  }
  const rename = driverName(host, pack)
  return { own, pack, rename, messages }
}

test('a name entered during the first slow connection reaches the first profile and transfer', async () => {
  const e = evening()
  const a = e.person({ name: 'Racer', delay: 720 })
  const { own, pack, rename } = named(a, 'Racer')
  await e.run(0.1)
  assert.ok(await rename('  Astro Fox '))
  assert.ok(pack.profile.seen.pendingName)
  await e.until(() => a.net.state.link === 'on')
  assert.ok(await a.wait(pack.syncName()))
  const me = await a.wait(a.net.self())
  assert.equal(me.name, 'Astro Fox')
  assert.equal(own.name, me.name)
  assert.equal(pack.profile.seen.pendingName, undefined)
  assert.equal(e.records.counts().players, 1)
  a.net.disconnect()
  e.records.close()
})

test('one offline name survives a reload and a refusal restores the confirmed driver only once', async () => {
  const e = evening()
  const a = e.person({ name: 'Racer' })
  const local = named(a, 'Racer')
  assert.ok(await local.rename('Admin'))
  const data = JSON.stringify(local.pack.profile)
  a.net.disconnect()
  const b = e.person({ name: local.own.name })
  const next = named(b, local.own.name, data)
  await e.run(1)
  assert.equal(next.own.name, 'Racer')
  assert.equal(next.pack.profile.seen.pendingName, undefined)
  assert.equal(next.messages.length, 1)
  assert.match(next.messages[0], /belongs to the game/)
  b.net.disconnect()
  b.net.connect()
  await e.run(1)
  assert.equal(next.messages.length, 1)
  assert.equal(b.net.me.name, 'Racer')
  b.net.disconnect()
  e.records.close()
})

test('a linked device adopts a confirmed name without posting the stale name back', async t => {
  const { first, second, e } = await paired(t)
  const phone = named(first, first.net.me.name)
  const computer = named(second, second.net.me.name)
  first.net.disconnect()
  assert.ok(await second.wait(computer.rename('Star Trail')))
  await reconnect(first, e)
  assert.equal(phone.own.name, 'Star Trail')
  assert.equal(first.net.me.name, 'Star Trail')
  assert.equal(computer.own.name, 'Star Trail')
  assert.deepEqual(phone.messages, [])
  first.net.disconnect()
  assert.ok(await phone.rename('Too Soon'))
  await reconnect(first, e)
  assert.equal(phone.own.name, 'Star Trail')
  assert.equal(first.net.me.name, 'Star Trail')
  assert.match(phone.messages[0], /change your name again/)
  assert.equal(phone.pack.profile.seen.pendingName, undefined)
})

test('a ranked reservation survives a short outage without opening two ranked queues', async t => {
  const { first, second, e, seats } = await paired(t)
  const original = await raceQueue(first)
  assert.ok(original.ok)
  assert.equal((await raceQueue(second)).ok, false)
  first.plug(false)
  await e.run(0.4)
  const retry = await raceQueue(second)
  await reconnect(first, e)
  assert.equal(seats().length, 1)
  assert.ok(!retry.ok || retry.code === original.code)
})

test('a transferred room seat retains its host and cannot be reclaimed by the old reconnect token', async t => {
  const { first, second, e, seats } = await paired(t)
  const { code } = await first.wait(first.net.host({ listed: true }))
  const id = first.net.room.players[0].id
  assert.equal((await codeRoom(second, code)).ok, false)
  first.plug(false)
  await e.run(0.4)
  assert.ok((await codeRoom(second, code)).ok)
  assert.equal(second.net.room.players[0].id, id)
  await reconnect(first, e)
  assert.equal(seats().length, 1)
  assert.ok(second.net.room?.isHost)
  assert.equal(second.net.room.players[0].id, id)
  second.plug(false)
  await e.run(0.4)
  await reconnect(second, e)
  assert.ok(second.net.room?.isHost)
  assert.equal(second.net.room.players[0].id, id)
})

test('one driver cannot sit in a ranked queue and a hosted room on separate devices', async t => {
  const { first, second, seats } = await paired(t)
  await raceQueue(first)
  await second.wait(second.net.host({ listed: true }))
  assert.equal(seats().length, 1)
})

test('two devices of one driver cannot occupy two human matchmaking queues', async t => {
  const { first, second, seats } = await paired(t)
  await raceQueue(first, false)
  await raceQueue(second, false)
  assert.equal(seats().length, 1)
})

test('a driver who loses connection in a live ranked race keeps a single race reservation', async t => {
  const { first, second, e, seats } = await paired(t)
  const other = e.person({ name: 'Real rival', address: 'third' })
  await e.run(1)
  await raceQueue(first)
  await raceQueue(other)
  first.room.ready()
  other.room.ready()
  await e.until(() => first.log.starts.length && other.log.starts.length, 10)
  first.plug(false)
  await e.run(0.4)
  await raceQueue(second)
  await reconnect(first, e)
  assert.equal(seats().length, 1)
})

test('an older recovery code can add an independent device without binding the open driver', async () => {
  const { e, a, b } = await setup()
  const { code } = await a.wait(a.net.recovery())
  const old = b.net.me.tag
  const tag = a.net.me.tag
  assert.equal(legacyCode(code.toLowerCase().replaceAll('-', ' ')), code)
  assert.ok(!legacyCode(freshCode()) && !legacyCode('BBBB-CCC!') && !codeOf(code))
  const who = await b.wait(b.net.legacyDevice(code))
  assert.equal(who.tag, tag)
  assert.equal(b.net.me.tag, old)
  const { device, key } = await newDevice()
  await assert.rejects(b.wait(b.net.legacyDevice(code, { tag: old, device })), why('code'))
  assert.ok(!e.records.byKey(hashOf(key)))
  assert.equal((await b.wait(b.net.legacyDevice(code, { tag, device }))).ok, true)
  assert.equal(e.records.byKey(hashOf(key)).tag, tag)
  assert.equal(b.net.me.tag, old)
  await assert.rejects(b.wait(b.net.legacyDevice(code)), why('code'))
  e.lobby.cutAll()
  e.records.close()
})

test('a refreshed snapshot needs a matching linked device and does not register another credential', async () => {
  const { a, b, e, publish, use, bytes } = await setup()
  const target = await newDevice()
  const other = await newDevice()
  for (const [person, item] of [
    [a, target],
    [b, other],
  ])
    assert.ok(e.records.addDevice(person.net.me.id, hashOf(item.key)))
  const total = () => e.records.db.prepare('SELECT COUNT(*) AS n FROM keys').get().n
  const before = total()
  await publish()
  await assert.rejects(use('claim', { refresh: true, device: other.device }), why('device'))
  await assert.rejects(
    use('claim', { refresh: true, device: (await newDevice()).device }),
    why('device'),
  )
  const claim = await use('claim', { refresh: true, device: target.device })
  assert.equal(claim.tag, a.net.me.tag)
  assert.equal(claim.size, bytes.length)
  await use('pull', { index: 0 })
  assert.ok((await use('commit')).ok)
  assert.equal(total(), before)
  e.lobby.cutAll()
  e.records.close()
})

test('a blocked account index leaves the original in place, and an update has a single reversible backup', () => {
  const values = new Map()
  let blocked = true
  const storage = {
    getItem: k => values.get(k) ?? null,
    setItem: (k, v) => {
      if (blocked && k === INDEX) throw Error('quota')
      values.set(k, v)
    },
    removeItem: k => values.delete(k),
  }
  const first = freshSlot(),
    second = freshSlot()
  for (const k of [BASE, first, second]) storage.setItem(slotName(PILOT, k), 'ABC22')
  assert.throws(() => stageSlot(storage, first, BASE), /quota/)
  assert.equal(indexOfSlots(storage).active, BASE)
  blocked = false
  const aborted = stageSlot(storage, first, BASE)
  assert.equal(indexOfSlots(storage).active, BASE)
  aborted.undo()
  assert.equal(storage.getItem(INDEX), null)
  const commit = stageSlot(storage, first, BASE)
  commit.publish()
  assert.deepEqual(indexOfSlots(storage).ids, [first])
  assert.equal(remembered(storage, 'ABC22'), first)
  swapSaved(storage, first)
  assert.equal(indexOfSlots(storage).active, BASE)
  assert.equal(remembered(storage, 'ABC22'), BASE)
  const next = stageSlot(storage, second, BASE)
  assert.equal(next.older, first)
  next.publish()
  assert.deepEqual(indexOfSlots(storage).previous, { [second]: BASE })
})

test('driver snapshots carry Sound Lab slots and only the known engine controls', () => {
  const map = new Map()
  const storage = {
    getItem: k => map.get(k) ?? null,
    setItem: (k, v) => map.set(k, v),
    removeItem: k => map.delete(k),
  }
  const writer = saveGroup(storage, BASE)
  const book = library(writer)
  book.slots[0] = preset('rally')
  book.slots[1] = preset('bog')
  assert.ok(book.apply(book.slots[0]))
  const data = snap()
  data.saves[SOUNDS] = { ...JSON.parse(map.get(SOUNDS)), unsafeNote: 'discard' }
  const out = unpack(data, { tag: data.tag, name: 'Nova' }, { quality: 2, touch: true })
  const copy = JSON.parse(new Map(out.entries).get(SOUNDS))
  assert.deepEqual(copy, { slots: book.slots, tones: book.tones })
  assert.equal(copy.tones.petrol.edge, 32)
  assert.equal(copy.slots[1].engine, 'diesel')
})

test('an old offline copy cannot overwrite fleets, XP or credits after an upgrade', () => {
  const old = ['rover-rally.garage.1', 'rover-rally-pack-1', 'rover-rally-garage-1']
  const keys = [LEGACY, BOOK, FLEET]
  const map = new Map(old.map((k, i) => [k, 'v2-' + i]))
  const storage = { getItem: k => map.get(k) ?? null, setItem: (k, v) => map.set(k, v) }
  assert.deepEqual(
    keys.map(key => readProgress(storage, key, BASE)),
    ['v2-0', 'v2-1', 'v2-2'],
  )
  const other = freshSlot()
  assert.deepEqual(
    keys.map(key => readProgress(storage, key, other)),
    [null, null, null],
  )
  const group = saveGroup(storage, BASE)
  assert.ok(
    group.save({ v: 3, fleet: { courier: {}, 'courier-2': {} } }, { xp: 550 }, { credits: 50 }),
  )
  for (const k of old) storage.setItem(k, 'obsolete')
  assert.ok(group.current())
  assert.equal(JSON.parse(readProgress(storage, LEGACY, BASE)).credits, 50)
  assert.equal(JSON.parse(readProgress(storage, BOOK, BASE)).xp, 550)
  assert.equal(Object.keys(JSON.parse(readProgress(storage, FLEET, BASE)).fleet).length, 2)
})
