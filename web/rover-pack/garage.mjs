// The garage: upgrades, looks, kinds of rovers, repair, the pennant.
// Called once, after the hooks in pack.mjs exist. It may add hooks and wrap old ones.
import { adopt, complete, empty, known, nearest, rovers } from './shop.mjs'
import { rival as pennant } from './flag.mjs'
import { rivals } from './rivals.mjs'
import { DEFAULT, KINDS, kindOf, livery, rivalKinds } from './kinds.mjs'
import { outfit } from './upgrades.mjs'
import { pit } from './pit.mjs'
import { bench } from './bench.mjs'
import { botName } from './arena.mjs'

export const KEY = 'rover-rally-garage-1'

export function garage(host, pack) {
  let raw = null
  try {
    raw = JSON.parse(localStorage.getItem(KEY))
  } catch {
    /* A broken save is no save. */
  }
  const me = host.profile()
  const played = pack.profile.stats.races > 0 || Object.keys(me.records ?? {}).length > 0
  // The rovers of the player: { v, kind, fleet: { kind: { tires, engines, lines, build,
  // damage, skin, art, wear } } }. Everything bought before there were kinds stays on the default one.
  const all = rovers(raw, DEFAULT, raw ? null : adopt(me.kit, me.owns, played))
  // A kind that the game does not have any more stays in the save, but nobody drives it.
  if (!KINDS.some(k => k.id === all.kind)) all.kind = DEFAULT

  /**
   * The rest of the game reads one rover only: the kit of the profile. It gets
   * the build, the kind and the damage, and the nearest parts of the first
   * garage for the server that runs today.
   */
  function sync() {
    const { kit } = host.profile()
    const g = all.fleet[all.kind]
    Object.assign(kit, nearest(g.build), { build: { ...g.build }, kind: all.kind })
    if (g.damage) kit.damage = g.damage
    else delete kit.damage
    if (g.flag) kit.flag = g.flag
    else delete kit.flag
    Object.assign(g, looks())
    try {
      localStorage.setItem(KEY, JSON.stringify(all))
    } catch {
      /* The game still runs. The garage lasts until the page closes. */
    }
  }
  /** What the rover in use looks like now: livery, own design, dirt. */
  function looks() {
    const { kit, selected, wear } = host.profile()
    return { skin: kit.skin, art: selected || null, wear: wear ?? null }
  }
  sync()
  /** Put a change on, save it, and the credits too. */
  const keep = () => {
    sync()
    host.credit(0)
  }
  /** Take another rover: it has its own parts, damage and paint. */
  function drive(kind) {
    const me = host.profile()
    Object.assign(all.fleet[all.kind], looks())
    all.kind = kind
    const g = (all.fleet[kind] ??= { ...empty(), skin: livery(kind) })
    me.kit.skin = g.skin ?? me.kit.skin
    me.wear = g.wear ?? null
    const { art = null } = g
    // The pictures of a design load for a moment. Until then the livery is on.
    me.selected = ''
    pack.paint3d?.wear(null)
    keep()
    if (!art) return Promise.resolve()
    g.art = art
    return Promise.resolve(pack.paint3d?.wear(art)).then(() => all.kind === kind && keep())
  }

  pack.pit = pit(host, pack)
  const mount = pack.mount
  pack.mount = stage => {
    pack.pit.leave()
    mount(stage)
  }

  // ---- what everybody drives in a race ----
  pack.builds = (race, players) =>
    players
      ? outfit(
          race,
          players.map(p => p?.build ?? null),
          players.map(kindOf),
        )
      : undefined
  /** Dress the rivals before a race starts. */
  pack.grid = (players, track, skill, seed, plan) => {
    const mine = players[0].loadout
    // A turbo that never ends needs a turbine: a rover without one borrows the first.
    if (plan?.rule === 'endless' && mine.build && !mine.build.turbine)
      mine.build = { ...mine.build, turbine: 1 }
    const bots = players.filter(p => p.bot)
    if (!bots.length) return
    const sky = plan ? pack.weather?.of?.(plan, track) : null
    const hold = sky && !sky.idle && pack.weather.worth ? t => pack.weather.worth(sky, t) : null
    const wear = rivals(bots.length, skill, seed, mine.build, track, hold)
    const body = rivalKinds(bots.length, seed, mine)
    bots.forEach((bot, i) => {
      bot.name = botName(track.id, i)
      Object.assign(bot.loadout, nearest(wear[i]), body[i], { build: wear[i] })
      if (players.length > 6) bot.loadout.plate = String(70 + i)
      bot.loadout.flag = pennant(i + 1, seed)
    })
  }

  // ---- damage: the area smash hands it over after a race ----
  pack.damaged = data => {
    pack.garage.own.damage = data?.hits || data?.lost?.length ? data : null
    keep()
  }

  pack.garage = {
    keep,
    drive,
    all,
    get kind() {
      return all.kind
    },
    get fleet() {
      return all.fleet
    },
    /** The garage of the rover in use. */
    get own() {
      return all.fleet[all.kind]
    },
    half: key => known(all, key),
    /** How many rovers have every upgrade. */
    full: () => Object.values(all.fleet).filter(complete).length,
    of: kind => all.fleet[kind] ?? null,
  }
  bench(host, pack)
}
