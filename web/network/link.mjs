import { instantiate, packetCodec } from '../../src/index.mjs'
import { prediction } from '../../packages/net/prediction.mjs'

export const TRACE_LIMIT = 3600
export const RETRY_TICKS = 12
const schema = 'veyra.flight.1'
const bound = v => Math.min(1, Math.max(-1, v))
const snapshot = v => [v.exports.x.value, v.exports.y.value, v.exports.vx.value, v.exports.vy.value]
const hex = bytes => Array.from(bytes, x => x.toString(16).padStart(2, '0')).join('')

// The transport here is a local deterministic clock. The two independent
// Veyra instances still communicate exclusively through fixed-size packets.
export function flight(binary) {
  const module = binary instanceof WebAssembly.Module ? binary : new WebAssembly.Module(binary)
  const client = instantiate(module),
    server = instantiate(module)
  const q = prediction(client, { input: 'Keys', snapshot: 'Frame', capacity: 90, maxBytes: 2048 })
  const commands = packetCodec(server, 'Keys'),
    frames = packetCodec(server, 'Frame')
  const replies = [],
    waiting = new Map(),
    log = [],
    events = new Map(),
    gusts = new Set()
  let tick = 0,
    last = null,
    replays = 0,
    stale = 0,
    corrections = 0,
    lag = 24,
    paused = false,
    jitter = true,
    bump = false
  let expected = 0,
    missing = null,
    drop = false,
    automatic = true,
    dropped = 0,
    resent = 0,
    refused = 0,
    limitState
  const gap = () =>
    Math.hypot(
      client.exports.x.value - server.exports.x.value,
      client.exports.y.value - server.exports.y.value,
    )
  function read() {
    return {
      client: snapshot(client),
      server: snapshot(server),
      confirmed: last?.slice() ?? null,
      tick,
      replays,
      corrections,
      stale,
      gap: gap(),
      held: paused,
      delay: lag,
      jitter,
      pending: q.pending,
      limit: q.capacity,
      bytes: q.bytes,
      expected,
      buffered: waiting.size,
      missing: missing?.seq ?? null,
      retryAt: missing?.due ?? null,
      automatic,
      dropped,
      resent,
      refused,
      confirmedSeq: q.confirmed,
      next: q.next,
      traceSize: log.length,
    }
  }
  const timeline = () => Array.from(events.values(), row => ({ ...row }))
  function result() {
    // Distances are presentation values. The saved vectors and packet
    // history are the exact quantities checked on replay.
    const { gap: unused, ...state } = read()
    return { state, events: timeline() }
  }
  function record(action) {
    if (log.length === TRACE_LIMIT) return
    log.push(action)
    if (log.length === TRACE_LIMIT) limitState = result()
  }
  function apply(raw) {
    const state = frames.unpack(raw)
    const before = gap()
    const result = q.receive(raw)
    const event = events.get(state.seq)
    if (event) {
      event.reply = tick
      event.status = result.status
      event.replayed = result.replayed
    }
    if (result.status === 'stale') {
      stale++
      return
    }
    if (result.status !== 'applied') throw Error('The model accepted a future state')
    last = [state.px, state.py, state.dx, state.dy]
    if (before > 1e-6 && gap() < 1e-6) {
      replays = result.replayed
      corrections++
    }
  }
  function run(raw) {
    const command = commands.unpack(raw)
    if (command.seq !== expected) throw Error('A command skipped the authority queue')
    server.call('step', command.ax, command.ay)
    if (gusts.delete(command.seq)) server.call('gust')
    expected = (expected + 1) | 0
    const [px, py, dx, dy] = snapshot(server)
    const reply = frames.pack({ seq: command.seq, px, py, dx, dy })
    const at = tick + lag + (jitter && (command.seq >>> 0) % 11 === 4 ? 9 : 0)
    const event = events.get(command.seq)
    event.applied = tick
    event.due = at
    if (!paused && at === tick) apply(reply)
    else replies.push({ raw: reply, at })
  }
  function deliver(raw) {
    const { seq } = commands.unpack(raw)
    events.get(seq).arrived = tick
    if (seq !== expected) {
      if (waiting.size >= q.capacity - 1) throw Error('Authority queue overflow')
      waiting.set(seq, raw)
      return
    }
    run(raw)
    while (waiting.has(expected)) {
      const packet = waiting.get(expected)
      waiting.delete(expected)
      run(packet)
    }
  }
  function retransmit() {
    if (!missing) return false
    const offset = (missing.seq - q.confirmed - 1) >>> 0
    const raw = q.pendingAt(offset)
    const entry = events.get(missing.seq)
    if (hex(raw) !== entry.packet || missing.seq !== expected) throw Error('Retry packet mismatch')
    entry.retry = tick
    resent++
    missing = null
    deliver(raw)
    return true
  }
  function advance(target, prepared) {
    tick++
    if (!paused) {
      for (let j = 0; j < replies.length;) {
        if (replies[j].at <= tick) apply(replies.splice(j, 1)[0].raw)
        else j++
      }
    }
    if (automatic && missing && missing.due <= tick) retransmit()
    const [x, y, vx, vy] = snapshot(client)
    const [tx, ty] = target || [
      0.5 + 0.34 * Math.sin(tick / 88),
      0.51 + 0.27 * Math.sin(tick / 44 + 0.52),
    ]
    const [ax, ay] = prepared ?? [
      Math.fround(bound((tx - x) * 7 - vx * 91)),
      Math.fround(bound((ty - y) * 6 - vy * 87)),
    ]
    const raw = q.push({ ax, ay })
    if (raw) {
      const { seq } = commands.unpack(raw)
      const event = {
        seq,
        sent: tick,
        packet: hex(raw),
        gust: bump,
        lost: drop,
        retry: null,
        arrived: null,
        applied: null,
        due: null,
        reply: null,
        status: null,
        replayed: null,
      }
      events.set(seq, event)
      if (events.size > 128) events.delete(events.keys().next().value)
      if (bump) {
        gusts.add(seq)
        bump = false
      }
      if (drop) {
        missing = { seq, due: tick + RETRY_TICKS }
        dropped++
        drop = false
      } else deliver(raw)
    } else refused++
    record(['tick', ax, ay])
    return read()
  }
  function control(op, value) {
    if (op === 'gust') bump = true
    else if (op === 'drop') {
      if (drop || missing || q.pending === q.capacity) return false
      drop = true
    } else if (op === 'retry') {
      if (!retransmit()) return false
    } else if (op === 'delay' && Number.isInteger(value) && value >= 0 && value <= 48) lag = value
    else if (op === 'jitter' && typeof value === 'boolean') jitter = value
    else if (op === 'auto' && typeof value === 'boolean') automatic = value
    else if (op === 'hold' && typeof value === 'boolean') {
      paused = value
      if (!paused && replies.length) {
        // A cumulative acknowledgement can supersede every older reply.
        for (const entry of replies.reverse()) apply(entry.raw)
        replies.length = 0
      }
    } else throw TypeError('Invalid flight control')
    record(value === undefined ? [op] : [op, value])
    return true
  }
  return {
    advance,
    read,
    timeline,
    gust: () => control('gust'),
    drop: () => control('drop'),
    retry: () => control('retry'),
    delay: n => control('delay', n),
    jitter: b => control('jitter', b),
    hold: b => control('hold', b),
    auto: b => control('auto', b),
    trace() {
      const saved = limitState ?? result()
      return { schema, hz: 60, actions: log.map(action => action.slice()), ...saved }
    },
  }
}

// Read only numeric inputs and a closed set of controls. A replay always
// constructs two new instances. A bad file cannot change a running flight.
export function replay(binary, trace, until = Infinity) {
  if (
    trace?.schema !== schema ||
    trace.hz !== 60 ||
    !Array.isArray(trace.actions) ||
    trace.actions.length > TRACE_LIMIT
  )
    throw Error('Unsupported or oversized flight recording')
  if (until !== Infinity && (!Number.isInteger(until) || until < 0)) throw Error('Invalid cursor')
  const model = flight(binary)
  const path = []
  let ticks = 0
  for (const action of trace.actions) {
    if (!Array.isArray(action)) throw Error('Invalid action')
    const [op, x, y] = action
    if (op === 'tick') {
      if (ticks === until) break
      if (
        action.length !== 3 ||
        ![x, y].every(v => Number.isFinite(v) && v >= -1 && v <= 1 && Math.fround(v) === v)
      )
        throw Error('Invalid steering input')
      const state = model.advance(null, [x, y])
      path.push([state.client, state.server, state.confirmed])
      if (path.length > 230) path.shift()
      ticks++
    } else if (['gust', 'drop', 'retry'].includes(op) && action.length === 1) {
      if (!model[op]()) throw Error('Impossible action order')
    } else if (['delay', 'auto', 'hold', 'jitter'].includes(op) && action.length === 2) {
      model[op](x)
    } else throw Error('Unknown flight action')
  }
  if (until === Infinity) {
    const saved = model.trace()
    if (
      JSON.stringify(saved.state) !== JSON.stringify(trace.state) ||
      JSON.stringify(saved.events) !== JSON.stringify(trace.events)
    )
      throw Error('Replay differs from the saved flight')
  }
  return { model, path }
}
