import { wire, size, RelayError } from './wire.mjs'

export function bound(n, min, max, name) {
  if (!Number.isSafeInteger(n) || n < min || n > max)
    throw RangeError('Expected ' + name + ' from ' + min + ' to ' + max)
  return n
}

// The application owns the socket. Removing listeners does not close it.
// For a MessagePort the caller's in-flight window supplies the flow control.
export function endpoint(
  transport,
  { format, maxInFlight = 32, maxBuffered = 262144 },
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
  }
  let closed = false
  function message(event) {
    if (closed) return
    let frame
    try {
      frame = codec.decode(event.data)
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
  function send(raw, active = 0) {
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
      if (port) transport.postMessage(raw)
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
  }
}
