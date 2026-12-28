import test from 'node:test'
import assert from 'node:assert/strict'
import { load } from '../src/index.mjs'
import {
  Rollback,
  readMatch,
  verifyMatch,
  inspectPacket,
  limits,
} from '../packages/engine/rollback/index.mjs'
import { sum } from '../packages/engine/rollback/wire.mjs'

const source = `
state tick = 0
state total = 0
state seen = false
rng seed = xorshift32(314)
field trail[3] { x:int, y:int, z:int }
fn rbAdvance0() {}
fn rbStart1() {}
fn start(players:int) { total=players }
fn advance(a:int,b:int,c:int,d:int){
    tick += 1
    total=total*31+a+(b<<8)+(c<<16)+(d<<24)+seed.next()
    seen=a>127
    let i=tick%3
    trail[i].x+=a+d
    trail[i].y=total
    trail[i].z=trail[(i+1)%3].z+b+c
}
`
function key(t, seat) {
  return ((t * 131 + seat * 67) ^ (t << seat) ^ (t >> 2)) & 255
}
function direct(players, frames) {
  const vm = load(
    source.replace('fn start(', 'pub fn start(').replace('fn advance(', 'pub fn advance('),
  )
  vm.call('start', players)
  for (let tick = 1; tick <= frames; tick++) {
    vm.call(
      'advance',
      ...Array.from({ length: 4 }, (_, seat) => (seat < players ? key(tick, seat) : 0)),
    )
  }
  return vm
}
const deliver = (peers, sender, packet) => {
  for (const target of peers) if (target.seat !== sender.seat) target.receive(packet, sender.seat)
}
function negotiate(peers) {
  for (let pass = 0; pass < 4; pass++) for (const p of peers) deliver(peers, p, p.heartbeat())
}

for (const players of [2, 3, 4]) {
  test(
    players +
      ' players converge with drops, duplicates, reordered packets and disconnected intervals',
    () => {
      const frames = 660,
        prediction = 19
      const opts = { players, frames, prediction, room: 4101 }
      const sessions = Array.from(
        { length: players },
        (_, seat) => new Rollback(source, { ...opts, seat }),
      )
      const queue = []
      let seed = 719,
        waits = 0,
        steps = 0
      const next = () => {
        seed ^= seed << 13
        seed ^= seed >>> 17
        seed ^= seed << 5
        return seed >>> 0
      }
      try {
        for (let wall = 0; wall < 5000 && !sessions.every(s => s.status === 'finished'); wall++) {
          for (const [i, s] of sessions.entries()) {
            if (next() % 7 === 0) continue
            const step = s.step(key(s.tick + 1, i))
            if (step.advanced) steps++
            if (step.status === 'waiting') waits++
            const packet = inspectPacket(step.packet)
            assert.equal(packet.seat, i)
            assert.equal(packet.tick, s.tick)
            assert(step.packet.length <= limits.packetBytes)
            assert(packet.inputs.length <= prediction)
            assert(s.stats.historyBytes <= s.stats.capacityBytes)
            assert(s.tick - s.confirmed <= prediction)
            for (let j = 0; j < players; j++)
              if (j !== i) {
                if ((wall > 200 && wall < 350 && (j === 0 || i === 0)) || next() % 5 === 0) continue
                queue.push({ at: wall + (next() % 10), j, i, bytes: step.packet })
                if (next() % 4 === 0)
                  queue.push({ at: wall + (next() % 60), j, i, bytes: step.packet.slice() })
              }
          }
          for (let i = queue.length - 1; i >= 0; i--) {
            const v = queue[i]
            if (v.at > wall) continue
            queue.splice(i, 1)
            sessions[v.j].receive(v.bytes, v.i)
          }
        }
        assert.equal(steps, players * frames)
        assert(waits >= 100)
        const vm = direct(players, frames)
        const data = sessions[0].recording()
        assert.deepEqual(readMatch(JSON.stringify(data)), data)
        const verified = verifyMatch(source, data)
        for (const p of sessions) {
          assert.equal(p.status, 'finished')
          assert.equal(p.confirmed, frames)
          assert.equal(p.checked, frames)
          assert(p.stats.corrections > 0)
          assert(p.stats.duplicates > 0)
          assert(p.stats.largest <= prediction)
          assert.deepEqual(p.recording(), data)
          const view = p.snapshot()
          assert.equal(view.values.total, vm.exports.total.value)
          assert.equal(view.values.seen, Boolean(vm.exports.seen.value))
          assert.deepEqual(view, verified)
          for (const name of ['trail.x', 'trail.y', 'trail.z'])
            assert.deepEqual(view.fields[name], vm.arrays[name])
        }
      } finally {
        for (const p of sessions) p.dispose()
      }
    },
  )
}

test('A late input changes the earliest affected tick, including after checkpoint wrap', () => {
  const a = new Rollback(source, { frames: 500, prediction: 8 })
  const b = new Rollback(source, { frames: 500, prediction: 8, seat: 1 })
  try {
    for (let i = 0; i < 320; i++) {
      const u = a.step(0).packet,
        v = b.step(0).packet
      a.receive(v)
      b.receive(u)
    }
    negotiate([a, b])
    const prior = a.recording()
    for (let i = 0; i < 8; i++) {
      assert(a.step(0).advanced)
      assert(b.step(i === 0 ? 255 : 0).advanced)
    }
    assert.equal(a.tick, 328)
    assert.equal(a.status, 'waiting')
    assert.deepEqual(a.recording(), prior)
    assert(!a.step(1).advanced)
    const packet = b.heartbeat()
    const old = a.snapshot()
    const changed = a.receive(packet)
    assert.equal(changed.rewind, 321)
    assert.equal(changed.previous, 0)
    assert.equal(changed.actual, 255)
    assert.equal(changed.replayed, 8)
    assert.equal(changed.before, old.hash)
    assert.equal(changed.after, a.snapshot().hash)
    assert.notEqual(changed.before, changed.after)
    assert.equal(a.receive(packet).replayed, 0)
    assert.equal(a.stats.corrections, 1)
    negotiate([a, b])
    assert.deepEqual(a.snapshot(), b.snapshot())
    const arrays = a.snapshot().fields
    arrays['trail.x'].fill(-111)
    assert.deepEqual(a.snapshot(), b.snapshot())
    assert.equal(a.recording().checks.at(-1)[0], 328)
  } finally {
    a.dispose()
    b.dispose()
  }
})

test('A new room resumes the jointly confirmed prefix and rejects obsolete packets', () => {
  const peers = [0, 1, 2].map(
    seat => new Rollback(source, { players: 3, seat, room: 7, frames: 66 }),
  )
  const next = []
  try {
    for (let t = 1; t <= 37; t++)
      for (const p of peers) deliver(peers, p, p.step(key(t, p.seat)).packet)
    const old = peers[0].step(199).packet
    const record = peers[0].recording()
    assert.equal(record.tick, 37)
    for (const p of peers) next.push(Rollback.resume(source, record, { seat: p.seat, room: 8 }))
    assert.throws(() => next[1].receive(old), { code: 'room' })
    assert.equal(next[1].tick, 37)
    for (let t = 38; t <= 66; t++)
      for (const p of next) deliver(next, p, p.step(key(t, p.seat)).packet)
    negotiate(next)
    const end = next[0].snapshot()
    assert.equal(end.values.total, direct(3, 66).exports.total.value)
    for (const p of next) {
      assert.equal(p.status, 'finished')
      assert.deepEqual(p.snapshot(), end)
    }
  } finally {
    for (const p of [...peers, ...next]) p.dispose()
  }
})

test('A corrupt packet, wrong source, wrong seat and invalid input cannot mutate a match', () => {
  const a = new Rollback(source)
  const b = new Rollback(source, { seat: 1 })
  const c = new Rollback(source + '\n// revision', { seat: 1 })
  try {
    const valid = b.step(2).packet
    const view = a.snapshot()
    const counters = a.stats
    for (const bad of [new Uint8Array(32), valid.slice(1), new Uint8Array(157), null, 7]) {
      assert.throws(() => a.receive(bad), { code: 'packet' })
    }
    for (const i of [0, 4, 8, 16, 24, 28, 29, 30, 31, 32, valid.length - 1]) {
      const bad = valid.slice()
      bad[i] ^= 4
      assert.throws(() => a.receive(bad), { code: 'packet' })
    }
    assert.throws(() => a.receive(c.heartbeat()), { code: 'game' })
    assert.throws(() => a.receive(valid, 0), { code: 'seat' })
    for (const key of [256, -1, NaN, '2', 0.4]) assert.throws(() => a.step(key), { code: 'range' })
    assert.deepEqual(a.snapshot(), view)
    assert.deepEqual(a.stats, counters)
    const input = inspectPacket(valid)
    input.inputs[0] = 255
    assert.equal(inspectPacket(valid).inputs[0], 2)
    a.receive(valid.buffer)
    assert(a.step(1).advanced)
  } finally {
    a.dispose()
    b.dispose()
    c.dispose()
  }
  assert.equal(a.status, 'closed')
  assert.throws(() => a.snapshot(), { code: 'closed' })
})

test('Conflicting authoritative inputs and checksum mismatches stop with the affected seat and tick', () => {
  const a = new Rollback(source),
    b = new Rollback(source, { seat: 1 }),
    c = new Rollback(source, { seat: 1 })
  const d = new Rollback(source)
  try {
    a.step(1)
    a.receive(b.step(3).packet)
    assert.throws(() => a.receive(c.step(7).packet), { code: 'conflict' })
    assert.equal(a.fault.seat, 1)
    assert.equal(a.fault.tick, 1)
    assert.equal(a.status, 'fault')
    assert.throws(() => a.step(), { code: 'conflict' })
    const data = c.heartbeat()
    data[12] ^= 1
    new DataView(data.buffer).setUint32(
      data.length - 4,
      sum(data, undefined, data.length - 4),
      true,
    )
    assert.throws(() => d.receive(data), { code: 'desync' })
    assert.equal(d.fault.tick, 0)
    assert.notEqual(d.fault.local, d.fault.remote)
  } finally {
    for (const p of [a, b, c, d]) p.dispose()
  }
})

test('Recording validation rejects changed checkpoints, invalid inputs, oversized registrations and guessed names', () => {
  const a = new Rollback(source, { prediction: 1 })
  const b = new Rollback(source, { prediction: 1, seat: 1 })
  try {
    const input = a.step(1).packet
    const remote = b.step(1).packet
    b.receive(input)
    a.receive(remote)
    negotiate([a, b])
    const good = b.recording()
    for (const edit of [
      d => d.commands.push([1, 0]),
      d => (d.commands[0][0] = 42),
      d => (d.commands[0][1] = 36001),
      d => (d.frames = 100000),
      d => (d.players = 5),
      d => (d.tick = -1),
      d => (d.checks[1][0] = 30),
      d => (d.source = 'malicious'),
      d => d.checks.push([50, 1]),
      d => (d.commands[0][0] = 0x10000),
    ]) {
      const altered = structuredClone(good)
      edit(altered)
      assert.throws(() => readMatch(altered))
    }
    const changed = structuredClone(good)
    changed.checks[1][1] = (changed.checks[1][1] + 1) >>> 0
    assert.throws(() => verifyMatch(source, changed), { code: 'desync' })
    assert.throws(() => verifyMatch(source + '\n', good), { code: 'game' })
    assert.throws(() => readMatch(' '.repeat(limits.recordingBytes + 1)), { code: 'recording' })
    assert.throws(() => new Rollback(source, { maxHistory: 1024, prediction: 120 }), {
      code: 'memory',
    })
    assert.throws(() => new Rollback(source, { seat: 2 }), { code: 'range' })
    assert.throws(() => new Rollback(' '.repeat(limits.sourceBytes + 1)), { code: 'rules' })
  } finally {
    a.dispose()
    b.dispose()
  }
})

test('A trap after partial writes returns to the last confirmed state and stops prediction', () => {
  const script =
    'state points=0\nfn start(n:int){points=n}\nfn advance(a:int,b:int,c:int,d:int){ points+=a+b assert b!=7 }'
  const a = new Rollback(script)
  const correct = new Rollback(script, { seat: 1 })
  try {
    a.step(1)
    a.receive(correct.step(3).packet)
    const before = a.snapshot()
    const raw = correct.step(1).packet
    raw[raw.length - 5] = 7
    new DataView(raw.buffer).setUint32(raw.length - 4, sum(raw, undefined, raw.length - 4), true)
    a.step(12)
    assert.throws(() => a.receive(raw), { code: 'simulation' })
    assert.deepEqual(a.snapshot(), before)
    assert.equal(a.status, 'fault')
  } finally {
    a.dispose()
    correct.dispose()
  }
})

test('A replay can seek beyond the rolling window and compare a late branch including field changes', async () => {
  const { MatchReplay, compareMatches } = await import('../packages/engine/rollback/index.mjs')
  const race = adjust => {
    const peers = [0, 1].map(seat => new Rollback(source, { seat, frames: 330 }))
    try {
      for (let i = 1; i <= 330; i++)
        for (const p of peers)
          deliver(peers, p, p.step(i === 17 && p.seat === 1 ? adjust : 0).packet)
      negotiate(peers)
      return { full: peers[0].recording(), part: peers[0].recording(12) }
    } finally {
      for (const p of peers) p.dispose()
    }
  }
  const a = race(12),
    b = race(27)
  const replay = new MatchReplay(source, a.full)
  try {
    assert.equal(replay.length, 330)
    for (const tick of [0, 330, 4, 271, 17, 330, 16, 12]) {
      const view = replay.seek(tick)
      assert.equal(replay.tick, tick)
      if (tick === 12) assert.deepEqual(view, verifyMatch(source, a.part))
    }
    assert.throws(() => replay.seek(331))
  } finally {
    replay.dispose()
  }
  assert.equal(compareMatches(source, a.full, a.full).identical, true)
  assert.deepEqual(compareMatches(source, a.part, b.full), {
    equalThrough: 12,
    identical: false,
    first: null,
  })
  const diff = compareMatches(source, a.full, b.full)
  assert.equal(diff.equalThrough, 16)
  assert.deepEqual(diff.first.inputs, [{ seat: 1, left: 12, right: 27 }])
  assert(diff.first.fields.some(d => d.field === 'trail.z' && d.index === 2))
  assert.notEqual(diff.first.leftHash, diff.first.rightHash)
})
