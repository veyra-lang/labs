import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import { createClient, serve } from '../packages/relay/index.mjs'
import { wire, CALL, FAILURE, RESULT, status } from '../packages/relay/lib/wire.mjs'

const bytes = Uint8Array.of(7, 9)
function ports(t) {
  const pair = new MessageChannel()
  t.after(() => {
    pair.port1.close()
    pair.port2.close()
  })
  return pair
}
async function request(port, packet, codec) {
  const reply = once(port, 'message', { signal: AbortSignal.timeout(3000) })
  port.postMessage(packet)
  return codec.decode((await reply)[0])
}

for (const format of ['binary', 'json']) {
  for (const includeQueueTime of [true, false]) {
    test(
      format + ' port accounts for queued calls with includeQueueTime=' + includeQueueTime,
      async t => {
        const { port1, port2 } = ports(t)
        const options = { format, includeQueueTime, maxInFlight: 1 }
        const client = createClient(port1, options)
        t.after(() => client.close())
        for (let i = 0; i < 5; i++) {
          await assert.rejects(client.call(1, Uint8Array.of(i), { timeout: 15, retries: 0 }), {
            code: 'timeout',
          })
        }
        assert.equal(client.stats.peak, 1)
        assert.equal(client.pending, 0)
        const seen = []
        const server = serve(
          port2,
          ({ data, signal, deadline, timeout }) => {
            assert.equal(signal.aborted, false)
            assert.ok(Number.isFinite(deadline))
            assert.ok(deadline <= performance.now() + timeout + 1)
            seen.push(data[0])
            return data
          },
          options,
        )
        t.after(() => server.close())
        // The final, fresh call is a barrier on both sides of this ordered port.
        const last = await client.call(1, bytes, { timeout: 3000 })
        assert.deepEqual(last.data, bytes)
        assert.deepEqual(seen, includeQueueTime ? [7] : [0, 1, 2, 3, 4, 7])
        assert.equal(server.stats.expiredBeforeDispatch, includeQueueTime ? 5 : 0)
        assert.equal(server.stats.failed, includeQueueTime ? 5 : 0)
        assert.equal(server.stats.completed, includeQueueTime ? 1 : 6)
        assert.equal(server.active, 0)
        assert.equal(client.stats.late, 5)
      },
    )
  }
  test(format + ' preserves the call time across a retry, with one execution', async t => {
    const { port1, port2 } = ports(t)
    const options = { format, includeQueueTime: true }
    const packets = []
    const post = port1.postMessage.bind(port1)
    port1.postMessage = value => {
      packets.push(value)
      if (packets.length > 1) post(value)
    }
    let attempts = 0
    const server = serve(
      port2,
      ({ data }) => {
        attempts++
        return data
      },
      options,
    )
    const client = createClient(port1, options)
    t.after(() => {
      client.close()
      server.close()
    })
    const response = await client.call(1, bytes, { timeout: 3000, retries: 1, retryAfter: 20 })
    assert.deepEqual(response.data, bytes)
    assert.equal(packets.length, 2)
    assert.ok(Number.isFinite(packets[0].startedAt))
    assert.deepEqual(packets[1], packets[0])
    assert.equal(attempts, 1)
  })
  test(
    format + ' drops missing and invalid timestamps, caps future ones and rejects old jobs',
    async t => {
      const { port1, port2 } = ports(t)
      const codec = wire(format)
      const frame = codec.encode(CALL, 1, 1, 2000, 1, 2, bytes)
      const times = []
      const server = serve(
        port2,
        ({ deadline, data }) => {
          times.push(deadline - performance.now())
          return data
        },
        { format, includeQueueTime: true },
      )
      t.after(() => server.close())
      port1.postMessage(frame)
      for (const startedAt of [-1, NaN, Infinity, 'now', null])
        port1.postMessage({ startedAt, frame })
      const delayed = { startedAt: performance.timeOrigin + performance.now() - 10000, frame }
      const expired = await request(port1, delayed, codec)
      assert.equal(expired.op, FAILURE)
      assert.equal(status[expired.budget], 'timeout')
      assert.equal(server.stats.invalid, 6)
      assert.equal(server.stats.expiredBeforeDispatch, 1)
      const replay = await request(
        port1,
        { ...delayed, startedAt: performance.timeOrigin + performance.now() },
        codec,
      )
      assert.equal(status[replay.budget], 'timeout')
      const result = await request(
        port1,
        { startedAt: Number.MAX_VALUE, frame: codec.encode(CALL, 1, 2, 2000, 1, 2, bytes) },
        codec,
      )
      assert.equal(result.op, RESULT)
      assert.equal(times.length, 1)
      assert.ok(times[0] <= 2000 && times[0] > 0)
      assert.equal(server.stats.duplicates, 1)
    },
  )
  test(format + ' uses remaining time for a slow handler', async t => {
    const { port1, port2 } = ports(t)
    const codec = wire(format)
    const done = Promise.withResolvers()
    let started = 0,
      aborted = false
    const server = serve(
      port2,
      ({ signal }) => {
        started++
        signal.addEventListener(
          'abort',
          () => {
            aborted = true
          },
          { once: true },
        )
        return done.promise
      },
      { format, includeQueueTime: true },
    )
    t.after(() => {
      done.resolve(bytes)
      server.close()
    })
    const frame = codec.encode(CALL, 1, 1, 10000, 1, 2, bytes)
    const start = performance.timeOrigin + performance.now() - 9600
    const reply = await request(port1, { frame, startedAt: start }, codec)
    assert.equal(reply.op, FAILURE)
    assert.equal(status[reply.budget], 'timeout')
    assert.equal(started, 1)
    assert.equal(aborted, true)
    assert.equal(server.active, 1)
    done.resolve(bytes)
    await delay(0)
    assert.equal(server.active, 0)
  })
  test(format + ' reports an oversized result without re-running a completed write', async t => {
    const { port1, port2 } = ports(t)
    let writes = 0
    const server = serve(
      port2,
      () => {
        writes++
        return new Uint8Array(100)
      },
      { format, maxBuffered: 90 },
    )
    const client = createClient(port1, { format })
    t.after(() => {
      client.close()
      server.close()
    })
    await assert.rejects(client.call(1, bytes, { timeout: 3000 }), { code: 'unavailable' })
    assert.equal(server.stats.completed, 1)
    assert.equal(server.stats.failed, 0)
    assert.equal(server.stats.pressure, 1)
    assert.equal(server.stats.repliesLimited, 1)
    assert.equal(server.stats.repliesDropped, 0)
    assert.equal(server.stats.sent, 1)
    const codec = wire(format)
    const replay = await request(port1, codec.encode(CALL, 1, 1, 3000, 1, 2, bytes), codec)
    assert.equal(replay.op, FAILURE)
    assert.equal(status[replay.budget], 'unavailable')
    assert.equal(writes, 1)
    assert.equal(server.stats.duplicates, 1)
  })
}
test('a port with no room for even a JSON failure does not send an oversized frame', async t => {
  const { port1, port2 } = ports(t)
  const server = serve(port2, () => new Uint8Array(100), { format: 'json', maxBuffered: 24 })
  const client = createClient(port1, { format: 'json' })
  t.after(() => {
    client.close()
    server.close()
  })
  await assert.rejects(client.call(1, bytes, { timeout: 200 }), { code: 'timeout' })
  assert.equal(server.stats.pressure, 1)
  assert.equal(server.stats.completed, 1)
  assert.equal(server.stats.repliesLimited, 1)
  assert.equal(server.stats.repliesDropped, 1)
  assert.equal(server.stats.sent, 0)
})
test('queued deadlines are explicit and local', t => {
  const { port1 } = ports(t)
  assert.throws(() => createClient(port1, { includeQueueTime: 1 }), TypeError)
  assert.throws(
    () => createClient(Object.assign(new EventTarget(), { send() {} }), { includeQueueTime: true }),
    TypeError,
  )
})
