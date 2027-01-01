// The network of the game: one connection for the rooms and for the questions
// about records, players, friends and circuits. No page in here, so that tests
// can run it. online.mjs connects it to the game.
//
// With the new server one connection stays open while the page is open. The
// first server knows only rooms: there the page looks once whether it is there,
// and connects again when somebody wants to race.
import { CODEC, pathBytes } from './ghost-line.mjs'
import { RULES, loadout as tidy } from './arena.mjs'
import { No, link } from './link.mjs'
import { recordQueue } from './record-queue.mjs'
import './rules.mjs'
import { fromText, putDrive, takePath, toText } from './wire.mjs'

const FEATURES = [
  'boards',
  'profiles',
  'countries',
  'showcase',
  'roster',
  'progress',
  'friends',
  'requests',
  'invites',
  'turbo',
  'winter',
  'daily',
  'dayLive',
  'transfers',
  'circuits',
  'community',
  'reactions',
  'survival',
  'choice',
  'rooms',
  'matchmaking',
  'matchSetup',
  'rankAccess',
  'ranked',
  'avatars',
  'garage',
  'chat',
  'tables',
]
const SET = [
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
  'skill',
]
const only = (from, keys) => Object.fromEntries(keys.map(k => [k, from[k]]))
const OFFLINE = 'No connection.'
const OLD = 'This server keeps no records yet.'
const KINDS = { recover: 'recover', quick: 'queue', code: 'code', watch: 'code', host: 'host' }
const PATIENCE = 25 // seconds in a public room without a start
const KEPT = 60 // laps that wait for a connection

/** A run as the server wants it: see `submit` in web/rover-server/asks.mjs. */
export const wireRun = (run, print = '') => ({
  v: RULES,
  p: print,
  track: run.track,
  ...(run.daily === undefined ? {} : { daily: run.daily }),
  loadout: tidy(run.loadout),
  inputs: toText(putDrive(run.inputs)),
  time: run.time,
})

/**
 * url, game, arena, decal   as for link()
 * keys    { get(), renew() }       the secret of this player
 * shelf   { read(), write(value) } laps that could not be sent
 * driver  () -> { name, loadout, level, paint }
 * enter   (kind, options) opens a room through the page: 'queue', 'host', 'code'
 * quit    () the page gives its room up
 */
export function network({
  url,
  game,
  arena,
  keys,
  shelf = { read: () => ({}), write() {} },
  driver,
  kitPending,
  enter,
  quit,
  print = '',
  offline = () => false,
  timers = globalThis,
  ...rest
}) {
  let main = null
  let kind = 0 // the protocol of the server, 0 = not known yet
  let me = null
  let people = null
  let activity = null
  let owner = null // the page, while it has a room or asks for one
  let pending = null // a call of join() or host() that waits for its room
  let status = offline() ? 'off' : 'unknown'
  let other = null // fingerprint of a server that has another version of the game
  const ears = new Set()

  const tell = event => {
    for (const fn of [...ears])
      try {
        fn(event)
      } catch (error) {
        network.log?.(error)
      }
  }
  function turn(next) {
    if (status === next) return
    status = next
    tell({ type: 'link' })
  }

  // ---- the connection ----
  function connect() {
    if (main || offline()) return main
    // A look whether the first server has a successor changes nothing on the screen.
    if (status !== 'on') turn('connecting')
    const self = (main = link({
      url,
      game,
      arena,
      timers,
      key: () => keys.get(),
      player: driver(),
      hold: true,
      print,
      ...rest,
      onHello(server) {
        kind = server.protocol
        other = server.other ?? null
        people = server.online
        activity = null
        if (kind === 2) me = server.me
        turn('on')
        tell({ type: 'link' })
        if (kind === 2) {
          tell({ type: 'me' })
          deliver()
        } else if (owner) self.hold(false)
        else timers.setTimeout(() => self === main && !owner && shut(), 0)
      },
      onEvent(event) {
        if (event.type === 'activity') activity = event
        if (event.type === 'link') {
          people = self.server.online ?? people
          if (!self.live) turn('off')
          else tell(event)
          return
        }
        if (event.type === 'me') me = event.me
        if (event.type === 'social' && me)
          me = { ...me, requests: event.requests, challenges: event.challenges }
        if (event.type === 'pings')
          for (const [id, ping] of event.pings) {
            const p = self.state.players.find(p => p.id === id)
            if (p) p.ping = ping
          }
        tell(event)
      },
      onState(state) {
        // Without `main` this line was closed here, to make room for the next one.
        if (state.status === 'closed' && main) turn('off')
        if (pending && main) {
          if (state.code) settle({ ok: true, code: state.code })
          else if (state.status === 'closed') return fail('offline', OFFLINE)
          else if (state.message && state.status === 'online') return fail('room', state.message)
        }
        search(state)
        owner?.onState?.(state)
        tell({ type: 'room' })
      },
      onError(text) {
        if (pending) return fail(self.live ? 'room' : 'offline', text)
        if (owner) owner.onError?.(text)
      },
      onStart(u) {
        if (owner) raced.add(owner)
        // Races of the new rules have turbo and things to pick up, so the page
        // needs the same plan as for its own races.
        if (u.desc.rules === RULES) {
          const { players: _, laps, ...plan } = u.desc
          void _
          void laps
          const actual = u.play.ahead
          if (actual.weather) plan.weather = actual.weather
          u = {
            ...u,
            plan: { ...plan, mode: 'online', ranked: plan.ranked === true },
            local: { actual, hits: u.play.hits },
          }
        }
        // The page keeps circuits. This one may still have the sky of another race.
        u.track.sky = u.desc.sky ?? null
        return owner?.onStart?.(u)
      },
      onEnd: e => owner?.onEnd?.(e),
    }))
    return main
  }
  // ---- a search has an end, whatever the server does ----
  // Only before the first race: after it a player may look at the results for long.
  const raced = new WeakSet()
  let waiting = null // { owner, timer } of a public room that has not started
  function search({ status: now, private: closed, wait, searching, waitingForGrid, match, round }) {
    const open =
      !!owner && now === 'lobby' && !closed && !searching && !waitingForGrid && !raced.has(owner)
    if (open && waiting?.owner === owner && (!match || waiting.round === round)) return
    if (waiting) timers.clearTimeout(waiting.timer)
    waiting = null
    if (!open) return
    const mine = owner
    const late = () => {
      if (owner !== mine) return
      quit()
      tell({ type: 'late' })
    }
    // A little longer than the server itself says.
    const seconds = Math.max(PATIENCE, (wait > 0 ? Math.min(wait, 60) : 0) + 10)
    waiting = { owner, round, timer: timers.setTimeout(late, seconds * 1000) }
  }
  function shut() {
    const old = main
    if (!old) return
    // The first server wants no line without a room. It is still there, though:
    // only a line that was broken means that there is no connection.
    const there = old.live
    main = null
    old.close()
    if (!there) turn('off')
  }

  // ---- a room for the page: the shape of the old client ----
  function client(options) {
    const mine = options
    const it = connect()
    owner = mine
    if (!it) {
      timers.setTimeout(() => {
        if (owner === mine && !pending) mine.onError?.(OFFLINE)
      }, 0)
    } else {
      it.dress({ ...driver(), ...options.player }, !!options.shareDecal)
      // After a break the next try may be a minute away. Try now, but only when
      // the page has got its client.
      timers.setTimeout(() => {
        if (owner === mine && it === main && it.state.status === 'closed') it.reconnect()
      }, 0)
    }
    const pass = name =>
      function (...args) {
        if (owner === mine) return main?.[name](...args)
      }
    const read = (name, none) => (owner === mine && main ? main[name] : none)
    return {
      get state() {
        return read('state', CLOSED)
      },
      get race() {
        return read('race', null)
      },
      get play() {
        return read('play', null)
      },
      get countdown() {
        return read('countdown', 0)
      },
      get metrics() {
        return read('metrics', {})
      },
      get server() {
        return read('server', null)
      },
      ...Object.fromEntries(PASS.map(name => [name, pass(name)])),
      close() {
        if (owner !== mine) return
        owner = null
        if (kind === 2) main?.leave()
        else if (main?.live || kind === 1) shut()
        else main?.leave()
        tell({ type: 'room' })
      },
    }
  }

  // ---- into a room, asked for by the menus ----
  function settle(answer) {
    const p = pending
    if (!p) return
    pending = null
    timers.clearTimeout(p.timer)
    p.resolve(answer)
  }
  function fail(why, text) {
    // Answer first: the page may close its room and ask for the next one.
    const p = pending
    pending = null
    timers.clearTimeout(p.timer)
    quit()
    p.resolve({ ok: false, why, text })
  }
  function go(how, options) {
    settle({ ok: false, why: 'again', text: 'Another search has started.' })
    if (offline()) return Promise.resolve({ ok: false, why: 'offline', text: OFFLINE })
    return new Promise(resolve => {
      const p = { resolve }
      const late = () => {
        if (pending !== p) return
        // Connected but no room yet: a little more time, then say so.
        if (main?.live && !p.longer) {
          p.longer = true
          p.timer = timers.setTimeout(late, 4000)
        } else fail('offline', main?.live ? 'The server did not answer.' : OFFLINE)
      }
      p.timer = timers.setTimeout(late, 4000)
      pending = p
      enter(how, options)
    })
  }

  // ---- questions ----
  async function ask(what, body, limit) {
    if (rest.clientAccount && ['transfer', 'legacyDevice', 'recovery', 'recover'].includes(what))
      throw new No(
        'separate',
        rest.clientAccount.platform === 'steam'
          ? 'This profile belongs to Steam.'
          : 'This profile belongs to Telegram.',
      )
    if (kind === 1) throw new No('old', OLD)
    if (!main?.live) throw new No('offline', OFFLINE)
    const driver = me
    const result = await main.question(what, body, limit)
    // Use the existing board refresh. A new identity or a more recent
    // finish may have arrived while this response was in flight.
    if (driver && driver === me) {
      const rank =
        what === 'drivers'
          ? result?.me?.rank
          : what === 'board' && body?.standing
            ? result?.standing
            : undefined
      if (Number.isSafeInteger(rank) && rank > 0 && rank !== driver.rank) {
        me = { ...driver, rank }
        tell({ type: 'standing' })
      }
    }
    return result
  }
  const { submit, deliver, pendingRun } = recordQueue({
    shelf,
    capacity: KEPT,
    kitPending,
    timers,
    tell,
    player: () => me?.tag ?? '',
    ready: () => main?.live && main.server.features?.boards,
    send: run => ask('submit', { run }),
  })

  const net = {
    get state() {
      const has = status === 'on' && kind === 2 ? (main?.server.features ?? {}) : {}
      return {
        link: status,
        server: kind,
        features: Object.fromEntries(
          FEATURES.map(k => [k, !!has[k] && !(rest.clientAccount && k === 'transfers')]),
        ),
        rtt: main?.state.rtt ?? 0,
        online: activity?.online ?? people,
        activity: status === 'on' ? activity : null,
        other,
      }
    },
    get me() {
      return me
    },
    get room() {
      const s = owner ? main?.state : null
      if (!s?.code) return null
      return {
        status: s.status === 'lobby' ? 'waiting' : s.status,
        code: s.code,
        private: s.private,
        isHost: s.isHost,
        track: s.track,
        laps: s.laps,
        fill: s.fill,
        equal: s.equal,
        rule: s.rule ?? null,
        circuit: s.circuit ?? null, // of a player: { id, name, by, region }
        vote: s.vote ?? null, // for the next circuit, after a public race
        // What the host of a private room can set: see settingsOf in hall.mjs.
        ...(s.parts && s.private ? { set: only(s, SET) } : {}),
        most: s.most ?? 6, // rovers in a race here
        starting: s.starting ?? null, // seconds, after the host has pressed Start
        guest: !!s.guest, // came during the race: drives in the next one
        last: s.last ?? null, // the results of the race before
        seed: s.seed,
        wait: s.private ? null : s.wait,
        ...(s.status === 'loading'
          ? { loaded: s.loaded ?? 0, total: s.total ?? s.players.filter(p => !p.bot).length }
          : {}),
        ...(s.waitingForGrid ? { waitingForGrid: true } : {}),
        searching: !!s.searching,
        ranked: !!s.ranked,
        match: s.match ?? null,
        confirming: !!s.confirming,
        impact: s.impact ?? 1,
        queued: s.queued ?? 0,
        me: s.me,
        message: s.message,
        spectators: s.spectators,
        players: s.players.map((p, i) => ({
          name: p.name,
          id: p.id,
          tag: p.tag,
          ...(p.country ? { country: p.country } : {}),
          level: p.level,
          division: p.division ?? null,
          rated: p.rated,
          rating: p.rating ?? null,
          garage: !!p.garage,
          sheet: Number.isInteger(p.paint) ? p.paint : null,
          ping: p.ping ?? null,
          results: !!p.results, // still looks at the results
          skin: p.loadout?.skin ?? 0,
          loadout: p.loadout,
          bot: !!p.bot,
          ready: !!p.ready,
          host: s.host === i,
          away: p.connected === false,
        })),
      }
    },
    /** Hear about everything that changes. Returns a function that ends it. */
    on(fn) {
      ears.add(fn)
      return () => ears.delete(fn)
    },
    connect() {
      if (!main) connect()
      else if (!main.live) main.reconnect()
    },
    /** The page goes away or sleeps. */
    suspend() {
      if (owner && main?.state.ranked && main.race) return main.suspend()
      net.disconnect()
    },
    disconnect() {
      shut()
      turn('off')
    },
    client,

    join: ({ kind: how = 'quick', code, watch, ...options } = {}) =>
      go(KINDS[how] ?? 'queue', {
        ...options,
        ...(code ? { code: String(code).trim().toUpperCase() } : {}),
        watch: !!watch || how === 'watch',
      }),
    host: (options = {}) => go('host', options),
    leave() {
      settle({ ok: false, why: 'left', text: '' })
      if (owner) main?.leave()
    },
    react: k => !!main?.react(k),
    dayCast: point => !owner && !!main?.dayCast(point),
    chat: (text, sticker) => !!main?.chat(text, sticker),
    paint: id => main?.paint(id),

    rename: name => ask('rename', { name }),
    board: (query = {}) => ask('board', query),
    /** Hand in a lap. Without a connection it waits and goes out later. */
    submit: run => submit(wireRun(run, print)),
    pendingRun,
    async ghost(id) {
      const encoding = typeof DecompressionStream === 'function' ? CODEC : undefined
      const { path, encoding: used, ...more } = await ask('ghost', { ghost: id, encoding })
      return { ...more, path: takePath(await pathBytes(fromText(path), used)) }
    },
    player: tag => ask('player', { tag }),
    showcase: body => ask('showcase', body),
    publicWrap: (tag, stamp) => ask('publicWrap', { tag, stamp }),
    invitation: body => ask('invitation', body),
    friends: () => ask('friends', { mutual: true }),
    requests: () => ask('requests'),
    friendship: (tag, action) => ask('friendship', { tag, action }),
    fans: () => ask('fans'),
    /** Who I am. The server makes the player when there is none yet. */
    self: () => ask('self'),
    country: (query = {}) => ask('country', query),
    countries: (query = {}) => ask('countries', query),
    drivers: (query = {}) => ask('drivers', query),
    /** span: 'all' or 'week'. */
    records: (query = {}) => ask('records', query),
    /** Rooms that everybody may join. */
    rooms: () => ask('rooms'),
    follow: (tag, on = true) => ask('follow', { tag, on: !!on }),
    roster: tags => ask('roster', { tags }),
    avatars: tags => ask('avatars', { tags }),
    setAvatar: value => ask('avatar', { value }),
    selectRover(id) {
      if (!owner || !main?.live || !main.server.features.matchSetup || !main.state.confirming)
        return false
      main.dress(driver(), false)
      main.tune({ vehicle: id })
      return true
    },
    garage(open) {
      if (!owner || !main?.live || !main.server.features.garage) return false
      if (!open) main.dress(driver(), false)
      return main.garage(open)
    },
    progress: body =>
      ask('progress', body, body.task === 'action' || body.task === 'push' ? 180000 : 15000),
    transfer: body => ask('transfer', body),
    legacyDevice: (code, more) => ask('legacyDevice', { code, ...more }),
    recovery: () => ask('recovery'),
    recover: code => ask('recover', { code }),
    /** Remove everything the server knows about this player, and the key here. */
    async erase(tag) {
      if (tag !== undefined && (kind !== 2 || tag !== me?.tag))
        throw new No('who', 'Driver changed.')
      if (kind !== 1) await ask('erase', { tag })
      if (rest.clientAccount) {
        shut()
        me = null
        return { ok: true }
      }
      keys.renew()
      shelf.write({})
      me = null
      tell({ type: 'me' })
      if (!owner && main) {
        shut()
        connect()
      }
      return { ok: true }
    },

    community: query => ask('community', query),
    circuits: (query = {}) => ask('circuits', query),
    circuit: id => ask('circuit', { circuit: id }),
    publish: ({ plan, run, description, source }) =>
      ask('publish', {
        plan,
        description,
        source,
        ...(run ? { run: wireRun({ ...run, track: 1000 }, print) } : { rules: RULES }),
      }),
    unpublish: id => ask('unpublish', { circuit: id }),
    like: (id, on = true) => ask('like', { circuit: id, on: !!on }),
    flag: id => ask('flag', { circuit: id }),
  }
  return net
}

const PASS = [
  'quick',
  'create',
  'join',
  'watch',
  'configure',
  'ready',
  'tune',
  'refine',
  'returnRanked',
  'start',
  'kick',
  'crown',
  'rematch',
  'vote',
  'react',
  'chat',
  'leave',
  'reconnect',
  'advance',
]
const CLOSED = { status: 'closed', message: '', code: '', me: -1, host: -1, players: [], rtt: 0 }
