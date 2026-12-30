// Turbo, pickups and race rules on top of the Wasm rover simulation.
//
// The wrapper never invents motion. It reads the state of the rovers after
// each tick and writes one input of the simulation: how long a boost still
// lasts. Everything it remembers sits in one Float32Array that travels with
// the race snapshot, so a replay from any point repeats the race exactly.
export const HZ = 120
const DT = 1 / HZ

export const TURBO = {
  draft: 0.24, // per second behind another rover
  drift: 0.34, // per second of a real slide
  air: 0.6, // per second with six wheels off the ground
  pass: 0.12, // for each rover overtaken
  cell: 0.22, // for a power cell
  launch: 0.3, // for throttle on the green light
  drain: 0.36, // per second while it burns
  arm: 0.14, // the smallest charge that starts a burn
  hold: 0.05, // seconds of boost written every tick
  speed: 1.28, // top speed while it burns
  pull: 2.2, // torque while it burns
  kick: 9, // m/s² on top of that at the moment it lights
  lit: 14, // ticks the kick lasts
}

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
const CELL_BACK = 6 * HZ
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

/** Power cells in short arcs and three golden nuts per circuit. */
export function layout(track, { cells = true, nuts = true } = {}) {
  const items = []
  const roll = dice(track.id * 7919 + 17)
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

/**
 * Add turbo, pickups and rules to a race.
 *
 * rules.kind:
 *   'race'     a normal race
 *   'knockout' the last rover leaves every few seconds
 *   'express'  one parcel, damaged by knocks
 */
export function tuned(race, track, options = {}) {
  const { skill = 1, me = 0, turbo = true, items = [], rules = { kind: 'race' } } = options
  const { body, wheel, kit, rubber } = race.data
  // What the garage of each rover changes: see upgrades.mjs.
  const specs = race.cars.map((_, i) => options.specs?.[i] ?? null)
  const engine = specs.map(s => ({ ...STOCK, ...s?.turbo }))
  const free = Float32Array.from(kit.free)
  const torque = Float32Array.from(kit.torque)
  const n = race.cars.length
  const total = track.length
  // 0 tank, 1 burning, 2 out at tick, 3 place on the last tick, 4 last bump
  const FIELD = 5
  const HEAD = 5 // over, parcel, knocks, air ticks of the player, nuts found
  const state = new Float32Array(HEAD + n * FIELD + items.length)
  const cars = HEAD
  const taken = HEAD + n * FIELD
  state[1] = 1
  for (let i = 0; i < n; i++) state[cars + i * FIELD + 3] = i + 1
  for (let k = 0; k < items.length; k++) state[taken + k] = -1e6
  // Every turbine starts with half a tank.
  for (let i = 0; i < n; i++)
    if (specs[i]) state[cars + i * FIELD] = engine[i].on ? engine[i].cap / 2 : 0
  const events = []
  let listen = null
  const halt = { steer: 0, throttle: 0, brake: 1, recover: false }
  const inputs = Array(n).fill(null)
  const down = new Uint8Array(n)
  const say = (kind, data) => listen && events.push({ kind, ...data })
  const field = (i, k) => cars + i * FIELD + k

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

  // A bot saves its charge for a straight. Close races stay close: a rover
  // behind the player spends earlier and a rover far ahead saves it.
  function bot(i) {
    const tank = state[field(i, 0)] / engine[i].cap
    if (body.speed[i] < 3 || body.stuck[i] > 0.3 || body.tipped[i]) return false
    const turn = bend(track, body.s[i], 7)
    if (state[field(i, 1)]) return tank > 0.03 && turn < 0.17
    const gap = body.progress[i] - body.progress[me]
    const start = [0.92, 0.72, 0.5][skill] + (gap > 7 ? 0.3 : gap < -6 ? -0.18 : 0)
    return tank > start && turn < 0.085
  }

  function pickup(i, tick) {
    const s = body.s[i]
    const d = body.d[i]
    for (let k = 0; k < items.length; k++) {
      const item = items[k]
      if (Math.abs(d - item.d) > 0.46 || Math.abs(wrap(s, item.s, total)) > 0.42) continue
      if (item.kind === 'nut') {
        if (i !== me || state[taken + k] >= 0) continue
        state[taken + k] = tick
        state[4]++
        say('nut', { index: item.index })
      } else {
        if (tick - state[taken + k] < CELL_BACK) continue
        state[taken + k] = tick
        give(i, TURBO.cell)
        if (i === me) say('cell', {})
      }
    }
  }

  function charge(tick) {
    for (let i = 0; i < n; i++) {
      if (state[field(i, 2)] || body.finished[i]) continue
      const speed = body.speed[i]
      let grip = 0
      for (let w = 0; w < 6; w++) if (wheel.load[i * 6 + w] > 0.04) grip++
      if (turbo) {
        const { trickle } = engine[i]
        if (trickle && !state[field(i, 1)]) give(i, trickle * Math.min(1.5, speed / 8) * DT)
        if (!grip && speed > 2.5) give(i, TURBO.air * DT)
        if (grip > 2 && speed > 3.4 && body.slip[i] > 0.34 && Math.abs(body.yawRate[i]) > 0.62)
          give(i, TURBO.drift * DT)
        const fx = Math.sin(body.yaw[i])
        const fz = -Math.cos(body.yaw[i])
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
      const before = state[field(i, 3)]
      if (place !== before) {
        if (place < before && tick > HZ * 2) give(i, TURBO.pass)
        if (i === me && tick > HZ * 1.5) say(place < before ? 'pass' : 'passed', { place })
        state[field(i, 3)] = place
      }
      pickup(i, tick)
    }
  }

  function referee(tick) {
    if (state[0]) return
    if (rules.kind === 'knockout') {
      const since = tick - rules.first * HZ
      if (since < 0 || since % (rules.every * HZ)) return
      let last = -1
      let alive = 0
      for (let i = 0; i < n; i++) {
        if (state[field(i, 2)]) continue
        alive++
        if (last < 0 || body.progress[i] < body.progress[last]) last = i
      }
      if (alive > 1) {
        state[field(last, 2)] = tick
        body.vx[last] = body.vz[last] = 0
        // Clear the racing line: the rover that is out waits at the verge.
        const edge = track.sample(body.s[last]).width - 0.3
        const at = track.sample(body.s[last], body.d[last] < 0 ? -edge : edge)
        body.x[last] = at.x
        body.z[last] = at.z
        say('out', { index: last, left: alive - 1 })
      }
      if (last === me || alive <= 2) state[0] = tick
    } else if (rules.kind === 'express') {
      const bump = body.bump[me]
      const before = state[field(me, 4)]
      state[field(me, 4)] = bump
      if (bump > before + 0.1 && tick > HZ) {
        const harm = Math.min(0.3, (bump - 0.08) * 0.2) * (rules.fragile ?? 1)
        if (harm > 0.004) {
          state[1] = Math.max(0, state[1] - harm)
          state[2]++
          say('knock', { harm })
        }
      }
      if (body.tipped[me] && state[1] > 0)
        state[1] = Math.max(0, state[1] - 0.12 * DT * (rules.fragile ?? 1))
      if (state[1] <= 0) state[0] = tick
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
      if (state[field(i, 2)]) input = halt
      inputs[i] = input
      kit.torque[i] = torque[i] * pull(i)
      const press = specs[i]?.press
      if (press) {
        // The spoiler: grip grows with the square of the speed.
        const more = 1 + press * Math.min(1.6, (body.speed[i] / 10) ** 2)
        for (let k = 0; k < 9; k++) rubber.grip[i * 9 + k] = specs[i].grip[k] * more
      }
      if (!turbo || body.finished[i]) continue
      const tank = field(i, 0)
      const burn = field(i, 1)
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
        const more = specs[i] ? 1 + KICK * Math.max(0, 1 - state[burn] / KICK_TICKS) : 1
        state[burn]++
        if (!specs[i] && state[burn] <= TURBO.lit) kick(i)
        state[tank] = Math.max(0, state[tank] - TURBO.drain * engine[i].thirst * more * DT)
        if (body.boost[i] < TURBO.hold) body.boost[i] = TURBO.hold
        if (specs[i]) {
          // A turbine is a jet: it pushes the body, not the wheels.
          const { thrust, peak } = engine[i]
          const room = Math.max(0, Math.min(1, (peak - body.speed[i]) / 2))
          body.vx[i] += Math.sin(body.yaw[i]) * thrust * more * room * DT
          body.vz[i] -= Math.cos(body.yaw[i]) * thrust * more * room * DT
          kit.free[i] = Math.max(free[i], peak / 1.35)
        } else {
          kit.free[i] = free[i] * TURBO.speed
          kit.torque[i] = torque[i] * TURBO.pull
        }
      } else {
        state[burn] = 0
        kit.free[i] = free[i]
      }
    }
    for (let i = 0; i < n; i++) down[i] = body.tipped[i]
    const result = race.step(inputs)
    if (turbo) for (let i = 0; i < n; i++) upright(i, down[i])
    charge(race.tick)
    referee(race.tick)
    if (listen && events.length) for (const e of events.splice(0)) listen(e)
    return result
  }

  const extra = state.byteLength
  return {
    cars: race.cars,
    inputs: race.inputs,
    items,
    rules,
    step,
    save() {
      const base = race.save()
      const all = new Uint8Array(base.length + extra)
      all.set(base)
      all.set(new Uint8Array(state.buffer), base.length)
      return all
    },
    load(bytes) {
      const cut = bytes.length - extra
      race.load(bytes.slice(0, cut))
      new Uint8Array(state.buffer).set(bytes.subarray(cut))
      return this
    },
    get tick() {
      return race.tick
    },
    /** True a moment after the rules ended the race. */
    get over() {
      return state[0] > 0 && race.tick >= state[0] + 0.9 * HZ
    },
    get ended() {
      return state[0] > 0
    },
    get parcel() {
      return state[1]
    },
    get knocks() {
      return state[2]
    },
    get nuts() {
      return state[4]
    },
    /** How full the tank is, from 0 to 1. */
    tank: i => state[field(i, 0)] / engine[i].cap,
    /** Does this rover have a turbine? */
    turbine: i => turbo && engine[i].on,
    burning: i => state[field(i, 1)] > 0,
    outAt: i => state[field(i, 2)] / HZ,
    ready: k => race.tick - state[taken + k] >= CELL_BACK || state[taken + k] < 0,
    found: () =>
      items.flatMap((item, k) =>
        item.kind === 'nut' && state[taken + k] >= 0 ? [item.index] : [],
      ),
    /** Hear what happened to the player on the live race. */
    hear(fn) {
      listen = fn
    },
  }
}

/** Finishing order of a race that may have dropped rovers on the way. */
export function ranking(race, results, me = 0) {
  if (race.rules?.kind !== 'knockout') return results
  const list = results.map(r => ({ ...r, out: race.outAt(r.index) }))
  list.sort((a, b) => (b.out || 1e9) - (a.out || 1e9) || b.progress - a.progress)
  return list.map((r, k) => ({
    ...r,
    place: k + 1,
    finished: r.out || race.tick / HZ,
    dnf: false,
    last: r.index === me,
  }))
}
