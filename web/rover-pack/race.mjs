// Turbo and pickups on top of the Wasm rover simulation.
//
// The wrapper never invents motion. It reads the state of the rovers after
// each tick and writes one input of the simulation: how long a boost still
// lasts. Everything it remembers sits in one Float32Array that travels with
// the race snapshot, so a replay from any point repeats the race exactly.
import { gate } from './jet.mjs'
import { tach } from './upgrades.mjs'
import { underfoot } from './forecast.mjs'
import { cos, sin } from './course/math.mjs' // the same in every browser
import { underwheel } from './film.mjs'

export const HZ = 120
const DT = 1 / HZ

export const TURBO = {
  draft: 0.24, // per second behind another rover
  drift: 0.34, // per second of a real slide
  air: 0.6, // per second with six wheels off the ground
  pass: 0.12, // for each rover overtaken
  cell: 0.22, // for a bag of food
  nut: 0.5, // for a bottle of kefir
  launch: 0.3, // for throttle on the green light
  drain: 0.36, // per second while it burns
  arm: 0.14, // the smallest charge that starts a burn
  hold: 0.05, // seconds of boost written every tick
  speed: 1.28, // top speed while it burns
  pull: 2.2, // torque while it burns
  kick: 9, // m/s² on top of that at the moment it lights
  lit: 14, // ticks the kick lasts
}

// Bags stand in arcs of four. Three bottles of kefir per circuit stand near the
// edge. In the data a bag is a 'cell' and a kefir is a 'nut': the names are older.
const BACK = { cell: 6 * HZ, nut: 14 * HZ }

// The turbo of a rover that nobody described. The garage says what each rover
// has: see upgrades.mjs. Without a turbine `on` is false and nothing burns.
const STOCK = {
  on: true,
  cap: 1, // how much the tank holds
  thrust: 0, // what the jet pushes, in m/s per second. It needs no grip.
  peak: 0, // the speed where the jet stops pushing, in m/s
  thirst: 1,
  trickle: 0, // what an intake adds per second at 29 km/h
}
// The first half second of a burn hits harder, and drinks more for it: many
// short burns win nothing over a long one.
const KICK = 1.4
const KICK_TICKS = HZ / 2
const NUTS = 3
const wrap = (a, b, length) => {
  const d = a - b
  return d - Math.round(d / length) * length
}

/** Deterministic pseudo random numbers for placing things on a circuit. */
export function dice(seed) {
  let a = seed >>> 0 || 1
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Bags in short arcs and three bottles of kefir per circuit. */
export function layout(track, { cells = true, nuts = true } = {}) {
  // A circuit may say itself where they stand.
  if (track.goods) return track.goods.filter(i => (i.kind === 'nut' ? nuts : cells))
  const items = []
  // Circuits of players have a new number after every change: their plan brings the seed.
  const roll = dice((track.plan?.seed ?? track.id) * 7919 + 17)
  const busy = [
    { s: 0, r: 7 },
    ...(track.boosts ?? []).map(b => ({ s: b.s, r: 3.2 })),
    ...(track.features ?? [])
      .filter(f => f.type === 'fork' || f.type === 'steps')
      .map(f => ({ s: f.s, r: f.length / 2 + 1.5 })),
  ]
  const free = (s, room) => busy.every(b => Math.abs(wrap(s, b.s, track.length)) > b.r + room)
  if (cells) {
    const groups = Math.max(3, Math.round(track.length / 38))
    for (let g = 0; g < groups; g++) {
      let s = ((g + 0.3 + roll() * 0.5) / groups) * track.length
      for (let k = 0; k < 14 && !free(s, 3); k++) s += 2.2
      if (!free(s, 3)) continue
      const width = track.sample(s).width
      const side = roll() < 0.5 ? -1 : 1
      const bend = (roll() - 0.5) * 0.7
      for (let k = 0; k < 4; k++) {
        const at = (s + (k - 1.5) * 1.35 + track.length) % track.length
        const d = side * width * 0.36 + bend * (k - 1.5) * 0.42
        const edge = track.sample(at).width - 0.42
        items.push({ kind: 'cell', s: at, d: Math.max(-edge, Math.min(edge, d)) })
      }
      busy.push({ s, r: 4 })
    }
  }
  if (nuts)
    for (let k = 0; k < NUTS; k++) {
      let s = ((k + 0.55 + roll() * 0.4) / NUTS) * track.length
      for (let q = 0; q < 14 && !free(s, 1); q++) s += 1.9
      s %= track.length
      const edge = track.sample(s).width - 0.36
      items.push({ kind: 'nut', index: k, s, d: (roll() < 0.5 ? -1 : 1) * edge })
    }
  return items
}

/** How sharply the road turns over the next few metres. */
function bend(track, s, reach) {
  let most = 0
  for (let k = 0; k <= 4; k++) {
    const at = Math.floor(((s + (reach * k) / 4) % track.length) / track.step)
    most = Math.max(most, Math.abs(track.nodes[at % track.nodes.length].curve || 0))
  }
  return most
}

/** Add turbo and pickups to a race. */
export function tuned(race, track, options = {}) {
  const { skill = 1, me = 0, items = [], rule = null } = options
  const turbo = options.turbo !== false && rule !== 'noturbo'
  const { body, kit, rubber } = race.data
  // What the garage of each rover changes: see upgrades.mjs.
  const specs = race.cars.map((_, i) => options.specs?.[i] ?? null)
  const engine = specs.map(s => ({ ...STOCK, ...s?.turbo }))
  const sim = gate(
    race,
    specs.map(s => s?.turbo),
  )
  // Rain, snow and wind: see forecast.mjs. The new simulation feels them at each wheel.
  const under = sim.solid ? underwheel : underfoot
  const sky = options.weather && !options.weather.idle ? under(options.weather, race) : null
  const grips = sky?.hold ?? rubber?.grip
  const free = Float32Array.from(kit.free)
  const torque = Float32Array.from(kit.torque)
  const n = race.cars.length
  const total = track.length
  // For each rover: 0 tank, 1 burning, 2 place on the last tick
  const FIELD = 3
  const taken = n * FIELD // when each thing on the road was taken
  const found = taken + items.length // one bit for each kefir that the player took
  const state = new Float32Array(found + 1)
  for (let i = 0; i < n; i++) state[i * FIELD + 2] = i + 1
  for (let k = 0; k < items.length; k++) state[taken + k] = -1e6
  // Every turbine starts with half a tank.
  for (let i = 0; i < n; i++) if (specs[i]) state[i * FIELD] = engine[i].on ? engine[i].cap / 2 : 0
  // Things on the road, dents and lost parts: see wreck.mjs.
  const harm =
    options.props?.length || options.damage ? options.wreck?.(race, track, options) : null
  const events = []
  let listen = null
  const inputs = Array(n).fill(null)
  const down = new Uint8Array(n)
  const motors = specs.map((s, i) => ({
    id: s?.engine ?? 'electric',
    gear: 0,
    revs: 0,
    throttle: 0,
    top: free[i], // m/s without the turbo
  }))
  const say = (kind, data) => listen && events.push({ kind, ...data })
  const field = (i, k) => i * FIELD + k

  // An electric motor pulls the same at any speed, a diesel most at the start,
  // a petrol engine most at the top.
  function pull(i) {
    const curve = specs[i]?.curve
    if (!curve) return 1
    return curve[0] + (curve[1] - curve[0]) * Math.min(1, Math.abs(body.speed[i]) / free[i])
  }

  function give(i, amount) {
    if (!engine[i].on) return
    const at = field(i, 0)
    state[at] = Math.min(engine[i].cap, state[at] + amount)
  }

  // Whom the bots keep close to: the player of this page. In an online race
  // every page must drive the same bots, so there it is nobody (-1).
  const rival = options.rival ?? me

  // A bot saves its charge for a straight. Close races stay close: a rover
  // behind the player spends earlier and a rover far ahead saves it.
  function bot(i) {
    const tank = state[field(i, 0)] / engine[i].cap
    if (body.speed[i] < 3 || body.stuck[i] > 0.3 || body.tipped[i]) return false
    const gain = rival < 0 ? 0 : body.progress[i] - body.progress[rival]
    const least = [0.92, 0.72, 0.5][Math.round(skill)] + (gain > 7 ? 0.3 : gain < -6 ? -0.18 : 0)
    if (race.pace) {
      // The drivers of the new circuits know how fast they may be further on.
      const v = body.speed[i]
      if (sim.sliding(i)) return false
      if (state[field(i, 1)]) return tank > 0.03 && race.pace(i, v * 0.45) > v + 0.3
      return tank > least && race.pace(i, v * 0.4) > v + 1.5 && race.pace(i, v * 1.3) > v + 1
    }
    const turn = bend(track, body.s[i], sim.solid ? 7 + body.speed[i] * 0.7 : 7)
    if (state[field(i, 1)]) return tank > 0.03 && turn < (sim.solid ? 0.13 : 0.17)
    return tank > least && turn < 0.085
  }

  function pickup(i, tick) {
    const s = body.s[i]
    const d = body.d[i]
    for (let k = 0; k < items.length; k++) {
      const item = items[k]
      if (Math.abs(d - item.d) > 0.46 || Math.abs(wrap(s, item.s, total)) > 0.42) continue
      if (tick - state[taken + k] < BACK[item.kind]) continue
      state[taken + k] = tick
      give(i, TURBO[item.kind])
      if (i !== me) continue
      if (item.kind === 'nut') state[found] |= 1 << item.index
      say(item.kind, { index: item.index })
    }
  }

  /** A slide that counts: it fills the tank, and its metres go to the achievements. */
  const slides = i => body.speed[i] > 3.4 && sim.sliding(i) && sim.touching(i) > 2

  function charge(tick) {
    for (let i = 0; i < n; i++) {
      if (body.finished[i] || body.out?.[i]) continue
      const speed = body.speed[i]
      const grip = sim.touching(i)
      if (turbo) {
        const { trickle } = engine[i]
        if (trickle && !state[field(i, 1)]) give(i, trickle * Math.min(1.5, speed / 8) * DT)
        if (!grip && speed > 2.5) give(i, TURBO.air * DT)
        if (slides(i)) give(i, TURBO.drift * DT)
        const [fx, fz] = sim.ahead(i)
        for (let j = 0; j < n; j++) {
          if (j === i || speed < 4) continue
          const dx = body.x[j] - body.x[i]
          const dz = body.z[j] - body.z[i]
          const ahead = dx * fx + dz * fz
          if (ahead < 0.9 || ahead > 5.6 || Math.abs(-dx * fz + dz * fx) > 0.62) continue
          if (body.speed[j] < 3) continue
          give(i, TURBO.draft * DT)
          break
        }
      }
      const place = body.place[i]
      const before = state[field(i, 2)]
      if (place !== before) {
        if (place < before && tick > HZ * 2) give(i, TURBO.pass)
        if (i === me && tick > HZ * 1.5) say(place < before ? 'pass' : 'passed', { place })
        state[field(i, 2)] = place
      }
      pickup(i, tick)
    }
  }

  // Along the way the rover moves, so it needs no trigonometry and is exact everywhere.
  function kick(i) {
    const { vx, vz } = body
    const v = Math.sqrt(vx[i] * vx[i] + vz[i] * vz[i])
    if (v < 0.5) return
    const more = (TURBO.kick * DT) / v
    vx[i] += vx[i] * more
    vz[i] += vz[i] * more
  }

  // A wall touched under turbo pushes the rover aside; it does not throw it over.
  function upright(i, was) {
    if (was || !body.tipped[i] || !state[field(i, 1)]) return
    body.tipped[i] = 0
    body.rollRate[i] = Math.max(-4, Math.min(4, body.rollRate[i]))
  }

  function step(list = race.inputs) {
    const tick = race.tick
    for (let i = 0; i < n; i++) {
      let input = list?.[i] ?? null
      // Challenge of the day: without brakes there is no reverse either.
      if (rule === 'nobrake' && input?.brake) input = { ...input, brake: 0 }
      inputs[i] = input
      kit.torque[i] = torque[i] * pull(i)
      const press = specs[i]?.press
      if (press) {
        // The spoiler: grip grows with the square of the speed.
        const more = 1 + press * Math.min(1.6, (body.speed[i] / 10) ** 2)
        for (let k = 0; k < 9; k++) grips[i * 9 + k] = specs[i].grip[k] * more
      }
      if (!turbo || body.finished[i] || body.out?.[i]) continue
      const tank = field(i, 0)
      const burn = field(i, 1)
      if (rule === 'endless') state[tank] = engine[i].cap
      if (tick === 0 && input?.turbo) {
        give(i, TURBO.launch)
        body.boost[i] = 0.7
        if (i === me) say('launch', {})
        continue
      }
      const want = engine[i].on && (input ? !!input.turbo : bot(i))
      const can = state[burn] ? state[tank] > 0 : state[tank] >= TURBO.arm
      if (want && can && !body.tipped[i]) {
        if (!state[burn] && i === me) say('turbo', {})
        state[burn]++
        // The first moment of a burn hits harder and drinks more for it.
        const more = sim.solid
          ? sim.hit(i, state[burn])
          : specs[i]
            ? 1 + KICK * Math.max(0, 1 - (state[burn] - 1) / KICK_TICKS)
            : 1
        state[tank] = Math.max(0, state[tank] - TURBO.drain * engine[i].thirst * more * DT)
        if (body.boost[i] < TURBO.hold) body.boost[i] = TURBO.hold
        if (sim.solid) sim.blow(i, state[burn])
        else if (specs[i]) {
          // A turbine is a jet: it pushes the body, not the wheels.
          const { thrust, peak } = engine[i]
          const room = Math.max(0, Math.min(1, (peak - body.speed[i]) / 2))
          body.vx[i] += sin(body.yaw[i]) * thrust * more * room * DT
          body.vz[i] -= cos(body.yaw[i]) * thrust * more * room * DT
          kit.free[i] = Math.max(free[i], peak / 1.35)
        } else {
          if (state[burn] <= TURBO.lit) kick(i)
          kit.free[i] = free[i] * TURBO.speed
          kit.torque[i] = torque[i] * TURBO.pull
        }
      } else {
        state[burn] = 0
        if (sim.solid) sim.blow(i, 0)
        else kit.free[i] = free[i]
      }
    }
    sky?.lay(tick)
    for (let i = 0; i < n; i++) down[i] = body.tipped[i]
    const result = race.step(inputs)
    if (turbo && !sim.solid) for (let i = 0; i < n; i++) upright(i, down[i])
    harm?.step(race.tick)
    charge(race.tick)
    if (listen && events.length) for (const e of events.splice(0)) listen(e)
    return result
  }

  const extra = state.byteLength
  const more = harm ? harm.state.byteLength : 0
  return {
    cars: race.cars,
    data: race.data,
    base: race,
    inputs: race.inputs,
    get contacts() {
      return race.contacts ?? []
    },
    /** The survival rule, when the race has it: see survival/rule.mjs. */
    survival: race.survival ?? null,
    get over() {
      return !!race.over
    },
    items,
    harm,
    weather: options.weather ?? null,
    step,
    save() {
      const base = race.save()
      const all = new Uint8Array(base.length + extra + more)
      all.set(base)
      all.set(new Uint8Array(state.buffer), base.length)
      if (harm) all.set(new Uint8Array(harm.state.buffer), base.length + extra)
      return all
    },
    load(bytes) {
      const cut = bytes.length - extra - more
      race.load(bytes.slice(0, cut))
      new Uint8Array(state.buffer).set(bytes.subarray(cut, cut + extra))
      if (harm) {
        new Uint8Array(harm.state.buffer).set(bytes.subarray(cut + extra))
        harm.touched()
        harm.struck()
        harm.events()
      }
      return this
    },
    get tick() {
      return race.tick
    },
    /** How full the tank is, from 0 to 1. */
    tank: i => state[field(i, 0)] / engine[i].cap,
    /** Does this rover have a turbine? */
    turbine: i => turbo && engine[i].on,
    /** The engine of a rover right now: { id, gear, revs, throttle, top }. Read it, do not keep it. */
    motor(i) {
      const m = motors[i]
      m.throttle = body.throttle[i]
      Object.assign(m, tach(m.id, Math.abs(body.speed[i]) / free[i], m.throttle, m))
      return m
    },
    burning: i => state[field(i, 1)] > 0,
    /** Does this rover hold a slide that fills the tank? */
    sliding: slides,
    /** Put turbo into a tank: test drives, tutorials, benches. */
    fill: give,
    ready: k => race.tick - state[taken + k] >= BACK[items[k].kind],
    /** Which bottles of kefir the player took. */
    found: () =>
      items.flatMap(i => (i.kind === 'nut' && state[found] & (1 << i.index) ? [i.index] : [])),
    /** Hear what happened to the player on the live race. */
    hear(fn) {
      listen = fn
    },
  }
}
