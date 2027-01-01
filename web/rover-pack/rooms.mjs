// What the menus need from the connection. Reads `pack.net` when the pack has
// it, else the client of the published game. Nothing is invented here: what the
// server does not send is missing, and the pages leave it out.
export function rooms(host, pack) {
  const net = () => pack.net
  const can = what => !!net()?.state?.features?.[what]
  const wait = (promise, ms, late) =>
    Promise.race([promise, new Promise(done => setTimeout(done, ms, late))])
  /** Ask, and get `none` when there is no answer. */
  const ask = async (what, none, ...rest) => {
    try {
      return (await wait(net()[what](...rest), 9000, none)) ?? none
    } catch {
      return none
    }
  }
  return {
    can,
    ask,
    get me() {
      return net()?.me ?? null
    },
    /** 'on', 'connecting', 'off', or 'unknown' before the first try. */
    get link() {
      if (navigator.onLine === false || (!net() && host.offline())) return 'off'
      return net()?.state?.link ?? 'unknown'
    },
    /** The server of version 1.0: races there have its rules, without upgrades and turbo. */
    get first() {
      return net()?.state?.server === 1
    },
    /** The server has another version of the game than this page. */
    get other() {
      return net()?.state?.other ?? null
    },
    /** How many circuits the server knows. The one of today knows the first fifty. */
    get circuits() {
      return can('winter') ? host.list.length : 50
    },
    get people() {
      return this.activity?.online ?? net()?.state?.online ?? 0
    },
    get activity() {
      return net()?.state?.activity ?? null
    },
    /** One shape for a room of either client. */
    room(state) {
      const own = net()?.room
      if (own) return own
      if (!state?.code) return null
      return {
        status: state.status === 'lobby' ? 'waiting' : state.status,
        code: state.code,
        private: state.private,
        isHost: state.isHost,
        track: state.track,
        laps: state.laps,
        fill: state.fill,
        wait: state.private ? null : state.wait,
        me: state.me,
        message: state.message,
        spectators: state.spectators,
        players: state.players.map((p, i) => ({
          name: p.name,
          tag: p.tag,
          level: p.level,
          loadout: p.loadout,
          skin: p.loadout?.skin ?? 0,
          bot: !!p.bot,
          ready: !!p.ready,
          host: state.host === i,
          away: p.connected === false,
        })),
      }
    },
  }
}

/** "just now", "5 min ago", "3 h ago", "2 days ago". */
export function since(when, now) {
  const t = typeof when === 'number' ? when : Date.parse(when)
  const min = Math.floor((now - t) / 6e4)
  if (!Number.isFinite(min) || min < 1) return 'now'
  if (min < 60) return `${min} min ago`
  if (min < 1440) return `${Math.floor(min / 60)} h ago`
  const days = Math.floor(min / 1440)
  return days === 1 ? '1 day ago' : `${days} days ago`
}
