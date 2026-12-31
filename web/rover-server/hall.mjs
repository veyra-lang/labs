// Rooms and matchmaking. No sockets and no clocks of its own in here: the
// server passes messages in, tests can run hours in a second.
//
// A quick match looks for the waiting room with the closest rating and delay.
// The longer somebody waits, the further it looks, and rooms that fit are put
// together. After SOLO seconds bots take the free places: nobody waits longer
// than LONG. Players of the first page (protocol 1) meet only each other, their
// race has the old rules.
import { createHash, randomBytes, randomInt } from 'node:crypto'
import { CLASSIC, RULES, classic, equal, loadout as tidy, rival } from '../rover-pack/arena.mjs'
import { calm } from './names.mjs'
import { decal } from './picture.mjs'
import { letters } from './store.mjs'

export const GRID = 6
export const SOLO = 8000
export const LONG = 10000
const COUNT = 3000 // the countdown
const LOADING = 15000 // then the race starts without the slowest
const GRACE = 20000 // a lost player keeps the place
const IDLE = 10 * 60000 // a room where nothing happens closes
const WATCHERS = 8
const BUFFER = 1 << 20 // a line that is so far behind is cut

// Letters and digits that nobody mixes up: the page asks for five of A-Z, 2-9.
const isCode = v => typeof v === 'string' && /^[A-Z2-9]{5}$/.test(v)
export const isKey = v => typeof v === 'string' && /^[A-Za-z0-9_-]{32,64}$/.test(v)
export const hashOf = text => createHash('sha256').update(text).digest()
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
  now,
  paint = null, // checkPaint() of the pack
  random = Math.random,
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
  const totals = { races: 0, matches: 0, refused: 0 }

  // ---- lines ----
  /** line: { send(data), close(code, text), late: bytes that still wait } */
  function connect(wire, { address = '' } = {}) {
    const c = {
      id: ++serial,
      wire,
      address,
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
      reacted: -1e9,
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
    know(c, null)
    const { room, seat } = c
    if (!room) return
    c.room = c.seat = null
    if (!seat) room.watchers.delete(c)
    else {
      seat.line = null
      seat.away = now()
      if (room.host === seat && room.status !== 'racing') pass(room)
    }
    tell(room)
  }
  /** Which player is on this line. */
  function know(c, player) {
    if (c.player && c.player.id !== player?.id) {
      const set = people.get(c.player.id)
      set?.delete(c)
      if (set && !set.size) people.delete(c.player.id)
    }
    c.player = player
    if (!player) return
    if (!people.has(player.id)) people.set(player.id, new Set())
    people.get(player.id).add(c)
  }
  const me = p => p && { id: p.id, tag: p.tag, name: p.name, skin: p.skin }
  /** The player changed: tell every line of the same player. */
  function renew(id) {
    const player = store.byId(id)
    for (const c of [...(people.get(id) ?? [])]) {
      know(c, player)
      say(c, { op: 'event', event: { type: 'me', me: me(player) } })
    }
  }
  const made = new Map() // address -> new players in this hour. Only in memory.
  /** The player of this line. Made on the first need, not on the first visit. */
  function need(c) {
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

  function message(c, data) {
    const time = now()
    const size = typeof data === 'string' ? Buffer.byteLength(data) : data.byteLength
    if (!c.bytes(time, size)) return cut(c, 1008, 'Too much data.')
    if (typeof data !== 'string') {
      if (!c.data(time)) return cut(c, 1008, 'Too many messages.')
      const { room, seat } = c
      if (room?.race && seat && size < 4096) room.race.take(room.field.indexOf(seat), data)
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
    const { room, seat } = c
    switch (m.op) {
      case 'ping':
        if (Number.isFinite(m.rtt)) c.rtt = Math.max(0, Math.min(2000, m.rtt))
        return say(c, { op: 'pong', stamp: m.stamp, now: time, online: lines.size })
      case 'speak':
        return speak(c, m)
      case 'paint':
        return hand(c, m.id)
      case 'ask':
        return void question(c, m)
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
      case 'ready':
        if (!seat || room.status !== 'lobby') return
        seat.ready = !!m.value
        return tell(room)
      case 'configure':
        return configure(c, m.settings)
      case 'start':
        return launch(c)
      case 'rematch':
        return rematch(c)
      case 'react':
        return react(c, m.k)
    }
  }

  function speak(c, m) {
    if (m.protocol !== 2 || protocol < 2) return
    c.version = 2
    c.same = m.rules === RULES && (m.print ?? '') === print
    c.hint = { name: m.name, skin: whole(m.skin, 0, 7, 0) }
    if (isKey(m.key)) {
      c.key = hashOf(m.key)
      know(c, store.byKey(c.key))
    }
    say(c, {
      op: 'ready',
      features: c.same ? features : {},
      rules: RULES,
      online: lines.size,
      me: me(c.player),
    })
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
    return {
      line: c,
      player: player?.id ?? 0,
      tag: player?.tag,
      name: player?.name ?? calm(from.name),
      level: whole(from.level, 1, 999, undefined),
      rating: player?.rating ?? 1000,
      played: player?.rated ?? 0,
      rtt: c.rtt,
      loadout: parts,
      decal: from.shareDecal ? decal(from.decal) : null,
      ...dressed(fresh && paint && from.paint ? paint(from.paint) : null),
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
      if (room.status !== 'racing') room.seats.splice(room.seats.indexOf(seat), 1)
      if (room.host === seat) pass(room)
    }
    if (!quiet) tell(room)
  }
  const pass = room => (room.host = room.seats.find(s => s.line) ?? null)

  function open(c, { private: closed, settings }) {
    let code
    do code = letters(5)
    while (rooms.has(code))
    const room = {
      code,
      private: closed,
      version: c.version,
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
    }
    rooms.set(code, room)
    return room
  }
  function close(room, text) {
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
        loadout: s.loadout,
        paint: s.sheet,
        bot: !!s.bot,
        ready: s.bot || (s.ready && s.back !== false),
        connected: s.bot || (!!s.line && s.back !== false),
      })),
      spectators: room.watchers.size,
      ...settings,
      wait: room.private ? 0 : Math.max(0, (room.deadline - now()) / 1000),
      ...extra,
    }
  }
  function tell(room) {
    if (!rooms.has(room.code)) return
    for (const s of room.seats) if (s.line) say(s.line, show(room, s.line, s))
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
    // The last rover wins: only where the road is good for it, with its own laps.
    const rule = from.rule === undefined ? usual.rule : from.rule
    if (rule === 'survival' && version === 2 && Object.hasOwn(world.survival ?? {}, track))
      return {
        ...settingsOf({ ...from, rule: null }, version, usual),
        rule,
        laps: world.survival[track],
      }
    return {
      track,
      laps: whole(from.laps, 1, 9, track === usual.track ? (usual.laps ?? laps) : laps),
      skill: whole(from.skill, 0, 2, usual.skill ?? 1),
      fill: flag(from.fill, usual.fill ?? true),
      equal: flag(from.equal, usual.equal ?? false),
    }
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
  const patience = room => 1.5 + (now() - room.born) / 2000
  const twice = (a, b) => a.some(s => s.player && b.some(t => t.player === s.player))
  const waiting = version =>
    [...rooms.values()].filter(
      r => !r.private && r.status === 'lobby' && r.version === version && r.seats.length < GRID,
    )

  function quick(c, m) {
    if (!ready(c)) return
    leave(c)
    const seat = who(c, m.player)
    seat.decal = null // strangers never see each other's pictures
    if (seat.paint) seat.paint = { ...seat.paint, pics: [] }
    let best = null
    for (const room of waiting(c.version)) {
      const fit = cost(room.seats, [seat])
      if (fit > patience(room) || twice(room.seats, [seat])) continue
      if (!best || fit < best.fit) best = { room, fit }
    }
    const room =
      best?.room ??
      open(c, {
        private: false,
        settings: { ...settingsOf(m.settings, c.version), fill: true, equal: false },
      })
    if (!best && c.version === 2) {
      room.settings.track = pick([seat])
      room.settings.laps = world.list[room.settings.track].laps
    }
    sit(room, seat)
    soon(room)
    tell(room)
  }
  // The clock of a waiting room: a full grid starts at once, and somebody who
  // came in the last moment still sees who is there.
  function soon(room) {
    const time = now()
    if (room.seats.length >= GRID) room.deadline = Math.min(room.deadline, time + 1500)
    else
      room.deadline = Math.min(room.born + LONG, Math.max(room.deadline, time + 2500), time + SOLO)
  }
  const lately = new Map() // player -> the last circuits of quick matches
  function pick(seats) {
    const had = new Set(seats.flatMap(s => lately.get(s.player) ?? []))
    const free = world.list.map(t => t.id).filter(id => !had.has(id))
    const from = free.length ? free : world.list.map(t => t.id)
    return from[Math.floor(random() * from.length)]
  }
  /** Put two waiting rooms together. */
  function merge(into, from) {
    into.born = Math.min(into.born, from.born)
    for (const seat of from.seats.splice(0)) {
      into.seats.push(seat)
      if (seat.line) seat.line.room = into
    }
    rooms.delete(from.code)
    soon(into)
    tell(into)
  }
  function gather(version) {
    const list = waiting(version).sort((a, b) => a.born - b.born)
    for (const a of list)
      for (const b of list) {
        if (a === b || !a.seats.length || !b.seats.length) continue
        if (!rooms.has(a.code) || !rooms.has(b.code)) continue
        if (a.seats.length + b.seats.length > GRID || twice(a.seats, b.seats)) continue
        // In the last second better anybody than bots.
        const late = Math.min(a.deadline, b.deadline) - now() < 1000
        if (cost(a.seats, b.seats) <= (late ? 12 : patience(a))) merge(a, b)
      }
  }

  function create(c, m) {
    if (!ready(c)) return
    leave(c)
    const seat = who(c, m.player)
    const room = open(c, { private: true, settings: settingsOf(m.settings, c.version) })
    seat.ready = true
    sit(room, seat)
    tell(room)
  }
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
    if (m.op === 'watch') {
      if (room.watchers.size >= WATCHERS) return refuse(c, 'There is no more room to watch.')
      leave(c)
      room.watchers.add(c)
      c.room = room
      c.hearing = false
      if (room.status === 'racing') return begin(room, c, null)
      return say(c, show(room, c, null))
    }
    if (room.status === 'racing') return refuse(c, 'The race is on. Try again after it.')
    if (room.seats.length >= GRID) return refuse(c, 'This room is full.')
    leave(c)
    const seat = who(c, m.player)
    if (twice(room.seats, [seat])) seat.player = 0
    if (room.status === 'over') back(room)
    sit(room, seat)
    tell(room)
  }
  function resume(c, token) {
    if (typeof token === 'string')
      for (const room of rooms.values()) {
        const seat = room.seats.find(s => s.token === token)
        if (!seat || seat.left) continue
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
        if (room.status === 'racing') begin(room, c, seat)
        return
      }
    say(c, { op: 'online', message: 'Your place in this race is gone.' })
  }
  function configure(c, raw) {
    const { room, seat } = c
    if (!seat || !room.private || room.host !== seat || room.status !== 'lobby') return
    room.settings = settingsOf(raw, room.version, room.settings)
    for (const s of room.seats) if (s !== seat) s.ready = false
    room.touched = now()
    tell(room)
  }
  function launch(c) {
    const { room, seat } = c
    if (!seat || !room.private || room.host !== seat || room.status !== 'lobby') return
    if (!ready(c)) return
    if (room.seats.some(s => s !== seat && s.line && (!s.ready || !s.back)))
      return refuse(c, 'Wait until everybody is ready.')
    start(room)
  }
  /** Out of the results and back to the waiting room. */
  function back(room) {
    room.status = 'lobby'
    room.seats = room.seats.filter(s => !s.left)
    for (const s of room.seats) {
      s.back = false
      s.ready = s === room.host
    }
  }
  function rematch(c) {
    const { room, seat } = c
    if (!seat || room.status === 'racing') return
    if (!room.private) {
      if (!ready(c)) return
      const { settings } = room
      const raw = { name: seat.name, loadout: seat.loadout, level: seat.level, paint: seat.paint }
      return quick(c, { settings, player: raw })
    }
    if (room.status === 'over') back(room)
    seat.back = true
    room.touched = now()
    tell(room)
  }
  function react(c, k) {
    const { room, seat } = c
    if (!seat || !(whole(k, 0, 5, -1) >= 0) || now() - c.reacted < 1200) return
    c.reacted = now()
    const event = { type: 'react', player: list(room).indexOf(seat), k }
    for (const other of [...room.seats.map(s => s.line), ...room.watchers])
      if (other?.version === 2) say(other, { op: 'event', event })
  }

  // ---- the race ----
  function start(room) {
    const { settings } = room
    const v2 = room.version === 2
    room.seats = room.seats.filter(s => s.line)
    if (!room.seats.length) return close(room)
    const people = room.seats
    if (!room.private && v2) {
      settings.track = pick(people)
      settings.laps = world.list[settings.track].laps
      for (const s of people)
        if (s.player)
          lately.set(s.player, [settings.track, ...(lately.get(s.player) ?? [])].slice(0, 12))
      if (lately.size > 5000) lately.delete(lately.keys().next().value)
      // Bots as good as the people in the room. Newcomers get easy ones.
      const rating = mean(people, 'rating')
      settings.skill = people.every(s => s.played < 3) ? 0 : rating > 1200 ? 2 : 1
    }
    const { track, laps, skill, fill } = settings
    const seed = 1 + randomInt(2 ** 31 - 2)
    const region = world.list[track]?.region ?? 0
    const circuit = track > 999 ? store.circuit(track) : null
    const road = v2 ? world.track({ rules: RULES, track, plan: circuit?.plan }) : null
    const field = [...people]
    for (const s of people)
      s.drives = !settings.equal
        ? s.loadout
        : v2
          ? equal(s.loadout, road)
          : classic({ skin: s.loadout.skin })
    // The bots are about as well equipped as the people.
    const mine = people[Math.floor(people.length / 2)].drives
    if (fill)
      for (let k = field.length; k < GRID; k++)
        field.push({
          bot: true,
          ...rival({ region, skill, k, seed, old: !v2, track: road, mine }),
        })
    room.field = field
    room.round = rounds = (rounds + 1) % 2 ** 31
    room.status = 'racing'
    room.goAt = 0
    room.limit = now() + LOADING
    room.desc = v2
      ? {
          rules: RULES,
          mode: 'race',
          track,
          laps,
          seed,
          skill,
          turbo: true,
          items: { cells: true, nuts: false },
          ...(settings.rule ? { rule: settings.rule } : {}),
          ...(circuit ? { plan: circuit.plan } : {}),
        }
      : { rules: CLASSIC, mode: 'race', track, laps, seed, skill }
    const parts = s => s.drives ?? s.loadout
    const round = room.round
    const on = {
      all(data) {
        if (room.round !== round) return
        for (const s of field) if (s.line?.hearing) put(s.line, data)
        for (const c of room.watchers) if (c.hearing) put(c, data)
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
      lost: () => close(room, 'The race was lost. Please start a new one.'),
    }
    room.race = races.open(
      {
        desc: { ...room.desc, players: field.map(parts) },
        seats: field.map(s => ({ bot: !!s.bot, name: s.name })),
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
    if (seat) seat.loaded = true
    if (room.goAt) {
      schedule(room, c)
      say(c, show(room, c, seat))
    } else ripe(room)
  }
  function ripe(room) {
    const people = room.field.filter(s => s.line)
    if (!people.length || room.goAt) return
    if (!people.every(s => s.loaded) && now() < room.limit) return
    room.goAt = now() + COUNT
    room.race.go(room.goAt)
    for (const c of [...people.map(s => s.line), ...room.watchers]) schedule(room, c)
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
      const helped = new Set(results.filter(r => r.helped).map(r => r.index))
      const after = store.finished({
        track: settings.track,
        whole:
          !settings.equal &&
          !settings.rule &&
          settings.laps === (world.list[settings.track]?.laps ?? 0),
        rows: known.map(r => ({
          player: field[r.player].player,
          // Who left the race has lost it, whatever the bot did afterwards.
          place: field[r.player].left ? 9 : r.place,
          time: helped.has(r.player) ? 0 : r.time,
          rover: field[r.player].loadout.kind,
        })),
      })
      for (const a of after) {
        const row = known.find(r => field[r.player].player === a.player)
        Object.assign(row, { before: a.before, after: a.after })
        const seat = field[row.player]
        seat.rating = a.after
        seat.played++
        for (const c of people.get(a.player) ?? []) c.player = store.byId(a.player)
      }
    }
    for (const c of [...field.map(s => s.line), ...room.watchers])
      if (c) say(c, { op: 'end', round: room.round, results, ...(v2 ? { rows } : {}) })
    for (const s of field) {
      s.back = false
      delete s.drives
    }
    room.seats = room.seats.filter(s => !s.left)
    if (!room.seats.some(s => s.line)) close(room)
    else tell(room)
  }

  // ---- time ----
  /** Call a few times a second. */
  function step() {
    const time = now()
    if (time - setHour.at > 36e5) setHour()
    gather(1)
    gather(2)
    for (const room of [...rooms.values()]) {
      if (room.status === 'racing') {
        if (!room.goAt) ripe(room)
        // Nobody is left to see the end of it.
        if (!room.field.some(s => s.line || (s.away && !s.left && time - s.away < GRACE)))
          close(room)
        continue
      }
      const lost = room.seats.filter(s => !s.line && time - s.away > GRACE)
      if (lost.length) {
        room.seats = room.seats.filter(s => !lost.includes(s))
        if (!room.seats.includes(room.host)) pass(room)
        tell(room)
      }
      if (!room.seats.length) close(room)
      else if (time - room.touched > IDLE) close(room, 'The room closed because nothing happened.')
      else if (!room.private && room.status === 'lobby' && time >= room.deadline) start(room)
    }
  }

  return {
    connect,
    step,
    need,
    renew,
    know: (c, id) => {
      know(c, store.byId(id))
      renew(id)
    },
    me,
    totals,
    /** Where a friend is: null when away. */
    where(id) {
      const set = people.get(id)
      if (!set) return null
      const room = [...set].find(c => c.room?.status === 'racing')?.room
      return { circuit: room ? room.settings.track : null }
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
    get running() {
      return [...rooms.values()].filter(r => r.status === 'racing').length
    },
  }
}
