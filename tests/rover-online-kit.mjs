// A whole online evening in one process and in virtual time: the lobby, the
// races, the file with the records, and pages with the real client code.
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { PRINT } from '../web/rover-server/game/print.mjs'
import { checkPaint } from '../web/rover-pack/paint/art.mjs'
import { guide } from '../web/rover-pack/course/pilot.mjs'
import { RULES, loadout as tidy, trial } from '../web/rover-pack/arena.mjs'
import { link } from '../web/rover-pack/link.mjs'
import { network } from '../web/rover-pack/net.mjs'
import { pack, unpack } from '../web/rover-pack/wire.mjs'
import { dice, world as clockwork } from '../web/rover-server/bench.mjs'
import { asks } from '../web/rover-server/asks.mjs'
import { hall } from '../web/rover-server/hall.mjs'
import { inline } from '../web/rover-server/pool.mjs'
import { racer, world } from '../web/rover-server/racer.mjs'
import { store } from '../web/rover-server/store.mjs'

export const game = world()
const MORNING = Date.UTC(2026, 11, 30, 9)
const FEATURES = {
  boards: true,
  profiles: true,
  progress: true,
  friends: true,
  invites: true,
  turbo: true,
  reactions: true,
  daily: true,
  dayLive: true,
  transfers: true,
  choice: true,
  rooms: true,
  ranked: true,
  rankAccess: true,
  avatars: true,
  garage: true,
  chat: true,
  matchmaking: true,
  matchSetup: true,
  tables: true,
}

/** What a page may say to the server of version 1.0: exactly what its own page says. */
const SPOKEN = {
  ping: ['stamp'],
  loaded: ['round', 'from'],
  sync: ['round', 'from'],
  resume: ['token'],
  leave: [],
  quick: ['settings', 'player'],
  create: ['settings', 'player'],
  watch: ['code'],
  join: ['code', 'player'],
  configure: ['settings'],
  ready: ['value'],
  start: [],
  rematch: [],
}
const ROOM = ['track', 'laps', 'skill', 'fill', 'equal']
const FACE = ['name', 'loadout', 'shareDecal', 'decal']
const PARTS = ['skin', 'tires', 'wing', 'guard', 'motor', 'battery', 'gear', 'springs', 'bias']
function spoken(text) {
  const { op, ...more } = JSON.parse(text)
  const only = (value, names, what) => {
    for (const key of Object.keys(value ?? {}))
      if (!names?.includes(key)) throw Error(`The first server does not know ${what} ${key}.`)
  }
  only(more, SPOKEN[op], op)
  only(more.settings, ROOM, op)
  only(more.player, FACE, op)
  only(more.player?.loadout, PARTS, 'part')
}

/** `first`: the server of version 1.0 until somebody calls upgrade(). */
export function evening({
  file = ':memory:',
  seed = 1,
  gridLimit = 0,
  from = MORNING,
  look = {},
  first = false,
  print = PRINT, // of the server
} = {}) {
  const w = clockwork()
  // Reproduce weather, starting positions and bot builds independently of
  // room selection. Credentials and session identifiers keep their own RNG.
  const roll = dice(seed)
  const date = () => from + w.now
  const here = { ...game, ...look }
  const records = store(file, { now: date, rules: RULES, print })
  const races = inline(racer, { now: () => w.now, world: here })
  const questions = asks({ store: records, races, world: here, clock: date, print })
  const failures = []
  questions.log = error => failures.push(error)
  const open = protocol =>
    hall({
      protocol,
      gridLimit,
      print,
      races,
      world: here,
      store: records,
      asks: questions,
      now: () => w.now,
      date,
      random: dice(seed),
      raceSeed: () => 1 + Math.floor(roll() * (2 ** 31 - 2)),
      paint: checkPaint,
      features: { ...FEATURES, circuits: !!here.build, survival: !!here.survival },
    })
  let lobby = open(first ? 1 : 2)
  let asleep = false
  questions.attach(lobby)
  const every = (ms, work) => {
    const again = () => {
      work()
      w.at(w.now + ms, again)
    }
    w.at(w.now, again)
  }
  every(8, () => races.step())
  every(250, () => asleep || lobby.step())

  /** One direction of a connection: a delay, and the order is kept. */
  const pipe = (delay, deliver) => {
    let last = 0
    return data => {
      const copy = typeof data === 'string' ? data : new Uint8Array(data).slice()
      last = Math.max(last, w.now + delay() / 2)
      w.at(last, () => deliver(copy))
    }
  }
  /** A socket of a page. `delay` is the way there and back in ms. */
  function socket(delay = () => 40, address = '10.0.0.1', edit = text => text) {
    const s = { readyState: 0, bufferedAmount: 0, onmessage() {}, onclose() {}, reason: null }
    let line = null
    s.close = () => {
      if (s.readyState === 3) return
      s.readyState = 3
      line?.gone()
      w.at(w.now, () => s.onclose())
    }
    const down = pipe(delay, data => {
      if (s.readyState !== 1) return
      s.onmessage({ data: typeof data === 'string' ? edit(data) : data.buffer })
    })
    s.send = pipe(delay, data => {
      if (s.readyState !== 1) return
      try {
        if (first && typeof data === 'string') spoken(data)
      } catch (error) {
        failures.push(error)
      }
      line.message(data)
    })
    w.at(w.now + delay(), () => {
      if (s.readyState) return
      s.readyState = 1
      const close = (code, text) => {
        s.reason = [code, text]
        w.at(w.now + 1, s.close)
      }
      line = lobby.connect({ send: down, close, late: 0 }, { address })
    })
    return s
  }

  /**
   * A page with the real client. `drive(car, track, tick)` holds the wheel.
   * `old` is a page that does not know protocol 2.
   */
  function page({
    name = 'Ana',
    key = null,
    delay = 40,
    drive = follow,
    loadout = {},
    old = false,
    address,
    fps = 30,
    player = {},
  } = {}) {
    const log = { states: [], errors: [], events: [], ends: [], starts: [] }
    const sockets = []
    let race = null
    const client = link({
      url: 'ws://evening',
      game: game.sim,
      arena: here,
      print: PRINT,
      key,
      hold: !old,
      player: { name, loadout, ...player },
      timers: w.timers,
      now: () => w.now,
      tune: { timer: () => 0 },
      socket() {
        const edit = old ? text => text.replace('"upto":2', '"upto":1') : undefined
        const s = socket(typeof delay === 'function' ? delay : () => delay, address, edit)
        sockets.push(s)
        return s
      },
      onState: s => log.states.push(s),
      onError: e => log.errors.push(e),
      onEvent: e => log.events.push(e),
      onStart(u) {
        race = u
        log.starts.push(u)
      },
      onEnd(e) {
        log.ends.push(e)
        race = null
      },
    })
    every(1000 / fps, () => {
      if (!race || !client.race) return
      const { tick, cars } = client.race
      client.advance(1 / fps, drive(cars[Math.max(0, race.me)], race.track, tick))
    })
    return { client, log, sockets, cut: () => sockets.at(-1).close() }
  }

  /**
   * A page with `pack.net`. The screens are missing, what they do with the
   * connection is here: see `bd` in the published game.
   */
  let faces = 0
  function person({
    name = 'Ana',
    delay = 40,
    loadout = {},
    paint = null,
    vehicle,
    device,
    drive = follow,
    address,
    print = PRINT, // of this page
  } = {}) {
    const face = ++faces
    const heard = []
    const log = { errors: [], ends: [], starts: [], states: [] }
    let secret = 0
    let shelf = {}
    let room = null
    let race = null
    let down = false
    const sockets = []
    const quit = () => {
      const old = room
      room = race = null
      old?.close()
    }
    const net = network({
      url: 'ws://evening',
      game: game.sim,
      arena: here,
      print,
      keys: {
        get: () => device ?? String(face * 1000 + secret).padStart(40, 'k'),
        renew: () => secret++,
      },
      shelf: { read: () => structuredClone(shelf), write: v => (shelf = structuredClone(v)) },
      driver: () => ({ name, loadout, paint, vehicle }),
      timers: w.timers,
      now: () => w.now,
      tune: { timer: () => 0 },
      quit,
      enter(kind, o) {
        quit()
        const mine = net.client({
          player: { name, loadout, paint },
          onState: s => {
            if (mine !== room) return
            log.states.push(s)
            if (s.status === 'closed') quit()
          },
          onError: e => mine === room && log.errors.push(e),
          onStart(u) {
            if (mine !== room) return
            race = u
            log.starts.push(u)
          },
          onEnd(e) {
            if (mine !== room) return
            log.ends.push(e)
            race = null
          },
        })
        room = mine
        if (kind === 'host') mine.create(o)
        else if (kind === 'queue') mine.quick(o)
        else if (kind === 'recover') mine.returnRanked()
        else mine.join(o.code, { watch: o.watch })
      },
      socket() {
        const s = socket(typeof delay === 'function' ? delay : () => delay, address)
        if (down) s.close()
        sockets.push(s)
        return s
      },
    })
    net.on(e => heard.push(e))
    every(1000 / 30, () => {
      if (!race || !room?.race) return
      const { tick, cars } = room.race
      room.advance(1 / 30, drive(cars[Math.max(0, race.me)], race.track, tick))
    })
    net.connect()
    return {
      net,
      log,
      heard,
      sockets,
      get room() {
        return room
      },
      get shelf() {
        return shelf
      },
      /** Pull the plug, and put it back. */
      plug(value) {
        down = !value
        if (down) sockets.at(-1)?.close()
      },
      /** Wait for an answer while the virtual time goes on. */
      async wait(promise, seconds = 30) {
        let done = false
        const both = promise.then(
          v => ((done = true), v),
          e => ((done = true), Promise.reject(e)),
        )
        both.catch(() => {})
        const end = w.now + seconds * 1000
        while (!done && w.now < end) {
          await w.run(w.now + 20)
          await new Promise(setImmediate)
        }
        if (!done) throw Error('No answer in ' + seconds + ' s.')
        return both
      },
    }
  }

  return {
    person,
    w,
    get lobby() {
      return lobby
    },
    /** The new server takes the place of the first one, at the same address. */
    upgrade(next = print) {
      print = next
      lobby.cutAll()
      first = false
      lobby = open(2)
      questions.attach(lobby)
    },
    /** The server starts no races any more, and says nothing about it. */
    sleep: () => (asleep = true),
    records,
    races,
    failures,
    page,
    socket,
    date,
    run: seconds => w.run(w.now + seconds * 1000),
    /** Run until something is true, at most `seconds`. */
    async until(fn, seconds = 60) {
      const end = w.now + seconds * 1000
      while (!fn()) {
        if (w.now >= end) throw Error('It did not happen in ' + seconds + ' s.')
        await w.run(w.now + 100)
      }
    },
  }
}

/** A driven lap, as Time attack hands it in. `hold` drives slower. */
export function lap({
  track = 0,
  day,
  plan,
  laps = 1,
  rule,
  sky,
  mode,
  loadout = {},
  hold = 1,
  seconds = 200,
} = {}) {
  const desc = trial({ track, plan, day, laps, loadout: tidy(loadout), rule, sky, mode })
  const race = game.race(desc)
  const road = game.track(desc)
  const inputs = []
  const [car] = race.cars
  while (!car.finished) {
    if (race.tick > seconds * 120) throw Error('The lap has no end.')
    const input = follow(car, road)
    // Less than full throttle can be the quicker way round: hold back the speed itself.
    const word = pack({ ...input, throttle: hold < 1 && car.speed > 7 * hold ? 0 : input.throttle })
    inputs.push(word)
    race.step([unpack(word)])
  }
  // Keep the result of this drive separate from the next one. In a hot
  // Node 25 run the second lap could overwrite the first pair of times,
  // leaving the first lap's input stream attached to a different finish.
  return Object.freeze({
    track,
    laps,
    loadout,
    inputs: Uint32Array.from(inputs),
    time: car.finished,
    bestLap: car.bestLap,
  })
}

/** Steer along the middle of the road, and round what stands there. */
export function follow(car, track) {
  const ahead = 1.5 + Math.max(0, car.speed) * 0.4
  const s = car.s + ahead
  // A bridge beside the middle needs the right place some metres before it.
  const d = track.shapes ? guide(track, s, guide(track, s + 7, 0)) : 0
  const p = track.sample(s, d)
  let want = Math.atan2(p.x - car.x, car.z - p.z) - car.yaw
  want = Math.atan2(Math.sin(want), Math.cos(want))
  return {
    steer: Math.max(-1, Math.min(1, want * 2.2)),
    throttle: car.speed > 7 && Math.abs(want) > 0.3 ? 0.3 : 1,
    brake: 0,
    recover: car.stuck > 1.2 || !!car.tipped,
  }
}

/** A rover with everything that the first version of the game did not have. */
export const TUNED = {
  skin: 3,
  kind: 'pebble',
  build: { tire: 'mud', engine: 'diesel', stage: 2, turbine: 3, tank: 1, springs: 2 },
  damage: { v: 1, hits: [[10, 40, -50, 10, 60, 0]], lost: ['lid'], bent: [0, 20, 0, 0] },
}

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const humans = players => players.filter(p => !p.bot).length
export const never = promise =>
  promise.then(
    () => Promise.reject(Error('It should say no.')),
    e => e,
  )
