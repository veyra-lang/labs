// The races of one thread. It drives them, hands inputs on, and checks runs
// against the clock by driving them again. Used directly in tests, and as a
// worker by pool.mjs, so that a long check never holds up a race.
import fs from 'node:fs'
import { isMainThread, parentPort, workerData } from 'node:worker_threads'
import { MOST, arena, loadout, trial } from '../rover-pack/arena.mjs'
import '../rover-pack/rules.mjs'
import { putPath, takeDrive } from '../rover-pack/wire.mjs'
import { game as current } from './game/sim.mjs'
import { game as classic } from './classic/sim.mjs'
import { frames, streams } from './races.mjs'

/** The same clock in every thread, in ms. */
export const clock = () => Number(process.hrtime.bigint()) / 1e6

const load = where => new WebAssembly.Module(fs.readFileSync(new URL(where, import.meta.url)))
// Parts of the pack that another area makes. Without them the first ones do.
const optional = file =>
  import(file).catch(error => {
    if (error.code !== 'ERR_MODULE_NOT_FOUND') throw error
    return null
  })
const course = await optional('../rover-pack/course/build.mjs') // circuits from plans
const eye = await optional('../rover-pack/course/check.mjs') // what is wrong with a plan
const body = await optional('../rover-pack/sim/rover.mjs') // the new simulation
const show = await optional('../rover-pack/physics.mjs') // poses between two ticks
const last = await optional('../rover-pack/survival/list.mjs') // circuits for the last rover

let shared = null
/** Everything a server needs of the game, once per thread. */
export function world() {
  if (shared) return shared
  const sim = current({ course, between: show?.between })
  const now = load(body ? '../rover-pack/files/rover.wasm' : './game/rally.wasm')
  const old = classic()
  const then = load('./classic/rally.wasm')
  const field = arena({
    sim: { So: sim.So, Ns: body?.rover ?? sim.Ns },
    wasm: () => now,
    old: { Ns: old.Ns, So: old.So, wasm: () => then },
    build: course?.build,
  })
  return (shared = {
    ...field,
    sim,
    list: sim.hi,
    check: eye?.check,
    build: course?.build,
    survival: last?.CIRCUITS ?? null, // circuit -> laps
  })
}

/** How many rovers the simulation takes, at most MOST. */
export function room(game = world()) {
  const own = loadout({})
  try {
    const desc = trial({ track: 0, laps: 1, loadout: own })
    game.race({ ...desc, players: Array(MOST).fill(own) })
    return MOST
  } catch {
    return 6
  }
}

/**
 * The first race on a circuit takes a fifth of a second to set up: its road, the
 * lines of the bots, its weather. The next ones find all that. Each call sets up
 * one more circuit, so that a race that runs does not have to wait for it later.
 */
export function warmer(game = world(), { races = true } = {}) {
  const left = Array.from(game.list, (_, id) => id)
  return () => {
    const id = left.shift()
    if (id === undefined) return false
    const own = loadout({})
    const players = game.grid({ track: id, own, skill: 1, seed: id, count: 6 })
    if (!races) return true
    const plain = { track: id, laps: 1, loadout: own, seed: id, skill: 1 }
    const race = game.race({ ...trial(plain), mode: 'race', players })
    race.step(players.map(() => null))
    race.weather?.exposure(0) // the map of roofs and trees, else made with the first drop
    return true
  }
}

/** `post(message)` tells the owner of the races what happened. */
export function racer({ post, now = clock, world: game = world() }) {
  const races = new Map()
  let spent = 0

  function open({ id, desc, seats, round, wire, rate }) {
    const make = wire === 2 ? streams : frames
    const race = make({
      sim: game.race(desc),
      seats,
      round,
      rate,
      send: data => post({ op: 'all', id, data }),
    })
    races.set(id, race)
  }
  function hear(m) {
    const race = races.get(m.id)
    switch (m.op) {
      case 'open':
        return open(m)
      case 'go':
        return race?.go(m.at)
      case 'take': {
        if (!race || race.over) return
        let fine = false
        try {
          fine = race.take(m.seat, m.data, now())
        } catch {
          /* Not a message of the game: the sender has to go. */
        }
        if (!fine) post({ op: 'bad', id: m.id, seat: m.seat })
        return
      }
      case 'welcome':
        if (!race) return
        // A page that comes back counts its inputs from what is known here.
        if (m.resume && m.seat >= 0) race.resume?.(m.seat)
        for (const data of race.welcome(m.from ?? 0)) post({ op: 'one', id: m.id, to: m.to, data })
        return
      case 'close':
        return void races.delete(m.id)
      case 'check': {
        let result = null
        try {
          const inputs = takeDrive(m.run.inputs)
          result = game.drive({ ...m.run, inputs }, { path: m.run.path })
          if (result) result.path = m.run.path ? putPath(result.path) : null
        } catch {
          /* Inputs that nobody can drive are no run. */
        }
        return post({ op: 'checked', id: m.id, result })
      }
    }
  }
  function step() {
    const time = now()
    for (const [id, race] of races) {
      race.step(time)
      if (!race.over) continue
      races.delete(id)
      post({ op: 'over', id, results: race.results(), tick: race.tick })
    }
    spent += now() - time
  }
  return {
    hear,
    step,
    get size() {
      return races.size
    },
    /** Milliseconds of work since the last question. */
    load() {
      const out = spent
      spent = 0
      return out
    },
  }
}

if (!isMainThread && workerData?.races) {
  const post = message => parentPort.postMessage(message)
  const host = racer({ post })
  parentPort.on('message', message => host.hear(message))
  if (workerData.races === 'drive') {
    setInterval(() => host.step(), 7)
    const warm = warmer()
    const idle = setInterval(() => host.size || warm() || clearInterval(idle), 60)
    setInterval(() => post({ op: 'load', busy: host.load() / 5000, races: host.size }), 5000)
  }
  post({ op: 'ready' })
}
