import { CALL, wire, size, RelayError } from './wire.mjs'

export function bound(n, min, max, name) {
  if (!Number.isSafeInteger(n) || n < min || n > max)
    throw RangeError('Expected ' + name + ' from ' + min + ' to ' + max)
  return n
}

// The application owns the socket. Removing listeners does not close it.
// For a MessagePort the caller's in-flight window supplies the flow control.
export function endpoint(
  transport,
  { format, maxInFlight = 32, maxBuffered = 262144, includeQueueTime = false },
  receive,
  dispose,
) {
  bound(maxInFlight, 1, 256, 'maxInFlight')
  bound(maxBuffered, 24, 8388608, 'maxBuffered')
  const codec = wire(format)
  const { vm } = codec
  if (
    typeof transport?.addEventListener !== 'function' ||
    typeof transport.removeEventListener !== 'function'
  )
    throw TypeError('Expected a WebSocket, ordered RTCDataChannel or MessagePort')
  const port = typeof transport.postMessage === 'function'
  if (typeof includeQueueTime !== 'boolean' || (includeQueueTime && !port))
    throw TypeError('includeQueueTime requires a MessagePort and a boolean')
  // Only an explicitly paired local port has a common time origin. Use
  // a structured clone around CALL, leaving the VY1 bytes untouched.
  const origin = includeQueueTime ? performance.timeOrigin : 0
  if (!Number.isFinite(origin)) throw TypeError('A shared monotonic clock is required')
  if (
    !port &&
    (typeof transport.send !== 'function' ||
      transport.ordered === false ||
      transport.maxRetransmits != null ||
      transport.maxPacketLifeTime != null)
  )
    throw TypeError('Expected a reliable ordered message transport')
  if (!port) transport.binaryType = 'arraybuffer'
  const stats = {
    sent: 0,
    received: 0,
    bytesOut: 0,
    bytesIn: 0,
    invalid: 0,
    pressure: 0,
    calls: 0,
    completed: 0,
    failed: 0,
    retried: 0,
    duplicates: 0,
    late: 0,
    peak: 0,
    expiredBeforeDispatch: 0,
    repliesLimited: 0,
    repliesDropped: 0,
  }
  let closed = false
  function message(event) {
    if (closed) return
    let frame
    try {
      const raw = event.data
      if (includeQueueTime && raw && typeof raw === 'object' && Object.hasOwn(raw, 'startedAt')) {
        if (!Number.isFinite(raw.startedAt) || raw.startedAt < 0) throw new RelayError('invalid')
        frame = codec.decode(raw.frame)
        if (frame.op !== CALL) throw new RelayError('invalid')
        // A sender whose clock is ahead cannot extend the handler budget.
        frame.started = Math.min(performance.now(), raw.startedAt - origin)
      } else {
        frame = codec.decode(raw)
        if (includeQueueTime && frame.op === CALL) throw new RelayError('invalid')
      }
    } catch {
      stats.invalid++
      return
    }
    stats.received++
    stats.bytesIn += size(frame.raw)
    receive(frame)
  }
  const ends = ['close', 'error', 'messageerror']
  function close() {
    if (closed) return
    closed = true
    transport.removeEventListener('message', message)
    for (const kind of ends) transport.removeEventListener(kind, close)
    dispose()
  }
  function send(raw, active = 0, start) {
    if (closed || (!port && transport.readyState !== 1 && transport.readyState !== 'open'))
      throw new RelayError('closed')
    const length = size(raw)
    if (
      !vm.capacity(active, maxInFlight, port ? 0 : transport.bufferedAmount, length, maxBuffered)
    ) {
      stats.pressure++
      throw new RelayError('busy', 'Outstanding call or write buffer limit reached')
    }
    try {
      if (includeQueueTime && start !== undefined)
        transport.postMessage({ startedAt: origin + start, frame: raw })
      else if (port) transport.postMessage(raw)
      else transport.send(raw)
    } catch {
      throw new RelayError('closed', 'Transport write failed')
    }
    stats.sent++
    stats.bytesOut += length
  }
  transport.addEventListener('message', message)
  for (const kind of ends) transport.addEventListener(kind, close)
  if (port) transport.start?.()
  return {
    ...codec,
    send,
    close,
    stats,
    get closed() {
      return closed
    },
    maxInFlight,
    maxBuffered,
  }
}
