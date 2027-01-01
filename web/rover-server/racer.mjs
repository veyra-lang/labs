// The races of one thread. It drives them, hands inputs on, and checks runs
// against the clock by driving them again. Used directly in tests, and as a
// worker by pool.mjs, so that a long check never holds up a race.
import fs from 'node:fs'
import { inspectRoad } from './community-test.mjs'
import { receive } from './ingress.mjs'
import { daily, today } from '../rover-pack/calendar.mjs'
import { isMainThread, parentPort, workerData } from 'node:worker_threads'
import { MOST, arena, loadout, trial } from '../rover-pack/arena.mjs'
import '../rover-pack/rules.mjs'
import { putPath, putDrive, takeDrive } from '../rover-pack/wire.mjs'
import { game as current } from './game/sim.mjs'
import { game as classic } from './classic/sim.mjs'
import { frames, streams } from './races.mjs'
import { checkCareer } from './progress/replay.mjs'
import { layout, tuned } from '../rover-pack/race.mjs'
import { chassis } from '../rover-pack/kinds.mjs'
import { outfit } from '../rover-pack/upgrades.mjs'
import { weatherOf } from '../rover-pack/forecast.mjs'
import { live } from '../rover-pack/course/live.mjs'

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
    reference(track, kit, { laps, rule, sky }) {
      const options = { players: [{ ...kit, chassis: chassis(kit) }], laps, skill: 2, seed: 7 }
      const bare = body.rover(now, track, options)
      const road = track.shapes ? live(bare, track, options) : bare
      return tuned(road, track, {
        skill: 2,
        items: layout(track, { nuts: false }),
        rule,
        specs: outfit(road, [kit.build], [kit.kind]),
        weather: weatherOf(track, { seed: 0, laps: 1, mode: 'trial', sky }),
      })
    },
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

// Preload the two most likely starts. Live races hold their own roads. All
// further roads are built on demand and share the bounded circuit cache.
export function warmer(game = world(), { races = true } = {}) {
  const left = [...new Set([0, daily(today(), game.list.length).track])]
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
export function racer({ post, now = clock, world: game = world(), pause }) {
  const races = new Map()
  let spent = 0
  let jobs = Promise.resolve()

  function open({ id, desc, seats, round, wire, rate }) {
    const make = wire === 2 ? streams : frames
    const race = make({
      sim: game.race(desc),
      laps: desc.laps,
      seats,
      round,
      rate,
      send: data => post({ op: 'all', id, data }),
      ranked: desc.ranked === true,
      crossed: desc.ranked ? (index, seconds) => post({ op: 'crossed', id, index, seconds }) : null,
    })
    races.set(id, race)
  }
  function take(id, seat, data) {
    const race = races.get(id)
    if (!race || race.over) return
    let fine = false
    try {
      fine = race.take(seat, data, now())
    } catch {
      // Malformed input affects only its sender.
    }
    if (!fine) post({ op: 'bad', id, seat })
  }
  function hear(m) {
    if (m.op === 'inputs') return receive(m.data, take)
    const race = races.get(m.id)
    switch (m.op) {
      case 'open':
        return open(m)
      case 'go':
        return race?.go(m.at)
      case 'take':
        return take(m.id, m.seat, m.data)
      case 'welcome':
        if (!race) return
        // A page that comes back counts its inputs from what is known here.
        if (m.resume && m.seat >= 0) race.resume?.(m.seat)
        for (const data of race.welcome(m.from ?? 0)) post({ op: 'one', id: m.id, to: m.to, data })
        return
      case 'close':
        return void races.delete(m.id)
      case 'check': {
        if (m.run.career) {
          // Large-grid validation shares one low-priority queue. Never run
          // multiple 201-rover simulations concurrently in the verifier.
          jobs = jobs
            .then(() => checkCareer(game, m.run.career, pause))
            .catch(() => null)
            .then(result => post({ op: 'checked', id: m.id, result }))
          return
        }
        let result = null
        try {
          if (m.run.inspectRoad) result = inspectRoad(game, m.run.plan)
          else {
            const inputs = takeDrive(m.run.inputs)
            result = game.drive({ ...m.run, inputs }, { path: m.run.path })
            if (result) {
              result.path = m.run.path ? putPath(result.path) : null
              // Canonical bytes of the completed drive. Extra input from
              // the frame that crossed the line is never stored or rewarded.
              if (m.run.canonical) {
                if (
                  !Number.isSafeInteger(result.ticks) ||
                  result.ticks <= 0 ||
                  result.ticks > inputs.length
                )
                  result = null
                else result.commands = putDrive(inputs.subarray(0, result.ticks))
              }
            }
          }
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
  let playing = false
  // Allow the live race thread to retain most of the CPU budget, even
  // while verifying a huge offline replay. No sleeps on the socket thread.
  const pause = () => new Promise(done => (playing ? setTimeout(done, 66) : setImmediate(done)))
  const host = racer({ post, pause })
  parentPort.on('message', m => {
    if (m.op === 'playing') playing = m.on
    else host.hear(m)
  })
  if (workerData.races === 'drive') {
    setInterval(() => host.step(), 7)
    const warm = warmer()
    const idle = setInterval(() => host.size || warm() || clearInterval(idle), 60)
    setInterval(() => post({ op: 'load', busy: host.load() / 5000, races: host.size }), 5000)
  }
  post({ op: 'ready' })
}
