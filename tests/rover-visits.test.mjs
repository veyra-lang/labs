import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { DAY, today } from '../web/rover-pack/calendar.mjs'
import { visitState, nextVisit, markVisit, visitGifts } from '../web/rover-pack/visits.mjs'
import { localVisit } from '../web/rover-pack/visit-session.mjs'
import {
  blank,
  revive,
  grantEvent,
  GLOWS,
  TRAILS,
  unlocked,
  LEVEL_PAY,
} from '../web/rover-pack/driver.mjs'
import { addVehicle, collection } from '../web/rover-pack/collection.mjs'
import { career, readCareer } from '../web/rover-pack/progress/model.mjs'
import { hashOf } from '../web/rover-server/hall.mjs'
import { evening } from './rover-online-kit.mjs'

const monday = today(Date.UTC(2026, 11, 28))
const seed = (book = blank()) => {
  const garage = collection()
  addVehicle(garage, 'courier')
  return readCareer(career({ credits: 60 }, book, garage))
}
test('daily visits use calendar days, retain Daily and pay starting on the second day only', () => {
  const p = blank(),
    wallet = { credits: 60 }
  p.days = { best: 34, last: monday - 1, streak: 25, spare: 123 }
  p.stickers.streak7 = monday - 1
  const before = structuredClone(p)
  const visit = at => markVisit(p, wallet, today(at), grantEvent)
  assert.equal(visit(monday * DAY + DAY - 1), true)
  assert.equal(wallet.credits, 60)
  assert.equal(p.xp, 0)
  assert.deepEqual(p.history, [])
  assert.equal(visit(monday * DAY + DAY - 1), false)
  assert.equal(visit(monday * DAY + DAY), true)
  assert.equal(wallet.credits, 63)
  assert.equal(p.xp, 10)
  assert.equal(visit(monday * DAY), false)
  assert.equal(visit(monday * DAY + DAY), false)
  assert.equal(p.history.length, 1)
  const receipt = p.history[0]
  assert.deepEqual(
    [receipt.mode, receipt.balance, receipt.credits, receipt.gained, receipt.visitDay],
    ['visit', 63, 3, 10, monday + 1],
  )
  assert.deepEqual(p.days, before.days)
  assert.deepEqual(p.stickers, before.stickers)
  assert.deepEqual(p.stats, before.stats)
  assert.deepEqual(revive(JSON.stringify(p)).visits, p.visits)
  assert.deepEqual(seed(p).book.history, p.history)
})
test('one skipped date per Monday UTC week, never an extra payment, permanent best', () => {
  let v = nextVisit(null, monday)
  v = nextVisit(v, monday + 2)
  assert.equal(v.streak, 2)
  assert.equal(v.skipped, monday + 1)
  assert.equal(v.mask, 5)
  v = nextVisit(v, monday + 4)
  assert.equal(v.streak, 1)
  assert.equal(v.best, 2)
  assert.equal(v.mask, 21)
  v = nextVisit(v, monday + 5)
  v = nextVisit(v, monday + 7)
  assert.equal(v.streak, 1, 'Sunday belongs to the old week whose grace was spent')
  assert.equal(v.mask, 1)
  v = nextVisit(v, monday + 9)
  assert.equal(v.streak, 2, 'Tuesday belongs to a new week')
  let s = nextVisit(null, monday + 5)
  s = nextVisit(s, monday + 7)
  assert.equal(s.skipped, monday + 6)
  s = nextVisit(s, monday + 9)
  assert.equal(s.streak, 3)
  s = nextVisit(s, monday + 13)
  assert.equal(s.streak, 1)
  assert.equal(s.best, 3)
})
test('3, 7 and 30 visits award wearable permanent cosmetics once, not performance parts', () => {
  const p = blank(),
    wallet = { credits: 60 }
  p.stickers.all = 1234
  const old = structuredClone(p.looks)
  const extras = [...GLOWS, ...TRAILS].filter(x => x.visit)
  assert.equal(extras.length, 4)
  assert.ok(extras.every(x => !unlocked(p, x)))
  for (let i = 1; i <= 30; i++) {
    markVisit(p, wallet, monday + i, grantEvent)
    const expected = visitGifts.filter(x => x.visit === i).map(x => x.label)
    assert.deepEqual(p.history[0]?.items ?? [], expected)
    for (const x of extras) assert.equal(unlocked(p, x), i >= x.visit)
  }
  assert.equal(wallet.credits, 60 + 3 * 29)
  assert.equal(p.xp, 290)
  assert.equal(p.history.length, 12)
  assert.deepEqual(p.looks, old)
  assert.deepEqual(p.modules, {})
  const saved = seed(p)
  const gear = saved.garage.fleet.courier.looks
  gear.trail = gear.glow = 'corona'
  assert.deepEqual(readCareer(saved).garage.fleet.courier.looks, gear)
  const invalid = structuredClone(saved)
  delete invalid.book.visits
  assert.equal(readCareer(invalid).garage.fleet.courier.looks.trail, 'none')
  for (let i = 35; i <= 37; i++) markVisit(p, wallet, monday + i, grantEvent)
  assert.equal(p.visits.streak, 3)
  assert.equal(p.visits.best, 30)
  assert.ok(extras.every(x => unlocked(p, x)))
  assert.deepEqual(p.history[0].items, [])
})
test('prior and malformed saves start cleanly without reinterpreting a Daily record', () => {
  for (const value of [
    null,
    undefined,
    {},
    false,
    { last: 1.5, best: 3, streak: 1 },
    { last: 2, best: 3, streak: 2 },
    { last: 12, streak: 8, best: 2 },
    { last: 1, streak: 0, best: 9 },
  ]) {
    const p = revive(
      JSON.stringify({ visits: value, days: { last: 100, streak: 30, best: 55 }, xp: 665 }),
    )
    assert.deepEqual(p.visits, visitState())
    assert.equal(p.days.best, 55)
    assert.equal(p.xp, 665)
  }
})
test('local save failures roll back XP, the wallet, level gifts and the receipt together', () => {
  const p = blank(),
    wallet = { credits: 60 }
  p.xp = 499
  const check = save => localVisit(p, wallet, monday + 1, save)
  assert.ok(localVisit(p, wallet, monday, () => true))
  const prior = structuredClone(p)
  assert.ok(!check(() => false))
  assert.ok(
    !check(() => {
      throw Error('storage')
    }),
  )
  assert.deepEqual(p, prior)
  assert.equal(wallet.credits, 60)
  assert.ok(check(() => true))
  assert.equal(wallet.credits, 63 + LEVEL_PAY)
  assert.equal(p.history[0].gained, 10)
  wallet.credits = 1e9 - 1
  markVisit(p, wallet, monday + 2, grantEvent)
  assert.equal(wallet.credits, 1e9)
  assert.equal(p.history[0].credits, 1)
  assert.equal(p.history[0].visitDay, monday + 2)
})
test('two authenticated devices share one authoritative visit across midnight and restart', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'rover-streak-'))
  const file = path.join(dir, 'test.db')
  let e
  try {
    e = evening({ file, from: (monday + 1) * DAY - 7000 })
    const a = e.person({ name: 'Blue' })
    await e.run(0.3)
    const me = await a.wait(a.net.self())
    const send = (p, task, props = {}) => p.wait(p.net.progress({ task, tag: me.tag, ...props }))
    assert.equal((await send(a, 'head', { visit: true })).rev, 0)
    assert.equal((await send(a, 'begin', { state: seed() })).rev, 1)
    assert.ok(e.records.addDevice(me.id, hashOf('2000'.padStart(40, 'k'))))
    const b = e.person({ name: 'Another device' })
    const stranger = e.person({ name: 'Unrelated' })
    await e.run(0.4)
    await stranger.wait(stranger.net.self())
    await assert.rejects(send(stranger, 'head', { visit: true }), err => err.why === 'who')
    const visit = { visit: true, credits: 800, xp: 5000, day: monday + 90 }
    assert.equal((await send(a, 'head', visit)).rev, 2)
    assert.equal((await send(b, 'head', visit)).rev, 2)
    assert.equal((await send(b, 'read')).state.credits, 60)
    await e.run(8)
    assert.equal((await send(a, 'head')).rev, 2)
    assert.equal((await send(b, 'head', visit)).rev, 3)
    assert.equal((await send(a, 'head', visit)).rev, 3)
    assert.equal((await send(a, 'publish', { rev: 3, patch: { visits: { best: 30 } } })).ok, false)
    const { state } = await send(a, 'read')
    assert.equal(state.credits, 63)
    assert.equal(state.book.xp, 10)
    assert.equal(state.book.history.length, 1)
    assert.equal(state.book.visits.last, monday + 1)
    assert.equal(state.book.visits.streak, 2)
    assert.equal(e.records.profile(me.id).visits, undefined)
    assert.deepEqual(e.failures, [])
    e.records.close()
    e = evening({ file, from: (monday + 1) * DAY + 20000 })
    const c = e.person({ name: 'Blue' })
    await e.run(0.4)
    assert.equal((await send(c, 'head', visit)).rev, 3)
    assert.deepEqual((await send(c, 'read')).state, state)
  } finally {
    e?.records.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
