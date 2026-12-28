import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'
import { compile, instantiate } from '../src/index.mjs'
import { createClient, serve, createRoom, RelayError } from '../packages/relay/index.mjs'
import { wire, CALL, CANCEL, RESULT } from '../packages/relay/lib/wire.mjs'
import { measure } from '../packages/relay/lib/measure.mjs'

test('all relay kernels pass embedded tests in debug and release builds', () => {
  for (const name of ['relay', 'room', 'signals']) {
    const src = read(new URL('../packages/relay/kernels/' + name + '.vey', import.meta.url), 'utf8')
    for (const debug of [false, true]) {
      const module = compile(src, { tests: true, debug })
      assert.ok(module.manifest.tests.length > 0)
      for (const check of module.manifest.tests) instantiate(module).call(check.name)
    }
  }
})

test('VY1 frame and JSON envelope reject malformed and inconsistent sizes', () => {
  const data = Uint8Array.of(10, 11, 12, 13)
  const codec = wire()
  const raw = codec.encode(CALL, 2, 9, 1000, 2, 2, data)
  assert.deepEqual(
    [...raw],
    [86, 89, 1, 73, 24, 0, 1, 2, 9, 0, 0, 0, 232, 3, 0, 0, 2, 0, 0, 0, 2, 0, 0, 0, 10, 11, 12, 13],
  )
  assert.deepEqual(codec.decode(raw).data, data)
  for (const i of [0, 1, 2, 3, 4, 5, 6, 7, 8, 15, 16, 20]) {
    const altered = raw.slice()
    altered[i] = i === 15 ? 255 : 0
    if (i === 5) altered[i] = 1
    assert.throws(() => codec.decode(altered), RelayError)
  }
  assert.throws(() => codec.decode(raw.slice(0, -1)), RelayError)
  assert.throws(() => codec.encode(CALL, 2, 0, 50, 1, 4, data), RelayError)
  assert.throws(() => codec.encode(CANCEL, 2, 1, 0, 1, 4, data), RelayError)
  assert.throws(() => codec.encode(RESULT, 2, 1, 100, 1, 4, data), RelayError)
  const json = wire('json')
  const good = json.encode(CALL, 2, 9, 1000, 2, 2, data)
  assert.deepEqual(json.decode(good).data, data)
  for (const changed of [
    { v: 2 },
    { op: '1' },
    { seq: 4294967297 },
    { count: 2.5 },
    { width: 7 },
    { data: '?' },
  ])
    assert.throws(() => json.decode(JSON.stringify({ ...JSON.parse(good), ...changed })))
  assert.throws(() => wire('other'), TypeError)
})

function channel(t, handler, clientOptions, serverOptions = clientOptions) {
  const { port1, port2 } = new MessageChannel()
  const client = createClient(port1, clientOptions)
  const server = serve(port2, handler, serverOptions)
  t.after(() => {
    server.close()
    client.close()
    port1.close()
    port2.close()
  })
  return { client, server, port1, port2 }
}
const bytes = Uint8Array.of(2, 3, 4, 9)

for (const format of ['binary', 'json']) {
  test('verify every row of three signal services over ' + format, async t => {
    const clients = Array.from({ length: 3 }, () => channel(t, undefined, { format }).client)
    for (const [count, width] of [
      [1, 1],
      [32, 53],
      [1024, 32],
      [1, 32768],
    ]) {
      const data = await measure(clients, { count, width, calls: 8, window: 4 })
      assert.equal(data.verified, 24 * count)
      assert.equal(data.services.length, 3)
      assert.ok(data.p50 <= data.p95 && data.p95 <= data.p99)
      if (format === 'binary') {
        assert.equal(data.bytesOut, 24 * (24 + count * width))
        assert.equal(data.bytesIn, 24 * (24 + count * 4))
      }
    }
    await assert.rejects(clients[0].call(4, bytes), { code: 'unavailable' })
  })
  test(
    'bounded replay survives a lost ' + format + ' response without repeating a side effect',
    async t => {
      let runs = 0
      const { client, server, port2 } = channel(
        t,
        request => {
          runs++
          return request.data
        },
        { format },
      )
      const write = port2.postMessage.bind(port2)
      let drop = true
      port2.postMessage = message => {
        if (drop) drop = false
        else write(message)
      }
      const reply = await client.call(5, bytes, {
        count: 2,
        retries: 2,
        retryAfter: 35,
        timeout: 3000,
      })
      assert.deepEqual(reply.data, bytes)
      assert.equal(runs, 1)
      assert.ok(server.stats.duplicates >= 1)
      assert.ok(client.stats.retried >= 1)
      assert.ok(server.cachedBytes > 0)
    },
  )
}

test('replays are scoped to one exact request and stale sequences never run again', async t => {
  let runs = 0
  const { client, server, port1 } = channel(
    t,
    req => {
      runs++
      req.data.fill(42)
      return req.data
    },
    {},
    { replayLimit: 1, replayBytes: 100 },
  )
  await client.call(1, bytes)
  const codec = wire()
  async function retransmit(seq, data) {
    const raw = codec.encode(CALL, 1, seq, 5000, 1, 4, data)
    const result = new Promise(resolve => port1.once('message', resolve))
    port1.postMessage(raw)
    return codec.decode(await result)
  }
  assert.deepEqual([...(await retransmit(1, bytes)).data], [42, 42, 42, 42])
  assert.equal((await retransmit(1, bytes.slice().reverse())).budget, 6)
  await client.call(1, bytes)
  assert.equal((await retransmit(1, bytes)).budget, 6)
  assert.equal(runs, 2)
  assert.ok(server.cachedBytes <= 100)
  assert.equal(server.stats.duplicates, 3)
})

test('cancellation reaches the handler and cannot bypass its remaining capacity', async t => {
  const started = Promise.withResolvers(),
    aborted = Promise.withResolvers(),
    done = Promise.withResolvers()
  const { client, server } = channel(
    t,
    ({ signal }) => {
      started.resolve()
      signal.addEventListener('abort', () => aborted.resolve(), { once: true })
      return done.promise
    },
    { maxInFlight: 2 },
    { maxInFlight: 1 },
  )
  const controller = new AbortController()
  const call = client.call(1, bytes, { signal: controller.signal })
  await started.promise
  controller.abort()
  await assert.rejects(call, { code: 'cancelled' })
  await aborted.promise
  assert.equal(client.pending, 0)
  assert.equal(server.active, 1)
  await assert.rejects(client.call(2, bytes), { code: 'busy' })
  done.resolve(bytes)
  await delay(0)
  assert.equal(server.active, 0)
  await assert.rejects(client.call(1, bytes, { signal: controller.signal }), { code: 'cancelled' })
})

test('late replies, bad handlers, pressure and closed connections reject cleanly', async t => {
  const wait = Promise.withResolvers()
  const { client, server } = channel(
    t,
    req => {
      if (req.service === 1) return wait.promise
      if (req.service === 2) throw Error('do not pass server exception details to the client')
      return new Uint8Array(0)
    },
    { maxInFlight: 1 },
  )
  const pending = client.call(1, bytes, { timeout: 30 })
  await assert.rejects(client.call(1, bytes), { code: 'busy' })
  await assert.rejects(pending, { code: 'timeout' })
  wait.resolve(bytes)
  await assert.rejects(client.call(2, bytes), { code: 'handler', message: 'handler' })
  await assert.rejects(client.call(3, bytes), { code: 'handler' })
  await assert.rejects(client.call(257, bytes), { code: 'invalid' })
  assert.equal(server.active, 0)
  assert.equal(client.pending, 0)
  assert.equal(client.stats.pressure, 1)
  client.close()
  await assert.rejects(client.call(1, bytes), { code: 'closed' })
  const limited = channel(t, undefined, { maxBuffered: 24 }).client
  await assert.rejects(limited.call(1, bytes), { code: 'busy' })
  const other = channel(t, () => new Promise(() => {})).client
  const outstanding = other.call(1, bytes)
  other.close()
  await assert.rejects(outstanding, { code: 'closed' })
  assert.throws(() => createClient({ ...new EventTarget(), ordered: false }), TypeError)
  assert.throws(() => createClient(new EventTarget(), { maxInFlight: 9999 }), RangeError)
})

function roomFixture() {
  let time = 0
  const events = new Map()
  const room = createRoom({
    now: () => time,
    send: (peer, event) => {
      if (!events.has(peer)) events.set(peer, [])
      events.get(peer).push(event)
    },
  })
  const list = (peer, type) => (events.get(peer) ?? []).filter(event => event.type === type)
  const latest = (peer, type) => list(peer, type).at(-1)
  function message(peer, type, properties = {}) {
    return room.receive(peer, { type, ...properties })
  }
  assert.equal(room.host('a', 'Alice'), true)
  return {
    room,
    list,
    latest,
    message,
    at(ms) {
      time = ms
      room.tick()
    },
  }
}

test('identity derives from the connection, lobby stays isolated and slot reuse is safe', () => {
  const { room, list, latest, message } = roomFixture()
  assert.equal(room.host('rogue', 'Bob'), false)
  assert.equal(room.join('b', 'Guest'), true)
  assert.equal(room.join('c', 'Second'), true)
  const guest = latest('b', 'welcome').you
  assert.equal(message('b', 'admit', { from: 1, target: guest }), false)
  assert.equal(message('b', 'chat', { text: 'no' }), false)
  assert.equal(message('a', 'admit', { target: guest }), true)
  assert.equal(message('b', 'lock', { value: 1 }), false)
  assert.equal(message('a', 'chat', { text: 'hello' }), true)
  assert.equal(list('b', 'chat').length, 1)
  assert.equal(list('c', 'chat').length, 0)
  assert.equal(list('c', 'state').length, 0)
  assert.equal(latest('b', 'state').lobby.length, 0)
  assert.equal(message('b', 'chat', { from: 1, text: 'hi' }), true)
  assert.equal(latest('a', 'chat').from, guest)
  assert.equal(message('b', 'chat', { text: 'flood' }), false)
  assert.equal(message('a', 'remove', { target: guest }), true)
  assert.equal(latest('b', 'end').reason, 'removed')
  assert.equal(room.join('d', 'Guest'), true)
  assert.notEqual(latest('d', 'welcome').you, guest)
  assert.equal(message('a', 'admit', { target: guest }), false)
  assert.equal(message('a', 'lock', { value: 1 }), true)
  assert.equal(room.join('e', 'Locked'), false)
  assert.equal(latest('e', 'end').reason, 'locked')
  assert.equal(message('b', 'leave'), false)
  assert.equal(message('a', 'leave'), true)
  assert.equal(room.ended, true)
  assert.equal(room.size, 0)
})

test('one presenter, a host mute and explicit recovery of a paused authority', () => {
  const { room, latest, message, at } = roomFixture()
  const key = latest('a', 'welcome').ticket
  room.join('b', 'Bob')
  const target = latest('b', 'welcome').you
  message('a', 'admit', { target })
  assert.equal(message('b', 'media', { value: 7 }), true)
  assert.equal(message('a', 'media', { value: 4 }), false)
  assert.equal(message('a', 'mute', { target, value: 1 }), true)
  assert.equal(latest('a', 'state').people[1].media, 6)
  assert.equal(message('b', 'media', { value: 1 }), false)
  assert.equal(room.disconnect('a'), true)
  assert.equal(latest('b', 'state').paused, true)
  assert.equal(latest('b', 'state').people[1].media, 0)
  assert.equal(message('b', 'chat', { text: 'paused' }), false)
  at(29999)
  assert.equal(room.resume('rogue', 'wrong-ticket'), false)
  assert.equal(room.resume('other', key), true)
  assert.equal(latest('b', 'state').paused, false)
  assert.equal(room.resume('a', key), false)
  assert.equal(room.disconnect('other'), true)
  at(59999)
  assert.equal(room.ended, true)
  assert.equal(latest('b', 'end').reason, 'ended')
})

test('room enforces seats, a bounded queue and stale peer expiry', () => {
  const { room, latest, at, message } = roomFixture()
  for (let i = 0; i < 10; i++) assert.equal(room.join(i, 'Guest ' + i), true)
  assert.equal(room.join(10, 'Full'), false)
  assert.equal(latest(10, 'end').reason, 'lobbyFull')
  for (let i = 0; i < 6; i++)
    assert.equal(message('a', 'admit', { target: latest(i, 'welcome').you }), i < 5)
  assert.equal(latest('a', 'state').people.length, 6)
  at(44000)
  message('a', 'ping')
  at(45000)
  assert.equal(latest(1, 'offline').type, 'offline')
  at(75000)
  assert.equal(room.size, 1)
  assert.equal(latest('a', 'state').people.length, 1)
})
