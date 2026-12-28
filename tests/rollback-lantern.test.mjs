import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import '../tools/lib/studio-source.mjs'
import { readSignal, normalizeCode } from '../web/studio/rollback/signal.mjs'

const { Practice, interception, readRace } = await import('../web/studio/rollback/lab.mjs')
const { compareMatches, Rollback, verifyMatch, limits } =
  await import('@veyra-lang/engine/rollback')
const source = read(new URL('../web/studio/rollback/lantern.vey', import.meta.url), 'utf8')

test('The teaching race actually rewinds 17 ticks and the counter-dash changes the transfer', () => {
  const move = interception(source)
  assert.equal(move.report.rewind, 8)
  assert.equal(move.report.replayed, 17)
  assert.equal(move.before.tick, 24)
  assert.equal(move.after.confirmed, 24)
  assert.deepEqual([...move.before.fields['moth.score']], [1, 0, 0, 0])
  assert.deepEqual([...move.after.fields['moth.score']], [0, 1, 0, 0])
  assert.equal(move.after.values.interception, 16)
  assert.deepEqual(readRace(source, move.record).result, move.after)
  const early = interception(source, 14),
    late = interception(source, 20)
  assert.equal(early.after.values.interception, -1)
  assert.equal(late.after.values.interception, 16)
  assert.equal(early.after.fields['moth.score'][0], 1)
  assert.equal(late.after.fields['moth.score'][0], 0)
  const diff = compareMatches(source, early.record, late.record)
  assert.equal(diff.first.tick, 14)
  assert.deepEqual(diff.first.inputs, [{ seat: 0, left: 2, right: 0 }])
  assert(diff.first.fields.some(d => d.field === 'moth.dash'))
})

test('All practice pilots share the final state across zero delay, reordering and a delay longer than the window', () => {
  for (const players of [2, 3, 4]) {
    let reference
    for (const [delay, scramble] of [
      [0, false],
      [15, false],
      [60, true],
      [60, false],
    ]) {
      const room = new Practice(source, { players })
      try {
        room.delay(delay, scramble)
        let wall = 0,
          maxPending = 0
        while (!room.verified && wall++ < 3000) {
          const key = room.local.tick % 90 === 0 ? 2 : 0
          room.tick(key)
          const pending = room.local.tick - room.local.confirmed
          assert(pending <= 36)
          assert(room.queued <= 60 * (players - 1))
          maxPending = Math.max(maxPending, pending)
        }
        assert(room.verified)
        const end = room.local.snapshot()
        assert.equal(end.tick, 1200)
        assert.equal(end.values.winner, 1)
        assert.equal(room.local.checked, 1200)
        assert(room.local.stats.capacityBytes <= 48366)
        assert.equal(room.local.stats.capacityBytes, [0, 0, 36344, 42355, 48366][players])
        if (!delay) assert.equal(room.local.stats.corrections, 0)
        if (delay === 15) assert.equal(room.local.stats.largest, 15)
        if (delay === 60 && !scramble) {
          assert.equal(maxPending, 36)
          assert(room.local.stats.waits > 600)
        }
        if (scramble) assert(room.lost > 0)
        const take = room.local.recording()
        reference ??= take
        assert.deepEqual(take, reference)
        assert.deepEqual(verifyMatch(source, take), end)
      } finally {
        room.dispose()
      }
    }
  }
})

test('The largest packet contains only unacknowledged bytes and never grows while waiting', () => {
  const game = new Rollback(source, { players: 4, seat: 3, prediction: 120 })
  try {
    for (let i = 1; i <= 120; i++) assert.equal(game.step(i).packet.length, 36 + i)
    const size = game.stats.capacityBytes
    for (let i = 0; i < 1000; i++) {
      const attempt = game.step(42)
      assert(!attempt.advanced)
      assert.equal(attempt.packet.length, limits.packetBytes)
    }
    assert.equal(game.stats.capacityBytes, size)
    assert.equal(game.recording().tick, 0)
    assert.equal(game.tick, 120)
  } finally {
    game.dispose()
  }
})

test('Pairing accepts local data channels and refuses remote destinations, media and mismatched answers', () => {
  const ticket = 'a'.repeat(24)
  const request = rows =>
    JSON.stringify({
      format: 'veyra.lan.1',
      kind: 'offer',
      id: ticket,
      sdp: ['v=0', 'm=application 9 UDP/DTLS/SCTP webrtc-datachannel', ...rows, ''].join('\r\n'),
    })
  const address = host => 'a=candidate:1 1 udp 1000 ' + host + ' 5555 typ host'
  const offer = readSignal(request([address('test.local'), address('198.51.100.1')]), 'offer')
  assert(!offer.description.sdp.includes('198.51.100.1'))
  assert(offer.description.sdp.includes('test.local'))
  for (const invalid of [
    request([address('198.51.100.1')]),
    request([address('example.invalid')]),
    request([address('999.1.1.1')]),
    request([address('test.local'), 'm=audio 9 UDP/TLS/RTP/SAVPF 0']),
    request([address('test.local'), 'm=video 9 UDP/TLS/RTP/SAVPF 0']),
    request([]),
    '{}',
    'x'.repeat(36001),
  ])
    assert.throws(() => readSignal(invalid, 'offer'))
  assert.throws(() => readSignal(request([address('test.local')]), 'answer', ticket))
  assert.throws(() => readSignal(request([address('test.local')]), 'offer', 'b'.repeat(24)))
  assert.equal(normalizeCode('AbC2 4de'), 'ABC24DE')
  assert.throws(() => normalizeCode('12345'))
})
