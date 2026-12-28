import { bound } from './endpoint.mjs'

// A bounded, repeatable ring of input traces. The independent JS oracle runs
// before timing. Reading and checking each returned value stays inside it.
export function traces(service, count, width) {
  let seed = 0x65b9a2c3 + service
  const samples = []
  const length = Math.min(64, Math.floor(1048576 / (count * (width + 4))))
  for (let k = 0; k < length; k++) {
    const data = new Uint8Array(count * width)
    const expected = new Int32Array(count)
    for (let i = 0; i < count; i++) {
      let total = 0,
        lo = 255,
        hi = 0,
        crossings = 0,
        prev = -1
      for (let j = 0; j < width; j++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
        const n = seed >>> 24
        data[i * width + j] = n
        total += n
        if (n < lo) lo = n
        if (n > hi) hi = n
        if (prev >= 0 && prev < 128 && n >= 128) crossings++
        prev = n
      }
      expected[i] = service === 1 ? total : service === 2 ? hi - lo : crossings
    }
    samples.push({ data, expected })
  }
  return samples
}

function percentile(sorted, q) {
  return sorted[Math.ceil(sorted.length * q) - 1]
}
const round = n => Math.round(n * 1000) / 1000

export async function measure(
  clients,
  { count = 64, width = 32, calls = 1024, window = 8, signal, progress } = {},
) {
  if (clients.length !== 3 || new Set(clients).size !== 3)
    throw TypeError('Expected three independent clients')
  bound(count, 1, 1024, 'count')
  bound(width, 1, 32768, 'width')
  bound(calls, 1, 65536, 'calls per service')
  bound(window, 1, 64, 'window')
  if (count * width > 32768 || count * width * calls > 134217728)
    throw RangeError('Limit each request to 32 KiB and each service to 128 MiB of input per run')
  const rows = clients.map((client, index) => ({
    service: index + 1,
    client,
    samples: traces(index + 1, count, width),
    next: 0,
    done: 0,
    start: client.stats,
    times: new Float64Array(calls),
  }))
  const total = 3 * calls
  const times = new Float64Array(total)
  let done = 0,
    stopped = false
  const lanes = []
  const start = performance.now()
  let last = start,
    recent = 0,
    slow = 0
  async function lane(row) {
    const { client, service, samples } = row
    while (!stopped && row.next < calls) {
      signal?.throwIfAborted()
      const i = row.next++
      const { data, expected } = samples[i % samples.length]
      const at = performance.now()
      const reply = await client.call(service, data, { count, timeout: 15000 })
      const now = performance.now()
      if (stopped) return
      const elapsed = (now - at) * 1000
      if (
        reply.service !== service ||
        reply.seq !== row.start.calls + i + 1 ||
        reply.width !== 4 ||
        reply.count !== count ||
        reply.data.length !== 4 * count
      )
        throw Error('Mismatched reply envelope')
      const values = new DataView(reply.data.buffer, reply.data.byteOffset, reply.data.length)
      for (let j = 0; j < count; j++) {
        if (values.getInt32(j * 4, true) !== expected[j])
          throw Error('Mismatched value at service ' + service + ', row ' + j)
      }
      row.times[i] = elapsed
      times[done++] = elapsed
      row.done++
      if (progress) {
        slow = Math.max(slow, elapsed)
        if (now - last >= 75 || done === total) {
          progress({
            done,
            total,
            rows: rows.map(r => r.done),
            ms: now - start,
            callsPerSecond: ((done - recent) * 1000) / Math.max(0.001, now - last),
            maxMicros: slow,
          })
          last = now
          recent = done
          slow = 0
        }
      }
    }
  }
  try {
    signal?.throwIfAborted()
    for (let i = 0; i < Math.min(calls, window); i++) for (const row of rows) lanes.push(lane(row))
    await Promise.all(lanes)
  } finally {
    stopped = true
  }
  const elapsed = performance.now() - start
  if (done !== total) throw Error('An RPC was not verified')
  times.sort()
  let bytesOut = 0,
    bytesIn = 0
  const services = rows.map(({ service, client, start, times, done }) => {
    const current = client.stats
    if (
      done !== calls ||
      current.completed - start.completed !== calls ||
      current.sent - start.sent !== calls ||
      current.received - start.received !== calls ||
      current.invalid !== start.invalid ||
      current.failed !== start.failed
    )
      throw Error('Unexpected transport activity on service ' + service)
    bytesOut += current.bytesOut - start.bytesOut
    bytesIn += current.bytesIn - start.bytesIn
    times.sort()
    return { service, calls: done, verified: done * count, p95: round(percentile(times, 0.95)) }
  })
  return {
    calls: done,
    verified: done * count,
    bytesOut,
    bytesIn,
    ms: round(elapsed),
    callsPerSecond: round((done * 1000) / elapsed),
    recordsPerSecond: round((done * count * 1000) / elapsed),
    p50: round(percentile(times, 0.5)),
    p95: round(percentile(times, 0.95)),
    p99: round(percentile(times, 0.99)),
    services,
  }
}
