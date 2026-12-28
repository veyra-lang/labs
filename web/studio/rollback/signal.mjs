import { localDescription, peerConnection } from '../../relay/meet/rtc.mjs'

const ticketPattern = /^[0-9a-f]{24}$/
export const id = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(12)), n => n.toString(16).padStart(2, '0')).join(
    '',
  )
export const token = () => crypto.getRandomValues(new Uint32Array(1))[0]
export function code() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  return Array.from(crypto.getRandomValues(new Uint8Array(7)), v => alphabet[v & 31]).join('')
}
export function normalizeCode(text) {
  const value = text.toUpperCase().replace(/\s/g, '')
  if (!/^[A-HJ-NP-Z2-9]{7}$/.test(value)) throw Error('code')
  return value
}
function localAddress(value) {
  if (/^[a-z0-9-]{1,63}\.local\.?$/i.test(value)) return true
  if (/^([0-9a-f]{0,4}:){2,7}[0-9a-f]{0,4}$/i.test(value))
    return value === '::1' || /^(?:f[cd]|fe[89ab])/i.test(value)
  if (!/^\d{1,3}(?:\.\d{1,3}){3}$/.test(value)) return false
  const octets = value.split('.').map(Number)
  if (octets.some(n => n > 255)) return false
  const [a, b] = octets
  return (
    a === 10 ||
    a === 127 ||
    (a === 192 && b === 168) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 169 && b === 254)
  )
}
function describe(sdp) {
  if (typeof sdp !== 'string' || sdp.length > 32768 || !sdp.startsWith('v=0')) throw Error('signal')
  const rows = sdp.split(/\r?\n/)
  const media = rows.filter(line => line.startsWith('m='))
  if (media.length !== 1 || !/^m=application [0-9]+ (UDP\/)?DTLS\/SCTP /i.test(media[0]))
    throw Error('signal')
  const candidates = rows.filter(line => line.startsWith('a=candidate:'))
  if (!candidates.length || candidates.length > 64) throw Error('candidates')
  const local = candidates.filter(line => {
    const values = line.split(/ +/)
    return (
      values[6] === 'typ' &&
      (values[7] === 'host' || values[7] === 'relay') &&
      localAddress(values[4])
    )
  })
  if (!local.length) throw Error('candidates')
  return rows
    .filter(line => !line.startsWith('a=candidate:') || local.includes(line))
    .map(line => {
      if (/^c=IN IP[46] /.test(line)) {
        // The candidates provide the addresses. Use the unspecified address
        // in the connection line rather than echoing a public interface.
        return line.startsWith('c=IN IP4 ') ? 'c=IN IP4 0.0.0.0' : 'c=IN IP6 ::'
      }
      return line
    })
    .join('\r\n')
}
export function readSignal(text, kind, ticket) {
  if (typeof text !== 'string' || text.length > 36000) throw Error('signal')
  let value
  try {
    value = JSON.parse(text)
  } catch {
    throw Error('signal')
  }
  if (
    value?.format !== 'veyra.lan.1' ||
    value.kind !== kind ||
    typeof value.id !== 'string' ||
    !ticketPattern.test(value.id) ||
    (ticket && value.id !== ticket) ||
    Object.keys(value).some(k => !['format', 'kind', 'id', 'sdp'].includes(k))
  )
    throw Error('signal')
  return { id: value.id, description: { type: kind, sdp: describe(value.sdp) } }
}
const message = (kind, id, sdp) =>
  JSON.stringify({ format: 'veyra.lan.1', kind, id, sdp: describe(sdp) })
export function cable({ open, receive, down }) {
  const pc = peerConnection()
  let dc,
    closed = false,
    ready = false
  const bad = () => {
    if (!closed) down()
  }
  function attach(channel) {
    if (closed || dc || channel.label !== 'lantern-1') {
      channel.close()
      return
    }
    dc = channel
    dc.binaryType = 'arraybuffer'
    dc.onopen = () => {
      if (!closed && !ready) {
        ready = true
        open()
      }
    }
    dc.onmessage = event => {
      if (!closed) receive(event.data)
    }
    dc.onclose = dc.onerror = bad
    if (dc.readyState === 'open') dc.onopen()
  }
  pc.onconnectionstatechange = () => {
    if (pc.connectionState === 'failed' || pc.connectionState === 'closed') bad()
  }
  return {
    async offer(ticket) {
      attach(pc.createDataChannel('lantern-1', { ordered: true }))
      return message('offer', ticket, await localDescription(pc, 'offer'))
    },
    async answer(invitation) {
      pc.ondatachannel = e => attach(e.channel)
      await pc.setRemoteDescription(invitation.description)
      return message('answer', invitation.id, await localDescription(pc, 'answer'))
    },
    async finish(response) {
      await pc.setRemoteDescription(response.description)
    },
    send(data) {
      if (!dc || dc.readyState !== 'open' || dc.bufferedAmount > 65536) return false
      try {
        dc.send(data)
        return true
      } catch {
        return false
      }
    },
    close() {
      closed = true
      dc?.close()
      pc.close()
    },
  }
}
