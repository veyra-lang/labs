import { ticket, isTicket } from '../../../packages/relay/lib/room.mjs'
import { startWorker, openSocket } from '../shared.mjs'

const validName = name => typeof name === 'string' && name.length > 0 && name.length <= 64
const member = p =>
  Number.isSafeInteger(p?.id) &&
  validName(p.name) &&
  Number.isInteger(p.media) &&
  p.media >= 0 &&
  p.media <= 7
function validEvent(e) {
  if (e?.type === 'state')
    return (
      Array.isArray(e.people) &&
      e.people.length <= 6 &&
      e.people.every(member) &&
      Array.isArray(e.lobby) &&
      e.lobby.length <= 10 &&
      e.lobby.every(member) &&
      e.people.some(p => p.id === e.you)
    )
  if (e?.type === 'waiting') return Number.isSafeInteger(e.you)
  if (e?.type === 'welcome') return isTicket(e.ticket) && Number.isSafeInteger(e.you)
  if (e?.type === 'chat')
    return validName(e.name) && typeof e.text === 'string' && e.text.length <= 1000
  if (e?.type === 'signal')
    return (
      Number.isSafeInteger(e.from) &&
      isTicket(e.signal?.id) &&
      (e.signal.kind === 'retry' ||
        (['offer', 'answer'].includes(e.signal.kind) &&
          typeof e.signal.sdp === 'string' &&
          e.signal.sdp.length <= 32768))
    )
  return ['notice', 'pong', 'offline', 'end'].includes(e?.type)
}

export function createSession({ owner, mode, room, name, key = '', direct }, hooks) {
  let closed = false,
    transport = null,
    worker = null,
    release = null
  let epoch = 0,
    retry,
    pulse,
    ack = false,
    started = performance.now(),
    seen = started,
    lostAt = 0,
    revision = -1
  const pairs = new Map()
  function detach(notify = false) {
    epoch++
    transport?.close(notify)
    transport = null
  }
  function stop(leave = true) {
    if (closed) return
    closed = true
    clearTimeout(retry)
    clearInterval(pulse)
    if (leave && transport) transport.send({ type: 'leave' })
    detach(!leave)
    if (worker) {
      const instance = worker
      if (leave) {
        instance.postMessage({ kind: 'shutdown' })
        setTimeout(() => instance.terminate(), 800)
      } else instance.terminate()
    }
    for (const pair of pairs.values()) pair.close()
    pairs.clear()
    release?.()
  }
  function fail(reason) {
    if (closed) return
    stop(false)
    hooks.end(reason)
  }
  function lost() {
    if (closed || retry) return
    if (mode === 'direct') {
      fail('directLost')
      return
    }
    if (!lostAt) lostAt = performance.now()
    const elapsed = performance.now() - lostAt
    if (elapsed > 30000) {
      fail('unreachable')
      return
    }
    ack = false
    hooks.offline(Math.max(0, 30 - Math.floor(elapsed / 1000)))
    if (worker) {
      worker.postMessage({ kind: 'restore' })
      seen = performance.now()
      return
    }
    detach(true)
    retry = setTimeout(() => {
      retry = null
      connect()
    }, 1000)
  }
  function event(message) {
    if (closed || !validEvent(message)) return
    seen = performance.now()
    if (message.type === 'end') {
      const reason = message.reason
      if (!owner && mode === 'tab' && reason === 'expired' && key && lostAt) {
        // A reloaded host starts with a new access list. Ask for approval again.
        key = ''
        lost()
        return
      }
      if (key && reason === 'taken' && lostAt) {
        lost()
        return
      }
      fail(reason)
      return
    }
    if (message.type === 'offline') {
      lost()
      return
    }
    if (message.type === 'welcome') {
      key = message.ticket
      hooks.ticket(key)
      return
    }
    if (message.type === 'pong') {
      if (message.revision !== revision) send({ type: 'sync' })
      return
    }
    if (message.type === 'state' || message.type === 'waiting') {
      ack = true
      lostAt = 0
      revision = message.revision
    }
    hooks.event(message)
  }
  function send(message) {
    if (closed || !transport || !ack) return false
    const sent = transport.send(message)
    if (!sent) lost()
    return sent
  }
  function connect() {
    if (closed) return
    const generation = ++epoch
    const current = () => !closed && generation === epoch
    const hello = key
      ? { type: 'resume', room, ticket: key }
      : { type: owner ? 'start' : 'join', room, name }
    started = seen = performance.now()
    try {
      if (mode === 'server') {
        const ws = openSocket('/meet/ws')
        ws.onopen = () => {
          if (current()) ws.send(JSON.stringify(hello))
        }
        ws.onmessage = e => {
          if (!current()) return
          let data
          try {
            data = JSON.parse(e.data)
          } catch {
            return
          }
          event(data)
        }
        ws.onclose = () => {
          if (current()) lost()
        }
        transport = {
          send(message) {
            if (ws.readyState !== 1 || ws.bufferedAmount > 131072) return false
            try {
              ws.send(JSON.stringify(message))
              return true
            } catch {
              return false
            }
          },
          close() {
            ws.close()
          },
        }
      } else if (mode === 'direct') {
        direct.listen(message => {
          if (current()) event(message)
        })
        transport = {
          send: direct.send,
          close(notify) {
            if (notify) direct.close()
            else setTimeout(direct.close, 500)
          },
        }
        if (!direct.send(hello)) fail('directLost')
      } else if (owner) {
        worker = startWorker()
        worker.onerror = () => {
          if (current()) fail('worker')
        }
        worker.onmessage = ({ data }) => {
          if (data.kind === 'shutdown') {
            worker.terminate()
            return
          }
          if (!current()) return
          if (data.kind === 'event') event(data.event)
          if (data.kind === 'direct') {
            const pair = pairs.get(data.id)
            if (!pair) return
            if (!pair.send(data.event) || ['end', 'offline'].includes(data.event.type)) {
              pairs.delete(data.id)
              setTimeout(() => pair.close(), 300)
            }
          }
        }
        transport = {
          send(message) {
            worker.postMessage({ kind: 'command', message })
            return true
          },
          close() {},
        }
        worker.postMessage({ kind: 'start', room, name })
      } else {
        const route = ticket()
        const channel = new BroadcastChannel('veyra.link.' + room + '.' + route)
        const entry = new BroadcastChannel('veyra.entry.' + room)
        channel.onmessage = e => {
          if (current()) event(e.data)
        }
        transport = {
          send(message) {
            channel.postMessage(message)
            return true
          },
          close(notify) {
            if (notify) channel.postMessage({ type: 'disconnect' })
            entry.close()
            channel.close()
          },
        }
        entry.postMessage({ route, hello })
      }
    } catch {
      fail(mode === 'server' ? 'unreachable' : 'unsupported')
    }
  }
  function addPair(pair) {
    if (closed || !worker || pairs.size >= 10) {
      pair.close()
      return
    }
    pairs.set(pair.id, pair)
    let fresh = true
    pair.listen(message => {
      if (!pairs.has(pair.id) || closed) return
      worker.postMessage({ kind: fresh ? 'direct-start' : 'direct-data', id: pair.id, message })
      fresh = false
    })
  }
  function removePair(id) {
    if (!closed && pairs.delete(id)) worker.postMessage({ kind: 'direct-stop', id })
  }
  function begin() {
    if (closed) return
    connect()
    if (closed) return
    pulse = setInterval(() => {
      if (closed || retry) return
      const now = performance.now()
      if (lostAt && now - lostAt >= 30000) {
        fail('unreachable')
        return
      }
      if (!ack) {
        if (now - started > 5000) {
          if (!key && !lostAt) fail('missing')
          else lost()
        }
      } else if (now - seen > 13000) lost()
      else send({ type: 'ping' })
    }, 3000)
  }
  queueMicrotask(() => {
    if (owner && mode === 'tab' && navigator.locks) {
      navigator.locks
        .request('veyra.host.' + room, { ifAvailable: true }, lock => {
          if (closed) return
          if (!lock) {
            fail('taken')
            return
          }
          return new Promise(resolve => {
            release = resolve
            begin()
          })
        })
        .catch(() => fail('worker'))
    } else begin()
  })
  return { send, stop, addPair, removePair, lost }
}
