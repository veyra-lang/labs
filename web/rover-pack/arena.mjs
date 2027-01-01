// One way to build a race, for the page, the server and the check of records.
//
// Everything that changes how a race goes stands in its description, plain JSON:
//
//   { rules, track, plan?, laps, seed, skill, players: [loadout, ...],
//     mode: 'race' | 'trial' | 'daily' | 'bots', turbo, items: { cells, nuts }, rule?, sky? }
//
// The same description and the same inputs give the same race everywhere. That
// is what prediction, replays and the tables of records stand on, so raise
// RULES whenever the same inputs would give another race: tables of older rules
// close by themselves and new ones open.
//
// An area adds what it knows about to the lists below, in rules.mjs.
import { HZ, layout, tuned } from './race.mjs'
import { nitroLog } from './replay/nitro-log.mjs'
import { contactLog } from './replay/contact.mjs'
import { BOT, REST, unpack } from './wire.mjs'
import { archivedMelt, circuit, known, oldRoad } from './course/index.mjs'

export const RULES = 2 // 2: the fifty circuits have new roads
export const CLASSIC = 'classic' // the race of the server that runs since version 1.0

/** name -> { tidy(value) -> clean value or undefined, old?(value, loadout) } */
export const FIELDS = {}
/** (race of the simulation, track, description) -> options for tuned() */
export const LAYERS = []
/** (loadout) -> what the simulation needs beyond it, like the chassis of a kind */
export const PLAYERS = []
/** (race of the simulation, track, description) -> the race with what moves on the circuit */
export const ROADS = []
/** rule -> (race of the simulation, track, description) -> the race with this rule */
export const WRAPS = {}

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

/**
 * Equal parts for everybody in a room; looks stay. An area may put its parts into
 * SAME: a value, or a function that knows the circuit.
 */
export const SAME = {}
const LOOKS = ['skin', 'kind', 'type', 'paint', 'flag']
export const equal = (from, track) =>
  loadout({
    ...Object.fromEntries(
      Object.entries(SAME).map(([k, v]) => [k, typeof v === 'function' ? v(track) : v]),
    ),
    ...Object.fromEntries(LOOKS.filter(k => from[k] !== undefined).map(k => [k, from[k]])),
  })

// Rivals of the game, as in its own races. An area may dress them further.
const NAMES = [
  'Juno',
  'Kit',
  'Ollie',
  'Sol',
  'Max',
  'Lia',
  'Bex',
  'Pep',
  'Jo',
  'Remy',
  'Kai',
  'Noa',
  'Gus',
  'Tess',
  'Teo',
  'Luca',
  'Ash',
  'Ivy',
  'Kim',
  'Uma',
  'Sky',
  'Nico',
  'Ezra',
  'Finn',
  'Mika',
  'Cleo',
  'Rae',
  'Ari',
  'Pip',
  'Bao',
]
const DRIVERS = [
  ...new Set([
    ...NAMES,
    ...`
Arlo Ava Basil Cleo Cruz Dara Eden Enzo Esme Finn Gia Hal Iris Jax Jin Jules Kira Koa Leni Lina Luc Lux Mara Miro Nico Nova Otto Pax Piper Pola Rio Sage Sora Uma Vega Yara Zoe
Ajax Comet Pixel Dash Blink Chai Dune Ember Fern Flint Frost Gale Halo Indie Jazz Kiwi Lark Leaf Mist Moss Orbit Pico Pink Quinn Rain Reed Rush Sid Slate Sonic Sol Tango Tide Val West Wolf Yuki Ziggy
Alden Ana Bao Beck Belle Birch Blue Cam Cass Cora Dale Dawn Echo Eli Etta Felix Flo Freya Hugo Jade Jess Kai Kato Knox Lake Leo Lola Lou Mae Mari Mika Milo Nia Noor Oak Ollie Opal Oscar Paris Puck Ray Rhea Rex Rocky Ruby Sam Skye Star Tess Theo Van Vic Wren Zack
Aero Alpha Arrow Ash Astro Beau Bo Bolt Bri Cedar Cherry Coco Coral Delta Demi Dino Dust Eddy Elm Eva Faye Fox Gigi Gin Gray Hera Hope Ice Ivo June Ken Kite Lara Lee Lilac Link Liv Luca Luna Mako Mint Mira Mona Moon Ned Neon Nina Noel Odin Olive Ora Poppy Robin Rory Rose Rue Scout Sid Silva Snow Sonny Spark Steel Storm Sunny Teo Toby Vera Vivi Walt Willow Wynn Yas Zane
Atlas Axel Bits Bob Bowie Chip Della Dex Dot Elle Elio Eva Fay Ford Gio Gus Hans Izzy Jet Jojo Lane Lotus Lulu Maggie Mars Maya Nell Ora Oz Pearl Remi Rex Rin River Robin Ronan Roy Salt Sea Sol Sid Soli Taro Tia Uma Violet Wade Zoe
`
      .trim()
      .split(/\s+/),
  ]),
]
export const botName = (seed, k) => DRIVERS[(seed + k) % DRIVERS.length]
// Functions (loadout, about) -> loadout. `about` is what rival() got:
//   k      1 for the first bot, 2 for the next ...
//   track  the circuit
//   mine   the loadout of the player whom they should match; missing = good parts
export const RIVALS = []
export function rival({
  region,
  skill,
  k,
  seed = 0,
  old = false,
  track,
  mine,
  grid = { count: k },
}) {
  const tires = region === 3 || region === 5 ? 2 : region === 1 || region === 2 ? 1 : 0
  const skin = (seed + k) % 8
  let parts = classic({
    skin,
    tires: skill > 0 && k !== 1 ? tires : 0,
    wing: k === 1 || skin === 6,
    motor: skill === 2 && k % 2 ? 2 : 0,
    guard: skin === 2,
  })
  if (!old)
    for (const dress of RIVALS) parts = dress(parts, { region, skill, k, seed, track, mine, grid })
  return { name: botName(seed, k), loadout: parts }
}

/** The rovers of a race against bots that the server can drive again: the own one first. */
export const grid = ({ own, track, skill, seed, count }) => {
  const grid = { count: count - 1 }
  return [
    own,
    ...Array.from(
      { length: grid.count },
      (_, k) => rival({ region: track.region, skill, k: k + 1, seed, track, grid }).loadout,
    ),
  ]
}

/** The description of a lap or a run against the clock: one rover, standing start. */
export const trial = ({
  track,
  plan,
  laps = 1,
  loadout: parts,
  rule,
  mode = 'trial',
  seed = 7,
  skill = 2,
  sky, // some skies wet the road
  day,
  legacyMelt,
  legacyCoins,
}) => ({
  rules: RULES,
  mode,
  track,
  ...(plan ? { plan } : {}),
  ...(oldRoad({ track, day, legacyMelt, plan }) ? { legacyMelt: true } : {}),
  laps,
  seed,
  skill,
  turbo: true,
  items: { cells: true, nuts: true, ...(legacyCoins === true ? { legacy: true } : {}) },
  ...(rule ? { rule } : {}),
  ...(sky ? { sky } : {}),
  players: [parts],
})

/**
 * sim      { Ns, So } of the game: builds a race and a circuit
 * wasm     a function that returns the module of the simulation
 * old      { Ns, So, wasm } for races of the first server, when they differ
 * build    makes a circuit from the plan of a player, when the editor is there
 */
export function arena({ sim, wasm, old = null, build = null }) {
  // The last circuits stay: things, weather and maps hang on the same object.
  const roads = new Map()
  function track(desc) {
    if (desc.rules === CLASSIC) return (old ?? sim).So(desc.track)
    if (oldRoad(desc)) return archivedMelt()
    const key = desc.plan ? JSON.stringify(desc.plan) : desc.track
    let road = roads.get(key)
    if (road) roads.delete(key)
    else if (!desc.plan) road = known(desc.track) ? circuit(desc.track) : sim.So(desc.track)
    else if (build) road = build(desc.plan)
    else throw Error('This version cannot build circuits of players.')
    if (roads.size > 11) roads.delete(roads.keys().next().value)
    roads.set(key, road)
    return road
  }

  /** `me`: whose moves are heard. It changes nothing in the race itself. */
  function race(desc, { me = 0 } = {}) {
    const road = track(desc)
    const { players, laps, seed, skill } = desc
    if (desc.rules === CLASSIC)
      return (old ?? sim).Ns((old?.wasm ?? wasm)(), road, { players, laps, seed, skill })
    const dressed = players.map(p => Object.assign({ ...p }, ...PLAYERS.map(more => more(p))))
    let bare = sim.Ns(wasm(), road, { players: dressed, laps, seed, skill })
    for (const more of ROADS) bare = more(bare, road, desc)
    if (Object.hasOwn(WRAPS, desc.rule ?? '')) bare = WRAPS[desc.rule](bare, road, desc)
    const more = Object.assign({}, ...LAYERS.map(layer => layer(bare, road, desc)))
    return tuned(bare, road, {
      skill,
      me: Math.max(0, me),
      rival: desc.mode === 'race' ? -1 : 0,
      turbo: desc.turbo !== false,
      rule: desc.rule ?? null,
      items: layout(road, desc.items ?? {}),
      legacyPlaces: !!desc.items?.legacy,
      ...more,
    })
  }

  /**
   * Drive the inputs of a run again, one word per tick. The times come from
   * here and never from the player. With `count` it is a race against bots, and
   * only a win has a time. With `path` it also keeps the line for a
   * ghost: 30 poses a second, as the game stores its own.
   * It yields now and then, so a page can spread the work.
   */
  function* driving(run, { path = false } = {}) {
    const desc = trial(run)
    const { skill, seed } = desc
    if (run.count > 1)
      desc.players = grid({ own: run.loadout, track: track(desc), skill, seed, count: run.count })
    const it = race(desc)
    const [car] = it.cars
    const line = []
    const input = {}
    const list = desc.players.map(() => null)
    const { inputs } = run
    // The server can request the visual state for an existing verified
    // ghost. Normal record verification and races allocate nothing here.
    const heat = path && run.nitro === true ? nitroLog(1, inputs.length) : null
    const ground = path && run.contact === true ? contactLog() : null
    ground?.sample(car, it.tick)
    while (!car.finished && !car.out && it.tick < inputs.length) {
      const word = inputs[it.tick]
      // Only people get into the tables: the bot of the simulation does not.
      if (word === BOT) return null
      list[0] = unpack(word, input)
      it.step(list)
      heat?.sample(it)
      ground?.sample(car, it.tick)
      it.harm?.events() // Nobody listens.
      it.harm?.struck()
      if (path && it.tick % 4 === 0)
        line.push([car.x, car.y, car.z, car.yaw, car.pitch, car.roll, car.progress])
      if (it.tick % HZ === 0) yield it.tick
    }
    if (!car.finished) return null
    return {
      time: car.finished,
      bestLap: car.bestLap,
      ticks: it.tick,
      path: line,
      ...(heat ? { nitro: heat.trace() } : {}),
      ...(ground ? { contact: ground.trace() } : {}),
    }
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
    /** The loadouts of a race against bots that counts: { track, own, skill, seed, count }. */
    grid: about => grid({ ...about, track: track(about) }),
    /** { time, bestLap, ticks, path } or null when the run does not finish. */
    drive: (run, options) => finish(driving(run, options)),
  }
}
export { REST }
/** The most rovers in one race. A server says how many its simulation takes. */
export const MOST = 30
