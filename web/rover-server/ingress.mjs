// A drive worker has one small mailbox for this pass through the socket
// loop. The payload of every client packet stays intact. No timer waits
// for another driver. Flush before a welcome, close or other control event.
const HEADER = 11 // internal race id (safe integer), seat, payload length
const MAX_BYTES = 8192
const MAX_MESSAGES = 128

export function ingress(post) {
  const data = new Uint8Array(MAX_BYTES)
  const view = new DataView(data.buffer)
  let used = 0
  let count = 0
  let pending
  function flush() {
    if (used) {
      const bytes = data.slice(0, used)
      used = count = 0
      post(bytes)
    }
  }
  function drain() {
    pending = null
    flush()
  }
  return {
    flush,
    add(id, seat, message) {
      // hall accepts at most 4095 input bytes, for seats 0..29.
      const size = message.byteLength
      if (used + HEADER + size > MAX_BYTES) flush()
      view.setFloat64(used, id, true)
      view.setUint8(used + 8, seat)
      view.setUint16(used + 9, size, true)
      data.set(message, used + HEADER)
      used += HEADER + size
      if (++count === MAX_MESSAGES) flush()
      if (!pending) pending = setImmediate(drain)
    },
    close() {
      clearImmediate(pending)
      pending = null
      used = count = 0
    },
  }
}

export function receive(bytes, take) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  for (let at = 0; at < bytes.byteLength;) {
    const id = view.getFloat64(at, true)
    const seat = view.getUint8(at + 8)
    const size = view.getUint16(at + 9, true)
    at += HEADER
    take(id, seat, bytes.subarray(at, at + size))
    at += size
  }
}
