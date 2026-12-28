import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { compile, instantiate, packetCodec } from '../src/index.mjs'
import { capture, demonstration, transcript } from '../gallery/link/log.mjs'
import { flight, replay, TRACE_LIMIT, RETRY_TICKS } from '../web/network/link.mjs'

const module = new WebAssembly.Module(compile(read('examples/prediction.vey', 'utf8')).bytes)
const fresh = () => flight(module)
const step = (m, n) => {
  for (let i = 0; i < n; i++) m.advance()
}

test('A lost command stalls the authority, retrying its exact packet drains later inputs in order', () => {
  const m = fresh()
  m.delay(6)
  m.auto(false)
  step(m, 4)
  const anchor = m.read().server
  assert.equal(m.drop(), true)
  step(m, 5)
  assert.equal(m.drop(), false)
  assert.equal(m.read().expected, 4)
  assert.equal(m.read().missing, 4)
  assert.equal(m.read().buffered, 4)
  assert.equal(m.read().confirmedSeq, 2)
  assert.deepEqual(m.read().server, anchor)
  const event = m.timeline()[4]
  assert.equal(event.lost, true)
  const bytes = Buffer.from(event.packet, 'hex')
  assert.equal(bytes.length, 18)
  assert.equal(packetCodec(instantiate(module), 'Keys').unpack(bytes).seq, 4)
  assert.equal(m.retry(), true)
  assert.equal(m.retry(), false)
  assert.equal(m.read().expected, 9)
  assert.equal(m.read().buffered, 0)
  assert.deepEqual(m.read().client, m.read().server)
  step(m, 15)
  const row = m.timeline()[4]
  assert.equal(row.packet, event.packet)
  assert.equal(row.sent, 5)
  assert.equal(row.applied, 9)
  assert.equal(row.retry, 9)
  assert.equal(row.reply, 24)
  assert.equal(row.status, 'stale')
  assert.equal(m.read().stale, 1)
  assert.deepEqual(m.read().client, m.read().server)
  const saved = JSON.parse(JSON.stringify(m.trace()))
  assert.deepEqual(replay(module, saved).model.read(), m.read())
  const earlier = replay(module, saved, 8).model
  assert.equal(earlier.read().missing, 4)
  assert.equal(earlier.read().buffered, 3)
  assert.deepEqual(earlier.read().server, anchor)
  saved.events[4].packet = '00'
  assert.throws(() => replay(module, saved), /differs/)
  assert.throws(() => replay(module, { ...saved, actions: [['tick', 1.25, 0]] }), /input/)
  assert.throws(() => replay(module, { ...saved, actions: [['retry']] }), /order/)
  assert.throws(() => replay(module, { ...saved, actions: [['toString']] }), /Unknown/)
})

test('Automatic retries, finite queues, zero delay and deterministic replay survive varied schedules', () => {
  const m = fresh()
  m.jitter(false)
  m.delay(0)
  m.gust()
  m.advance()
  assert.equal(m.read().gap, 0)
  assert.equal(m.read().pending, 0)
  m.drop()
  step(m, RETRY_TICKS)
  assert.equal(m.read().resent, 0)
  assert.equal(m.read().buffered, RETRY_TICKS - 1)
  m.advance()
  assert.equal(m.read().resent, 1)
  assert.equal(m.read().pending, 0)
  assert.deepEqual(m.read().client, m.read().server)
  m.auto(false)
  m.drop()
  step(m, 115)
  assert.equal(m.read().pending, 90)
  assert.equal(m.read().buffered, 89)
  assert.equal(m.read().refused, 25)
  m.retry()
  assert.equal(m.read().pending, 0)
  assert.deepEqual(m.read().client, m.read().server)
  m.auto(true)
  for (let i = 0; i < 1300; i++) {
    if (i % 29 === 0) m.drop()
    if (i % 71 === 0) m.gust()
    if (i % 43 === 0) m.jitter(i % 2 === 0)
    if (i % 37 === 0) m.delay(i % 49)
    if (i % 113 === 0) m.hold(true)
    if (i % 113 === 39) m.hold(false)
    m.advance([0.5 + Math.cos(i / 73), 0.1 + Math.sin(i / 15)])
    assert.ok(m.read().pending <= 90)
    assert.ok(m.read().buffered < 90)
    assert.ok(m.timeline().length <= 128)
  }
  m.hold(false)
  m.retry()
  m.jitter(false)
  m.delay(0)
  step(m, 80)
  assert.deepEqual(m.read().client, m.read().server)
  assert.equal(m.read().pending, 0)
  assert.deepEqual(replay(module, JSON.parse(JSON.stringify(m.trace()))).model.read(), m.read())
  step(m, TRACE_LIMIT)
  const clipped = m.trace()
  assert.equal(clipped.actions.length, TRACE_LIMIT)
  assert.ok(clipped.state.tick < m.read().tick)
  assert.deepEqual(replay(module, clipped).model.trace(), clipped)
  assert.throws(
    () => replay(module, { ...clipped, actions: [...clipped.actions, ['gust']] }),
    /oversized/,
  )
})

test('Pulse playback distinguishes reordered echoes, duplicates and gaps in a wrapped history', () => {
  const artifact = compile(read('gallery/link/sim.vey', 'utf8')),
    vm = instantiate(artifact),
    e = vm.exports
  const simulated = demonstration(vm.module, true)
  const log = transcript(vm.module, simulated)
  assert.equal(log.accepted, 10)
  assert.equal(log.stale, 2)
  assert.deepEqual(
    log.replies.map(r => r.seq),
    [0, 1, 2, 4, 5, 6, 3, 8, 9, 7, 10, 11],
  )
  assert.equal(transcript(vm.module, demonstration(vm.module, false)).stale, 0)
  for (let i = 0; i < 600; i++) {
    e.commit(0.5, i * 40, true)
    e.input(i % 3 === 0)
    if (i % 13 !== 0) {
      assert.ok(e.receive(i, 0.5, 12))
      assert.equal(e.receive(i, 0.5, 12), 0)
    }
  }
  assert.equal(e.late.value, 0)
  const local = capture(vm, 'MessageChannel', true)
  assert.equal(local.ordered, null)
  assert.equal(local.samples.length, 256)
  assert.equal(local.samples[0].seq, 344)
  assert.equal(local.samples[0].ms, 0)
  const replayed = transcript(vm.module, local)
  assert.equal(replayed.accepted, local.samples.filter(row => row.seq % 13 !== 0).length)
  assert.equal(replayed.stale, 0)
  const corrupt = structuredClone(local)
  corrupt.samples[0].ms = 1
  assert.throws(() => transcript(vm.module, corrupt), /sequence/)
  assert.throws(() => transcript(vm.module, { ...local, transport: 'WebRTC' }), /recording/)
})
