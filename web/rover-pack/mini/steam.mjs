// Native features are attached only after the packaged application's
// platform handshake. Steam never needs a player's nickname, screenshot,
// car setup, standings, unverified progress or another player's identity.
const garage = new Set([
  'garage',
  'rover',
  'bench',
  'upgrades',
  'repair',
  'service',
  'driver',
  'paint',
  'style',
  'parts',
])
const editors = new Set(['editor', 'workshop', 'built', 'maker', 'paint-editor'])
const results = new Set(['award', 'standings', 'replay', 'photo'])
const permitted = new Set([
  'FIRST_FINISH',
  'FIRST_WIN',
  'FIRST_MEDAL',
  'FIRST_PUBLISH',
  'FIRST_RANKED',
  'LEVEL_10',
])
export const steamRoom = value => typeof value === 'string' && /^[A-Z2-9]{5}$/.test(value)

export function steamState(page, room, race) {
  if (results.has(page)) return 'results'
  if (room?.ranked || race?.plan?.ranked) return 'ranked'
  if (room?.status === 'racing' || ['race', 'pause'].includes(page) || (page === 'loading' && race))
    return 'racing'
  if (room?.status === 'waiting') return 'room'
  if (garage.has(page)) return 'garage'
  if (editors.has(page)) return 'editor'
  return 'menu'
}

function inviteable(room) {
  return !!(
    room?.private &&
    !room.set?.listed &&
    room.status === 'waiting' &&
    room.starting === null &&
    !room.ranked &&
    steamRoom(room.code) &&
    room.players?.[room.me] &&
    room.players.length < room.set?.seats
  )
}

// A list is authoritative only when it comes with this session's confirmed
// server profile. Ignore arbitrary Steam IDs, repeats and local trophies.
export function steamAwards(engine, confirmed) {
  const claimed = new Set(),
    pending = new Set()
  let busy = false
  async function pump() {
    if (busy) return
    busy = true
    try {
      for (const id of pending) {
        pending.delete(id)
        if (claimed.has(id) || !confirmed()?.includes(id)) continue
        try {
          if ((await engine.achieve(id)) === true) claimed.add(id)
        } catch {}
      }
    } finally {
      busy = false
    }
  }
  return () => {
    const list = confirmed()
    if (Array.isArray(list))
      for (const id of list) if (permitted.has(id) && !claimed.has(id)) pending.add(id)
    return pump()
  }
}

// Serialize presence changes so an older call cannot restore an invitation
// after leaving the room. A code is authorized only by an explicit click.
export function steamPresence(engine) {
  let last,
    sending = false,
    next
  async function drain() {
    if (sending) return
    sending = true
    try {
      while (next) {
        const value = next
        next = null
        const [state, code] = value
        try {
          const ok = await (code ? engine.presence(state, code) : engine.presence(state))
          if (!ok && last === value) last = null
        } catch {
          if (last === value) last = null
        }
      }
    } finally {
      sending = false
    }
  }
  return (state, code = '', force = false) => {
    if (!force && state === last?.[0] && code === last?.[1]) return
    next = last = [state, code]
    void drain()
  }
}

export function steamClient(host, pack, account) {
  if (account.platform !== 'steam') return
  const { net } = pack,
    { engine } = account
  const active = () =>
    !account.pending &&
    !account.expired &&
    net.state.link === 'on' &&
    net.me?.mini === true &&
    net.me.platform === 'steam' &&
    net.me.tag === account.tag &&
    net.me.id === account.id
  let invited = '',
    busy = false,
    live = false,
    stop
  const awards = steamAwards(engine, () =>
    active() && Array.isArray(net.me.steamAchievements) ? net.me.steamAchievements : null,
  )
  const presence = steamPresence(engine)

  const report = () => {
    if (!active()) {
      if (live) presence('menu')
      live = false
      invited = ''
      return
    }
    const state = steamState(host.screen(), net.room, host.race())
    if (state !== 'room' || invited !== net.room?.code || !inviteable(net.room)) invited = ''
    presence(state, invited)
    if (!live) void awards()
    live = true
  }
  async function open(button, code) {
    if (busy || !active() || !button?.isConnected || button.disabled) return false
    if (code && (!inviteable(net.room) || code !== net.room.code)) return false
    busy = true
    button.disabled = true
    try {
      const ok = await (code ? engine.invite(code) : engine.friends())
      if (code) {
        // The overlay can remain open through a countdown or a disconnect.
        if (active() && inviteable(net.room) && net.room.code === code) {
          if (ok === true) invited = code
          report()
        } else {
          invited = ''
          presence(active() ? steamState(host.screen(), net.room, host.race()) : 'menu', '', true)
        }
      }
      return ok === true
    } catch {
      return false
    } finally {
      busy = false
      if (button.isConnected) button.disabled = false
    }
  }
  pack.steam = { invite: (button, code) => open(button, code) }
  pack.acts['steam-friends'] = async () => {
    const button = host.ui.querySelector('[data-act="steam-friends"]')
    if (!button || button.disabled) return
    if (!(await open(button)) && button.isConnected) host.notice('Steam overlay unavailable.')
  }
  const off = net.on(e => {
    if (e.type === 'me' || e.type === 'link') {
      const prior = live
      report()
      if (prior && live && e.type === 'me') void awards()
    } else if (e.type === 'room') report()
  })
  try {
    stop = engine.onInvite(code => {
      if (account.expired || !steamRoom(code) || code === net.room?.code) return
      pack.steamInvite?.(code, account.tag)
    })
  } catch {}
  const cleanup = () => {
    off()
    try {
      stop?.()
    } catch {}
    if (live) presence('menu', '', true)
    live = false
    invited = ''
    removeEventListener('pagehide', cleanup)
    delete pack.steam
  }
  account.cleanup(cleanup)
  addEventListener('pagehide', cleanup, { once: true })
  return report
}
