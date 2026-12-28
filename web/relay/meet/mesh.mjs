import { ticket } from '../../../packages/relay/lib/room.mjs'
import { peerConnection, localDescription } from './rtc.mjs'

const kinds = ['audio', 'video', 'video']
const bits = [1, 2, 4]

// One connection per admitted pair. Pre-negotiate microphone, camera and
// screen lanes so toggling a device needs only replaceTrack, not another SDP.
export function createMesh({ send, update }) {
  const links = new Map()
  let roster = [],
    me,
    tracks = [null, null, null]
  const other = id => roster.find(person => person.id === id && person.online)
  const current = link => links.get(link.id) === link && link.status !== 'failed'
  function close(link) {
    clearTimeout(link.timer)
    clearTimeout(link.disconnect)
    link.status = 'failed'
    link.streams = [null, null, null]
    link.peer?.close()
  }
  function failed(link) {
    if (!current(link)) return
    close(link)
    update()
  }
  function put(id, key) {
    const previous = links.get(id)
    if (previous) close(previous)
    const link = {
      id,
      key,
      status: 'starting',
      streams: [null, null, null],
      requested: [null, null, null],
    }
    links.set(id, link)
    link.timer = setTimeout(() => failed(link), 16000)
    return link
  }
  function attach(link) {
    if (!link.negotiated || !current(link)) return
    const slots = link.peer.getTransceivers()
    for (let i = 0; i < 3; i++) {
      const source = me.media & bits[i] ? tracks[i] : null
      if (link.requested[i] === source) continue
      link.requested[i] = source
      slots[i].sender.replaceTrack(source).catch(() => failed(link))
    }
  }
  function prepare(link) {
    const peer = (link.peer = peerConnection())
    peer.ontrack = ({ track, transceiver }) => {
      if (!current(link)) return
      const lane = peer.getTransceivers().indexOf(transceiver)
      if (lane < 0 || lane >= 3 || track.kind !== kinds[lane]) {
        failed(link)
        return
      }
      link.streams[lane] = new MediaStream([track])
      track.onunmute =
        track.onmute =
        track.onended =
          () => {
            if (current(link)) update()
          }
      update()
    }
    function check() {
      if (!current(link)) return
      const state = peer.connectionState || peer.iceConnectionState
      if (state === 'failed' || state === 'closed') {
        failed(link)
        return
      }
      if (state === 'connected' || state === 'completed') {
        clearTimeout(link.timer)
        clearTimeout(link.disconnect)
        link.status = 'live'
        update()
      } else if (state === 'disconnected') {
        clearTimeout(link.disconnect)
        link.status = 'starting'
        link.disconnect = setTimeout(() => failed(link), 6000)
        update()
      }
    }
    peer.onconnectionstatechange = peer.oniceconnectionstatechange = check
    return peer
  }
  function signal(target, kind, id, sdp) {
    return send({ type: 'signal', target, signal: { kind, id, sdp } })
  }
  async function initiate(id) {
    const link = put(id, ticket())
    try {
      const pc = prepare(link)
      for (const kind of kinds) pc.addTransceiver(kind, { direction: 'sendrecv' })
      const sdp = await localDescription(pc, 'offer')
      if (current(link) && !signal(id, 'offer', link.key, sdp)) failed(link)
    } catch {
      failed(link)
    }
  }
  function retry(id) {
    if (!me || !other(id)) return
    if (me.id < id) initiate(id)
    else {
      const link = put(id, ticket())
      if (!signal(id, 'retry', link.key)) failed(link)
    }
    update()
  }
  async function receive(from, data) {
    if (!me || !other(from) || from === me.id) return
    if (data.kind === 'retry') {
      if (me.id < from) initiate(from)
      return
    }
    let link = links.get(from)
    try {
      if (data.kind === 'offer') {
        if (from > me.id || data.id === link?.key) return
        link = put(from, data.id)
        const pc = prepare(link)
        await pc.setRemoteDescription({ type: 'offer', sdp: data.sdp })
        if (!current(link)) return
        const slots = pc.getTransceivers()
        if (slots.length !== 3 || slots.some((slot, i) => slot.receiver.track.kind !== kinds[i]))
          throw Error('lanes')
        for (const slot of slots) slot.direction = 'sendrecv'
        const sdp = await localDescription(pc, 'answer')
        if (!current(link)) return
        if (!signal(from, 'answer', link.key, sdp)) {
          failed(link)
          return
        }
      } else if (data.kind === 'answer') {
        if (from < me.id || !link || !current(link) || data.id !== link.key || link.negotiated)
          return
        await link.peer.setRemoteDescription({ type: 'answer', sdp: data.sdp })
      } else return
      if (!current(link)) return
      link.negotiated = true
      attach(link)
      update()
    } catch {
      if (link) failed(link)
    }
  }
  function sync(state, localTracks) {
    tracks = localTracks
    roster = state && !state.paused ? state.people : []
    me = roster.find(person => person.id === state?.you)
    for (const [id, link] of links) {
      if (!me || !other(id)) {
        close(link)
        links.delete(id)
      } else attach(link)
    }
    if (!me) return
    for (const person of roster) {
      if (
        !person.online ||
        me.id === person.id ||
        !(me.media || person.media) ||
        links.has(person.id)
      )
        continue
      if (me.id < person.id) initiate(person.id)
      else put(person.id, '')
    }
  }
  return {
    sync,
    receive,
    retry,
    stream: (id, lane) => links.get(id)?.streams[lane] ?? null,
    status: id => links.get(id)?.status ?? 'idle',
    close: () => sync(null, [null, null, null]),
  }
}
