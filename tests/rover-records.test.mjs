import test from 'node:test'
import assert from 'node:assert/strict'
import { recordQueue } from '../web/rover-pack/record-queue.mjs'
import { personalRecord } from '../web/rover-pack/day-page.mjs'

const day = 20819
const packet = (time, more = {}) => ({
  track: 35,
  daily: day,
  v: 2,
  p: 'original',
  loadout: { skin: 4 },
  time,
  inputs: 'commands' + Math.round(time * 1000),
  ...more,
})
const flush = () => new Promise(resolve => setImmediate(resolve))

function storage() {
  let records = {},
    lock = Promise.resolve(),
    slot = 'Pilot'
  return {
    get slot() {
      return slot
    },
    set slot(value) {
      slot = value
    },
    tag: () => slot,
    read: () => structuredClone(records),
    write: v => {
      records = structuredClone(v)
    },
    lock: fn => (lock = lock.then(fn, fn)),
  }
}
function client(send, shelf = storage(), player = 'Pilot') {
  const events = [],
    calls = []
  const timers = new Map()
  let id = 0
  let live = true
  const queue = recordQueue({
    shelf,
    capacity: 60,
    player: () => player,
    ready: () => live,
    send: run => {
      calls.push(run)
      return send(run)
    },
    tell: e => events.push(e),
    timers: {
      setTimeout(fn, ms) {
        timers.set(++id, { fn, ms })
        return id
      },
      clearTimeout(id) {
        timers.delete(id)
      },
    },
  })
  return {
    ...queue,
    shelf,
    calls,
    events,
    timers,
    set live(on) {
      live = on
    },
    async wake() {
      const [id, timer] = timers.entries().next().value
      timers.delete(id)
      timer.fn()
      await flush()
      return timer.ms
    },
  }
}

test('local time is never presented as a faster verified record', () => {
  assert.deepEqual(personalRecord(59.797, null, null), { status: 'Local', time: 59.797 })
  assert.deepEqual(personalRecord(59.797, { time: 71.648 }, null), {
    status: 'Local',
    time: 59.797,
  })
  assert.deepEqual(personalRecord(15.476, { time: 15.657 }, { time: 15.4761 }), {
    status: 'Pending',
    time: 15.476,
  })
  assert.deepEqual(personalRecord(17.847, { time: 17.957 }, { time: 17.921 }), {
    status: 'Local',
    time: 17.847,
  })
  assert.deepEqual(personalRecord(59.797, { time: 59.7973 }, null), {
    status: 'Verified',
    time: 59.797,
  })
  assert.deepEqual(personalRecord(59.797, { time: 59.0147 }, null), {
    status: 'Verified',
    time: 59.015,
  })
})

test('a reload while waiting for verification retries the exact submission, not the ghost', async () => {
  const shelf = storage()
  let finish
  const a = client(
    () =>
      new Promise(r => {
        finish = r
      }),
    shelf,
  )
  const run = packet(59.797)
  const task = a.submit(run)
  await flush()
  assert.deepEqual(a.pendingRun({ daily: day }), { time: run.time })
  assert.equal(shelf.read()['d20819@original'].inputs, run.inputs)
  const b = client(() => ({ ok: true, rank: 1 }), shelf)
  b.deliver()
  await flush()
  assert.deepEqual(b.calls, [run])
  assert.deepEqual(shelf.read(), {})
  finish({ ok: true, rank: 1 })
  await task
  assert.deepEqual(shelf.read(), {})
})

test('a slow answer in another tab never deletes a faster pending attempt', async () => {
  const shelf = storage()
  let finish
  const a = client(
    () =>
      new Promise(r => {
        finish = r
      }),
    shelf,
  )
  const b = client(() => ({ ok: false, why: 'slow' }), shelf)
  const slow = a.submit(packet(66.123))
  await b.submit(packet(59.797))
  await b.submit(packet(61.231))
  finish({ ok: true })
  await slow
  assert.equal(shelf.read()['d20819@original'].time, 59.797)
  assert.equal(b.timers.size, 1)
})

test('server throttling retries once after the budget resets, even on a stable connection', async () => {
  let called = 0
  const a = client(() => (++called === 1 ? { ok: false, why: 'slow' } : { ok: true, rank: 1 }))
  const got = await a.submit(packet(59.797))
  assert.equal(got.why, 'slow')
  assert.equal(a.calls.length, 1)
  assert.ok((await a.wake()) >= 60000)
  assert.equal(a.calls.length, 2)
  assert.deepEqual(a.shelf.read(), {})
  assert.equal(a.events.at(-1).phase, 'accepted')
  assert.equal(a.events.at(-1).retry, true)
})

test('old fingerprints and pre-upgrade offline records are sent intact when versions match again', async () => {
  const old = client(() => {
    throw Object.assign(Error('Version mismatch'), { why: 'old' })
  })
  old.live = false
  const lap = packet(15.476, { track: 0, daily: undefined })
  await assert.rejects(old.submit(lap), { why: 'old' })
  const legacy = packet(59.797)
  old.shelf.write({ ...old.shelf.read(), 'd20819@original': legacy })
  const next = client(() => ({ ok: true }), old.shelf)
  next.deliver()
  await flush()
  assert.deepEqual(next.calls, [legacy])
  await next.wake()
  assert.deepEqual(next.calls, [legacy, lap])
  assert.deepEqual(next.shelf.read(), {})
})

test('a switched or replaced profile never sends another driver’s saved inputs', async () => {
  const shelf = storage()
  const a = client(() => ({ ok: false, why: 'offline' }), shelf)
  await a.submit(packet(59.797))
  shelf.slot = 'Other'
  const b = client(() => ({ ok: true }), shelf, 'Other')
  assert.equal(b.pendingRun({ daily: day }), null)
  b.deliver()
  await flush()
  assert.deepEqual(b.calls, [])
  shelf.slot = null
  await a.submit(packet(55))
  assert.equal(a.calls.length, 1)
  assert.equal(shelf.read()['d20819@original'].time, 59.797)
})

test('a definitive verifier rejection is not retried or promoted', async () => {
  for (const why of ['time', 'day', 'rules', 'track']) {
    const a = client(() => ({ ok: false, why }))
    await a.submit(packet(59.797))
    assert.equal(a.pendingRun({ daily: day }), null)
    assert.equal(a.events.at(-1).phase, 'local')
    assert.equal(a.timers.size, 0)
  }
})

test('a denied queue write cannot prevent an online verification', async () => {
  const shelf = storage()
  shelf.lock = () => Promise.reject(Error('Locks unavailable'))
  const a = client(() => ({ ok: true, rank: 3 }), shelf)
  assert.equal((await a.submit(packet(59.797))).rank, 3)
  assert.equal(a.pendingRun({ daily: day }), null)
  const b = client(() => ({ ok: false, why: 'slow' }), shelf)
  await b.submit(packet(68.33))
  assert.equal(b.events.at(-1).phase, 'local')
  assert.equal(b.pendingRun({ daily: day }), null)
})

test('an old entry with only a time is never uploaded', async () => {
  const a = client(() => ({ ok: true }))
  a.shelf.write({ 'd20819@original': { track: 35, daily: day, time: 59.797, inputs: '' } })
  a.deliver()
  await flush()
  assert.deepEqual(a.calls, [])
  assert.equal(a.pendingRun({ daily: day }), null)
})

test('A lap is retained if the purchase acknowledgement crossed its submission', async () => {
  let n = 0
  const page = client(() => (++n === 1 ? { ok: false, why: 'garage' } : { ok: true, rank: 1 }))
  const run = packet(45)
  await page.submit(run)
  assert.deepEqual(page.pendingRun(run), { time: 45 })
  await page.wake()
  assert.equal(page.calls.length, 2)
  assert.deepEqual(page.calls[0], page.calls[1])
  assert.equal(page.events.at(-1).phase, 'accepted')
  assert.equal(page.pendingRun(run), null)
})
