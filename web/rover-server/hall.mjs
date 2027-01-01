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
import { SKIES } from '../rover-pack/calendar.mjs'
import { steps } from '../rover-pack/rivals.mjs'
import { LINES, TIRES, tidy as buildOf } from '../rover-pack/upgrades.mjs'
import { calm } from './names.mjs'
import { decal } from './picture.mjs'
import { division, letters } from './store.mjs'

export const GRID = 6
export const SOLO = 8000
export const LONG = 10000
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
  now,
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
      id: ++marks,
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
  /** The place of the host goes to who has been here longest. */
  function pass(room) {
    room.host = room.seats.find(s => s.line && !s.left) ?? null
    hold(room)
  }
  /** Call the start of a private room off. */
  const hold = room => room.private && (room.deadline = Infinity)

  /** `wish`: people chose the circuit of this room, so nobody may change it. */
  function open(version, { private: closed, settings, wish = null }) {
    let code
    do code = letters(5)
    while (rooms.has(code))
    const room = {
      code,
      private: closed,
      version,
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
        ...(room.version === 2 && !s.bot
          ? {
              id: s.id,
              rating: s.played ? Math.round(s.rating) : undefined,
              division: division(s.rating, s.played) ?? undefined,
              ping: s.line ? Math.round(s.line.rtt) : undefined,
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
      if (c) labels.set(id, { id, name: c.name, by: c.by.name, region: c.region })
    }
    return labels.get(id) ?? null
  }
  function tell(room) {
    if (!rooms.has(room.code)) return
    if (!room.private && room.status === 'lobby') matchClock(room)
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
    const was = track === usual.track && usual.rule !== 'survival' ? (usual.laps ?? laps) : laps
    const out = {
      track,
      laps: whole(from.laps, 1, 9, was),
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
        r.version === version &&
        r.seats.length < GRID &&
        r.seats.some(s => s.line),
    )

  function quick(c, m) {
    if (!ready(c)) return
    const wish = c.version === 2 && m.wish !== undefined ? m.wish : null
    if (wish !== null && !isTrack(wish, 2)) return refuse(c, 'This circuit is not here any more.')
    leave(c)
    const seat = who(c, m.player)
    seat.wish = wish
    seat.rival = c.version === 2 && m.rival === true
    seat.decal = null // strangers never see each other's pictures
    if (seat.paint) seat.paint = { ...seat.paint, pics: [] }
    let best = null
    for (const room of waiting(c.version)) {
      if (wish !== null && room.settings.track !== wish) continue
      const fit = cost(room.seats, [seat])
      if (fit > patience(room) * (wish === null ? 1 : SAME) || twice(room.seats, [seat])) continue
      // Prefer an older, populated grid when the connection and rating are close.
      const score = fit - Math.min(1, (now() - room.born) / 8000) - 0.1 * room.seats.length
      if (!best || score < best.score) best = { room, score }
    }
    const room = best?.room ?? open(c.version, { private: false, settings: fresh(c, m, wish) })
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
      into.seats.push(seat)
      if (seat.line) seat.line.room = into
    }
    rooms.delete(from.code)
    soon(into)
    tell(into)
  }
  function gather(version) {
    const list = waiting(version).sort((a, b) => a.born - b.born)
    const fits = (a, b) => a.wish === null || b.wish === null || a.wish === b.wish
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
            if (!a.seats.length || a.seats.length >= GRID) break
          }
        }
      }
  }

  function create(c, m) {
    if (!ready(c)) return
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
    const racing = room.status === 'racing'
    if (racing && !room.settings.late) return refuse(c, 'The race is on. Try again after it.')
    if (here(room).length >= seatsOf(room)) return refuse(c, 'This room is full.')
    leave(c)
    const seat = who(c, m.player)
    if (twice(room.seats, [seat])) seat.player = 0
    if (room.status === 'over') back(room)
    sit(room, seat)
    tell(room)
    if (racing) begin(room, c, seat)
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
    if (next.random && !old.random) shuffle(room)
    if (room.version === 1 || RACE.some(k => room.settings[k] !== old[k]))
      for (const s of room.seats) if (s !== c.seat) s.ready = false
    room.touched = now()
    hold(room)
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
    if (go === room.deadline < Infinity) return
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
          host: { name: r.host.name, skin: r.host.loadout.skin },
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
      const raw = { name: seat.name, loadout: seat.loadout, level: seat.level, paint: seat.paint }
      return quick(c, { settings, player: raw })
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
    const people = room.seats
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
    for (const s of people)
      s.drives = !v2
        ? settings.equal
          ? classic({ skin: s.loadout.skin })
          : s.loadout
        : fit(settings.equal ? equal(s.loadout, road) : s.loadout, settings)
    // The bots are about as well equipped as the people.
    const mine = people[Math.floor(people.length / 2)].drives
    if (fill)
      for (let k = field.length; k < (v2 ? settings.grid : GRID); k++) {
        const bot = rival({ region, skill, k, seed, old: !v2, track: road, mine })
        field.push({ bot: true, ...bot, ...(v2 ? { loadout: fit(bot.loadout, settings) } : {}) })
      }
    room.field = field
    room.round = rounds = (rounds + 1) % 2 ** 31
    room.status = 'racing'
    room.goAt = 0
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
          ...(settings.rule ? { rule: settings.rule } : {}),
          ...(settings.sky ? { sky: settings.sky } : {}),
          ...(circuit ? { plan: circuit.plan } : {}),
        }
      : { rules: CLASSIC, mode: 'race', track, laps, seed, skill }
    const parts = s => s.drives ?? s.loadout
    const round = room.round
    const on = {
      all(data) {
        if (room.round !== round) return
        for (const s of field) if (s.line?.hearing) put(s.line, data)
        for (const c of audience(room)) if (c.hearing) put(c, data)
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
    for (const c of [...people.map(s => s.line), ...audience(room)]) schedule(room, c)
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
          settings.parts === 'own' &&
          !settings.rule &&
          !settings.sky &&
          !settings.tire &&
          settings.turbo &&
          settings.coins &&
          settings.laps === (world.list[settings.track]?.laps ?? 0),
        rows: known.map(r => ({
          player: field[r.player].player,
          // Who left the race has lost it, whatever the bot did afterwards.
          place: field[r.player].left ? 99 : r.place,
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
    for (const c of [...field.map(s => s.line), ...audience(room)])
      if (c) say(c, { op: 'end', round: room.round, results, ...(v2 ? { rows } : {}) })
    for (const s of field) {
      s.back = false
      delete s.drives
    }
    room.seats = room.seats.filter(s => !s.left)
    for (const s of room.seats) s.vote = null
    if (v2 && !room.private && !closing) room.ballot = ballot(room)
    if (!room.seats.some(s => s.line)) return close(room)
    if (v2 && room.private) {
      room.last = {
        track: settings.track,
        ...(settings.track > 999 ? { circuit: label(settings.track) } : {}),
        rows: rows.map(({ player, place, time }) => ({
          name: field[player].name,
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
    let looking = 0,
      racing = 0,
      online = 0,
      open = 0
    for (const c of lines.values()) {
      if (!c.same) continue
      online++
      const r = c.room
      if (!r || !c.seat) continue
      if (!r.private && r.status === 'lobby' && r.seats.length < GRID) looking++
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
      event: { type: 'activity', online, looking, racing, open },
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
    activity(time)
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
      else if (time - room.touched > IDLE) close(room, 'The room closed because nothing happened.')
      else if (!room.private && room.status === 'lobby' && time >= room.deadline) start(room)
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
    know: (c, id) => {
      know(c, store.byId(id))
      renew(id)
    },
    me,
    totals,
    most,
    listed,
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
    get running() {
      return [...rooms.values()].filter(r => r.status === 'racing').length
    },
  }
}
