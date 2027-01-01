// The connection to the rally server: rooms, the race and questions.
//
// It speaks protocol 1, which the server of the published game knows, and
// protocol 2 of web/rover-server. The server says in its first message what it
// can do. `link` keeps the shape of the old client, so the lobby and the race
// screen of the game work with it unchanged.
import {
  BOT,
  FRAME,
  HZ,
  LIMIT,
  REST,
  checkOf,
  coarse,
  input1,
  pack,
  putSpan,
  reader,
  takeSpan,
  unpack,
  writer,
} from './wire.mjs'
import { CLASSIC, RULES, classic, loadout as tidy } from './arena.mjs'
import { play } from './play.mjs'
import { delivery } from './delivery.mjs'
import { clock1, clock2 } from './clock.mjs'

const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const nothing = () => {}
// Below the drift threshold. Release before stopping, since holding the
// brake at walking speed is also the command to go into reverse.
const MENU_BRAKE = coarse(pack({ brake: 0.45 }))
const FIRST = ['track', 'laps', 'skill', 'fill', 'equal'] // what the first server knows of a room
const SETTINGS = [
  ...FIRST,
  'rule',
  'parts',
  'tire',
  'turbo',
  'coins',
  'sky',
  'seats',
  'grid',
  'late',
  'listed',
  'random',
]

export const idle = (status = 'online', message = '') => ({
  status,
  message,
  code: '',
  round: 0,
  private: false,
  host: -1,
  isHost: false,
  me: -1,
  players: [],
  spectators: 0,
  track: 0,
  laps: 0,
  skill: 1,
  fill: true,
  equal: false,
  wait: 0,
  rtt: 0,
})

const only = (from, keys) =>
  Object.fromEntries(keys.filter(k => from?.[k] !== undefined).map(k => [k, from[k]]))

/** An answer that says no: `why` is a word for the code, the text is for people. */
export class No extends Error {
  constructor(why, text) {
    super(text)
    this.why = why
    this.text = text
  }
}

/**
 * game      { ps, Fs, Xf } of the page: copies of rovers for the screen
 * arena     builds races: see arena.mjs
 * hold      stay connected without a room, and come back whenever it is possible
 * print     fingerprint of the simulation here. A server with another one gets the
 *           words of protocol 1, where both sides have the simulation of version 1.0.
 * modern    () -> false when this page cannot drive by the new rules
 */
export function link({
  url,
  game,
  arena,
  player = {},
  shareDecal = false,
  decal = v => v,
  key = null,
  clientAccount = null,
  hold = false,
  print = '',
  modern = () => true,
  onState = nothing,
  onStart = nothing,
  onEnd = nothing,
  onError = nothing,
  onEvent = nothing,
  onHello = nothing,
  onUTC = null,
  socket: open = u => new WebSocket(u),
  timers = globalThis,
  now = () => performance.now(),
  tune = {},
}) {
  let state = idle('connecting')
  let socket = null
  let token = '' // the seat, for coming back
  let race = null
  let closed = false
  let waiting = null // what to ask for as soon as the server is there
  let tries = 0
  let rtt = 0
  let lastUTC = -Infinity
  let silent = null // when the first ping without an answer went out
  let shownAt = now()
  let retry
  let patience
  let live = false
  let wanted = false // asked for a room
  let leaving = 0 // rooms left, but the server has not said so yet
  let serial = 0
  let server = { protocol: 0, features: {}, online: null }
  let asked = 0
  const answers = new Map()
  let wall = clock2(tune)
  const quiet = tune.quiet ?? 48

  function show(next) {
    state = { ...next, rtt: Math.round(rtt) }
    shownAt = now()
    onState(state)
  }
  const send = data => {
    if (socket?.readyState !== 1 || socket.bufferedAmount > 131072) return false
    socket.send(data)
    return true
  }
  const say = message => send(JSON.stringify(message))

  function ask(message) {
    if (closed) return
    if (message.share && player.decal?.src && !decal(player.decal.src)) {
      onError('Use a still WebP decal up to 48 KiB. You can also race without sharing it.')
      return
    }
    if (!live) {
      if (['quick', 'create', 'join', 'watch'].includes(message.op)) waiting = message
      else onError('Wait for the connection to return.')
      return
    }
    const { share, ...plain } = message
    if (share !== undefined) plain.player = who(share)
    if (plain.player?.paint && (plain.op === 'quick' || plain.op === 'tune'))
      plain.player.paint = { code: plain.player.paint.code, pics: [] }
    if (
      server.features.matchSetup &&
      plain.player &&
      (plain.ranked || plain.op === 'tune') &&
      player.vehicle
    )
      plain.player.vehicle = player.vehicle
    if (!server.features.choice) delete plain.wish
    if (!server.features.matchSetup) delete plain.match
    if (!server.features.matchmaking) delete plain.rival
    if (plain.ranked && !server.features.ranked) return onError('Update the game to race for Elo.')
    if (plain.settings && server.protocol === 1) plain.settings = only(plain.settings, FIRST)
    if (['quick', 'create', 'join', 'watch'].includes(message.op)) wanted = true
    if (!say(plain)) onError('Connection busy. Try again in a moment.')
  }

  // ---- questions of protocol 2: records, profiles, friends ----
  function question(what, body = {}, limit = 8000) {
    return new Promise((resolve, reject) => {
      if (closed || !live) return reject(new No('offline', 'No connection.'))
      if (server.protocol < 2) return reject(new No('old', 'This server keeps no records.'))
      const id = ++asked
      const timer = timers.setTimeout(() => {
        answers.delete(id)
        reject(new No('offline', 'The server did not answer.'))
      }, limit)
      answers.set(id, { resolve, reject, timer, what })
      if (!say({ ...body, op: 'ask', id, what })) {
        answers.delete(id)
        timers.clearTimeout(timer)
        reject(new No('offline', 'No connection.'))
      }
    })
  }
  function drop(text) {
    for (const a of answers.values()) {
      timers.clearTimeout(a.timer)
      a.reject(new No('offline', text))
    }
    answers.clear()
  }

  // ---- the paint of the others ----
  // States carry a number for each painted rover. What stands behind it comes on
  // request, one at a time and before the race, so that a slow line stays alive.
  const sheets = new Map() // number -> { paint, done, promise }
  let fetching = null
  function sheet(id) {
    let s = sheets.get(id)
    if (!s) {
      s = { paint: null, asked: 0 }
      s.promise = new Promise(done => (s.done = done))
      sheets.set(id, s)
      if (sheets.size > 48) sheets.delete(sheets.keys().next().value)
      fetch()
    }
    return s
  }
  function fetch() {
    if (!live || fetching !== null || state.status === 'racing') return
    for (const [id, s] of sheets)
      if (s.done && s.asked < 3) {
        s.asked++
        fetching = id
        say({ op: 'paint', id })
        return
      }
  }
  function painted({ id, paint }) {
    const s = sheets.get(id)
    if (fetching === id) fetching = null
    if (s?.done) {
      s.paint = paint
      s.done(paint)
      s.done = null
    }
    fetch()
  }
  /** For the screen: the paint, or null when it does not come in time. */
  const paintOf = (id, patience = 2500) => {
    const s = sheet(id)
    if (!s.done) return Promise.resolve(s.paint)
    return Promise.race([s.promise, new Promise(ok => timers.setTimeout(() => ok(null), patience))])
  }

  // ---- the lobby ----
  function lobby(message) {
    const { op: _, ...next } = message
    void _
    for (const [i, p] of (next.players ?? []).entries())
      if (Number.isInteger(p.paint) && i !== next.me) sheet(p.paint)
    if (race && next.round === race.id)
      for (const [i, p] of (next.players ?? []).entries()) {
        const { decal: art, paint } = race.players[i] ?? {}
        if (art) p.decal = art
        if (paint) p.paint = paint
      }
    if (next.status === 'lobby') race = null
    show(next)
  }

  function begin(message) {
    if (race?.id === message.round) {
      lobby(message)
      race.talk = false
      if (race.loaded) loaded(race)
      return
    }
    const r = (race = createRace(message))
    lobby({ ...message, status: 'loading', loaded: 0, total: r.players.filter(p => !p.bot).length })
    Promise.resolve()
      .then(() =>
        onStart({
          track: r.track,
          players: r.players.map((p, i) =>
            Number.isInteger(p.paint) && i !== r.me ? { ...p, paint: paintOf(p.paint) } : p,
          ),
          me: r.me,
          race: r.play.view,
          laps: r.laps,
          seed: message.seed,
          skill: message.skill,
          watch: r.me < 0,
          desc: r.desc,
          play: r.play,
        }),
      )
      .then(() => {
        if (r !== race || closed) return
        r.loaded = true
        loaded(r)
      })
      .catch(() => {
        if (r !== race || closed) return
        onError('The track could not be loaded. Please try again.')
        leave()
      })
  }
  const loaded = r => {
    if (!closed && r === race && live)
      say({ op: 'loaded', round: r.id, from: r.protocol === 2 ? 0 : r.received })
  }

  function createRace(m) {
    const protocol = m.wire === 2 ? 2 : 1
    const players = m.players.map(p => p.loadout)
    const { track: road, laps, seed, skill } = m
    // The first server has one kind of race and says nothing about it.
    const desc =
      protocol === 2
        ? { ...m.desc, players }
        : { rules: CLASSIC, mode: 'race', track: road, laps, seed, skill, players }
    if (protocol === 2 && desc.rules !== RULES) throw Error('Another version of the rules.')
    const track = arena.track(desc)
    const count = players.length
    const make = () => arena.race(desc, { me: m.me })
    const field = play({
      make,
      copy: game,
      count,
      me: m.me,
      length: track.length,
      track: protocol === 2 ? track : null,
      ...tune,
    })
    m.players.forEach((p, j) => {
      if (!p.bot) return
      field.known[j].set(0, BOT)
      if (protocol === 2) field.known[j].end = Infinity
    })
    const r = {
      id: m.round,
      me: m.me,
      players: m.players,
      track,
      desc,
      laps,
      protocol,
      make,
      play: field,
      clock: protocol === 2 ? wall.race() : clock1({ spectator: m.me < 0 }),
      loaded: false,
      ready: false,
      ended: false,
      start: null,
      last: now(),
      lastFrame: -Infinity,
      refreshed: -Infinity,
      path: { age: 0, rtt: 0, live: false },
      sentAt: -1e9,
      sentWord: -1,
      packets: protocol === 2 && m.me >= 0 ? delivery() : null,
      sent: 0,
      talk: false, // the server knows how far the own inputs are
      frame: 0,
      received: 0,
      history: protocol === 1 ? new Uint32Array(count * 1800) : null,
      checks: new Map(),
      asked: -1e9,
      resyncs: 0,
      agreed: 0,
      out: writer(256),
    }
    field.check = (tick, save) => verify(r, tick, checkOf(save))
    return r
  }

  // A check of the server and the state here meet at the same tick.
  function verify(r, tick, mine, theirs) {
    const pair = r.checks.get(tick) ?? {}
    if (mine !== undefined) pair.mine = mine
    if (theirs !== undefined) pair.theirs = theirs
    if (pair.mine === undefined || pair.theirs === undefined) {
      r.checks.set(tick, pair)
      if (r.checks.size > 64) r.checks.delete(r.checks.keys().next().value)
      return
    }
    r.checks.delete(tick)
    if (pair.mine === pair.theirs) r.agreed++
    else resync(r)
  }
  function resync(r) {
    if (now() - r.asked < 890) return
    r.asked = now()
    r.resyncs++
    say({ op: 'sync', round: r.id, from: r.received })
  }

  // ---- race data ----
  function binary(data) {
    const r = race
    if (!r || r.ended || data.length < 3) return
    if (data[0] > 5) return packet(r, data)
    if (data.length < 9 || r.protocol !== 1) return
    const src = reader(data)
    const kind = src.byte()
    if (src.word() !== r.id) return
    const frame = src.word()
    const n = r.players.length
    if (frame * FRAME > LIMIT) throw Error('Frame outside the race.')
    const field = r.play
    const fit = size => {
      if (size <= r.history.length) return
      const next = new Uint32Array(Math.max(size, r.history.length * 2))
      next.set(r.history)
      r.history = next
    }
    if (kind === 3) {
      const frames = (data.length - 9) / (4 * n)
      if (frame > r.received || !Number.isInteger(frames) || (frame + frames) * FRAME > LIMIT)
        throw Error('Incomplete input history.')
      fit((frame + frames) * n)
      for (let k = 0; k < frames * n; k++) r.history[frame * n + k] = src.word()
      r.received = Math.max(r.received, frame + frames)
      return
    }
    if (kind === 2) {
      if (r.received < frame) throw Error('Missing race commands.')
      const save = data.slice(9)
      field.load(save)
      if (field.sure.tick !== frame * FRAME) throw Error('Missing race commands.')
      for (let j = 0; j < n; j++) {
        const s = field.known[j]
        s.cut(0)
        s.words[0] = REST
        for (let f = 0; f < frame; f++) s.set(f * FRAME, r.history[f * n + j])
        s.end = frame * FRAME
      }
      r.frame = frame
      if (!r.ready) r.clock.first(now(), frame * FRAME)
      r.ready = true
      return
    }
    if (kind !== 1 || data.length !== 13 + n * 4 || frame !== r.frame + 1) return resync(r)
    const check = src.word()
    fit(frame * n)
    for (let j = 0; j < n; j++) {
      const word = src.word()
      r.history[(frame - 1) * n + j] = word
      if (j === r.me) r.clock.applied((frame - 1) * FRAME, word)
      field.learn(j, FRAME, [[(frame - 1) * FRAME, word]])
    }
    r.frame = r.received = frame
    r.last = now()
    r.clock.arrived(r.last, frame * FRAME)
    if (check) {
      field.settle(4 * 240)
      if (field.sure.tick === frame * FRAME)
        verify(r, frame * FRAME, checkOf(field.sure.save()), check)
    } else if (field.ahead.tick < field.sure.tick || frame * FRAME - field.sure.tick > HZ)
      field.settle(4 * 240)
  }

  function packet(r, data) {
    if (r.protocol !== 2) return
    const src = reader(data)
    const kind = src.byte()
    if (src.byte() !== (r.id & 255)) return
    const field = r.play
    const n = r.players.length
    const gap = now() - r.last
    r.last = now()
    if (kind === 7 || kind === 9) {
      if (!r.ready) return
      // 9 is for more than six rovers.
      const mask = kind === 9 ? src.int() : src.byte()
      const has = bit => Math.floor(mask / 2 ** bit) % 2 === 1
      for (let j = 0; j < n; j++) {
        if (!has(j)) continue
        const s = field.known[j]
        field.learn(j, ...takeSpan(src, s.end, s.last))
        if (j === r.me) r.packets?.confirm(s)
      }
      if (has(kind === 9 ? n : 6)) verify(r, src.int(), undefined, src.word())
      // The server may have driven several hundred ticks since we last
      // heard it. On a recovered link one snapshot costs less time than
      // executing all those old frames on the UI thread. Keep replay inputs.
      if (
        gap > 4000 &&
        rtt < 1800 &&
        r.last - r.lastFrame < 500 &&
        r.last - r.refreshed > 15000 &&
        r.last - r.asked > 900 &&
        field.ahead.tick > field.sure.tick + HZ
      ) {
        if (say({ op: 'sync', round: r.id, from: 0 })) r.refreshed = r.last
      }
      // A hidden page draws nothing. Keep the race close to the truth anyway.
      if (
        r.last - r.lastFrame > 500 &&
        Math.min(...field.known.map(s => s.end)) - field.sure.tick > 2 * HZ
      )
        field.settle(600)
    } else if (kind === 8) {
      if (src.int() !== n) throw Error('Another race.')
      for (let j = 0; j < n; j++) {
        const s = field.known[j]
        if (src.byte()) continue
        const [span, changes] = takeSpan(src, 0, REST)
        s.cut(0)
        s.words[0] = REST
        for (const [tick, word] of changes) s.set(tick, word)
        s.end = span
        if (j === r.me) r.talk ? r.packets?.confirm(s) : r.packets?.resumed(s)
        if (j === r.me && !r.talk) {
          // Rebase the wire on the last confirmed word. The page kept driving
          // during reconnect. Recover the unconfirmed input stream, which
          // may now extend past a picture held at the prediction limit.
          r.sent = span
          const pending = []
          const until = Math.max(field.ahead.tick, field.sampled)
          for (let t = span; t < until; t++) {
            const word = field.mine.at(t)
            pending.push(word === BOT ? REST : word)
          }
          field.mine.copy(s)
          for (let k = 0; k < pending.length; k++) field.mine.set(span + k, pending[k])
        }
      }
      const tick = src.int()
      if (tick) field.load(src.rest().slice())
      else if (r.ready) resync(r)
      if (field.sure.tick !== tick) throw Error('Another race.')
      r.ready = r.talk = true
    }
  }

  // The own inputs up to the picture on the screen.
  function report(r, time, to = r.play.ahead.tick) {
    const field = r.play
    if (r.protocol === 1) {
      const word = field.mine.last
      if (field.sure.cars[r.me].finished) return
      if (time - r.sentAt < (word === r.sentWord ? 92 : 15)) return
      if (send(input1(r.id, word))) {
        r.clock.sent(field.ahead.tick, word)
        r.sentAt = time
        r.sentWord = word
      }
      return
    }
    if (!r.talk) return
    const news = field.mine.ticks[field.mine.ticks.length - 1] >= r.sent
    if (to <= r.sent || time - r.sentAt < (news ? 15 : quiet)) return
    r.out
      .clear()
      .byte(6)
      .byte(r.id & 255)
    putSpan(r.out, field.mine, r.sent, to)
    if (send(r.out.done())) {
      r.packets?.sent(to, field.mine.at(to - 1))
      r.sent = to
      r.sentAt = time
    }
  }

  function end(message) {
    const r = race
    if (!r || r.ended || r.id !== message.round) return
    r.ended = true
    r.play.settle(LIMIT)
    state = { ...state, status: 'over' }
    if (message.rows) onEvent({ type: 'results', rows: message.rows })
    onEnd({
      results: message.results,
      replay: replay(game, r, message.results),
      race: r.play.view,
      me: r.me,
    })
  }

  // ---- messages ----
  function ping() {
    // V1 only accepts stamp. V2 uses the previous sample for the room list.
    const stamp = now()
    const utc = onUTC && server.protocol === 2 && !race && stamp - lastUTC >= 45000
    if (
      say({
        op: 'ping',
        stamp,
        ...(server.protocol === 2 && rtt ? { rtt: Math.round(rtt) } : {}),
        ...(utc ? { utc: true } : {}),
      })
    )
      silent ??= stamp
  }
  function revoked() {
    clientAccount.expire()
    close()
  }
  function approved(who) {
    return (
      who?.mini === true &&
      who.platform === clientAccount.platform &&
      who.id === clientAccount.id &&
      who.tag === clientAccount.tag
    )
  }
  function hello(m) {
    if (m.protocol !== 1) throw Error('Incompatible game.')
    sheets.clear() // another server counts from 1 again
    const other = m.upto >= 2 && (m.print ?? '') !== print
    server = {
      protocol: 1,
      features: {},
      online: Number.isInteger(m.online) ? m.online : null,
      other: other ? String(m.print ?? '?') : null, // a newer or older version of the game
    }
    if (clientAccount && (!(m.upto >= 2) || other || !modern())) return revoked()
    ping()
    if (m.upto >= 2 && !other && modern()) {
      // The upgrade completed. Give the server a fresh deadline to accept the driver.
      watchHandshake(serial, socket)
      wall = clock2(tune)
      const { name, loadout } = player
      const own = typeof key === 'function' ? key() : key
      say({
        op: 'speak',
        protocol: 2,
        key: own,
        rules: RULES,
        print,
        name,
        skin: loadout?.skin ?? 0,
      })
      return
    }
    enter()
  }
  function enter() {
    timers.clearTimeout(patience)
    live = true
    tries = 0
    onHello(server)
    if (token) say({ op: 'resume', token })
    else {
      show(idle())
      if (waiting) {
        const next = waiting
        waiting = null
        ask(next)
      }
    }
  }
  function receive(data) {
    silent = null
    if (typeof data !== 'string') return leaving || binary(new Uint8Array(data))
    const m = JSON.parse(data)
    // Words about a room that was left a moment ago.
    if (leaving && m.op === 'online' && m.left) return void leaving--
    if (leaving && ['state', 'begin', 'schedule', 'end', 'session', 'online'].includes(m.op)) return
    switch (m.op) {
      case 'hello':
        hello(m)
        break
      case 'ready':
        if (
          clientAccount &&
          (!approved(m.me) || !m.features?.[clientAccount.platform] || !m.features.progress)
        )
          return revoked()
        server = {
          protocol: 2,
          features: m.features ?? {},
          online: m.online ?? null,
          me: m.me ?? null,
          rules: m.rules,
        }
        for (let k = 1; k < 5; k++) timers.setTimeout(ping, k * 120)
        enter()
        break
      case 'online':
        race = null
        token = ''
        wanted = false
        show(idle('online', m.message))
        if (m.message) onError(m.message)
        break
      case 'session':
        token = m.token
        break
      case 'pong': {
        const time = now()
        const trip = clamp(time - m.stamp, 0, 60000)
        // A backlog can deliver several old pongs at once. Don't carry a
        // multi-second lead into steering once the line has recovered.
        rtt = rtt && rtt < 900 ? rtt * 0.78 + Math.min(trip, 2000) * 0.22 : trip
        state.rtt = Math.max(1, Math.round(trip))
        if (Number.isFinite(m.now)) wall.sample(time, trip, m.now)
        if (onUTC && Number.isSafeInteger(m.utc) && trip <= 1800) {
          lastUTC = time
          onUTC(m.utc, trip)
        }
        race?.clock.trip?.(trip)
        if (Number.isInteger(m.online) && m.online !== server.online) {
          server.online = m.online
          onEvent({ type: 'link' })
        }
        break
      }
      case 'state':
        lobby(m)
        fetch()
        break
      case 'paint':
        painted(m)
        break
      case 'begin':
        begin(m)
        fetch()
        break
      case 'loading':
        if (
          race?.id === m.round &&
          !race.start &&
          state.status === 'loading' &&
          Number.isInteger(m.loaded) &&
          Number.isInteger(m.total) &&
          m.loaded >= 0 &&
          m.loaded <= m.total &&
          m.total <= race.players.length
        ) {
          state.loaded = m.loaded
          state.total = m.total
          onEvent({ type: 'loading', loaded: m.loaded, total: m.total })
        }
        break
      case 'schedule':
        if (race?.id !== m.round) break
        state.loaded = state.total
        race.last = now()
        if (race.protocol === 2) race.clock.go(m.at)
        else race.clock.go(now() + m.delay - Math.min(250, rtt * 0.5))
        race.start = true
        if (state.status === 'loading') show({ ...state, status: 'racing' })
        break
      case 'end':
        end(m)
        break
      case 'error':
        if (
          clientAccount &&
          ['Reopen the game in Telegram.', 'Restart the game from your Steam Library.'].includes(
            m.message,
          )
        )
          return revoked()
        onError(m.message)
        break
      case 'answer': {
        const a = answers.get(m.id)
        if (!a) break
        answers.delete(m.id)
        timers.clearTimeout(a.timer)
        if (m.why) a.reject(new No(m.why, m.text))
        else a.resolve(m.body)
        break
      }
      case 'event':
        if (m.event.type === 'me' && clientAccount && !approved(m.event.me)) {
          // erase announces the deletion before its direct answer arrives.
          if (m.event.me === null && [...answers.values()].some(q => q.what === 'erase')) return
          return revoked()
        }
        if (m.event.type === 'me') server.me = m.event.me
        onEvent(m.event)
        break
    }
  }

  // ---- the socket ----
  function lost() {
    timers.clearTimeout(patience)
    silent = null
    if (closed) return
    const was = live
    live = false
    leaving = 0
    if (race) race.talk = false
    fetching = null
    drop('The connection was lost.')
    if (was) onEvent({ type: 'link' })
    timers.clearTimeout(retry)
    const ranked = token && race?.desc.ranked && !race.ended && server.features.rankAccess
    if (token && (tries < 9 || ranked))
      show({ ...state, status: 'reconnecting', message: 'Restoring your grid position\u2026' })
    else {
      const message = 'Unable to connect. Try again.'
      token = ''
      wanted = false
      race = null
      if (state.status !== 'closed') {
        show({ ...(hold ? idle() : state), status: 'closed', message })
        if (waiting || !hold || was) onError(message)
      }
      waiting = null
      if (!hold) return
    }
    // A server that starts again must not meet everybody in the same moment.
    const delayed = ranked && tries >= 6
    const pause = Math.min(delayed ? 5600 : token ? 2900 : 60000, 180 * 2 ** tries++)
    const spread = delayed ? 0.8 + 0.4 * Math.random() : token ? 1 : 0.7 + 0.6 * Math.random()
    retry = timers.setTimeout(connect, pause * spread)
  }
  function watchHandshake(mine, s) {
    timers.clearTimeout(patience)
    let due = now() + 5000
    const enough = () => {
      if (mine !== serial || live) return
      // A page that was busy itself (loading, drawing) first reads what has arrived.
      if (now() - due < 400) return s.close()
      due = now() + 1500
      patience = timers.setTimeout(enough, 1500)
    }
    patience = timers.setTimeout(enough, 5000)
  }
  function connect() {
    if (closed) return
    timers.clearTimeout(retry)
    const mine = ++serial
    rtt = 0
    lastUTC = -Infinity
    live = false
    let s
    try {
      socket = s = open(url)
      s.binaryType = 'arraybuffer'
    } catch {
      lost()
      return
    }
    watchHandshake(mine, s)
    s.onmessage = e => {
      if (mine !== serial || closed) return
      try {
        receive(e.data)
      } catch (error) {
        link.log?.(error)
        onError('The race data could not be verified. Reload the latest game.')
        close()
      }
    }
    s.onerror = nothing
    s.onclose = e => {
      if (mine !== serial) return
      if (clientAccount && e?.code === 4003) return revoked()
      lost()
    }
  }

  /**
   * The race at this moment. Called once for each picture, never waits. Without an
   * input the player looks at a menu. Slow down while the race continues.
   */
  function advance(dt, input) {
    const r = race
    if (!r || !r.loaded || r.ended) return r?.play.view ?? null
    const time = now()
    const step = Number.isFinite(dt) ? clamp(dt, 0, 0.25) : 0
    const slowing =
      input === null && r.protocol === 2 && r.me >= 0 && r.play.view.cars[r.me].speed > 0.4
    const word = input ? coarse(pack(input)) : slowing ? MENU_BRAKE : REST
    const at = r.start && r.ready ? r.clock.tick(time, step, rtt, r.play.sure.tick) : -1
    if (r.protocol === 1 && live && r.me >= 0 && at <= 0) {
      // Before the green light the server only wants to know the pedals.
      r.play.mine.set(0, word)
      report(r, time)
    }
    if (at < 0 || !r.ready) return r.play.view
    // A ping is a round trip, not the age of the last race packet. Keep
    // these separate so a blocked simulation cannot look like good Wi-Fi.
    const gap = time - r.last
    state.noUpdate = gap > 750 && at > HZ && r.protocol === 2 ? Math.floor(gap / 100) : 0
    const sendNow = live && r.me >= 0 && r.protocol === 2 ? to => report(r, time, to) : null
    r.lastFrame = time
    r.path.age = gap
    r.path.rtt = rtt
    r.path.live = live && r.talk
    const view = r.play.advance(at, step, word, sendNow, r.protocol === 2 ? r.path : null)
    state.packetLoss = r.packets?.loss ?? null
    state.resyncFade = view.resyncFade || 0
    state.resyncKind = view.resyncKind || ''
    if (live && r.me >= 0 && r.protocol === 1) report(r, time)
    return view
  }

  function leave() {
    waiting = null
    race = null
    const seated = !!token || wanted
    token = ''
    wanted = false
    if (!hold) return void (live ? say({ op: 'leave' }) : reconnect())
    if (live && seated && say({ op: 'leave' })) leaving++
    state = idle(live ? 'online' : 'connecting')
  }
  function close() {
    if (closed) return
    if (live && token) say({ op: 'leave' })
    closed = true
    live = false
    serial++
    race = null
    waiting = null
    token = ''
    drop('The connection was closed.')
    timers.clearInterval(beat)
    timers.clearTimeout(patience)
    timers.clearTimeout(retry)
    socket?.close()
    show(idle('closed'))
  }
  function reconnect() {
    // Welcome, auto-connect and a returning tab may all ask at once. The first
    // open is queued until the caller has its client. Reuse it through hello
    // and ready, with watchHandshake responsible for a stalled connection.
    if (closed || serial === 0 || socket?.readyState === 0 || socket?.readyState === 1) return
    tries = 0
    serial++
    timers.clearTimeout(patience)
    socket?.close()
    show({ ...state, status: token ? 'reconnecting' : 'connecting' })
    connect()
  }
  let calm = 0
  const beat = timers.setInterval(() => {
    if (!live || closed) return
    // Without a room a word every 20 seconds is enough.
    const busy = !!(race || token || waiting)
    if (!busy && ++calm < 14) return
    calm = 0
    // A page in the background may sleep for minutes, so only an unanswered
    // ping counts, not the time since the last word.
    if (silent !== null && now() - silent > 7600) {
      socket.close()
      return
    }
    ping()
    if (state.status === 'lobby' && !state.private && state.wait > 0)
      show({ ...state, wait: Math.max(0, state.wait - (now() - shownAt) / 1000) })
  }, 1400)
  beat.unref?.()

  const who = share => {
    const mine = server.protocol === 2 ? tidy : classic
    const p = { name: player.name ?? 'Driver', loadout: mine(player.loadout) }
    if (server.protocol === 2) {
      p.level = player.level
      if (player.paint) p.paint = player.paint
    }
    // The paint goes to a server of today, the still picture to the first one.
    if (share && player.decal?.src && !p.paint) {
      p.shareDecal = true
      p.decal = only(player.decal, ['x', 'y', 'scale', 'rotation', 'side'])
      p.decal.src = decal(player.decal.src)
    }
    return p
  }
  timers.queueMicrotask(connect)

  return {
    get state() {
      return state
    },
    get race() {
      return race?.play.view ?? null
    },
    /** The running race with its two simulations, for the display. */
    get play() {
      return race?.play ?? null
    },
    get server() {
      return server
    },
    get live() {
      return live
    },
    get countdown() {
      return race?.start ? Math.max(0, race.clock.wait(now(), rtt) / 1000) : 0
    },
    get metrics() {
      return {
        rtt: state.rtt,
        confirmed: race?.play.sure.tick ?? 0,
        checks: race?.agreed ?? 0,
        corrections: race?.resyncs ?? 0,
        packetLoss: race?.packets?.loss ?? null,
        ...race?.play.stats,
      }
    },
    /** `wish` is a circuit to race on. Only a server with the feature `choice` hears of it. */
    quick: ({ wish, rival, ranked, match, ...settings } = {}) =>
      ask({
        op: 'quick',
        settings: only(settings, SETTINGS),
        ...(rival ? { rival: true } : {}),
        ...(ranked ? { ranked: true } : {}),
        ...(match ? { match } : {}),
        ...(Number.isInteger(wish) ? { wish } : {}),
        share: false,
      }),
    create: (settings = {}) =>
      ask({ op: 'create', settings: only(settings, SETTINGS), share: shareDecal }),
    join: (code, { watch = false } = {}) =>
      ask(watch ? { op: 'watch', code } : { op: 'join', code, share: shareDecal }),
    watch: code => ask({ op: 'watch', code }),
    configure: settings =>
      ask({ op: 'configure', settings: only(settings, [...SETTINGS, 'shuffle']) }),
    returnRanked: () => server.features.rankAccess && ask({ op: 'recoverRace' }),
    suspend: () => socket?.close(),
    refine: match =>
      state.searching &&
      server.features.matchSetup &&
      ask({ op: 'refine', round: state.round, match }),
    tune: setup =>
      state.ranked &&
      state.confirming &&
      server.features.matchSetup &&
      ask({ op: 'tune', round: state.round, setup, ...(setup.vehicle ? { share: false } : {}) }),
    ready: (value = true, setup) =>
      ask({
        op: 'ready',
        value,
        ...(state.ranked && server.features.matchSetup
          ? { round: state.round, ...(setup ? { setup } : {}) }
          : {}),
      }),
    /** false calls it off again, as long as the countdown of the room runs. */
    start: (go = true) => ask({ op: 'start', ...(go ? {} : { value: false }) }),
    /** The host of a room: send somebody away, or make somebody else the host. */
    kick: seat => ask({ op: 'kick', seat }),
    crown: seat => ask({ op: 'crown', seat }),
    rematch: () => ask({ op: 'rematch' }),
    /** For the next circuit of a public room: one of its options, or -1 for any. */
    vote: track => live && server.protocol === 2 && say({ op: 'vote', track }),
    react: k => live && server.protocol === 2 && say({ op: 'react', k }),
    dayCast: point => live && !!server.features.dayLive && say({ ...point, op: 'day' }),
    garage: open =>
      live &&
      server.features.garage &&
      say({ op: 'garage', open, ...(open ? {} : { player: who(false) }) }),
    chat: (text, sticker) => live && !!server.features.chat && say({ op: 'chat', text, sticker }),
    paint: id => (sheets.has(id) ? paintOf(id) : null),
    /** Who drives from now on. */
    dress(next, share = false) {
      player = next
      shareDecal = share
    },
    /** Stay connected without a room, or not. */
    hold(value) {
      hold = value
    },
    question,
    leave,
    close,
    reconnect,
    advance,
  }
}

/** A replay from the inputs of all rovers, for the screen of the game. */
export function replay({ ps, Fs, Xf }, r, results) {
  const { play: field, me, make, track } = r
  const n = r.players.length
  const race = make()
  const drawn = ps(race)
  const before = ps(race)
  const total = field.sure.tick
  // Capture the last whole tick before stepping into the interpolated
  // pose. This is exact even when the background index isn't ready yet.
  const lit = typeof race.burning === 'function' ? new Uint8Array(n) : null
  const anchors = new Map(field.checks)
  anchors.set(0, race.save())
  const list = r.players.map(() => ({}))
  const inputs = Array(n).fill(null)
  const winner = results.find(x => x.index === me && x.finished) || results.find(x => x.finished)
  const flag = winner ? winner.finished * HZ : total
  let half = -1
  const step = () => {
    for (let j = 0; j < n; j++) inputs[j] = unpack(field.known[j].at(race.tick), list[j])
    race.step(inputs)
  }
  function seek(at) {
    at = clamp(Number.isFinite(at) ? at : 0, 0, total)
    const whole = Math.floor(at)
    const part = at - whole
    const same = half === whole && race.tick === whole + 1
    if (!same) {
      half = -1
      if (whole < race.tick || whole - race.tick > 480) {
        let from = 0
        for (const t of anchors.keys()) if (t <= whole && t > from) from = t
        race.load(anchors.get(from))
      }
      while (race.tick < whole) {
        step()
        if (race.tick % 480 === 0 && !anchors.has(race.tick)) anchors.set(race.tick, race.save())
      }
      if (lit) for (let i = 0; i < n; i++) lit[i] = race.burning(i) && !race.cars[i].out ? 1 : 0
      if (part > 0) {
        half = whole
        for (let j = 0; j < n; j++) Fs(before.cars[j], race.cars[j])
        step()
      }
    }
    for (let j = 0; j < n; j++)
      if (part > 0) Xf(drawn.cars[j], before.cars[j], race.cars[j], part, track.length)
      else if (!same) Fs(drawn.cars[j], race.cars[j])
      else Fs(drawn.cars[j], before.cars[j])
    drawn.tick = at
    return drawn
  }
  return {
    tick: total,
    nitro: lit ? i => !!lit[i] : null,
    photoStart: Math.max(0, Math.floor(flag) - 228),
    photoEnd: Math.min(total, Math.ceil(flag) + 119),
    // Index only when someone watches. This simulator is independent of
    // the player's seek cursor and never feeds commands back to the room.
    *observe(visit) {
      const sample = make()
      const pads = Array.from({ length: n }, () => ({}))
      const all = Array(n)
      visit(sample)
      while (sample.tick < total) {
        for (let j = 0; j < n; j++) all[j] = unpack(field.known[j].at(sample.tick), pads[j])
        sample.step(all)
        sample.harm?.events()
        sample.harm?.struck()
        visit(sample)
        if (sample.tick % 6 === 0) yield
      }
    },
    seek,
  }
}
