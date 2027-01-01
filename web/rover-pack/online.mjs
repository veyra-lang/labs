// The connection, rooms, records: `pack.net` on the page.
// Called once, after the hooks in pack.mjs exist. It may add hooks and wrap old ones.
//
// net.mjs is the whole network without a page. Here it gets the parts of the
// game, the name and rover of the player, and a place to keep the secret.
import { build } from './course/build.mjs'
import { arena } from './arena.mjs'
import { link } from './link.mjs'
import { network } from './net.mjs'
import { pack as stickerCode } from './paint/art.mjs'

import { ACTIVE, DEVICE as SECRET, PILOT, indexOfSlots, slotName } from './slots.mjs'
import { clientAccount, localPreview } from './mini/identity.mjs'
const WAITING = 'rover-rally-laps'
const LOOK = 10 * 60e3
// build.mjs puts the fingerprint of the simulation here: see web/rover-server/print.mjs.
const PRINT = typeof ROVER_PRINT === 'string' ? ROVER_PRINT : ''

/** A place in the browser that may be closed (private window, full disk). */
function drawer(id) {
  const name = slotName(id)
  let memory = null
  return {
    get() {
      try {
        return localStorage.getItem(name) ?? memory
      } catch {
        return memory
      }
    },
    set(value) {
      memory = value
      try {
        localStorage.setItem(name, value)
      } catch {
        /* It lasts until the page closes. */
      }
    },
  }
}

export function online(host, pack) {
  // A player is a random secret of this browser. The server keeps only its hash.
  const secret = drawer(SECRET)
  const renew = () => {
    const bytes = crypto.getRandomValues(new Uint8Array(32))
    const text = btoa(String.fromCharCode(...bytes))
    secret.set(text.replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', ''))
    return secret.get()
  }
  const laps = drawer(WAITING)

  // Areas may change how a race and a circuit are built: ask them every time.
  const make = (wasm, track, options) => (pack.sim ?? host.sim)(wasm, track, options)
  const field = arena({
    sim: { Ns: make, So: host.circuit },
    wasm: host.wasm,
    // Today's server drives the first simulation on the first circuits.
    old: {
      Ns: host.sim,
      So: id => (pack.classic ?? host.classic)(id),
      wasm: host.wasm,
    },
    build,
  })

  // A fault in here ends the connection, never the game. The console says why.
  link.log = network.log = error => console.warn('Online:', error)

  let paint = null
  const net = network({
    url: host.server,
    onUTC: (utc, trip) => {
      if (host.onUTC?.(utc, trip)) pack.menus?.tell?.()
    },
    kitPending: () => !!pack.sync?.pending,
    print: PRINT,
    game: host.copies,
    arena: field,
    keys: clientAccount
      ? { get: clientAccount.access, renew: clientAccount.expire }
      : { get: () => secret.get() ?? renew(), renew },
    clientAccount,
    shelf: {
      // All tabs of one pinned driver serialize the read/compare/write. A
      // different driver has a different queue and never waits on this one.
      lock: edit =>
        globalThis.navigator?.locks?.request
          ? navigator.locks.request(slotName(WAITING), edit)
          : edit(),
      tag() {
        if (clientAccount) return clientAccount.expired ? null : clientAccount.tag
        try {
          if (!indexOfSlots(localStorage).ids.includes(ACTIVE)) return null
          return localStorage.getItem(slotName(PILOT)) || ''
        } catch {
          return '' // this tab's in-memory driver
        }
      },
      read() {
        try {
          return JSON.parse(laps.get() ?? '{}') ?? {}
        } catch {
          return {}
        }
      },
      write: value => laps.set(JSON.stringify(value)),
    },
    driver: () => ({
      name: host.profile().name,
      loadout: { ...host.profile().kit },
      level: pack.level?.(),
      vehicle: pack.garage && { id: pack.garage.current, tires: pack.garage.own.tires },
      paint,
    }),
    enter: (kind, options) => void host.seek(kind, options),
    quit: () => host.quit(),
    // Without the new simulation only the old races are possible.
    modern: () => pack.physics?.ready !== false,
    offline: () =>
      localPreview || clientAccount?.expired || host.offline() || navigator.onLine === false,
  })
  pack.arena = field
  pack.net = net
  pack.client = options => net.client(options)

  /**
   * What others see on the rover, made anew on the way into every room. Stickers of
   * the game belong to the look like the livery does. Own pictures go along only
   * when the player wants that. Returns the still picture for the first server.
   */
  pack.outfit = async (art, share) => {
    if (!share) {
      paint = art?.design ? { code: stickerCode(art.design), pics: [] } : null
      return null
    }
    const all = await Promise.resolve(pack.paint3d?.share?.()).catch(() => null)
    paint = all && { code: all.code, pics: all.pics }
    return net.state.server === 2 ? {} : await pack.paint3d.forRoom(art)
  }

  if (localPreview || host.offline()) return // no platform connection in the offline preview
  // First the game, then the network.
  const connect = async () => {
    await pack.fuel?.()
    net.connect()
  }
  pack.connect = connect
  setTimeout(connect, 1200)
  // The first server gets a successor at the same address one day. A page that
  // stays open finds it without a reload.
  setInterval(() => !document.hidden && net.state.server === 1 && net.connect(), LOOK)
  addEventListener('online', connect)
  addEventListener('offline', () => net.suspend())
  addEventListener('pagehide', () => net.suspend())
  addEventListener('pageshow', event => event.persisted && net.connect())
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && net.state.link === 'off') net.connect()
  })
}
