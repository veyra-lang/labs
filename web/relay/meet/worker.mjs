import { createRoom, isTicket } from '../../../packages/relay/lib/room.mjs'

// A dedicated worker owns the only host capability. A guest channel can
// request admission or resume a known guest, but can never create a host.
const owner = '@'
const tabs = new Map()
let room, lobby, key, clock, hostTicket
function forget(peer) {
  tabs.get(peer)?.close()
  tabs.delete(peer)
}
function send(peer, event) {
  if (peer === owner) {
    if (event.type === 'welcome') hostTicket = event.ticket
    self.postMessage({ kind: 'event', event })
  } else if (peer.startsWith('pair:')) {
    self.postMessage({ kind: 'direct', id: peer.slice(5), event })
  } else {
    tabs.get(peer)?.postMessage(event)
    if (event.type === 'end' || event.type === 'offline') forget(peer)
  }
}
function connect(peer, hello) {
  if (hello?.type === 'join') room.join(peer, hello.name)
  else if (hello?.type === 'resume' && hello.ticket !== hostTicket) room.resume(peer, hello.ticket)
  else send(peer, { type: 'end', reason: 'invalid' })
}
function listen({ data }) {
  if (!isTicket(data?.route)) return
  const route = data.route
  if (tabs.has(route) || tabs.size >= 16) return
  const channel = new BroadcastChannel('veyra.link.' + key + '.' + route)
  tabs.set(route, channel)
  channel.onmessage = ({ data }) => {
    if (data?.type === 'disconnect') {
      room.disconnect(route)
      forget(route)
    } else room.receive(route, data)
  }
  connect(route, data.hello)
}
self.onmessage = ({ data }) => {
  const { kind, id } = data
  if (kind === 'start' && !room && isTicket(data.room)) {
    key = data.room
    room = createRoom({ send })
    if (typeof BroadcastChannel !== 'undefined') {
      lobby = new BroadcastChannel('veyra.entry.' + key)
      lobby.onmessage = listen
    }
    clock = setInterval(() => room.tick(), 1000)
    room.host(owner, data.name)
    return
  }
  if (!room) return
  if (kind === 'command') room.receive(owner, data.message)
  if (kind === 'restore') room.resume(owner, hostTicket)
  if (kind === 'shutdown') {
    clearInterval(clock)
    room.close()
    lobby?.close()
    for (const peer of tabs.keys()) forget(peer)
    self.postMessage({ kind: 'shutdown' })
    self.close()
  }
  if (!isTicket(id)) return
  const peer = 'pair:' + id
  if (kind === 'direct-start') connect(peer, data.message)
  if (kind === 'direct-data') room.receive(peer, data.message)
  if (kind === 'direct-stop') room.disconnect(peer)
}
