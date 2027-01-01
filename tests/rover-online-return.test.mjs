// Loopback-only controlled users. Production credentials, IPs and clocks
// play no part. All timings are virtual except sqlite's file I/O.
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { RULES } from '../web/rover-pack/arena.mjs'
import { store } from '../web/rover-server/store.mjs'
import { hashOf } from '../web/rover-server/hall.mjs'
import { PENALTY } from '../web/rover-server/ranked-access.mjs'
import { evening, follow } from './rover-online-kit.mjs'
const DEVICE = 'test-seat'.padEnd(40, 'a')
const OTHER = 'test-phone'.padEnd(40, 'b')
const joinRanked = p => p.wait(p.net.join({ ranked: true, match: {} }))
const joinQuick = p => p.wait(p.net.join({ kind: 'quick', ranked: false, match: { fill: false } }))
const resume = p => p.wait(p.net.join({ kind: 'recover' }))
const lastAccess = p => p.heard.filter(h => h.type === 'rankAccess').at(-1)
const left = (e, p) => e.records.rankedLimits.left(p.net.me.id)
function session(t, params) {
  const e = evening({ seed: 44, ...params })
  t.after(() => {
    e.lobby.cutAll()
    e.records.close()
    assert.deepEqual(e.failures, [])
  })
  return e
}
function grid(e, n = 2) {
  return Array.from({ length: n }, (_, i) =>
    e.person({
      device: i ? undefined : DEVICE,
      name: ['Ana', 'Bo', 'Cin', 'Dee', 'Eli', 'Fran'][i],
    }),
  )
}
async function start(e, roster, { ranked = true, go = true } = {}) {
  await e.run(0.8)
  for (const p of roster) assert.equal((await (ranked ? joinRanked(p) : joinQuick(p))).ok, true)
  if (ranked) {
    await e.until(() => roster.every(p => p.net.room?.confirming))
    for (const p of roster) p.room.ready()
  }
  await e.until(() => roster.every(p => p.log.starts.length), 9)
  if (go) await e.run(3.5)
  return e.lobby.rooms.get(roster[0].net.room.code)
}
function controlled(e) {
  let gate
  e.races.open = ({ seats }, on) => {
    gate = {
      on,
      end: result =>
        on.over(
          seats.map((s, index) => ({
            index,
            name: s.name,
            place: index + 1,
            competed: true,
            finished: 40 + index,
            ...result[index],
          })),
        ),
    }
    return { take() {}, welcome() {}, close() {}, go() {} }
  }
  return () => gate
}

test('one driver waits without clock, departure or rating risk; an unconfirmed or pre-Go exit never locks Ranked', async t => {
  const e = session(t)
  const [a, b] = grid(e)
  await e.run(1)
  await joinRanked(a)
  await e.run(96)
  a.net.leave()
  await e.run(0.3)
  assert.equal(left(e, a), 0)
  await joinRanked(a)
  await joinRanked(b)
  await e.run(0.2)
  b.net.leave()
  await e.run(0.3)
  assert.equal(left(e, b), 0)
  await joinRanked(b)
  a.room.ready()
  b.room.ready()
  await e.until(() => a.log.starts.length && b.log.starts.length, 9)
  await e.until(() => a.room.countdown > 0, 1)
  a.net.leave()
  await e.run(5)
  assert.equal(left(e, a), 0)
  assert.equal(left(e, b), 0)
  assert.equal(a.net.me.rated, 0)
  assert.equal(b.net.room, null)
})

test('activation after Go lasts 180 seconds across reloads and linked devices, applies only to Ranked', async t => {
  const e = session(t)
  const roster = grid(e)
  const [a, b] = roster
  const fake = controlled(e)
  await start(e, roster)
  const id = a.net.me.id
  assert.ok(e.records.addDevice(id, hashOf(OTHER)))
  const phone = e.person({ device: OTHER })
  await e.run(0.4)
  a.net.leave()
  await e.run(0.15)
  assert.equal(lastAccess(a).recoverable, false)
  assert.ok(lastAccess(phone).remaining > 179000)
  assert.equal(left(e, a), left(e, phone))
  assert.ok(left(e, a) > 179000 && left(e, a) <= PENALTY)
  assert.equal((await joinRanked(phone)).ok, false)
  assert.ok((await joinQuick(a)).ok)
  assert.ok(a.net.room.searching)
  a.net.leave()
  await e.run(0.2)
  assert.ok((await a.wait(a.net.host({ track: 0 }))).ok)
  assert.ok(a.net.room.private)
  a.net.leave()
  await e.run(0.3)
  assert.ok(await a.wait(a.net.player(a.net.me.tag)))
  const fresh = e.person({ device: DEVICE })
  await e.run(1)
  assert.ok(lastAccess(fresh).remaining > 175000)
  fake().end([{ finished: 0 }, {}])
  await e.run(0.5)
  assert.equal(b.log.ends[0].results.at(-1).index, 0)
  assert.equal(b.log.ends[0].results.at(-1).dnf, true)
  assert.ok(a.net.me.rating < 1000 && b.net.me.rating > 1000)
  assert.ok(left(e, a) < 179000)
  await e.run((left(e, a) - 200) / 1000)
  assert.equal((await joinRanked(phone)).ok, false)
  await e.run(1)
  assert.equal(left(e, a), 0)
  assert.equal((await joinRanked(a)).ok, true)
})

test('a fresh device restores only an unoccupied seat of its account; disconnecting generates no immediate lock', async t => {
  const e = session(t)
  const roster = grid(e)
  const [a, b] = roster
  const game = controlled(e)
  const room = await start(e, roster)
  const owner = a.net.me.id
  assert.ok(e.records.addDevice(owner, hashOf(OTHER)))
  const phone = e.person({ device: OTHER })
  const stranger = e.person({ name: 'Gio' })
  await e.run(1)
  assert.equal(lastAccess(phone).recoverable, false)
  assert.equal((await resume(phone)).ok, false)
  assert.equal(room.seats.length, 2)
  a.plug(false)
  await e.run(68)
  assert.equal(left(e, a), 0)
  assert.ok(lastAccess(phone).recoverable)
  assert.ok(!lastAccess(phone).opening)
  assert.equal((await resume(stranger)).ok, false)
  assert.equal((await resume(phone)).ok, true)
  await e.run(0.25)
  assert.equal(phone.net.room.code, b.net.room.code)
  assert.equal(phone.net.room.me, 0)
  assert.equal(room.seats.length, 2)
  assert.equal(lastAccess(phone).recoverable, false)
  assert.deepEqual(Object.keys(lastAccess(phone)).sort(), ['recoverable', 'remaining', 'type'])
  assert.ok(!room.seats[0].interrupted)
  game().end([{}, {}])
  await e.run(0.25)
  assert.equal(left(e, phone), 0)
  assert.ok(phone.net.me.rating > 1000)
})

test('a driver who never returns before the result is ranked behind every finisher, even in a field of six', async t => {
  const e = session(t)
  const people = grid(e, 6)
  const fake = controlled(e)
  await start(e, people)
  const [absent, other] = people
  absent.plug(false)
  await e.run(75)
  assert.equal(left(e, absent), 0)
  fake().end([{ finished: 0, dnf: true }, {}, {}, {}, {}, {}])
  await e.run(0.25)
  assert.ok(left(e, absent) > 179000)
  const q = other.log.ends[0].results
  assert.equal(q.at(-1).index, 0)
  assert.ok(q.at(-1).dnf)
  assert.equal(q[0].index, 1)
  assert.equal(q[0].place, 1)
  assert.equal(e.records.profile(absent.net.me.id).rating, 972)
  const reopened = e.person({ device: DEVICE })
  await e.run(0.4)
  assert.equal(lastAccess(reopened).recoverable, false)
  assert.ok(lastAccess(reopened).remaining > 178000)
  assert.equal((await resume(reopened)).ok, false)
})

test('short exits, all DNF and technical cancellation have distinct zero-Elo explanations and no donation', async t => {
  const e = session(t)
  const fake = controlled(e)
  const roster = grid(e)
  const [a, b] = roster
  await start(e, roster)
  a.net.leave()
  await e.run(0.25)
  assert.ok(left(e, a) > 0)
  fake().end([{ finished: 0, competed: false }, {}])
  await e.run(0.3)
  const r = b.heard.find(h => h.type === 'results').rows
  assert.equal(r[0].reason, 'short')
  assert.equal(r[1].reason, 'alone')
  assert.equal(r[1].after, undefined)
  assert.equal(b.net.me.rating, 1000)
  b.net.leave()
  const next = [e.person({ name: 'Jo' }), e.person({ name: 'Nina' })]
  await start(e, next)
  fake().end([
    { finished: 0, dnf: true },
    { finished: 0, dnf: true },
  ])
  await e.run(0.3)
  const all = next[0].heard.find(h => h.type === 'results').rows
  assert.ok(all.every(v => v.reason === 'noFinish' && v.after === undefined))
  const tech = [e.person({ name: 'Teo' }), e.person({ name: 'Max' })]
  await start(e, tech)
  tech[0].net.leave()
  await e.run(0.2)
  assert.ok(left(e, tech[0]) > 0)
  fake().on.lost()
  await e.run(0.2)
  for (const p of tech) {
    assert.equal(left(e, p), 0)
    assert.equal(p.net.me.rated, 0)
    assert.equal(p.net.me.rating, 1000)
  }
  assert.ok(left(e, a) > 0)
})

test('crossing the line protects the driver while the others finish; Quick Play and private rooms have no early-exit lock', async t => {
  const e = session(t)
  const fake = controlled(e)
  const players = grid(e)
  const [a, b] = players
  await start(e, players)
  await e.run(35)
  fake().on.crossed(0, 32)
  a.net.leave()
  await e.run(0.3)
  assert.equal(left(e, a), 0)
  fake().end([{ finished: 32 }, {}])
  await e.run(0.3)
  assert.equal(b.log.ends[0].results[0].index, 0)
  assert.equal(e.records.profile(a.net.me.id).rating, 1028)
  assert.equal(left(e, a), 0)
  b.net.leave()
  const more = [e.person({ name: 'Theo' }), e.person({ name: 'Gabe' })]
  await start(e, more, { ranked: false })
  for (const p of more) p.net.leave()
  await e.run(0.5)
  for (const p of more) assert.equal(left(e, p), 0)
  const { code } = await a.wait(a.net.host({ seats: 2, fill: false }))
  await b.wait(b.net.join({ kind: 'code', code }))
  b.room.ready()
  a.room.start()
  await e.run(12)
  a.net.leave()
  await e.run(0.5)
  assert.equal(left(e, a), 0)
})

test('the lock clock is durable, scoped to the race and deleted with the profile', t => {
  const dir = mkdtempSync(join(tmpdir(), 'return-local-'))
  const file = join(dir, 'game.db')
  let time = 5000
  const connect = () => store(file, { rules: RULES, now: () => time })
  let s = connect()
  t.after(() => {
    s.close()
    rmSync(dir, { recursive: true, force: true })
  })
  const user = s.create(Buffer.alloc(32, 6), 'Test')
  s.rankedLimits.record(user.id, 'first')
  time += 60000
  s.rankedLimits.record(user.id, 'first')
  s.close()
  s = connect()
  assert.equal(s.rankedLimits.left(user.id), 120000)
  s.rankedLimits.clear(user.id, 'second')
  assert.equal(s.rankedLimits.left(user.id), 120000)
  time += 120000
  assert.equal(s.rankedLimits.left(user.id), 0)
  s.rankedLimits.record(user.id, 'third')
  s.erase(user.id)
  assert.equal(s.rankedLimits.left(user.id), 0)
})

test('a 76 second interruption parks the rover, restores control and permits a competitive finish', async t => {
  const e = session(t)
  let hold = true
  const a = e.person({ name: 'Ana' }),
    b = e.person({
      name: 'Ben',
      drive: (...args) => (hold ? { brake: 1, throttle: 0.06 } : follow(...args)),
    })
  const room = await start(e, [a, b])
  await e.until(() => b.room.play.sure.cars[0].progress > 42, 20)
  const distance = () => b.room.play.sure.cars[0].progress
  const at = distance()
  a.plug(false)
  await e.run(12)
  const stopped = distance()
  await e.run(64)
  const still = distance()
  assert.ok(Math.abs(still - stopped) < 3, 'car stays parked: ' + [at, stopped, still])
  assert.equal(left(e, a), 0)
  assert.ok(room.seats[0].interrupted)
  assert.equal(a.log.starts.length, 1)
  assert.equal(a.log.ends.length, 0)
  assert.equal(a.net.room?.status, 'reconnecting')
  assert.ok(a.sockets.length < 38, 'exponential retries remain bounded')
  a.plug(true)
  hold = false
  await e.until(() => a.net.room?.status === 'racing' && !room.seats[0].interrupted, 10)
  await e.until(() => distance() > still + 20, 12)
  assert.equal(a.net.room.code, b.net.room.code)
  assert.equal(a.net.room.me, 0)
  await e.until(() => a.log.ends.length && b.log.ends.length, 350)
  const row = a.log.ends[0].results.find(r => r.index === 0)
  assert.equal(row.helped, false)
  assert.ok(row.finished > 0)
  assert.equal(row.dnf, false)
  assert.equal(left(e, a), 0)
  assert.equal(a.net.me.rated, 1)
  assert.deepEqual(a.log.ends[0].results, b.log.ends[0].results)
  assert.deepEqual([...a.log.errors, ...b.log.errors], [])
})

test('two disconnected seats remain recoverable to the end of the actual race and expire without Elo', async t => {
  const e = session(t)
  const [a, b] = grid(e)
  const room = await start(e, [a, b])
  a.plug(false)
  b.plug(false)
  await e.run(81)
  assert.equal(e.lobby.activeRovers, 2)
  assert.equal(room.status, 'racing')
  for (const p of [a, b]) assert.equal(left(e, p), 0)
  await e.until(() => !e.lobby.activeRovers, 300)
  for (const p of [a, b]) {
    assert.ok(left(e, p) > 179000)
    assert.equal(e.records.profile(p.net.me.id).rated, 0)
  }
})
