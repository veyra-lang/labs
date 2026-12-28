import { ticket, isTicket } from '../../../packages/relay/lib/room.mjs'
import { localDescription, peerConnection } from './rtc.mjs'

const limit = 32768
// Bound both the invitation text and the decompressed bytes.
async function transform(bytes, stream) {
  const reader = new Blob([bytes]).stream().pipeThrough(stream).getReader()
  const data = new Uint8Array(limit)
  let length = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      if (length + value.length > limit) throw Error('large')
      data.set(value, length)
      length += value.length
    }
    return data.slice(0, length)
  } finally {
    await reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}
async function encode(sdp) {
  const plain = new TextEncoder().encode(sdp)
  if (plain.length > limit) throw Error('large')
  const compact = typeof CompressionStream !== 'undefined'
  const bytes = compact ? await transform(plain, new CompressionStream('deflate')) : plain
  let text = ''
  for (let i = 0; i < bytes.length; i += 4096)
    text += String.fromCharCode(...bytes.subarray(i, i + 4096))
  return (
    (compact ? 'z' : 'p') + btoa(text).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
  )
}
async function decode(value) {
  if (!value || value.length > 45000 || !/^[zp][A-Za-z0-9_-]+$/.test(value)) throw Error('input')
  const raw = atob(value.slice(1).replaceAll('-', '+').replaceAll('_', '/'))
  const bytes = Uint8Array.from(raw, c => c.charCodeAt(0))
  const data = value[0] === 'z' ? await transform(bytes, new DecompressionStream('deflate')) : bytes
  if (data.length > limit) throw Error('large')
  const sdp = new TextDecoder('utf-8', { fatal: true }).decode(data)
  if (!sdp.startsWith('v=0') || !sdp.includes('m=application') || /m=(?:video|audio)/.test(sdp))
    throw Error('input')
  return sdp
}
export function readOffer(code) {
  if (typeof code !== 'string' || code.length > 45100) return null
  const [version, room, id, data, extra] = code.split('.')
  if (version !== 'vr1' || !isTicket(room) || !isTicket(id) || extra !== undefined || !data)
    return null
  return { room, id, data }
}

function pipe(peer, id, onOpen, onClose) {
  let dc,
    closed = false,
    opened = false,
    timeout
  function stop() {
    if (closed) return
    closed = true
    clearTimeout(timeout)
    if (dc?.readyState === 'open') {
      // Allow the ordered leave or end message to drain before tearing down
      // the underlying connection. Some engines flush it asynchronously.
      const force = setTimeout(() => peer.close(), 1500)
      dc.onclose = () => {
        clearTimeout(force)
        peer.close()
      }
      dc.onmessage = null
      dc.close()
    } else peer.close()
    onClose?.(opened)
  }
  function bind(channel) {
    if (dc || channel.label !== 'veyra-room' || channel.ordered !== true) {
      channel.close()
      return
    }
    dc = channel
    dc.onclose = dc.onerror = stop
    dc.onopen = () => {
      if (opened || closed) return
      opened = true
      clearTimeout(timeout)
      onOpen({
        id,
        close: stop,
        send(event) {
          if (closed || dc.readyState !== 'open') return false
          const text = JSON.stringify(event)
          if (text.length > 50000 || dc.bufferedAmount > 131072) return false
          try {
            dc.send(text)
            return true
          } catch {
            return false
          }
        },
        listen(fn) {
          dc.onmessage = event => {
            if (typeof event.data !== 'string' || event.data.length > 50000) {
              stop()
              return
            }
            let message
            try {
              message = JSON.parse(event.data)
            } catch {
              stop()
              return
            }
            fn(message)
          }
        },
      })
    }
    if (dc.readyState === 'open') dc.onopen()
  }
  peer.onconnectionstatechange = () => {
    if (['closed', 'failed'].includes(peer.connectionState)) stop()
  }
  timeout = setTimeout(stop, 180000)
  return { stop, bind }
}
export async function offer(room, onOpen, onClose) {
  const id = ticket()
  const peer = peerConnection()
  const { stop, bind } = pipe(peer, id, onOpen, onClose)
  try {
    bind(peer.createDataChannel('veyra-room', { ordered: true }))
    const sdp = await localDescription(peer, 'offer')
    const code = ['vr1', room, id, await encode(sdp)].join('.')
    return {
      code,
      stop,
      id,
      async accept(value) {
        if (value.length > 45100) throw Error('input')
        const [version, answerId, answer, extra] = value.trim().split('.')
        if (version !== 'va1' || answerId !== id || extra !== undefined) throw Error('input')
        await peer.setRemoteDescription({ type: 'answer', sdp: await decode(answer) })
      },
    }
  } catch (error) {
    stop()
    throw error
  }
}
export async function answer(invite, onOpen, onClose) {
  const { id, data } = invite
  const peer = peerConnection()
  const { stop, bind } = pipe(peer, id, onOpen, onClose)
  try {
    peer.ondatachannel = event => bind(event.channel)
    await peer.setRemoteDescription({ type: 'offer', sdp: await decode(data) })
    const sdp = await localDescription(peer, 'answer')
    return { stop, code: ['va1', id, await encode(sdp)].join('.') }
  } catch (error) {
    stop()
    throw error
  }
}
