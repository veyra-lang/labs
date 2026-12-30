// A whole online evening in one process and in virtual time: the lobby, the
// races, the file with the records, and pages with the real client code.
import { RULES } from '../web/rover-pack/arena.mjs'
import { link } from '../web/rover-pack/link.mjs'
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
  friends: true,
  turbo: true,
  reactions: true,
  daily: true,
}

export function evening({ file = ':memory:', seed = 1, from = MORNING, look = {} } = {}) {
  const w = clockwork()
  const date = () => from + w.now
  const here = { ...game, ...look }
  const records = store(file, { now: date, rules: RULES })
  const races = inline(racer, { now: () => w.now, world: here })
  const questions = asks({ store: records, races, world: here, clock: date })
  const failures = []
  questions.log = error => failures.push(error)
  const lobby = hall({
    races,
    world: here,
    store: records,
    asks: questions,
    now: () => w.now,
    random: dice(seed),
    features: { ...FEATURES, circuits: !!here.build },
  })
  questions.attach(lobby)
  const every = (ms, work) => {
    const again = () => {
      work()
      w.at(w.now + ms, again)
    }
    w.at(w.now, again)
  }
  every(8, () => races.step())
  every(250, () => lobby.step())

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
    s.send = pipe(delay, data => s.readyState === 1 && line.message(data))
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

  return {
    w,
    lobby,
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

/** Steer along the middle of the road. */
export function follow(car, track) {
  const ahead = 1.5 + Math.max(0, car.speed) * 0.4
  const p = track.sample(car.s + ahead, 0)
  let want = Math.atan2(p.x - car.x, car.z - p.z) - car.yaw
  want = Math.atan2(Math.sin(want), Math.cos(want))
  return {
    steer: Math.max(-1, Math.min(1, want * 2.2)),
    throttle: car.speed > 7 && Math.abs(want) > 0.3 ? 0.3 : 1,
    brake: 0,
    recover: car.stuck > 1.2 || !!car.tipped,
  }
}
