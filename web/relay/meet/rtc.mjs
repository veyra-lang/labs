// No public ICE servers. The application never reads an ICE URL from a
// room invitation. Operators can supply their own configuration at build time.
export function peerConnection() {
  if (!globalThis.RTCPeerConnection) throw Error('rtc')
  return new RTCPeerConnection({ iceServers: [] })
}

export async function localDescription(peer, type) {
  const session = type === 'offer' ? await peer.createOffer() : await peer.createAnswer()
  await peer.setLocalDescription(session)
  if (peer.iceGatheringState !== 'complete') {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => complete(Error('gather')), 8000)
      function complete(error) {
        clearTimeout(timer)
        peer.removeEventListener('icegatheringstatechange', check)
        peer.removeEventListener('signalingstatechange', check)
        if (error) reject(error)
        else resolve()
      }
      function check() {
        if (peer.signalingState === 'closed') complete(Error('closed'))
        else if (peer.iceGatheringState === 'complete') complete()
      }
      peer.addEventListener('icegatheringstatechange', check)
      peer.addEventListener('signalingstatechange', check)
      check()
    })
  }
  const sdp = peer.localDescription?.sdp
  if (!sdp?.includes('a=candidate:') || sdp.length > 32768) throw Error('candidates')
  return sdp
}
