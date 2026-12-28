import { kernel } from '../gen/room.mjs'

const actions = {
  admit: 1,
  remove: 2,
  lock: 3,
  mute: 4,
  media: 5,
  hand: 6,
  chat: 7,
  signal: 8,
  leave: 9,
}
const refusals = ['', 'permission', 'full', 'presenting', 'rate', 'unavailable']
const knockErrors = ['', 'paused', 'locked', 'lobbyFull']

export function ticket() {
  const data = crypto.getRandomValues(new Uint8Array(16))
  return Array.from(data, n => n.toString(16).padStart(2, '0')).join('')
}
export function isTicket(id) {
  return typeof id === 'string' && /^[a-f0-9]{32}$/.test(id)
}
function line(value, limit) {
  if (typeof value !== 'string' || value.length > limit * 2) return ''
  const s = value
    .normalize('NFC')
    .replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, ' ')
    .trim()
  return Array.from(s).length <= limit ? s : ''
}
function signal(value) {
  if (!isTicket(value?.id)) return null
  const { kind, id, sdp } = value
  if (kind === 'retry') return { kind, id }
  if (
    (kind === 'offer' || kind === 'answer') &&
    typeof sdp === 'string' &&
    sdp.length > 0 &&
    sdp.length <= 32768
  )
    return { kind, id, sdp }
  return null
}

// The host port and every guest connection are distinct, trusted identities
// supplied by the adapter. A message never supplies its sender or role.
export function createRoom({ send, now = () => performance.now() }) {
  if (typeof send !== 'function' || typeof now !== 'function')
    throw TypeError('Expected room callbacks')
  const vm = kernel()
  const roster = new Map(),
    connections = new Map()
  let identity = 0,
    ended = false,
    started = false
  const online = p => !!vm.connected(p.slot)
  const inside = p => vm.stage(p.slot) === 2
  function find(id) {
    for (const p of roster.values()) if (p.id === id) return p
  }
  function emit(peer, event) {
    if (peer != null) send(peer, event)
  }
  function end(peer, reason) {
    emit(peer, { type: 'end', reason })
    return false
  }
  function entry(p) {
    return {
      id: p.id,
      name: p.name,
      host: p.slot === 0,
      online: online(p),
      media: vm.media(p.slot),
      muted: !!vm.muted(p.slot),
      hand: !!vm.raised(p.slot),
    }
  }
  function snapshot(p) {
    if (!online(p)) return
    const peers = [...roster.values()]
    const base = { you: p.id, revision: vm.revision.value, paused: !vm.connected(0) }
    if (!inside(p)) {
      emit(p.peer, { type: 'waiting', ...base })
      return
    }
    emit(p.peer, {
      type: 'state',
      ...base,
      locked: !!vm.locked.value,
      people: peers.filter(inside).map(entry),
      lobby: p.slot === 0 ? peers.filter(other => !inside(other)).map(entry) : [],
    })
  }
  function close(reason = 'ended') {
    if (ended) return
    ended = true
    const peers = [...connections.keys()]
    roster.clear()
    connections.clear()
    for (const peer of peers) end(peer, reason)
  }
  function reconcile(reason = 'expired') {
    if (vm.ended.value) return close()
    for (const [slot, p] of roster) {
      if (!vm.stage(slot)) {
        roster.delete(slot)
        connections.delete(p.peer)
        end(p.peer, reason)
      } else if (!online(p) && p.peer != null) {
        const peer = p.peer
        connections.delete(peer)
        p.peer = null
        emit(peer, { type: 'offline' })
      }
    }
    for (const p of roster.values()) snapshot(p)
  }
  function tick() {
    if (ended) return
    const before = vm.revision.value
    vm.tick(now())
    if (before !== vm.revision.value) reconcile()
  }
  function attach(p, peer) {
    p.peer = peer
    connections.set(peer, p)
    emit(peer, { type: 'welcome', ticket: p.ticket, you: p.id })
    reconcile()
    return true
  }
  function register(peer, rawName, owner) {
    if (peer == null || connections.has(peer)) return false
    tick()
    if (ended) return end(peer, 'ended')
    const name = line(rawName, 32)
    if (!name) return end(peer, 'invalid')
    if (owner) {
      if (!vm.start(now())) return end(peer, 'taken')
      started = true
    }
    const slot = owner ? 0 : vm.knock(now())
    if (slot < 0) return end(peer, knockErrors[-slot])
    const p = { slot, id: ++identity, name, ticket: ticket(), peer: null }
    roster.set(slot, p)
    return attach(p, peer)
  }
  function resume(peer, key) {
    if (peer == null || connections.has(peer)) return false
    tick()
    if (ended) return end(peer, 'ended')
    if (isTicket(key))
      for (const p of roster.values())
        if (p.ticket === key) {
          if (!vm.resume(p.slot, now())) return end(peer, 'taken')
          return attach(p, peer)
        }
    return end(peer, 'expired')
  }
  function disconnect(peer) {
    const p = connections.get(peer)
    if (!p || ended) return false
    connections.delete(peer)
    p.peer = null
    vm.drop(p.slot, now())
    reconcile()
    return true
  }
  function receive(peer, msg) {
    tick()
    const p = connections.get(peer)
    if (!p || ended) return false
    const type = msg?.type
    const time = now()
    if (type === 'ping' || type === 'sync') {
      if (!vm.touch(p.slot, time)) return false
      if (type === 'sync') snapshot(p)
      else emit(peer, { type: 'pong', revision: vm.revision.value })
      return true
    }
    const refuse = reason => {
      emit(peer, { type: 'notice', reason })
      if (type === 'media') snapshot(p)
      return false
    }
    if (typeof type !== 'string' || !Object.hasOwn(actions, type)) return refuse('invalid')
    const target = find(msg.target)
    const value = msg.value ?? 0
    if (!Number.isInteger(value) || value < 0 || value > 7) return refuse('invalid')
    const text = type === 'chat' ? line(msg.text, 500) : ''
    if (type === 'chat' && !text) return refuse('invalid')
    const rtc = type === 'signal' ? signal(msg.signal) : null
    if (type === 'signal' && !rtc) return refuse('invalid')
    const reason = type === 'leave' ? 'left' : target && !inside(target) ? 'denied' : 'removed'
    const before = vm.revision.value
    const code = vm.act(p.slot, actions[type], target?.slot ?? -1, value, time)
    if (code) return refuse(refusals[code])
    if (type === 'chat') {
      for (const other of roster.values())
        if (inside(other) && online(other)) {
          emit(other.peer, { type: 'chat', from: p.id, name: p.name, text })
        }
    }
    if (type === 'signal') emit(target.peer, { type: 'signal', from: p.id, signal: rtc })
    if (vm.revision.value !== before) reconcile(reason)
    return true
  }
  return {
    host: (peer, name) => register(peer, name, true),
    join: (peer, name) => register(peer, name, false),
    resume,
    disconnect,
    receive,
    tick,
    close,
    get size() {
      return roster.size
    },
    get started() {
      return started
    },
    get ended() {
      return ended
    },
  }
}
