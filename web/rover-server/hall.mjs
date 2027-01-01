// Rooms and matchmaking. No sockets and no clocks of its own in here: the
// server passes messages in, tests can run hours in a second.
//
// A quick match looks for the waiting room with the closest rating and delay.
// The longer somebody waits, the further it looks, and rooms that fit are put
// together. Pages asking for a human opponent start a short countdown once
// they have company. Older pages keep their SOLO and LONG deadlines.
// Players of the first page (protocol 1) meet only each other, their
// race has the old rules.
//
// Who asks for a circuit (a wish) meets those with the same wish first. Without
// anybody the room opens on that circuit at once, so a wish never costs time.
// Who does not mind joins any room. A room keeps the circuit that it showed.
// After a race the room votes for the next circuit, and whoever voted goes on
// together.
//
// A private room belongs to its host, who sets everything in it and starts the
// race. It never starts by itself. Without the host the oldest player goes on.
import { steamAchievements } from './steam.mjs'
import { countryCode } from '../rover-pack/regions.mjs'
import { createHash, randomBytes, randomInt } from 'node:crypto'
import {
  CLASSIC,
  MOST,
  RULES,
  classic,
  equal,
  loadout as tidy,
  rival,
} from '../rover-pack/arena.mjs'
import { emoteName } from '../rover-pack/emotes.mjs'
import { withoutModule } from '../rover-pack/modules.mjs'
import { SKIES } from '../rover-pack/calendar.mjs'
import { maxLaps } from '../rover-pack/course/catalog.mjs'
import { ALL, eligible, options, READY_WINDOW, rankedLaps } from '../rover-pack/match-rules.mjs'
import {
  assignRover,
  briefing,
  changeKit,
  details,
  entrant,
  fit as matchCost,
  latency,
  rankedKit,
  ticket,
  validRover,
} from './matchmaker.mjs'
import { steps } from '../rover-pack/rivals.mjs'
import { LINES, TIRES, tidy as buildOf } from '../rover-pack/upgrades.mjs'
import { calm } from './names.mjs'
import { decal } from './picture.mjs'
import { division, letters } from './store.mjs'
import { rematches } from './rematches.mjs'
import { rankedAccess } from './ranked-access.mjs'
import { dailyRelay } from './daily-relay.mjs'
import { invitations } from './invitations.mjs'

export const GRID = 6
export const SOLO = 8000
export const LONG = 10000
const LOCK_IN = 2000
const MATCH = 4000 // time to see the other drivers and fill the remaining seats
export const VOTE = 7000 // from the first vote for the next circuit to the last
const VOTED = 1200 // everybody has voted: time to see it
const NEXT = 3000 // then the next race is near. All in all not longer than LONG.
const COUNT = 3000 // the countdown
export const HOLD = 3000 // from "Start" of a host to the race: it can be called off
const PINGS = 3000 // how often a waiting room hears about its lines
const LOADING = 15000 // then the race starts without the slowest
const GRACE = 20000 // a lost player keeps the place
const IDLE = 10 * 60000 // a room where nothing happens closes
const WATCHERS = 8
const BUFFER = 1 << 20 // a line that is so far behind is cut

// Letters and digits that nobody mixes up: the page asks for five of A-Z, 2-9.
const isCode = v => typeof v === 'string' && /^[A-Z2-9]{5}$/.test(v)
export const isKey = v => typeof v === 'string' && /^[A-Za-z0-9_-]{32,64}$/.test(v)
export const hashOf = text => createHash('sha256').update(text).digest()

// ---- what the host of a private room can set, beyond the settings of version 1.0 ----
const SURVIVORS = 6 // the last rover wins: one is out per lap, so more would take too long
export const LIGHT = 8 // steps of upgrades in a race with a limit
const PARTS = ['own', 'equal', 'stock', 'light']
const TYPES = ['survival', 'endless', 'nobrake']
/** A build with fewer steps: the highest go first, the turbine last. */
export function light(build, most = LIGHT) {
  const b = buildOf(build)
  const keys = [...LINES.map(l => l.id), 'stage']
  while (steps(b) > most) {
    const high = Math.max(...keys.map(k => b[k]))
    if (high) b[keys.findLast(k => b[k] === high)]--
    else b.engine = 'electric'
  }
  return buildOf(b)
}
const whole = (v, a, b, usual) => (Number.isInteger(v) && v >= a && v <= b ? v : usual)
const flag = (v, usual) => (typeof v === 'boolean' ? v : usual)

/** A budget that fills up over time. */
const bucket = (rate, most) => {
  let left = most
  let at = null
  return (now, cost = 1) => {
    if (at !== null) left = Math.min(most, left + ((now - at) * rate) / 1000)
    at = now
    if (left < cost) return false
    left -= cost
    return true
  }
}

export function hall({
  races, // pool() or inline()
  world, // of racer.mjs: the circuits
  store,
  asks = null, // questions about records and players, see asks.mjs
  date = Date.now, // UTC calendar is independent of the monotonic race clock
  now,
  gridLimit = 0, // optional total active rover budget, including AI and loading rooms
  deferLobby = null, // socket server groups simultaneous joins and ready changes
  paint = null, // checkPaint() of the pack
  random = Math.random,
  raceSeed = () => 1 + randomInt(2 ** 31 - 2),
  features = {},
  print = '', // fingerprint of the simulation: only pages with the same one race by its rules
  protocol = 2, // 1: like the server of version 1.0, which knows nothing of the rest
}) {
  const rooms = new Map() // by code
  const lines = new Map() // by number
  const people = new Map() // player id -> lines
  let serial = 0
  let rounds = randomInt(1 << 20)
  let closing = false
  const most = Math.min(MOST, world.most ?? GRID) // rovers in a race of the new rules
  let marks = 0 // the number of a seat, as long as it exists
  const totals = { races: 0, matches: 0, refused: 0 }
  if (!Number.isSafeInteger(gridLimit) || gridLimit < 0 || (gridLimit > 0 && gridLimit < most))
    throw RangeError('Grid budget must fit at least one full room.')
  const waitingForGrid = new Set()
  let activeRovers = 0
  function releaseGrid(room) {
    activeRovers -= room.reservedGrid ?? 0
    room.reservedGrid = 0
    waitingForGrid.delete(room)
  }

  const rivals = store?.rivals ?? rematches(now)
  const daily = dailyRelay({
    world,
    date,
    need,
    put,
    busy: id => !!reservation(id) || [...(people.get(id) ?? [])].some(line => line.room),
  })

  // ---- lines ----
  /** line: { send(data), close(code, text), late: bytes that still wait } */
  function connect(wire, { address = '', country = '' } = {}) {
    const c = {
      id: ++serial,
      wire,
      address,
      country: countryCode(country),
      version: 1,
      key: null,
      player: null, // the row in the store
      hint: {},
      room: null,
      seat: null,
      rtt: 60,
      open: true,
      hearing: false,
      text: bucket(12, 60),
      data: bucket(150, 400),
      bytes: bucket(65536, 400000),
      upload: bucket(1300 * 1024, 410000),
      reacted: -1e9,
      chatting: bucket(0.65, 4),
    }
    lines.set(c.id, c)
    say(
      c,
      protocol < 2
        ? { op: 'hello', protocol: 1 }
        : { op: 'hello', protocol: 1, upto: 2, print, online: lines.size },
    )
    return {
      line: c,
      message: data => {
        if (c.open) message(c, data)
      },
      gone: () => gone(c),
    }
  }
  function put(c, data) {
    if (!c.open) return
    if (c.wire.late > BUFFER) return cut(c, 1008, 'Too slow.')
    c.wire.send(data)
  }
  const say = (c, m) => put(c, JSON.stringify(m))
  const invites = features.invites ? invitations({ clock: now, people, rooms, store, say }) : null
  const rank = rankedAccess({ store, now, people, say })
  const refuse = (c, text) => say(c, { op: 'error', message: text })
  function cut(c, code, text) {
    if (!c.open) return
    totals.refused++
    c.wire.close(code, text)
    gone(c)
  }
  function gone(c) {
    if (!c.open) return
    c.open = false
    lines.delete(c.id)
    asks?.devices?.leave(c)
    asks?.progress?.leave(c)
    know(c, null)
    const { room, seat } = c
    if (!room) return
    c.room = c.seat = null
    if (!seat) room.watchers.delete(c)
    else {
      seat.line = null
      seat.away = now()
      rank.away(room, seat)
      if (room.host === seat && room.status !== 'racing') pass(room)
    }
    tell(room)
  }
  /** Which player is on this line. */
  function know(c, player) {
    if (c.player && c.player.id !== player?.id) {
      daily.leave(c)
      if (c.previews) {
        if (c.open)
          for (const stamp of c.previews)
            say(c, { op: 'event', event: { type: 'wrap-removed', stamp } })
        c.previews.clear()
      }
      const set = people.get(c.player.id)
      set?.delete(c)
      if (set && !set.size) people.delete(c.player.id)
    }
    // Only a fresh authenticated sign-in may update an automatic flag.
    // Refreshes of another tab's profile must not undo its selection.
    if (
      player &&
      c.player?.id !== player.id &&
      (c.country || player.country) &&
      c.same &&
      c.key &&
      features.countries &&
      store.progress.allowed(player.id, c.key) &&
      store.flags.attach(player, c.country)
    )
      renew(player.id)
    c.player = player
    if (!player) return
    if (!people.has(player.id)) people.set(player.id, new Set())
    people.get(player.id).add(c)
  }
  function ownPlatform(p) {
    const platform = store.mini?.platform(p.id)
    if (!platform) return {}
    if (platform === 'telegram') return { mini: true, platform }
    return {
      mini: true,
      platform,
      steamAchievements: steamAchievements(
        p,
        store.progress.current(p.id)?.state.book,
        store.made(p.id),
      ),
    }
  }
  const me = p =>
    p && {
      id: p.id,
      tag: p.tag,
      ...ownPlatform(p),
      name: p.name,
      skin: p.skin,
      ...(p.country ? { country: p.country } : {}),
      avatar: store.avatar(p.id),
      rating: Math.round(p.rating),
      rated: p.rated,
      rank: store.placeOf(p),
      requests: store.pendingCount(p.id),
      challenges: store.maps.unread(p.id),
      division: division(p.rating, p.rated),
    }
  /** The player changed: tell every line of the same player. */
  function renew(id) {
    const player = store.byId(id)
    for (const c of [...(people.get(id) ?? [])]) {
      const changed = c.player?.country !== player?.country
      know(c, player)
      if (!player && c.mini) c.key = null
      if (changed && c.room?.status === 'lobby') changedRoster(c.room)
      say(c, { op: 'event', event: { type: 'me', me: me(player) } })
    }
  }
  function changed(id, rev) {
    if (features.steam && store.mini.platform(id) === 'steam') renew(id)
    for (const c of people.get(id) ?? [])
      if (c.same && c.version === 2 && store.progress.allowed(id, c.key))
        say(c, { op: 'event', event: { type: 'progress', rev } })
  }
  const made = new Map() // address -> new players in this hour. Only in memory.
  /** The player of this line. Made on the first need, not on the first visit. */
  function need(c) {
    if (c.mini) return c.key && c.player && liveMini(c) ? c.player : null
    if (c.player || !c.key) return c.player
    const known = store.byKey(c.key)
    if (known) know(c, known)
    else {
      const n = made.get(c.address) ?? 0
      if (n >= 20) return null
      made.set(c.address, n + 1)
      const name = calm(c.hint.name)
      know(c, store.create(c.key, store.free(name) ? name : 'Racer', c.hint.skin ?? 0))
    }
    say(c, { op: 'event', event: { type: 'me', me: me(c.player) } })
    return c.player
  }
  setHour()
  function setHour() {
    made.clear()
    setHour.at = now()
  }

  function liveMini(c) {
    // Server sessions expire on wall time. Race time starts at process launch.
    if (!c.key || !c.player || c.mini <= date()) return false
    if (c.miniRev !== store.mini.revision) {
      if (store.mini.session(c.key) !== c.mini) return false
      c.miniRev = store.mini.revision
    }
    return true
  }
  function message(c, data) {
    const time = now()
    if (c.mini && !liveMini(c)) {
      const message =
        c.platform === 'steam'
          ? 'Restart the game from your Steam Library.'
          : 'Reopen the game in Telegram.'
      refuse(c, message)
      return cut(c, 4003, message)
    }
    const size = typeof data === 'string' ? Buffer.byteLength(data) : data.byteLength
    // Only a negotiated file upload can use the second bucket. The message
    // is checked again after parsing so no other traffic gets that allowance.
    const chunk =
      typeof data === 'string' &&
      size > 2048 &&
      size < 135000 &&
      (asks?.devices?.uploading(c) || asks?.progress?.uploading(c))
    if (!chunk && !c.bytes(time, size)) return cut(c, 1008, 'Too much data.')
    if (typeof data !== 'string') {
      if (!c.data(time)) return cut(c, 1008, 'Too many messages.')
      const { room, seat } = c
      if (room?.race && seat && size < 4096) {
        const k = room.field.indexOf(seat)
        if (k >= 0) room.race.take(k, data) // else a guest who waits for the next race
      }
      return
    }
    if (!c.text(time)) return cut(c, 1008, 'Too many messages.')
    let m
    try {
      m = JSON.parse(data)
    } catch {
      return cut(c, 1007, 'Not a message.')
    }
    if (!m || typeof m !== 'object' || typeof m.op !== 'string')
      return cut(c, 1007, 'Not a message.')
    if (chunk) {
      const limit =
        m.op === 'ask' &&
        m.task === 'push' &&
        ((m.what === 'transfer' && asks?.devices?.uploading(c)) ||
          (m.what === 'progress' && asks?.progress?.uploading(c)))
          ? c.upload
          : c.bytes
      if (!limit(time, size)) return cut(c, 1008, 'Too much data.')
    }
    const { room, seat } = c
    switch (m.op) {
      case 'ping':
        if (c.wire.latency != null) c.rtt = c.wire.latency
        else if (c.wire.latency === undefined && Number.isFinite(m.rtt))
          c.rtt = Math.max(0, Math.min(2000, m.rtt))
        return say(c, {
          op: 'pong',
          stamp: m.stamp,
          now: time,
          online: lines.size,
          ...(c.version === 2 && m.utc === true ? { utc: date() } : {}),
        })
      case 'speak':
        return speak(c, m)
      case 'day':
        if (features.dayLive && !closing && size <= 300) daily.receive(c, m, time)
        return
      case 'paint':
        return hand(c, m.id)
      case 'ask':
        return void question(c, m)
      case 'recoverRace':
        return recoverRace(c)
      case 'resume':
        return resume(c, m.token)
      case 'quick':
        return quick(c, m)
      case 'create':
        return create(c, m)
      case 'join':
      case 'watch':
        return join(c, m)
      case 'leave':
        leave(c)
        return say(c, { op: 'online', left: true })
      case 'loaded':
      case 'sync':
        return hears(c, m)
      case 'garage':
        return garage(c, m)
      case 'chat':
        return chat(c, m.text, m.sticker)
      case 'refine':
        if (
          !room?.search ||
          !room.searching ||
          !seat ||
          room.status !== 'lobby' ||
          m.round !== room.round
        )
          return
        return quick(c, {
          player: {
            name: seat.name,
            loadout: seat.loadout,
            vehicle: seat.vehicleInfo,
            level: seat.level,
            paint: seat.paint,
          },
          ranked: room.ranked,
          rival: true,
          match: m.match ?? {},
        })
      case 'tune':
        if (
          !seat ||
          !room.ranked ||
          !room.confirming ||
          seat.ready ||
          room.status !== 'lobby' ||
          time >= room.deadline ||
          m.round !== room.round
        )
          return
        if (m.setup?.vehicle !== undefined) {
          if (m.setup.vehicle !== m.player?.vehicle?.id || typeof m.setup.vehicle !== 'string')
            return refuse(c, 'Choose a rover from your garage.')
          const car = entrant(store.progress, seat.player, seat.identity, m.player)
          if (!car) return refuse(c, 'Sync your garage before changing rovers.')
          if (car.id !== seat.vehicleInfo.id || seat.vehicleInfo.rev !== car.rev) {
            assignRover(seat, car)
            const stickers = m.player.paint?.code
            const art = stickers && paint ? paint({ code: stickers, pics: [] }) : null
            Object.assign(seat, dressed(art))
            const { skin, kind, build, flag } = seat.loadout
            store.display(seat.player, { skin, kind, build, flag, level: seat.level }, art?.code)
          }
        } else if (!changeKit(room, seat, m.setup))
          return refuse(c, 'Choose an available race setup.')
        return tell(room)
      case 'ready':
        if (!seat || seat.garage || room.status !== 'lobby') return
        if (room.ranked) {
          if (
            !room.confirming ||
            time >= room.deadline ||
            typeof m.value !== 'boolean' ||
            seat.ready === m.value
          )
            return
          if (m.round !== undefined && m.round !== room.round) return
          if (m.setup && m.value && !changeKit(room, seat, m.setup))
            return refuse(c, 'Choose an available race setup.')
        }
        seat.ready = !!m.value
        return changedRoster(room)
      case 'configure':
        return configure(c, m.settings)
      case 'start':
        return launch(c, m.value !== false)
      case 'kick':
        return kick(c, m.seat)
      case 'crown':
        return crown(c, m.seat)
      case 'rematch':
        return rematch(c)
      case 'vote':
        return vote(c, m.track)
      case 'react':
        return react(c, m.k)
    }
  }

  function speak(c, m) {
    if (m.protocol !== 2 || protocol < 2 || c.room || c.version === 2) return
    c.version = 2
    c.same = m.rules === RULES && (m.print ?? '') === print
    c.hint = { name: m.name, skin: whole(m.skin, 0, 7, 0) }
    if (isKey(m.key)) {
      c.key = hashOf(m.key)
      const owner = store.byKey(c.key)
      const platform = owner && store.mini?.platform(owner.id)
      const prefix = /^(tg|st)2_[A-Za-z0-9_-]{40}$/.exec(m.key)?.[1]
      if (prefix || platform) {
        c.platform = platform
        c.mini = store.mini?.session(c.key) ?? 0
        c.miniRev = store.mini?.revision
        const valid = prefix === 'st' ? 'steam' : prefix === 'tg' ? 'telegram' : ''
        if (
          !owner ||
          !valid ||
          platform !== valid ||
          !c.same ||
          !features[valid] ||
          c.mini <= date()
        ) {
          const error =
            valid === 'steam'
              ? 'Restart the game from your Steam Library.'
              : 'Reopen the game in Telegram.'
          refuse(c, error)
          return cut(c, 4003, error)
        }
      }
      know(c, owner)
    }
    say(c, {
      op: 'ready',
      features: c.same ? features : {},
      rules: RULES,
      online: lines.size,
      me: me(c.player),
    })
    invites?.deliver(c)
    if (features.rankAccess) rank.status(c, true)
  }
  async function question(c, m) {
    const { id } = m
    if (!Number.isInteger(id)) return
    const { body, why, text } = asks
      ? await asks.answer(c, m)
      : { why: 'old', text: 'This server keeps no records.' }
    if (!c.open) return
    if (why) say(c, { op: 'answer', id, why, text })
    else say(c, { op: 'answer', id, body })
  }

  // ---- places ----
  function who(c, raw) {
    const from = raw && typeof raw === 'object' ? raw : {}
    const fresh = c.version === 2
    if (fresh) c.hint = { name: from.name, skin: whole(from.loadout?.skin, 0, 7, 0) }
    const player = fresh ? need(c) : null
    const parts = (fresh ? tidy : classic)(from.loadout)
    if (player && player.skin !== parts.skin) {
      store.dress(player.id, parts.skin)
      player.skin = parts.skin
    }
    const art = fresh && paint && from.paint ? paint(from.paint) : null
    if (player) {
      const { skin, kind, build, flag } = parts
      const stickers = art && paint({ code: art.code, pics: [] })?.code
      store.display(
        player.id,
        { skin, kind, build, flag, level: whole(from.level, 1, 60, undefined) },
        stickers,
      )
    }
    return {
      id: ++marks,
      identity: c.key,
      line: c,
      player: player?.id ?? 0,
      tag: player?.tag,
      name: player?.name ?? calm(from.name),
      level: whole(from.level, 1, 60, undefined),
      rating: player?.rating ?? 1000,
      played: player?.rated ?? 0,
      rtt: c.rtt,
      loadout: parts,
      decal: from.shareDecal ? decal(from.decal) : null,
      ...dressed(art),
      token: randomBytes(18).toString('base64url'),
      since: now(),
      ready: false,
      away: 0,
    }
  }
  // The paint of a rover can be large, so states and races carry only its number.
  // A page asks once for each number that it has not seen, one after the other.
  let sheets = 0
  const dressed = design => ({ paint: design, sheet: design ? ++sheets : undefined })
  function hand(c, id) {
    const seat = c.room && list(c.room).find(s => s.sheet === id && s.paint)
    const minute = Math.floor(now() / 60000)
    if (c.sheets?.minute !== minute) c.sheets = { minute, n: 0 }
    const fine = seat && c.version === 2 && ++c.sheets.n <= 40
    say(c, { op: 'paint', id: whole(id, 1, 1e12, 0), paint: fine ? seat.paint : null })
  }
  function sit(room, seat) {
    const c = seat.line
    for (const line of people.get(seat.player) ?? []) daily.leave(line)
    room.seats.push(seat)
    room.touched = now()
    seat.back = true
    c.room = room
    c.seat = seat
    c.hearing = false
    room.host ??= seat
    say(c, { op: 'session', token: seat.token })
  }
  function leave(c, quiet = false) {
    const { room, seat } = c
    c.room = c.seat = null
    c.hearing = false
    if (!room) return
    if (!seat) room.watchers.delete(c)
    else {
      seat.line = null
      seat.left = true
      if (room.ranked && room.status === 'racing') {
        if (!rank.active(room))
          return close(room, 'Race cancelled before the green light. No Elo changed.')
        rank.quit(room, seat)
      }
      if (room.status !== 'racing') room.seats.splice(room.seats.indexOf(seat), 1)
      if (room.host === seat) pass(room)
    }
    if (!quiet) tell(room)
  }
  /** The place of the host goes to who has been here longest. */
  function pass(room) {
    room.host = room.seats.find(s => s.line && !s.left) ?? null
    hold(room)
  }
  /** Call the start of a private room off. */
  function hold(room) {
    if (room.private) {
      waitingForGrid.delete(room)
      room.deadline = Infinity
    }
  }

  /** `wish`: people chose the circuit of this room, so nobody may change it. */
  function open(version, { private: closed, settings, wish = null, ranked = false }) {
    let code
    do code = letters(5)
    while (rooms.has(code))
    const room = {
      code,
      private: closed,
      ranked,
      version,
      chat: [],
      wish,
      seats: [],
      watchers: new Set(),
      host: null,
      field: [],
      status: 'lobby',
      round: 0,
      race: null,
      settings,
      born: now(),
      touched: now(),
      deadline: closed ? Infinity : now() + SOLO,
      banned: new Set(), // whom the host sent away
      last: null, // the results of the race before
      seed: raceSeed(), // known before the race, for the forecast
      pinged: 0,
    }
    rooms.set(code, room)
    return room
  }
  function close(room, text) {
    if (
      room.ranked &&
      room.status === 'racing' &&
      (!rank.active(room) || room.field.some(s => s.beforeGo))
    )
      rank.cancel(room)
    releaseGrid(room)
    rooms.delete(room.code)
    room.race?.close()
    room.race = null
    for (const c of [...room.watchers, ...room.seats.map(s => s.line)]) {
      if (!c) continue
      c.room = c.seat = null
      say(c, { op: 'online', message: text })
    }
  }

  // ---- what a page sees of a room ----
  const list = room =>
    room.status === 'racing' || room.status === 'over' ? room.field : room.seats
  function show(room, c, seat, extra) {
    const field = list(room)
    const { settings } = room
    // Who still looks at the results has not come back to the lobby yet.
    const status =
      room.status === 'lobby' && seat && !seat.back
        ? 'over'
        : room.status === 'racing' && !room.goAt
          ? 'loading'
          : room.status
    return {
      op: 'state',
      status,
      code: room.code,
      round: room.round,
      private: room.private,
      host: field.indexOf(room.host),
      isHost: !!seat && room.host === seat,
      me: seat ? field.indexOf(seat) : -1,
      players: field.map(s => ({
        name: s.name,
        tag: s.tag,
        level: s.level,
        loadout: room.ranked ? rankedKit(s) : s.loadout,
        paint: s.sheet,
        bot: !!s.bot,
        ready: s.bot || (s.ready && s.back !== false),
        connected: s.bot || (!!s.line && s.back !== false),
        ...(room.version === 2 && !s.bot
          ? {
              id: s.id,
              country: s.line?.player?.country || undefined,
              garage: !!s.garage,
              rating: s.played || room.ranked ? Math.round(s.rating) : undefined,
              rated: room.ranked && s.played < 5 ? s.played : undefined,
              division: division(s.rating, s.played) ?? undefined,
              ping: s.line ? (s.search ? latency(s) : Math.round(s.line.rtt)) : undefined,
              results: (!!s.line && s.back === false && status !== 'racing') || undefined,
            }
          : {}),
      })),
      spectators: room.watchers.size,
      ...settings,
      ...(settings.track > 999 ? { circuit: label(settings.track) } : {}),
      ...(status === 'over' && seat && room.ballot ? { vote: polls(room, seat) } : {}),
      ...(room.version === 2 && room.private ? extras(room, seat, status) : {}),
      ...(room.searching ? { searching: true } : {}),
      ...(seat?.search && status === 'lobby'
        ? {
            match: details(room, seat, room.offer ?? rivals),
            queued: Math.max(0, now() - seat.since),
          }
        : {}),
      ...(waitingForGrid.has(room) ? { waitingForGrid: true } : {}),
      ...(room.ranked
        ? {
            ranked: true,
            confirming: !!room.confirming,
            impact:
              !seat || room.searching
                ? 1
                : Math.max(
                    0,
                    ...room.seats
                      .filter(s => s.line && s !== seat)
                      .map(s => (room.offer ?? rivals).weight(seat.player, s.player)),
                  ),
            queued: Math.max(0, now() - (seat?.since ?? room.born)),
          }
        : {}),
      wait: room.private || room.searching ? 0 : Math.max(0, (room.deadline - now()) / 1000),
      ...extra,
    }
  }
  const extras = (room, seat, status) => ({
    most,
    seed: room.seed,
    starting: room.deadline < Infinity ? Math.max(0, (room.deadline - now()) / 1000) : null,
    // Came during the race: watches it and drives in the next one.
    guest: (!!seat && room.status === 'racing' && !room.field.includes(seat)) || undefined,
    ...(status === 'lobby' || status === 'over' ? { last: room.last } : {}),
  })
  // What a page needs to show of a circuit of a player. A published circuit never changes.
  const labels = new Map()
  function label(id) {
    if (!labels.has(id)) {
      const c = store.circuit(id)
      if (labels.size > 500) labels.delete(labels.keys().next().value)
      if (c) labels.set(id, { id, name: c.name, by: c.by.name, byTag: c.by.tag, region: c.region })
    }
    return labels.get(id) ?? null
  }
  // A burst of joins followed by Ready used to resend the entire field
  // to every driver for each click. Confirm the newcomer before history
  // and publish just the latest roster to the others within one frame.
  function changedRoster(room, newcomer = null) {
    if (!deferLobby || !room.private || room.version !== 2 || room.status !== 'lobby')
      return tell(room)
    if (newcomer) say(newcomer, show(room, newcomer, newcomer.seat))
    if (room.pendingRoster) {
      room.pendingRoster.newcomer = newcomer
      return
    }
    const pending = (room.pendingRoster = { newcomer })
    deferLobby(() => {
      if (room.pendingRoster === pending && room.status === 'lobby') tell(room, pending.newcomer)
    })
  }
  function tell(room, except = null) {
    room.pendingRoster = null
    if (rooms.get(room.code) !== room) return
    if (!room.private && room.status === 'lobby') matchClock(room)
    if (room.searching || room.confirming || room.deadline === Infinity) waitingForGrid.delete(room)
    for (const s of room.seats) if (s.line && s.line !== except) say(s.line, show(room, s.line, s))
    for (const c of room.watchers) say(c, show(room, c, null))
  }

  // ---- ways into a room ----
  const roads = () => world.list.length
  const isTrack = (track, version) =>
    Number.isInteger(track) &&
    ((track >= 0 && track < (version === 1 ? 50 : roads())) ||
      (version === 2 && track > 999 && !!features.circuits && !!store.circuit(track)))
  function settingsOf(raw, version, usual = {}) {
    const from = raw && typeof raw === 'object' ? raw : {}
    const track = isTrack(from.track, version) ? from.track : (usual.track ?? 0)
    const laps = world.list[track]?.laps ?? 2
    const was = track === usual.track && usual.rule !== 'survival' ? (usual.laps ?? laps) : laps
    const out = {
      track,
      laps: Math.min(maxLaps(track), whole(from.laps, 1, 9, was)),
      skill: whole(from.skill, 0, 2, usual.skill ?? 1),
      fill: flag(from.fill, usual.fill ?? true),
      equal: flag(from.equal, usual.equal ?? false),
    }
    if (version === 1) return out
    const named = (key, list) =>
      list.includes(from[key]) || from[key] === null ? from[key] : (usual[key] ?? null)
    Object.assign(out, {
      rule: named('rule', TYPES),
      parts: PARTS.includes(from.parts)
        ? from.parts
        : from.equal === undefined
          ? (usual.parts ?? 'own')
          : out.equal
            ? 'equal'
            : 'own',
      tire: named(
        'tire',
        TIRES.map(t => t.id),
      ), // the same for everybody, or null
      turbo: flag(from.turbo, usual.turbo ?? true),
      coins: flag(from.coins, usual.coins ?? true),
      sky: named('sky', Object.keys(SKIES)), // null: weather as it comes
      seats: whole(from.seats, 2, most, usual.seats ?? GRID), // people
      grid: whole(from.grid, 2, most, usual.grid ?? GRID), // rovers, when bots fill up
      late: flag(from.late, usual.late ?? true), // others may come during a race
      listed: flag(from.listed, usual.listed ?? false), // everybody can find this room
      random: flag(from.random, from.track === undefined && (usual.random ?? false)),
    })
    out.equal = out.parts === 'equal'
    if (out.rule === 'survival') {
      // Only where the road is good for it, with its own laps.
      if (Object.hasOwn(world.survival ?? {}, track))
        Object.assign(out, {
          laps: world.survival[track],
          seats: Math.min(out.seats, SURVIVORS),
          grid: Math.min(out.grid, SURVIVORS),
        })
      else out.rule = null
    }
    return out
  }
  /** Another circuit by chance, one that suits the race. */
  function shuffle(room) {
    const { settings, seats } = room
    const fits = settings.rule === 'survival' ? Object.keys(world.survival).map(Number) : null
    const not = fits ? world.list.map(t => t.id).filter(id => !fits.includes(id)) : []
    const track = pick(
      seats.map(s => s.player),
      [settings.track, ...not],
    )
    room.settings = settingsOf({ track, random: true }, 2, settings)
  }
  function ready(c) {
    if (closing) return void refuse(c, 'The server starts again in a moment. Try again soon.')
    if (c.version === 2 && !c.same)
      return void refuse(c, 'The game has a new version. Reload the page.')
    return true
  }
  /** How badly two groups fit: 1 is a difference of 100 points or of 150 ms. */
  const mean = (seats, key) => seats.reduce((a, s) => a + s[key], 0) / (seats.length || 1)
  const cost = (a, b) =>
    Math.abs(mean(a, 'rating') - mean(b, 'rating')) / 100 +
    Math.abs(mean(a, 'rtt') - mean(b, 'rtt')) / 150
  const SAME = 3 // the same wish makes up for a larger difference
  const patience = room => 1.5 + (now() - room.born) / 2000
  const twice = (a, b) => a.some(s => s.player && b.some(t => t.player === s.player))
  const waiting = version =>
    [...rooms.values()].filter(
      r =>
        !r.private &&
        r.status === 'lobby' &&
        !waitingForGrid.has(r) &&
        r.version === version &&
        (!r.ranked ||
          r.searching ||
          (r.confirming && r.deadline - now() > 10000 && !r.seats.some(s => s.ready))) &&
        (!r.search || r.seats.every(s => s.line)) &&
        r.seats.length < GRID &&
        r.seats.some(s => s.line),
    )

  // An interrupted connection is absent from people, but its place is still
  // reserved. Search seats on admission, including those awaiting reconnect.
  function reservation(id, key, except) {
    if (!id && !key) return null
    for (const room of rooms.values()) {
      if (room.version !== 2) continue
      const seat = room.seats.find(
        s =>
          !s.left &&
          (s !== except || (room.ranked && room.status === 'racing')) &&
          ((id && s.player === id) || (key && s.identity?.equals(key))),
      )
      if (seat) return { room, seat }
    }
    return null
  }
  function occupied(c) {
    if (c.version !== 2 || !c.key) return false
    const id = c.player?.id ?? store.byKey(c.key)?.id
    const entry = reservation(id, c.key, c.seat)
    if (!entry) return false
    const { room, seat } = entry
    refuse(
      c,
      seat.line
        ? 'You are already racing or waiting. Leave on the other device first.'
        : room.status === 'racing'
          ? 'Your race is still in progress. Reconnect on your original device.'
          : 'Your place is held for reconnect. Wait a moment or rejoin the same room.',
    )
    return true
  }
  function quick(c, m) {
    if (!ready(c)) return
    const ranked = c.version === 2 && features.ranked === true && m.ranked === true
    if (m.ranked && !ranked) return refuse(c, 'Ranked racing requires the latest game.')
    const modern = ranked || (c.version === 2 && features.matchSetup && m.match !== undefined)
    const wish = !ranked && c.version === 2 && m.wish !== undefined ? m.wish : null
    if (wish !== null && !isTrack(wish, 2)) return refuse(c, 'This circuit is not here any more.')
    if (modern && wish !== null) return refuse(c, 'Pick a circuit group for matchmaking.')
    if (ranked) {
      const player = need(c)
      if (!player)
        return refuse(c, 'A driver profile is required for ranked racing. Try again later.')
      const ms = rank.left(player.id)
      if (ms) {
        rank.status(c)
        return refuse(
          c,
          'You left a ranked race early. Ranked opens in ' + Math.ceil(ms / 1000) + ' s.',
        )
      }
    }
    if (occupied(c)) return
    const vehicle = ranked && entrant(store.progress, c.player.id, c.key, m.player)
    if (ranked && !vehicle) return refuse(c, 'Sync your active rover before racing for Elo.')
    leave(c)
    const seat = who(c, vehicle ? { ...m.player, loadout: vehicle.base } : m.player)
    if (vehicle) assignRover(seat, vehicle)
    seat.wish = wish
    seat.rival = modern || (c.version === 2 && m.rival === true)
    if (modern) seat.search = options(m.match, ranked)
    seat.decal = null // strangers never see each other's pictures
    if (seat.paint) seat.paint = paint({ code: seat.paint.code, pics: [] })
    if (modern) return enterQueue(c, seat, ranked)
    let best = null
    for (const room of waiting(c.version)) {
      if (room.search) continue
      if (room.ranked !== ranked) continue
      if (wish !== null && room.settings.track !== wish) continue
      const fit = cost(room.seats, [seat])
      if (fit > patience(room) * (wish === null ? 1 : SAME) || twice(room.seats, [seat])) continue
      // Prefer an older, populated grid when the connection and rating are close.
      const score = fit - Math.min(1, (now() - room.born) / 8000) - 0.1 * room.seats.length
      if (!best || score < best.score) best = { room, score }
    }
    const room =
      best?.room ?? open(c.version, { private: false, ranked, settings: fresh(c, m, wish) })
    room.wish ??= wish
    sit(room, seat)
    soon(room)
    tell(room)
  }
  function fresh(c, m, wish) {
    const from = c.version === 1 ? m.settings : { track: wish ?? pick([c.player?.id]) }
    return { ...settingsOf(from, c.version), fill: true, equal: false }
  }
  // An explicit request for a human opponent survives a long wait, a room
  // merge and a rival dropping out during the countdown. Away seats don't count.
  function matchClock(room) {
    const here = room.seats.filter(s => s.line)
    if (room.search && here.length >= 2) briefing(world, room)
    if (room.ranked) {
      const group = here.map(s => s.id).join(',')
      if (room.group !== group) {
        room.group = group
        // Show each driver's exact stakes before confirmation. Hold them
        // through the lights if a prior result expires during the countdown.
        const ids = here.map(s => s.player)
        const matrix = ids.map(() => ids.map(() => 0))
        for (let i = 0; i < ids.length; i++)
          for (let k = 0; k < i; k++) matrix[i][k] = matrix[k][i] = rivals.weight(ids[i], ids[k])
        room.offer = { matrix, weight: (a, b) => matrix[ids.indexOf(a)]?.[ids.indexOf(b)] ?? 0 }
        room.round = ++rounds
        room.confirming = false
        for (const seat of room.seats) seat.ready = false
      }
      if (here.length < 2) {
        room.searching = true
        room.confirming = false
        room.deadline = Infinity
        for (const s of room.seats) s.ready = false
      } else if (here.every(s => s.ready)) {
        if (room.confirming || room.searching) room.deadline = now() + LOCK_IN
        room.confirming = room.searching = false
      } else {
        if (!room.confirming) room.deadline = now() + READY_WINDOW
        room.searching = false
        room.confirming = true
      }
      return
    }
    if (here.length === 1 && here[0].rival) {
      room.searching = true
      room.deadline = Infinity
    } else if (room.searching) {
      room.searching = false
      room.deadline = now() + (here.length > 1 ? MATCH : SOLO)
    } else if (here.length > 1 && here.some(s => s.rival)) {
      room.deadline = Math.min(room.deadline, now() + (here.length >= GRID ? 1500 : MATCH))
    }
  }
  // The clock of a waiting room: a full grid starts at once, and somebody who
  // came in the last moment still sees who is there.
  function soon(room) {
    const time = now()
    if (room.seats.some(s => s.rival)) return
    if (room.seats.length >= GRID) room.deadline = Math.min(room.deadline, time + 1500)
    else
      room.deadline = Math.min(room.born + LONG, Math.max(room.deadline, time + 2500), time + SOLO)
  }
  const lately = new Map() // player -> the last circuits of quick matches
  const any = list => list[Math.floor(random() * list.length)]
  /** A circuit that these players have not driven lately, and none of `not`. */
  function pick(players, not = []) {
    const had = new Set([...not, ...players.flatMap(id => lately.get(id) ?? [])])
    const all = world.list.map(t => t.id).filter(id => !not.includes(id))
    const free = all.filter(id => !had.has(id))
    return any(free.length ? free : all)
  }
  /** Put two waiting rooms together. The circuit that somebody chose stays. */
  function merge(into, from) {
    if (into.wish === null && from.wish !== null) return merge(from, into)
    into.born = Math.min(into.born, from.born)
    for (const seat of from.seats.splice(0)) {
      delete seat.rankedKit
      delete seat.setup
      into.seats.push(seat)
      if (seat.line) seat.line.room = into
    }
    rooms.delete(from.code)
    soon(into)
    tell(into)
  }
  function gather(version) {
    const list = waiting(version)
      .filter(r => !r.search)
      .sort((a, b) => a.born - b.born)
    const fits = (a, b) =>
      a.ranked === b.ranked &&
      (a.ranked
        ? a.searching && b.searching
        : a.wish === null || b.wish === null || a.wish === b.wish)
    // Same wish first. Don't allocate every pair (or visit both orders) on
    // each heartbeat when a lot of drivers are waiting for specific circuits.
    for (const same of [true, false])
      for (let i = 0; i < list.length; i++) {
        const a = list[i]
        if (!a.seats.length || a.seats.length >= GRID) continue
        for (let j = i + 1; j < list.length; j++) {
          const b = list[j]
          if (!b.seats.length || !fits(a, b)) continue
          if ((version === 2 && a.wish !== null && a.wish === b.wish) !== same) continue
          if (a.seats.length + b.seats.length > GRID || twice(a.seats, b.seats)) continue
          // In the last second better anybody than bots.
          const late = Math.min(a.deadline, b.deadline) - now() < 1000
          if (cost(a.seats, b.seats) <= (late ? 12 : patience(a) * (same ? SAME : 1))) {
            merge(a, b)
            if (!a.seats.length || a.seats.length >= GRID || (a.ranked && !a.searching)) break
          }
        }
      }
  }

  // The legacy automatic start is kept on its own path. A live search
  // never consumes its last human seat as a bot, including on reconnect.
  const classes = world.list?.map(t => t.id) ?? []
  const hidden = [false, true].map(ranked =>
    Array.from({ length: 16 }, (_, mask) => classes.filter(id => !eligible(id, ranked, mask))),
  )
  const allowedTracks = (ranked, zones) => hidden[+ranked][zones]
  const zonesOf = room => room.seats.reduce((mask, s) => mask & s.search.zones, ALL)
  const routeFor = (ranked, zones, ids) => {
    const blocked = allowedTracks(ranked, zones)
    return blocked.length < classes.length ? pick(ids, blocked) : null
  }
  function setQueueRoute(room, track) {
    room.settings = settingsOf(
      {
        track,
        laps: room.ranked ? rankedLaps(track) : world.list[track].laps,
        parts: 'own',
        fill: room.settings.fill,
        grid: GRID,
        seats: GRID,
        late: false,
      },
      2,
    )
    room.brief = null
    for (const s of room.seats) {
      delete s.setup
      delete s.rankedKit
    }
  }
  function preference(room, seat, ranked, measure) {
    if (
      !room.search ||
      ranked !== room.ranked ||
      room.settings.fill !== seat.search.fill ||
      twice(room.seats, [seat])
    )
      return Infinity
    const shared = zonesOf(room) & seat.search.zones
    if (!shared || (!eligible(room.settings.track, ranked, shared) && room.seats.length > 1))
      return Infinity
    let cost = 0
    for (const other of room.seats) {
      const edge = matchCost(measure(seat), measure(other))
      if (!Number.isFinite(edge)) return Infinity
      cost = Math.max(cost, edge)
    }
    return cost
  }
  function scores(time) {
    const tickets = new Map()
    return seat => {
      if (!tickets.has(seat)) tickets.set(seat, ticket(seat, time))
      return tickets.get(seat)
    }
  }
  function enterQueue(c, seat, ranked) {
    const time = now(),
      measure = scores(time)
    let best = Infinity,
      target = null
    for (const room of waiting(2)) {
      const score = preference(room, seat, ranked, measure)
      if (score < best) {
        best = score
        target = room
      }
    }
    const zones = seat.search.zones & (target ? zonesOf(target) : ALL)
    const track =
      target && eligible(target.settings.track, ranked, zones)
        ? target.settings.track
        : routeFor(ranked, zones, [seat.player])
    if (track === null) return refuse(c, 'No eligible circuits. Choose more groups.')
    if (!target) {
      target = open(2, { private: false, ranked, settings: { fill: seat.search.fill } })
      target.search = true
      setQueueRoute(target, track)
    } else if (target.settings.track !== track) setQueueRoute(target, track)
    sit(target, seat)
    tell(target)
  }
  let checkedAt = -Infinity
  function matchWaiting(time) {
    if (time - checkedAt < 1000) return
    checkedAt = time
    const waitingSeats = waiting(2).filter(r => r.search && r.searching && r.seats.length === 1)
    const measure = scores(time)
    for (const r of waitingSeats) {
      const s = r.seats[0],
        value = measure(s).ping
      if (s.lastPing !== value) {
        s.lastPing = value
        tell(r)
      }
    }
    if (waitingSeats.length < 2) return
    // Only a pair within the widest possible tier can qualify. Traverse
    // in rating order and stop at that bound instead of building pairs.
    const sorted = waitingSeats
      .map(room => {
        const seat = room.seats[0]
        return { room, seat, test: measure(seat) }
      })
      .filter(p => p.test.eligible)
      .sort((a, b) => a.test.elo - b.test.elo || a.seat.since - b.seat.since)
    for (let i = 0; i < sorted.length; i++) {
      const a = sorted[i]
      if (a.room.seats.length !== 1) continue
      let best = Infinity,
        other = null
      for (let j = i + 1; j < sorted.length; j++) {
        const b = sorted[j]
        if (b.test.elo > a.test.high) break
        if (
          b.room.seats.length !== 1 ||
          a.room.ranked !== b.room.ranked ||
          a.room.settings.fill !== b.room.settings.fill
        )
          continue
        if (
          !(a.seat.search.zones & b.seat.search.zones) ||
          (a.seat.player && a.seat.player === b.seat.player)
        )
          continue
        const score = matchCost(a.test, b.test)
        if (score < best) {
          best = score
          other = b
        }
      }
      if (!other) continue
      const [to, from] =
        a.room.born <= other.room.born ? [a.room, other.room] : [other.room, a.room]
      const shared = a.seat.search.zones & other.seat.search.zones
      if (!eligible(to.settings.track, to.ranked, shared)) {
        const track = routeFor(to.ranked, shared, [a.seat.player, other.seat.player])
        if (track === null) continue
        setQueueRoute(to, track)
      }
      merge(to, from)
    }
  }

  function create(c, m) {
    if (!ready(c) || occupied(c)) return
    leave(c)
    const seat = who(c, m.player)
    const room = open(c.version, { private: true, settings: settingsOf(m.settings, c.version) })
    seat.ready = true
    sit(room, seat)
    if (room.settings.random) shuffle(room)
    tell(room)
  }
  const seatsOf = room => (room.version === 2 ? room.settings.seats : GRID)
  const here = room => room.seats.filter(s => !s.left)
  const marked = c => c.player?.id ?? c.address
  function join(c, m) {
    if (!ready(c)) return
    const room = isCode(m.code) ? rooms.get(m.code) : null
    if (!room || !room.private) return refuse(c, 'There is no room with this code.')
    if (room.version !== c.version)
      return refuse(
        c,
        c.version < room.version
          ? 'This room needs the new version of the game. Reload the page.'
          : 'This room belongs to an older version of the game.',
      )
    if (room.banned.has(marked(c))) return refuse(c, 'The host closed this room for you.')
    if (m.op === 'watch') {
      if (room.watchers.size >= WATCHERS) return refuse(c, 'There is no more room to watch.')
      leave(c)
      room.watchers.add(c)
      c.room = room
      c.hearing = false
      if (room.status === 'racing') return begin(room, c, null)
      return say(c, show(room, c, null))
    }
    // A driver's identity survives a reload. A second live tab may not take
    // another seat, even when the account was created since its handshake.
    if (c.version === 2 && c.key) {
      const id = c.player?.id ?? store.byKey(c.key)?.id
      const old = room.seats.find(
        s => !s.left && ((id && id === s.player) || s.identity?.equals(c.key)),
      )
      if (old) {
        if (!old.line) {
          leave(c)
          if (id && !c.player) know(c, store.byId(id))
          // The old connection can still be trying to reconnect. Issue a new
          // session before binding the seat so its late resume cannot steal it.
          old.identity = c.key
          old.token = randomBytes(18).toString('base64url')
          old.garage = false
          say(c, { op: 'session', token: old.token })
          return resume(c, old.token)
        }
        return refuse(c, 'You are already in this room. Leave on the other device first.')
      }
    }
    if (occupied(c)) return
    const racing = room.status === 'racing'
    if (racing && !room.settings.late) return refuse(c, 'The race is on. Try again after it.')
    if (here(room).length >= seatsOf(room)) return refuse(c, 'This room is full.')
    leave(c)
    const seat = who(c, m.player)
    if (twice(here(room), [seat])) return refuse(c, 'You are already in this room.')
    if (room.status === 'over') back(room)
    sit(room, seat)
    changedRoster(room, c)
    history(c)
    if (racing) begin(room, c, seat)
  }
  // A fresh tab has no session token. Bind only to an away seat of
  // its authenticated account, and issue a new token to that socket.
  function recoverRace(c) {
    const found = features.rankAccess && !c.room && rank.available(c)
    if (!found) {
      rank.status(c)
      return refuse(c, 'There is no ranked race to return to.')
    }
    const { seat } = found
    seat.identity = c.key
    seat.token = randomBytes(18).toString('base64url')
    say(c, { op: 'session', token: seat.token })
    return resume(c, seat.token)
  }
  function resume(c, token) {
    if (typeof token === 'string')
      for (const room of rooms.values()) {
        const seat = room.seats.find(s => s.token === token)
        if (!seat || seat.left || room.version !== c.version) continue
        if (
          room.version === 2 &&
          ((seat.identity && !seat.identity.equals(c.key ?? Buffer.alloc(0))) ||
            (seat.player && seat.player !== c.player?.id))
        )
          continue
        if (c.seat === seat) return
        if (c.room) leave(c)
        for (const line of people.get(seat.player) ?? []) daily.leave(line)
        const old = seat.line
        if (old) {
          old.room = old.seat = null
          cut(old, 1000, 'Opened somewhere else.')
        }
        seat.line = c
        seat.away = 0
        c.room = room
        c.seat = seat
        c.hearing = false
        room.host ??= seat
        tell(room)
        history(c)
        if (room.status === 'racing') begin(room, c, seat)
        return
      }
    say(c, { op: 'online', message: 'Your place in this race is gone.' })
  }
  /** The host of a private room that waits, or nothing. */
  const hosts = ({ room, seat }) =>
    seat && room.private && room.host === seat && room.status === 'lobby' ? room : null
  // What changes the race itself: everybody looks again before they are ready.
  const RACE = ['track', 'laps', 'rule', 'parts', 'tire', 'turbo', 'equal']
  function configure(c, raw) {
    const room = hosts(c)
    if (!room) return
    const old = room.settings
    const next = settingsOf(raw, room.version, old)
    if (next.rule === 'survival' && room.seats.length > SURVIVORS)
      return refuse(c, `Survival is for up to ${SURVIVORS} rovers.`)
    if (room.version === 2) next.seats = Math.max(next.seats, room.seats.length)
    room.settings = next
    if (raw?.shuffle === true) {
      shuffle(room)
      room.settings.random = old.random
    } else if (next.random && !old.random) shuffle(room)
    if (room.version === 1 || RACE.some(k => room.settings[k] !== old[k]))
      for (const s of room.seats) if (s !== c.seat) s.ready = false
    room.touched = now()
    hold(room)
    tell(room)
  }
  // Updating a kit keeps the seat, profile and reconnect token.
  function garage(c, m) {
    const { room, seat } = c
    if (
      !features.garage ||
      !seat ||
      !room.private ||
      room.version !== 2 ||
      room.status !== 'lobby' ||
      !seat.back
    )
      return
    if (m.open === true) {
      if (room.deadline !== Infinity) return refuse(c, 'The countdown has already started.')
      seat.garage = true
      seat.ready = false
    } else if (seat.garage) {
      const fresh = who(c, m.player)
      if (fresh.player !== seat.player)
        return refuse(c, 'Your driver profile changed. Rejoin the room.')
      for (const k of ['loadout', 'sheet', 'paint', 'level', 'name', 'decal']) seat[k] = fresh[k]
      seat.garage = false
      seat.ready = room.host === seat
    } else return
    room.touched = now()
    tell(room)
  }
  /** Only the host starts a room. In rooms of today the others see it coming. */
  function launch(c, go) {
    const room = hosts(c)
    if (!room || !ready(c)) return
    if (room.version === 1) {
      if (room.seats.some(s => s !== c.seat && s.line && (!s.ready || !s.back)))
        return refuse(c, 'Wait until everybody is ready.')
      return start(room)
    }
    if (go && room.seats.some(s => s.line && s.garage))
      return refuse(c, 'A driver is in the garage.')
    if (go === room.deadline < Infinity) return
    if (!go) waitingForGrid.delete(room)
    room.deadline = go ? now() + HOLD : Infinity
    room.touched = now()
    tell(room)
  }
  const seatOf = (room, id) => room.seats.find(s => s.id === id && !s.left)
  /** The host sends somebody away. This room stays closed for them. */
  function kick(c, id) {
    const room = hosts(c)
    const seat = room?.version === 2 && seatOf(room, id)
    if (!seat || seat === c.seat) return
    const { line } = seat
    if (!line) room.seats.splice(room.seats.indexOf(seat), 1)
    else {
      room.banned.add(marked(line))
      leave(line, true)
      say(line, { op: 'online', message: 'The host took you out of the room.' })
    }
    tell(room)
  }
  function crown(c, id) {
    const room = hosts(c)
    const seat = room?.version === 2 && seatOf(room, id)
    if (!seat?.line || seat === c.seat) return
    room.host = seat
    seat.ready = true
    hold(room)
    tell(room)
  }
  /** The public room of a player that has a place for one more. */
  const roomFor = set => {
    const r = [...set].find(c => c.seat && c.room?.private && c.room.version === 2)?.room
    if (
      !r?.settings.listed ||
      here(r).length >= seatsOf(r) ||
      (r.status === 'racing' && !r.settings.late)
    )
      return null
    return { code: r.code, track: r.settings.track, listed: !!r.settings.listed }
  }
  /** Rooms that everybody may find. */
  const listed = () =>
    [...rooms.values()]
      .filter(r => r.private && r.version === 2 && r.settings.listed && r.host)
      .filter(r => here(r).length < seatsOf(r) && (r.status !== 'racing' || r.settings.late))
      .slice(-40)
      .map(r => {
        const { track, laps, rule, seats, grid, fill, parts } = r.settings
        return {
          code: r.code,
          host: { name: r.host.name, skin: r.host.loadout.skin, tag: r.host.tag },
          track,
          ...(track > 999 ? { circuit: label(track) } : {}),
          laps,
          rule,
          seats,
          grid: fill ? grid : 0,
          parts,
          people: here(r).length,
          racing: r.status === 'racing',
        }
      })
  /** Out of the results and back to the waiting room. */
  function back(room) {
    room.status = 'lobby'
    room.seats = here(room)
    room.seed = raceSeed()
    for (const s of room.seats) {
      s.back = false
      s.ready = s === room.host
    }
    if (room.settings.random) shuffle(room)
  }
  function rematch(c) {
    const { room, seat } = c
    if (!seat || room.status === 'racing') return
    if (!room.private) {
      if (!ready(c)) return
      const { settings } = room
      const raw = {
        name: seat.name,
        loadout: seat.loadout,
        vehicle: seat.vehicleInfo,
        level: seat.level,
        paint: seat.paint,
      }
      return quick(c, {
        settings,
        player: raw,
        ranked: room.ranked,
        rival: seat.rival,
        match: seat.search,
      })
    }
    if (room.status === 'over') back(room)
    seat.back = true
    room.touched = now()
    tell(room)
  }

  // ---- the vote for the next circuit, in public rooms ----
  // Nobody is pushed out of the results: the clock starts with the first vote, and
  // who has not voted by the end stays there and can still vote and follow later.
  function ballot(room) {
    const now = room.settings.track
    const people = room.seats.filter(s => s.line).map(s => s.player)
    const options = []
    while (options.length < 3) options.push(pick(people, [now, ...options]))
    // Somebody came for a circuit: it can be driven once more.
    for (const { wish } of room.seats)
      if (wish != null && !options.includes(wish)) options.push(wish)
    return { options, until: null }
  }
  const ANY = -1 // goes on with the others and does not mind where
  function vote(c, track) {
    const { room, seat } = c
    if (!seat || !room.ballot || room.status !== 'over' || !ready(c)) return
    seat.vote = room.ballot.options.includes(track) ? track : ANY
    room.ballot.until ??= now() + VOTE
    room.touched = now()
    tell(room)
  }
  const polls = ({ ballot: { options, until }, field }, seat) => ({
    options: options.map(track => (track > 999 ? { track, circuit: label(track) } : { track })),
    votes: field.map(s => s.vote ?? null), // one for each rover: a circuit, ANY or nothing yet
    mine: seat.vote ?? null,
    left: until === null ? null : Math.max(0, (until - now()) / 1000),
  })
  /** Count the votes. Those who voted wait together for the next race. */
  function count(room) {
    const { ballot } = room
    const stay = room.seats.filter(s => s.line && s.vote != null)
    ballot.until = null
    if (!stay.length) return
    const sum = id => stay.filter(s => s.vote === id).length
    const most = Math.max(...ballot.options.map(sum))
    const track = any(
      most ? ballot.options.filter(id => sum(id) === most) : ballot.options.slice(0, 3),
    )
    const next = open(2, {
      private: false,
      settings: { ...settingsOf({ track }, 2), fill: true, equal: false },
      wish: most ? track : null,
    })
    next.deadline = now() + NEXT
    for (const old of stay) {
      const c = old.line
      const seat = { ...old, ready: false, left: false, vote: null, rtt: c.rtt }
      Object.assign(old, { line: null, left: true, vote: null })
      sit(next, seat)
    }
    room.seats = room.seats.filter(s => !stay.includes(s))
    if (room.host && stay.includes(room.host)) pass(room)
    if (room.seats.some(s => s.line)) tell(room)
    else close(room)
    tell(next)
  }

  // Ephemeral lobby chat. Only seated drivers can post and receive it.
  // A room keeps at most 32 lines and nothing goes into the player database.
  let messages = 0
  function history(c) {
    const room = c.room
    if (features.chat && c.seat && room?.private && room.version === 2 && room.chat.length)
      say(c, { op: 'event', event: { type: 'chat', code: room.code, history: room.chat } })
  }
  function chat(c, raw, sticker) {
    if (sticker !== undefined) {
      const label = emoteName(sticker)
      if (!label) return
      raw = label
    }
    const { room, seat } = c
    if (
      !features.chat ||
      !room?.private ||
      room.version !== 2 ||
      !seat ||
      seat.left ||
      room.status !== 'lobby' ||
      typeof raw !== 'string'
    )
      return
    const text = raw
      .replace(/[\u0000-\u001f\u007f-\u009f\u200b\u202a-\u202e\u2066-\u2069]/gu, ' ')
      .trim()
      .replace(/\s+/gu, ' ')
    if (!text || [...text].length > 160) return
    if (!c.chatting(now()))
      return say(c, { op: 'event', event: { type: 'chat-limit', code: room.code } })
    const line = {
      id: ++messages,
      seat: seat.id,
      name: seat.name,
      tag: seat.tag,
      skin: seat.loadout.skin,
      text,
      ...(sticker ? { sticker } : {}),
    }
    room.chat.push(line)
    if (room.chat.length > 32) room.chat.shift()
    room.touched = now()
    const data = JSON.stringify({ op: 'event', event: { type: 'chat', code: room.code, line } })
    for (const s of room.seats) if (s.line && !s.left) put(s.line, data)
  }

  function react(c, k) {
    const { room, seat } = c
    if (!seat || !(whole(k, 0, 5, -1) >= 0) || now() - c.reacted < 1200) return
    c.reacted = now()
    const event = { type: 'react', player: list(room).indexOf(seat), seat: seat.id, k }
    for (const other of [...room.seats.map(s => s.line), ...room.watchers])
      if (other?.version === 2) say(other, { op: 'event', event })
  }

  // ---- the race ----
  /** A rover by the rules of a room: how much of the garage counts, and the tires. */
  function fit(from, { parts, tire, rule }) {
    if (parts !== 'stock' && parts !== 'light' && !tire && rule !== 'endless') return from
    const build = parts === 'stock' ? buildOf({ turbine: 1 }) : buildOf(from.build)
    if (parts === 'light') Object.assign(build, light(build))
    if (rule === 'endless') build.turbine ||= 1
    if (tire) build.tire = tire
    return tidy({ ...from, build })
  }
  /** Everybody who sees a race without a rover in it. */
  const audience = room => [
    ...room.watchers,
    ...room.seats.filter(s => s.line && !room.field.includes(s)).map(s => s.line),
  ]
  function start(room) {
    const { settings } = room
    const v2 = room.version === 2
    room.seats = room.seats.filter(s => s.line)
    if (!room.seats.length) return close(room)
    if (room.search && room.seats.length < 2) return tell(room)
    if (room.ranked && (room.seats.length < 2 || !room.seats.every(s => s.ready && s.player)))
      return tell(room)
    const people = room.seats
    const size = settings.fill ? Math.max(people.length, v2 ? settings.grid : GRID) : people.length
    if (
      gridLimit &&
      (activeRovers + size > gridLimit ||
        (waitingForGrid.size && waitingForGrid.values().next().value !== room))
    ) {
      // Hold whole grids in start order. No simulation, lost Elo or AI
      // substitution while waiting. Hosts may still cancel their start.
      if (!waitingForGrid.has(room)) {
        waitingForGrid.add(room)
        room.deadline = now()
        tell(room)
      }
      return
    }
    waitingForGrid.delete(room)
    if (!room.private && v2) {
      for (const s of people)
        if (s.player)
          lately.set(s.player, [settings.track, ...(lately.get(s.player) ?? [])].slice(0, 12))
      if (lately.size > 5000) lately.delete(lately.keys().next().value)
      // Bots as good as the people in the room. Newcomers get easy ones.
      const rating = mean(people, 'rating')
      settings.skill = people.every(s => s.played < 3) ? 0 : rating > 1200 ? 2 : 1
    }
    const { track, laps, skill, fill } = settings
    const { seed } = room
    const region = world.list[track]?.region ?? 0
    const circuit = track > 999 ? store.circuit(track) : null
    if (track > 999 && !circuit) return close(room, 'This circuit is not here any more.')
    const road = v2 ? world.track({ rules: RULES, track, plan: circuit?.plan }) : null
    const field = [...people]
    if (room.ranked && people.some(s => !validRover(store.progress, s)))
      return close(room, 'A driver’s garage changed. Sync and join again. No Elo changed.')
    const modules = v2 && (room.private || room.ranked) && settings.parts === 'own' && track <= 999
    for (const s of people)
      s.drives = !v2
        ? settings.equal
          ? classic({ skin: s.loadout.skin })
          : s.loadout
        : room.ranked
          ? rankedKit(s)
          : fit(settings.equal ? equal(s.loadout, road) : s.loadout, settings)
    if (!modules)
      for (const s of people)
        if (s.drives.build?.module) s.drives = { ...s.drives, build: withoutModule(s.drives.build) }
    // The bots are about as well equipped as the people.
    const mine = people[Math.floor(people.length / 2)].drives
    const grid = { count: (v2 ? settings.grid : GRID) - field.length }
    if (fill)
      for (let i = 1; i <= grid.count; i++) {
        const bot = rival({
          region,
          skill,
          k: v2 ? i : field.length,
          seed,
          old: !v2,
          track: road,
          mine,
          grid,
        })
        field.push({ bot: true, ...bot, ...(v2 ? { loadout: fit(bot.loadout, settings) } : {}) })
      }
    if (room.ranked) room.weights = room.offer.matrix
    room.field = field
    room.round = rounds = (rounds + 1) % 2 ** 31
    room.status = 'racing'
    room.reservedGrid = field.length
    activeRovers += field.length
    room.goAt = 0
    room.loadedCount = -1
    hold(room)
    room.limit = now() + LOADING
    room.desc = v2
      ? {
          rules: RULES,
          mode: 'race',
          track,
          laps,
          seed,
          skill,
          turbo: settings.turbo,
          items: { cells: settings.coins, nuts: false },
          ...(room.ranked
            ? { ranked: true, trims: field.map(s => s.setup?.frame ?? 'garage') }
            : room.search
              ? { quick: true }
              : {}),
          ...(modules && people.some(s => s.drives.build?.module) ? { modules: true } : {}),
          ...(settings.rule ? { rule: settings.rule } : {}),
          ...(settings.sky ? { sky: settings.sky } : {}),
          ...(circuit ? { plan: circuit.plan } : {}),
        }
      : { rules: CLASSIC, mode: 'race', track, laps, seed, skill }
    const parts = s => s.drives ?? s.loadout
    const round = room.round
    // A receipt belongs to one real start. Clients have no operation for
    // reporting online results, even after disconnecting at the finish.
    room.receipt = randomBytes(16).toString('hex')
    for (const s of people) {
      delete s.vehicle
      if (!s.player || !v2 || track > 999 || !store.progress.allowed(s.player, s.identity)) continue
      if (room.ranked) {
        if (s.vehicleInfo.rev) s.vehicle = s.vehicleInfo.id
      } else {
        const parked = store.progress.current(s.player)?.state.garage
        if (parked) s.vehicle = parked.current
      }
    }
    rank.track(room)
    const drivers = new Set(field)
    const on = {
      all(data) {
        if (room.round !== round) return
        // ws can write this one immutable view to every socket. No
        // per-recipient typed-array wrapping or temporary spectator lists.
        const packet = Buffer.from(data.buffer, data.byteOffset, data.byteLength)
        for (const s of field) if (s.line?.hearing) put(s.line, packet)
        for (const c of room.watchers) if (c.hearing) put(c, packet)
        for (const s of room.seats) if (s.line?.hearing && !drivers.has(s)) put(s.line, packet)
      },
      one(to, data) {
        const c = lines.get(to)
        if (!c || c.room !== room || room.round !== round) return
        put(c, data)
        c.hearing = true
      },
      bad(k) {
        const c = field[k]?.line
        if (c) cut(c, 1008, 'Not a message of this game.')
      },
      over: results => room.round === round && finish(room, results),
      crossed: (index, seconds) => {
        if (room.round === round) rank.reached(room, index, seconds)
      },
      lost: () => {
        if (room.round !== round) return
        rank.cancel(room)
        close(
          room,
          room.ranked
            ? 'Server cancelled the race. No Elo or penalty.'
            : 'The race was lost. Please start a new one.',
        )
      },
    }
    room.race = races.open(
      {
        desc: { ...room.desc, players: field.map(parts) },
        seats: field.map(s => ({ bot: !!s.bot, name: s.name, career: !!s.vehicle })),
        round: room.round,
        wire: room.version,
      },
      on,
    )
    totals.races++
    if (people.length > 1 && !room.private) totals.matches++
    for (const s of field) if (s.line) begin(room, s.line, s)
    for (const c of room.watchers) begin(room, c, null)
  }
  function begin(room, c, seat) {
    c.hearing = false
    if (seat) seat.loaded = false
    const { seed, skill } = room.desc
    const m = show(room, c, seat, {
      op: 'begin',
      wire: room.version,
      seed,
      skill,
      ...(room.version === 2 ? { desc: room.desc } : {}),
    })
    room.field.forEach((s, k) => {
      m.players[k].loadout = s.drives ?? s.loadout
      if (s.decal) m.players[k].decal = s.decal
    })
    say(c, m)
  }
  function hears(c, m) {
    const { room, seat } = c
    if (!room?.race || m.round !== room.round) return
    const from = whole(m.from, 0, 1e6, 0)
    const k = seat ? room.field.indexOf(seat) : -1
    room.race.welcome({ seat: k, to: c.id, from, resume: m.op === 'loaded' })
    if (m.op === 'sync') return
    if (seat) {
      seat.loaded = true
      if (room.goAt && seat.beforeGo && rank.active(room))
        return close(room, 'Connection lost before the start. No Elo changed.')
      rank.returned(room, seat)
    }
    if (room.goAt) {
      schedule(room, c)
      say(c, show(room, c, seat))
    } else ripe(room)
  }
  function ripe(room, report = false) {
    const people = room.field.filter(s => !s.bot && !s.left)
    if (!people.length || room.goAt) return
    const ready = people.reduce((n, s) => n + Number(!!s.line && !!s.loaded), 0)
    if (ready < people.length && now() < room.limit) {
      // Fan out one small counter on the room heartbeat, never a fresh
      // roster per loaded seat. A spectator doesn't hold up the grid.
      const stamp = ready * 64 + people.length
      if (report && room.version === 2 && room.loadedCount !== stamp) {
        room.loadedCount = stamp
        const status = { op: 'loading', round: room.round, loaded: ready, total: people.length }
        for (const s of people) if (s.line) say(s.line, status)
        for (const c of audience(room)) say(c, status)
      }
      return
    }
    if (!people.some(s => s.line)) return
    if (room.search && !room.ranked && ready < 2) {
      if (people.length >= 2 && now() < room.limit) return
      return close(room, 'Quick Play needs two connected drivers. Join the queue again.')
    }
    if (room.ranked && (people.length !== room.field.length || ready !== people.length)) {
      if (now() < room.limit) return
      return close(room, 'A driver could not load the race. No Elo changed.')
    }
    room.goAt = now() + COUNT
    room.race.go(room.goAt)
    for (const c of [...people.map(s => s.line), ...audience(room)]) if (c) schedule(room, c)
    tell(room) // now it counts down
  }
  const schedule = (room, c) =>
    say(c, {
      op: 'schedule',
      round: room.round,
      delay: Math.max(0, room.goAt - now()),
      at: room.goAt,
    })

  function finish(room, results) {
    releaseGrid(room)
    rank.finish(room, results)
    const { field, settings } = room
    room.race = null
    room.status = 'over'
    room.touched = now()
    const rows = results.map(r => ({
      player: r.index,
      place: r.place,
      time: r.finished || 0,
      bestLap: r.bestLap || 0,
    }))
    const v2 = room.version === 2
    if (v2) {
      const known = rows.filter(r => field[r.player].player)
      const pairs = []
      const helped = new Set(results.filter(r => r.helped).map(r => r.index))
      if (room.ranked) {
        // A disconnect followed by pilot assistance cannot win a ranked race.
        for (const r of results)
          if (helped.has(r.index) || field[r.index].forfeit) {
            r.finished = 0
            r.dnf = true
          }
        results.sort((a, b) => Number(b.finished > 0) - Number(a.finished > 0) || a.place - b.place)
        results.forEach((r, i) => {
          r.place = i + 1
          Object.assign(
            rows.find(row => row.player === r.index),
            { place: r.place, time: r.finished || 0 },
          )
        })
      }
      if (room.ranked) {
        const people = field.map(s => s.player)
        const drove = field.map((s, i) => {
          const r = results.find(row => row.index === i)
          return !!r?.finished || !!r?.competed
        })
        const times = field.map((_, i) => results.some(r => r.index === i && r.finished > 0))
        const matrix = room.weights.map((row, i) =>
          row.map((w, k) => (drove[i] && drove[k] && (times[i] || times[k]) ? w : 0)),
        )
        // rows is in finishing order. Use field indices for both maps.
        for (const r of known) {
          const i = r.player
          const w = matrix[i]
          r.weights = Object.fromEntries(w.map((v, k) => [people[k], v]))
          if (!w.some(Boolean)) {
            const compared =
              drove[i] && drove.some((active, k) => active && i !== k && (times[i] || times[k]))
            r.noElo = compared ? 'repeat' : 'inactive'
            r.reason = compared
              ? 'repeat'
              : !times.some(Boolean)
                ? 'noFinish'
                : !drove[i]
                  ? 'short'
                  : drove.filter(Boolean).length < 2
                    ? 'alone'
                    : 'noContest'
          } else if (!w.includes(1)) r.reduced = true
        }
        if (store.rivals) {
          for (let i = 0; i < field.length; i++)
            for (let k = 0; k < i; k++)
              if (drove[i] && drove[k] && (times[i] || times[k])) pairs.push([people[i], people[k]])
        } else rivals.count(people, matrix)
      }
      function career(r) {
        const s = field[r.player]
        const run = results.find(x => x.index === r.player)
        if (
          !run?.career ||
          (s.left && !s.completed) ||
          run.helped ||
          !s.vehicle ||
          !store.progress.allowed(s.player, s.identity)
        )
          return
        const other = results.find(x => x.place === 2)
        return {
          ref: room.receipt,
          run: {
            ...run.career,
            startDamage: s.drives?.damage ?? null,
            mode: 'online',
            ranked: !!room.ranked,
            track: settings.track,
            kind: s.drives?.kind ?? 'courier',
            vehicle: s.vehicle,
            laps: settings.laps,
            field: field.length,
            players: field.filter(x => !x.bot).length - 1,
            place: r.place,
            finished: r.time,
            bestLap: r.bestLap,
            out: run.out,
            margin: r.place === 1 && r.time && other?.finished ? other.finished - r.time : 0,
            metres: run.progress,
            nuts: [],
          },
        }
      }
      const after = store.finished({
        track: settings.track,
        ranked: room.ranked,
        grid: field.length,
        pairs,
        whole:
          !room.ranked &&
          settings.parts === 'own' &&
          !room.desc.modules &&
          !settings.rule &&
          !settings.sky &&
          !settings.tire &&
          settings.turbo &&
          settings.coins &&
          settings.laps === (world.list[settings.track]?.laps ?? 0),
        rows: known.map(r => ({
          player: field[r.player].player,
          career: career(r),
          // Who left the race has lost it, whatever the bot did afterwards.
          place:
            (field[r.player].left && !field[r.player].completed) || (room.ranked && !r.time)
              ? 99
              : r.place,
          time:
            helped.has(r.player) || (field[r.player].left && !field[r.player].completed)
              ? 0
              : r.time,
          rover: field[r.player].drives?.kind ?? field[r.player].loadout.kind,
          ...(r.weights ? { weights: r.weights } : {}),
        })),
      })
      // The internal id matrix stays on the server.
      for (const r of known) delete r.weights
      for (const run of results) delete run.career
      for (const a of after) {
        if (a.synced) changed(a.player, a.synced)
        const row = known.find(r => field[r.player].player === a.player)
        if (a.ranked)
          Object.assign(row, {
            before: a.before,
            after: a.after,
            elo: a.elo,
            rated: a.rated,
            division: division(a.after, a.rated),
          })
        const seat = field[row.player]
        seat.rating = a.after
        seat.played = a.rated
        renew(a.player)
      }
    }
    for (const c of [...field.map(s => s.line), ...audience(room)])
      if (c) say(c, { op: 'end', round: room.round, results, ...(v2 ? { rows } : {}) })
    for (const s of field) {
      s.back = false
      delete s.drives
    }
    room.seats = room.seats.filter(s => !s.left && (!room.ranked || !s.forfeit))
    for (const s of room.seats) s.vote = null
    if (v2 && !room.private && !room.ranked && !room.search && !closing) room.ballot = ballot(room)
    if (!room.seats.some(s => s.line)) return close(room)
    if (v2 && room.private) {
      room.last = {
        track: settings.track,
        ...(settings.track > 999 ? { circuit: label(settings.track) } : {}),
        rows: rows.map(({ player, place, time }) => ({
          name: field[player].name,
          tag: field[player].tag,
          skin: field[player].loadout.skin,
          bot: !!field[player].bot,
          place,
          time,
        })),
      }
      // The room is open again at once. Who looks at the results comes back later.
      back(room)
    }
    tell(room)
  }

  // ---- time ----
  /** Call a few times a second. */
  // Send counts only to compatible pages in the menus. Never disclose a
  // driver's identity, unlisted room, code, or a bot as a prospective match.
  let activityAt = -Infinity
  function activity(time) {
    if (!features.matchmaking || time - activityAt < 1000) return
    activityAt = time
    const drivers = new Set()
    let looking = 0,
      queued = 0,
      casual = 0,
      racing = 0,
      open = 0
    for (const c of lines.values()) {
      if (!c.same) continue
      // A second tab or a linked phone is the same driver. Before a
      // profile is registered the connection may still have a device id.
      drivers.add(c.player?.id ?? (c.key ? c.key.toString('hex') : c))
      const r = c.room
      if (!r || !c.seat) continue
      if (!r.private && r.status === 'lobby' && r.seats.length < GRID) {
        looking++
        if (r.ranked && r.searching) queued++
        if (!r.ranked && r.searching) casual++
      }
      if (r.status === 'racing' && r.field.includes(c.seat)) racing++
    }
    for (const r of rooms.values())
      if (
        r.private &&
        r.settings.listed &&
        r.host &&
        here(r).length < seatsOf(r) &&
        (r.status !== 'racing' || r.settings.late)
      )
        open++
    const data = JSON.stringify({
      op: 'event',
      event: { type: 'activity', online: drivers.size, looking, queued, casual, racing, open },
    })
    for (const c of lines.values()) {
      if (!c.same || c.room || c.activity === data) continue
      c.activity = data
      put(c, data)
    }
  }

  function step() {
    const time = now()
    if (time - setHour.at > 36e5) setHour()
    gather(1)
    gather(2)
    matchWaiting(time)
    rivals.sweep?.()
    rank.sweep()
    activity(time)
    daily.step(time)
    asks?.devices?.sweep()
    asks?.progress?.sweep()
    invites?.sweep()
    for (const room of [...rooms.values()]) {
      if (room.status === 'racing') {
        if (room.ranked && room.goAt && time >= room.goAt && room.field.some(s => s.beforeGo)) {
          close(room, 'A driver disconnected before the start. No Elo changed.')
          continue
        }
        if (!room.goAt) ripe(room, true)
        // Nobody is left to see the end of it.
        if (
          !rank.pending(room) &&
          !room.field.some(s => s.line || (s.away && !s.left && time - s.away < GRACE))
        )
          close(room)
        continue
      }
      const lost = room.seats.filter(s => !s.line && time - s.away > GRACE)
      if (lost.length) {
        room.seats = room.seats.filter(s => !lost.includes(s))
        if (!room.seats.includes(room.host)) pass(room)
        tell(room)
      }
      if (room.ballot?.until) {
        const there = room.seats.filter(s => s.line)
        if (there.every(s => s.vote != null))
          room.ballot.until = Math.min(room.ballot.until, time + VOTED)
        if (time >= room.ballot.until) {
          count(room)
          continue
        }
      }
      if (!room.seats.length) close(room)
      else if (room.ranked && room.status === 'lobby' && room.confirming && time >= room.deadline) {
        for (const s of [...room.seats]) {
          if (!s.line || s.ready) continue
          const c = s.line
          leave(c, true)
          say(c, { op: 'online', message: 'You missed the ready check. No Elo changed.' })
        }
        if (room.seats.length) tell(room)
        else close(room)
      } else if (time - room.touched > IDLE && !(room.search && room.status === 'lobby'))
        close(room, 'The room closed because nothing happened.')
      else if (!room.private && room.status === 'lobby' && time >= room.deadline) start(room)
      else if (room.private && room.version === 1 && waitingForGrid.has(room)) start(room)
      else if (room.private && room.version === 2 && room.status === 'lobby') {
        if (time >= room.deadline) start(room)
        else if (time - room.pinged > PINGS && room.seats.length > 1) {
          room.pinged = time
          const pings = room.seats.flatMap(s => (s.line ? [[s.id, Math.round(s.line.rtt)]] : []))
          const event = { type: 'pings', pings }
          for (const c of [...room.seats.map(s => s.line), ...room.watchers])
            if (c) say(c, { op: 'event', event })
        }
      }
    }
  }

  return {
    connect,
    step,
    need,
    renew,
    changed,
    // A card can be open on top of several leaderboard portraits. Forget
    // the oldest one explicitly before evicting its revocation subscription.
    seenWrap(c, stamp) {
      const seen = (c.previews ??= new Set())
      seen.delete(stamp)
      if (seen.size >= 32) {
        const prior = seen.values().next().value
        seen.delete(prior)
        say(c, { op: 'event', event: { type: 'wrap-removed', stamp: prior } })
      }
      seen.add(stamp)
    },
    // Only a socket which fetched this edition learns that it was removed.
    social(id, reason = '', from = '') {
      const lines = people.get(id)
      if (!lines?.size) return
      const requests = store.pendingCount(id),
        challenges = store.maps.unread(id)
      for (const c of lines)
        if (c.version === 2 && c.same && c.open)
          say(c, { op: 'event', event: { type: 'social', reason, requests, challenges, from } })
    },
    withdraw(stamp, viewer) {
      if (!stamp) return
      for (const c of viewer ? (people.get(viewer) ?? []) : lines.values())
        if (c.previews?.delete(stamp)) {
          say(c, { op: 'event', event: { type: 'wrap-removed', stamp } })
        }
    },
    know: (c, id) => {
      know(c, store.byId(id))
      renew(id)
    },
    me,
    totals,
    invites,
    most,
    listed,
    dayCount: daily.count,
    /** Where a friend is: null when away. */
    where(id) {
      const set = people.get(id)
      if (!set) return null
      const room = [...set].find(c => c.room?.status === 'racing')?.room
      return { circuit: room ? room.settings.track : null, room: roomFor(set) }
    },
    /** No new races. Running ones may end. */
    close() {
      closing = true
      for (const room of [...rooms.values()])
        if (room.status !== 'racing') close(room, 'The server starts again in a moment.')
    },
    cutAll() {
      for (const c of [...lines.values()]) {
        c.wire.close(1012, 'The server starts again.')
        gone(c)
      }
    },
    get closing() {
      return closing
    },
    get rooms() {
      return rooms
    },
    get online() {
      return lines.size
    },
    get activeRovers() {
      return activeRovers
    },
    get waitingForGrid() {
      return waitingForGrid.size
    },
    get running() {
      return [...rooms.values()].filter(r => r.status === 'racing').length
    },
  }
}
