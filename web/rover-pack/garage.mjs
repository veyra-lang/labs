// The garage: upgrades, looks, kinds of rovers, repair, the pennant.
// Called once, after the hooks in pack.mjs exist. It may add hooks and wrap old ones.
import { moduleOf, unlockModules, withoutModule } from './modules.mjs'
import {
  GARAGE_SIZE,
  ROVER_PRICE,
  STARTING_CREDITS,
  addVehicle,
  collection,
  completed,
  discount,
  nameOf,
  renameVehicle,
  vehicles,
} from './collection.mjs'
import { adopt, empty, nearest } from './shop.mjs'
import { soloRivals } from './bot-field.mjs'
import { KINDS, DEFAULT, kindOf, livery } from './kinds.mjs'
import { outfit } from './upgrades.mjs'
import { pit } from './pit.mjs'
import { workshop } from './workshop.mjs'
import { bench } from './bench.mjs'
import { botName } from './arena.mjs'

import { saveGroup } from './saves.mjs'
import { FLEET as KEY, LEGACY, slotName, readProgress } from './slots.mjs'
export { KEY }

export function garage(host, pack) {
  const me = host.profile()
  const key = slotName(KEY)
  const played =
    pack.profile.stats.races > 0 || pack.profile.xp > 0 || Object.keys(me.records ?? {}).length > 0
  let raw = null,
    legacy = played,
    store = null,
    volatile = false
  try {
    store = saveGroup(localStorage)
    legacy ||= !!readProgress(localStorage, LEGACY)
    raw = JSON.parse(readProgress(localStorage, KEY))
  } catch {
    volatile = true
  }
  const all = collection(raw, {
    legacy,
    firstCar: adopt(me.kit, me.owns, played),
    originalLooks: pack.profile.looks,
  })
  const unlocked = unlockModules(pack.profile, host.list.length)
  for (const g of Object.values(all.fleet))
    if (
      g.build.module &&
      !(moduleOf(g.build.module)?.price ? g.modules : pack.profile.modules)[g.build.module]
    )
      g.build = withoutModule(g.build)
  const demo = { ...empty(), kind: DEFAULT, skin: livery(DEFAULT) }
  const selected = () => all.fleet[all.current] ?? demo
  const first = () => !Object.hasOwn(all.fleet, all.current)
  const outfitOf = g => ({
    ...me.kit,
    ...nearest(g.build),
    kind: g.kind,
    build: { ...g.build },
    skin: g.skin ?? livery(g.kind),
    damage: g.damage || undefined,
    flag: g.flag || undefined,
  })
  function capture() {
    if (first()) return
    const g = selected()
    g.skin = me.kit.skin
    g.looks = { ...pack.profile.looks }
    if (me.selected) g.art = me.selected
    else delete g.art
    if (me.wear) g.wear = me.wear
    else delete g.wear
    if (!g.damage) delete g.damage
  }
  if (first()) me.credits = STARTING_CREDITS
  else if (raw?.v !== 3) capture()
  else {
    const g = selected()
    // The garage is the source of truth for which vehicle was active. Older
    // clients write its paint and dirt straight to the host save.
    if (me.kit.kind === all.kind || !me.kit.kind) capture()
    pack.profile.looks = { ...g.looks }
  }
  let warned = false
  const problem = () => {
    if (!warned) {
      warned = true
      host.notice(
        store?.stale
          ? 'Progress changed in another tab. Reload to continue.'
          : 'Couldn’t save. Check browser storage before leaving.',
        6500,
      )
    }
    return false
  }
  function canWrite() {
    try {
      return volatile || store?.current() || problem()
    } catch {
      return problem()
    }
  }
  function persist(extras) {
    if (volatile || !canWrite()) return false
    capture()
    try {
      if (store.save(all, pack.profile, me, extras)) {
        warned = false
        pack.showcase?.changed()
        return true
      }
    } catch {
      /* The group already rolled back the writes it applied. */
    }
    return problem()
  }
  function keep(extras) {
    capture()
    me.kit = outfitOf(selected())
    return persist(extras)
  }
  me.kit = outfitOf(selected())
  if (raw?.v !== 3 || unlocked.length) persist()

  // Only user actions need an in-memory rollback. Rewards earned in a race
  // remain available for another save attempt if storage is temporarily full.
  function change(edit, allowTemporary = false, operation = null) {
    if (!canWrite()) return false
    capture()
    const before = JSON.parse(JSON.stringify(all))
    const original = { kit: me.kit, credits: me.credits, wear: me.wear, selected: me.selected }
    const extras = {
      looks: pack.profile.looks,
      modules: { ...pack.profile.modules },
      flags: { ...pack.profile.flags },
    }
    edit()
    const undo =
      operation && pack.sync?.record(typeof operation === 'function' ? operation() : operation)
    if (keep()) return true
    undo?.()
    if (allowTemporary && !store?.stale) {
      volatile = true
      host.notice('Storage unavailable. Your first rover lasts for this visit.', 6500)
      return true
    }
    Object.assign(all, before)
    Object.assign(me, original)
    Object.assign(pack.profile, extras)
    return false
  }
  let switching = false
  function choose(id) {
    const g = all.fleet[id]
    all.current = id
    all.kind = g.kind
    g.used = Date.now()
    me.kit = outfitOf(g)
    me.wear = g.wear ?? null
    me.selected = g.art || ''
    pack.profile.looks = { ...g.looks }
  }
  async function drive(id) {
    if (switching || !Object.hasOwn(all.fleet, id) || !canWrite()) return false
    if (id === all.current) return true
    switching = true
    try {
      const g = all.fleet[id]
      const art = g.art ? await pack.paint3d?.load(g.art).catch(() => null) : null
      if (!canWrite()) return false
      if (!change(() => choose(id))) return false
      host.paint3d?.wear(art)
      return true
    } finally {
      switching = false
    }
  }

  async function buy(kind) {
    if (switching) return { ok: false, reason: 'busy' }
    switching = true
    try {
      const reserve = () => {
        if (!canWrite()) return { ok: false, reason: 'storage' }
        if (me.credits < ROVER_PRICE) return { ok: false, reason: 'credits' }
        const initial = first()
        if (!KINDS.some(k => k.id === kind) || Object.keys(all.fleet).length >= GARAGE_SIZE)
          return { ok: false, reason: 'full' }
        let id
        const ok = change(
          () => {
            id = addVehicle(all, kind)
            choose(id)
            me.credits -= ROVER_PRICE
          },
          initial,
          initial ? null : () => ({ type: 'rover', id, kind }),
        )
        if (!ok) return { ok: false, reason: 'storage' }
        host.paint3d?.wear(null)
        return { ok: true, id }
      }
      return await (globalThis.navigator?.locks?.request
        ? navigator.locks.request(key, reserve)
        : reserve())
    } finally {
      switching = false
    }
  }
  function rename(id, text) {
    if (!canWrite() || !Object.hasOwn(all.fleet, id)) return false
    const old = all.fleet[id].name
    if (!renameVehicle(all, id, text)) return false
    if (persist()) return true
    all.fleet[id].name = old
    return false
  }
  pack.workshop = workshop(host, pack)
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
    const kits = soloRivals(bots.length, skill, seed, mine, track, sky)
    bots.forEach((bot, i) => {
      bot.name = botName(seed, i)
      if (bot.name === players[0].name) bot.name += ' II'
      Object.assign(bot.loadout, kits[i])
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
    rename,
    buy,
    change,
    persist,
    store,
    canWrite,
    get switching() {
      return switching
    },
    price: ROVER_PRICE,
    capacity: GARAGE_SIZE,
    gifted: !pack.profile.seen.garageGift && !first() && Object.values(all.fleet).some(g => g.gift),
    get list() {
      return vehicles(all)
    },
    get first() {
      return first()
    },
    get current() {
      return all.current
    },
    get name() {
      return nameOf(selected(), all.current)
    },
    get kind() {
      return all.kind
    },
    get fleet() {
      return all.fleet
    },
    get own() {
      return selected()
    },
    half: key => discount(all, key),
    full: () => completed(all),
    of: id => (Object.hasOwn(all.fleet, id) ? all.fleet[id] : null),
  }
  bench(host, pack)
}
