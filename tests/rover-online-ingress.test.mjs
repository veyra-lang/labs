// Crossing the socket / race worker boundary. No network or real players.
import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate as later } from 'node:timers/promises'
import { ingress, receive } from '../web/rover-server/ingress.mjs'
import { racer } from '../web/rover-server/racer.mjs'
import { followRoom } from '../web/rover-server/progress/online.mjs'
import { moves } from '../web/rover-pack/moves.mjs'
import { REST, reader, takeSpan } from '../web/rover-pack/wire.mjs'

test('input batches preserve order, bounds, seat and race even after socket buffers are reused', async () => {
  const parts = []
  const box = ingress(data => parts.push(structuredClone(data, { transfer: [data.buffer] })))
  const input = Buffer.alloc(18, 10).subarray(5, 12)
  box.add(Number.MAX_SAFE_INTEGER, 29, input)
  input.fill(0)
  assert.equal(parts.length, 0)
  await later()
  assert.equal(parts.length, 1)
  for (let i = 0; i < 260; i++) box.add(i, i % 30, Uint8Array.of(i))
  assert.equal(parts.length, 3)
  box.add(2048, 0, Buffer.alloc(4095, 23))
  box.add(4096, 1, Buffer.alloc(4095, 24))
  box.flush()
  assert.equal(parts.length, 5)
  const calls = []
  for (const bytes of parts) {
    assert.ok(bytes.length <= 8192)
    const view = Buffer.concat([Buffer.alloc(8), bytes, Buffer.alloc(9)]).subarray(8, -9)
    receive(view, (id, seat, packet) => calls.push([id, seat, packet.length, packet[0]]))
  }
  assert.deepEqual(calls.shift(), [Number.MAX_SAFE_INTEGER, 29, 7, 10])
  for (let i = 0; i < 260; i++) assert.deepEqual(calls.shift(), [i, i % 30, 1, i & 255])
  assert.deepEqual(calls, [
    [2048, 0, 4095, 23],
    [4096, 1, 4095, 24],
  ])
  box.add(8192, 0, Buffer.alloc(1))
  box.close()
  await later()
  assert.equal(parts.length, 5)
})

test('a control barrier includes earlier inputs in the welcome and rejects only a malformed sender', async () => {
  const messages = []
  const world = { race: () => ({ cars: [{}, {}], tick: 0 }) }
  const host = racer({ post: m => messages.push(m), now: () => 1e3, world })
  const box = ingress(data => host.hear({ op: 'inputs', data }))
  const control = m => {
    box.flush()
    host.hear(m)
  }
  for (const id of [3, 8]) {
    control({ op: 'open', id, seats: [{}, {}], round: 257, wire: 2, desc: { laps: 1 } })
    control({ op: 'go', id, at: 1000 })
  }
  const valid = Uint8Array.of(6, 1, 4, 0)
  box.add(3, 0, valid)
  box.add(8, 0, Uint8Array.of(6, 1))
  box.add(3, 1, valid)
  box.add(8, 1, valid)
  box.add(44, 1, valid)
  control({ op: 'welcome', id: 3, to: 2 })
  control({ op: 'welcome', id: 8, to: 11 })
  assert.deepEqual(
    messages.filter(m => m.op === 'bad'),
    [{ op: 'bad', id: 8, seat: 0 }],
  )
  const welcomes = messages.filter(m => m.op === 'one')
  assert.equal(welcomes.length, 2)
  for (const { id, data, to } of welcomes) {
    assert.equal(to, id === 3 ? 2 : 11)
    const r = reader(data)
    assert.deepEqual([r.byte(), r.byte(), r.int()], [8, 1, 2])
    for (const span of id === 3 ? [4, 4] : [0, 4]) {
      assert.equal(r.byte(), 0)
      assert.deepEqual(takeSpan(r, 0, REST), [span, []])
    }
    assert.equal(r.int(), 0)
    assert.equal(r.left, 0)
  }
  control({ op: 'close', id: 3 })
  box.add(3, 0, Uint8Array.of(6, 1))
  await later()
  assert.equal(messages.filter(m => m.op === 'bad').length, 1)
  box.close()
})

test('career scoring matches per-driver observations and retains a photo finish across ring wrap', () => {
  const n = 30
  const seats = Array.from({ length: n }, () => ({ career: true }))
  const cars = seats.map((_, i) => ({
    x: 0,
    z: -i,
    speed: 8 + 2 * i,
    vx: 0,
    vz: -8,
    yaw: 0,
    bump: 0,
    place: i + 1,
    progress: i,
    finished: 0,
    lap: 0,
    wheels: [{ load: 1 }],
  }))
  const sim = { cars, tick: 0, sliding: i => (i + sim.tick) % 57 === 0 }
  const track = followRoom(sim, seats, 1)
  const references = seats.map((_, i) => moves(i))
  for (let t = 1; t <= 900; t++) {
    sim.tick = t
    for (let i = 0; i < n; i++) {
      const c = cars[i]
      c.x = (i % 3) * 0.55
      c.z = -0.09 * t - i + 1.5 * Math.sin(0.12 * t + i)
      c.progress = -c.z
      c.bump = t === 240 && i % 2 ? 1 : 0
      if (t === 500 + i * 3) c.finished = (t - 0.5) / 120
    }
    track.step([])
    for (const reference of references) reference.step(sim)
  }
  const result = cars.map((c, index) => ({ index, place: c.place, finished: c.finished }))
  track.apply(result)
  for (const r of result) assert.deepEqual(r.career.count, references[r.index].count)
  assert.ok(result.some(r => r.career.count.draft > 0))
  assert.ok(result.some(r => r.career.count.near > 0))
  assert.ok(result.some(r => r.career.count.crash > 0))
  assert.ok(result.some(r => r.career.close?.kind === 'photo'))
})
