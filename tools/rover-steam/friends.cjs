'use strict'
// Steam only provides the private invitation envelope. The actual room,
// availability, readiness, bans and race remain on Rover Rally's server.
const validCode = code => typeof code === 'string' && /^[A-Z2-9]{5}$/.test(code)
const lobbyId = v => {
  const s = String(v)
  if (!/^[1-9][0-9]{15,19}$/.test(s)) return null
  const n = BigInt(s)
  return n < 1n << 64n ? n : null
}
function launchId(argv) {
  const i = argv.indexOf('+connect_lobby')
  return i < 0 ? null : lobbyId(argv[i + 1])
}
const states = new Set(['menu', 'garage', 'room', 'racing', 'ranked', 'results', 'editor'])
const trySafe = fn => {
  try {
    return fn()
  } catch {
    return false
  }
}
function social(client, events, onRoom) {
  let held = null,
    pending = null,
    alive = true,
    version = 0,
    current = '',
    status = '',
    inbound = 0
  const marker = 'rover/1'
  function leave() {
    version++
    pending = null
    current = ''
    const old = held
    held = null
    if (!old) return
    trySafe(() => old.setJoinable(false))
    trySafe(() => old.deleteData('room'))
    trySafe(() => old.leave())
  }
  async function receive(raw) {
    const id = lobbyId(raw)
    if (!id || !alive || held?.id === id) return false
    let other
    const stamp = ++inbound
    try {
      other = await client.matchmaking.joinLobby(id)
      if (!alive || stamp !== inbound || other?.id !== id || other.getData('game') !== marker)
        return false
      const code = other.getData('room')
      if (!validCode(code)) return false
      onRoom(code)
      return true
    } catch {
      return false
    } finally {
      if (other && other.id !== held?.id) trySafe(() => other.leave())
    }
  }
  const handle = client.callback.register(events.GameLobbyJoinRequested, e => {
    void receive(e?.lobby_steam_id)
  })
  async function invite(code) {
    if (!alive || !validCode(code) || status !== 'room' || pending) return false
    try {
      if (!held || current !== code) {
        leave()
        const stamp = version
        current = code
        const operation = client.matchmaking.createLobby(0, 30) // k_ELobbyTypePrivate
        pending = operation
        let next
        try {
          next = await operation
        } finally {
          if (pending === operation) pending = null
        }
        if (!alive || version !== stamp || status !== 'room') {
          trySafe(() => next.leave())
          return false
        }
        held = next
        if (
          !next.setData('game', marker) ||
          !next.setData('room', code) ||
          !next.setJoinable(true)
        ) {
          leave()
          return false
        }
      }
      // Open the native picker. Selection and sending stay with the user.
      held.openInviteDialog()
      return true
    } catch {
      leave()
      return false
    }
  }
  return {
    receive,
    route(argv) {
      const id = launchId(argv)
      return id ? receive(id) : Promise.resolve(false)
    },
    friends() {
      if (!alive) return false
      return trySafe(() => {
        client.overlay.activateDialog(0)
        return true
      })
    },
    presence(state, code = '') {
      if (!alive || !states.has(state) || (code !== '' && (!validCode(code) || state !== 'room')))
        return false
      if (current && (state !== 'room' || current !== code)) leave()
      if (state === status) return true
      return trySafe(() => {
        client.localplayer.setRichPresence('steam_display', '#Rover_' + state)
        status = state
        return true
      })
    },
    invite,
    close() {
      if (!alive) return
      alive = false
      leave()
      trySafe(() => handle.disconnect())
      trySafe(() => client.localplayer.setRichPresence('steam_display', null))
    },
  }
}
module.exports = { social, validCode, launchId }
