// One way to build a race, for the page, the server and the check of records.
//
// Everything that changes how a race goes stands in its description, plain JSON:
//
//   { rules, track, plan?, laps, seed, skill, players: [loadout, ...],
//     mode: 'race' | 'trial', turbo, items: { cells, nuts }, rule? }
//
// The same description and the same inputs give the same race everywhere. That
// is what prediction, replays and the tables of records stand on, so raise
// RULES whenever the same inputs would give another race: tables of older rules
// close by themselves and new ones open.
//
// An area adds what it knows about in two lists:
//   FIELDS   more fields of a loadout, each with a function that cleans it
//   LAYERS   more options for tuned(), worked out from the description
import { HZ, layout, tuned } from './race.mjs'
import { BOT, REST, unpack } from './wire.mjs'

export const RULES = 1
export const CLASSIC = 'classic' // the race of the server that runs since version 1.0

/** name -> { tidy(value) -> clean value or undefined, old?(value, loadout) } */
export const FIELDS = {}
/** (race of the simulation, track, description) -> options for tuned() */
export const LAYERS = []

const whole = (v, most) => (Number.isInteger(v) && v >= 0 && v <= most ? v : 0)
const share = v => (Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0.5)

/** The parts that the game had from the start, and nothing else. */
export function classic(raw) {
  const from = raw && typeof raw === 'object' ? raw : {}
  const out = {
    skin: whole(from.skin, 7),
    tires: whole(from.tires, 3),
    motor: whole(from.motor, 2),
    battery: whole(from.battery, 2),
    wing: !!from.wing,
    guard: !!from.guard,
    gear: share(from.gear),
    springs: share(from.springs),
    bias: share(from.bias),
  }
  // Newer parts say which old part comes nearest.
  for (const [name, field] of Object.entries(FIELDS))
    if (field.old && from[name] !== undefined) field.old(from[name], out)
  return out
}

/** A loadout from a save or from the network: only what the rules know. */
export function loadout(raw) {
  const from = raw && typeof raw === 'object' ? raw : {}
  const out = classic({ ...from, ...Object.fromEntries(Object.keys(FIELDS).map(k => [k])) })
  for (const [name, field] of Object.entries(FIELDS)) {
    const value = from[name] === undefined ? undefined : field.tidy(from[name])
    if (value !== undefined && value !== null) out[name] = value
  }
  return out
}

/** Equal parts for everybody in a room; looks stay. An area may put its parts into SAME. */
export const SAME = {}
const LOOKS = ['skin', 'kind', 'type', 'paint']
export const equal = from =>
  loadout({
    ...SAME,
    ...Object.fromEntries(LOOKS.filter(k => from[k] !== undefined).map(k => [k, from[k]])),
  })

// Rivals of the game, as in its own races. An area may dress them further.
const NAMES = ['Juno', 'Kit', 'Ollie', 'Sol', 'Max', 'Lia', 'Bex']
export const RIVALS = [] // functions (loadout, { region, skill, k, seed }) -> loadout
export function rival({ region, skill, k, seed = 0, old = false }) {
  const tires = region === 3 || region === 5 ? 2 : region === 1 || region === 2 ? 1 : 0
  const skin = (seed + k) % 8
  let parts = classic({
    skin,
    tires: skill > 0 && k !== 1 ? tires : 0,
    wing: k === 1 || skin === 6,
    motor: skill === 2 && k % 2 ? 2 : 0,
    guard: skin === 2,
  })
  if (!old) for (const dress of RIVALS) parts = dress(parts, { region, skill, k, seed })
  return { name: NAMES[(seed + k) % NAMES.length], loadout: parts }
}

/** The description of a lap or a run against the clock: one rover, standing start. */
export const trial = ({ track, plan, laps = 1, loadout: parts, rule }) => ({
  rules: RULES,
  mode: 'trial',
  track,
  ...(plan ? { plan } : {}),
  laps,
  seed: 7,
  skill: 2,
  turbo: true,
  items: { cells: true, nuts: true },
  ...(rule ? { rule } : {}),
  players: [parts],
})

/**
 * sim      { Ns, So } of the game: builds a race and a circuit
 * wasm     a function that returns the module of the simulation
 * old      { Ns, So, wasm } for races of the first server, when they differ
 * build    makes a circuit from the plan of a player, when the editor is there
 */
export function arena({ sim, wasm, old = null, build = null }) {
  const plans = new Map()
  function track(desc) {
    if (desc.rules === CLASSIC) return (old ?? sim).So(desc.track)
    if (!desc.plan) return sim.So(desc.track)
    if (!build) throw Error('This version cannot build circuits of players.')
    const key = JSON.stringify(desc.plan)
    if (!plans.has(key)) {
      if (plans.size > 7) plans.delete(plans.keys().next().value)
      plans.set(key, build(desc.plan))
    }
    return plans.get(key)
  }

  /** `me`: whose moves are heard. It changes nothing in the race itself. */
  function race(desc, { me = 0 } = {}) {
    const road = track(desc)
    const { players, laps, seed, skill } = desc
    const options = { players, laps, seed, skill }
    if (desc.rules === CLASSIC) return (old ?? sim).Ns((old?.wasm ?? wasm)(), road, options)
    const bare = sim.Ns(wasm(), road, options)
    const more = Object.assign({}, ...LAYERS.map(layer => layer(bare, road, desc)))
    return tuned(bare, road, {
      skill,
      me: Math.max(0, me),
      rival: desc.mode === 'race' ? -1 : 0,
      turbo: desc.turbo !== false,
      rule: desc.rule ?? null,
      items: layout(road, desc.items ?? {}),
      ...more,
    })
  }

  /**
   * Drive the inputs of a run again, one word per tick. The times come from
   * here and never from the player. With `path` it also keeps the line for a
   * ghost: 30 poses a second, as the game stores its own.
   * It yields now and then, so a page can spread the work.
   */
  function* driving(run, { path = false } = {}) {
    const it = race(trial(run))
    const [car] = it.cars
    const line = []
    const input = {}
    const list = [null]
    const { inputs } = run
    while (!car.finished && it.tick < inputs.length) {
      const word = inputs[it.tick]
      // Only people get into the tables: the bot of the simulation does not.
      if (word === BOT) return null
      list[0] = unpack(word, input)
      it.step(list)
      if (path && it.tick % 4 === 0)
        line.push([car.x, car.y, car.z, car.yaw, car.pitch, car.roll, car.progress])
      if (it.tick % HZ === 0) yield it.tick
    }
    if (!car.finished) return null
    return { time: car.finished, bestLap: car.bestLap, ticks: it.tick, path: line }
  }
  const finish = steps => {
    for (;;) {
      const { done, value } = steps.next()
      if (done) return value
    }
  }
  return {
    track,
    race,
    driving,
    /** { time, bestLap, ticks, path } or null when the run does not finish. */
    drive: (run, options) => finish(driving(run, options)),
  }
}
export { REST }
