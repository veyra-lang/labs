import { room } from './room.mjs'
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
export const roomCode = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(6)), x => alphabet[x & 31]).join('')
const nonce = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(12)), x => x.toString(16).padStart(2, '0')).join(
    '',
  )

// BroadcastChannel is explicitly a same-browser room. The optional local
// WebSocket transport uses a single authority shared by separate devices.
export function connect({ kind, code, create, config, gear, program, arena, receive, disconnect }) {
  let ended = false,
    timeout,
    interval,
    ping,
    connected = false,
    host,
    wire,
    transmit
  const fail = reason => {
    if (ended) return
    close()
    disconnect(reason)
  }
  const incoming = message => {
    if (ended) return
    if (message?.type === 'error') return fail(message.reason)
    if (message?.type === 'state') {
      connected = true
      clearTimeout(timeout)
    }
    receive(message)
  }
  timeout = setTimeout(() => fail('missing'), 5500)
  if (kind === 'lan') {
    if (!/^https?:$/.test(location.protocol)) {
      queueMicrotask(() => fail('server'))
      return { close, send() {} }
    }
    const url = new URL('/arcade/rooms', location.href)
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
    wire = new WebSocket(url)
    wire.binaryType = 'arraybuffer'
    transmit = message => {
      if (wire.readyState === 1 && wire.bufferedAmount < 65536)
        wire.send(message instanceof Uint8Array ? message : JSON.stringify(message))
    }
    wire.onopen = () =>
      transmit({ type: 'enter', code, create, config, gear, identity: arena.identity })
    wire.onerror = () => fail('server')
    wire.onclose = () => fail('closed')
    wire.onmessage = e => {
      if (e.data instanceof ArrayBuffer) return incoming(new Uint8Array(e.data))
      try {
        incoming(JSON.parse(e.data))
      } catch {
        fail('server')
      }
    }
  } else {
    const id = nonce()
    const bus = new BroadcastChannel('fizz-riot-v1-' + code)
    wire = bus
    if (create) {
      host = room(program, config, arena)
      const seen = new Map()
      const sendTo = (target, data) =>
        target === id ? queueMicrotask(() => incoming(data)) : bus.postMessage({ to: target, data })
      const add = (peer, g) => {
        if (!host.add(peer, g, m => sendTo(peer, m)))
          sendTo(peer, { type: 'error', reason: 'full' })
      }
      add(id, gear)
      transmit = data => host.receive(id, data)
      interval = setInterval(() => {
        host.pulse(performance.now())
        for (const [name, time] of seen)
          if (performance.now() - time > 12000) {
            host.remove(name)
            seen.delete(name)
          }
      }, 12)
      bus.onmessage = e => {
        const { from, data } = e.data ?? {}
        if (!from || typeof from !== 'string') return
        if (data?.type === 'enter' && !host.members.has(from)) {
          if (data.identity !== arena.identity)
            return sendTo(from, { type: 'error', reason: 'version' })
          add(from, data.gear)
        } else if (data?.type === 'leave') {
          host.remove(from)
          seen.delete(from)
        } else host.receive(from, data)
        if (host.members.has(from)) seen.set(from, performance.now())
      }
    } else {
      transmit = data => bus.postMessage({ from: id, data })
      bus.onmessage = e => {
        if (e.data?.to === id) incoming(e.data.data)
      }
      transmit({ type: 'enter', gear, identity: arena.identity })
    }
  }
  ping = setInterval(() => {
    if (connected) transmit({ type: 'ping', at: performance.now() })
  }, 1800)
  function close() {
    if (ended) return
    ended = true
    if (host)
      for (const peer of host.members.values()) peer.send({ type: 'error', reason: 'closed' })
    if (kind === 'tabs') transmit?.({ type: 'leave' })
    clearTimeout(timeout)
    clearInterval(interval)
    clearInterval(ping)
    wire?.close()
  }
  return {
    send: message => {
      if (!ended) transmit(message)
    },
    close,
  }
}
