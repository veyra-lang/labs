// Turbo and pickups on top of the Wasm rover simulation.
//
// The wrapper never invents motion. It reads the state of the rovers after
// each tick and writes one input of the simulation: how long a boost still
// lasts. Everything it remembers sits in one Float32Array that travels with
// the race snapshot, so a replay from any point repeats the race exactly.
import { gold } from './gold.mjs'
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
  cell: 0.135, // base charge per pickup, or per full row on old circuits
  perfect: 0.04, // on top of that for a row without a gap
  nut: 0.15, // for a big coin
  launch: 0.3, // for throttle on the green light
  drain: 0.36, // per second while it burns
  arm: 0.14, // the smallest charge that starts a burn
  hold: 0.05, // seconds of boost written every tick
  speed: 1.28, // top speed while it burns
  pull: 2.2, // torque while it burns
  kick: 9, // m/s² on top of that at the moment it lights
  lit: 14, // ticks the kick lasts
}

// Coins lie in rows, and three big ones per circuit where it takes courage. In the data
// a coin is a 'cell' and a big one is a 'nut': the names are older. Every rover has coins
// of its own. Current gold is spent until the next completed lap. Red
// collectibles and archived charge still use the original distance gate.
const BACK = 32
// How near a rover must pass: metres to the side. Coins are pulled in.
const REACH = { cell: 0.95, nut: 0.5 }
const ALONG = 0.42 // and metres along the road
const HIGH = 0.8 // a coin in the air is only for who jumps
const ROW = 3 * HZ // the coins of a row belong together for so many ticks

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

/** Rows of coins and three big coins per circuit: see course/goods.mjs for the items. */
export function layout(track, { cells = true, nuts = true, legacy = false } = {}) {
  const items = placed(track, cells, nuts)
  return !cells || legacy || track.legacyMelt ? items : gold(track, items)
}

// Keep the original placements and random stream for archived verified runs.
function placed(track, cells, nuts) {
  // A circuit may say itself where they stand.
  if (track.goods) return track.goods.filter(i => (i.kind === 'nut' ? nuts : cells))
  const items = []
  let rows = 0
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
      for (let k = 0; k < 6; k++) {
        const at = (s + (k - 2.5) * 1.35 + track.length) % track.length
        const d = side * width * 0.36 + bend * (k - 2.5) * 0.42
        const edge = track.sample(at).width - 0.42
        const lane = Math.max(-edge, Math.min(edge, d))
        items.push({ kind: 'cell', s: at, d: lane, up: 0, row: rows, step: k, size: 6 })
      }
      rows++
      busy.push({ s, r: 5.4 })
    }
  }
  if (nuts)
    for (let k = 0; k < NUTS; k++) {
      let s = ((k + 0.55 + roll() * 0.4) / NUTS) * track.length
      for (let q = 0; q < 14 && !free(s, 1); q++) s += 1.9
      s %= track.length
      const edge = track.sample(s).width - 0.36
      items.push({ kind: 'nut', index: k, s, d: (roll() < 0.5 ? -1 : 1) * edge, up: 0 })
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
  // For each rover: 0 tank, 1 burning, 2 place on the last tick, 3 the row of its last
  // coin, 4 the coins it has of that row, a bit for each, 5 the tick of the last one
  const FIELD = 6
  // One bank per 32 starters. The first bank retains the original layout.
  const banks = Math.ceil(n / 32)
  const bits = banks * items.length
  const bank = i => (i >>> 5) * items.length
  const taken = n * FIELD
  const found = taken + bits // one bit for each big coin that the player took
  // Turbo can recharge again after turning around. The wallet only pays for
  // each yellow coin once per completed circuit, regardless of reversals.
  // Both counters live in the rewindable state so prediction cannot mint coins.
  const totals = found + 1
  const lastLap = totals + n
  const paid = lastLap + n
  const state = new Float32Array(paid + bits)
  const claimed = new Uint32Array(state.buffer, paid * 4, bits)
  // A Float32 loses the early drivers' bits when the 25th car takes the
  // same coin. Keep the bitsets in the snapshot, through an integer view.
  const collected = new Uint32Array(state.buffer, taken * 4, bits)
  for (let i = 0; i < n; i++) state[i * FIELD + 2] = i + 1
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

  // Coins in the air hang over a jump: their height in the world.
  const level = items.map(o => (o.up > 0.3 ? track.sample(o.s, o.d).y + o.up : 0))
  const away = Math.min(BACK, total * 0.4)

  // Index nearby coins once in their original order. The short list of
  // cooling coins is rebuilt from the saved bitsets on a rewind.
  const large = n > 31
  const bins = Math.max(3, Math.floor(total / 2))
  const cell = s => Math.floor((s / total - Math.floor(s / total)) * bins) % bins
  const close = large ? Array.from({ length: bins }, () => []) : null
  const cooling = large ? Array.from({ length: n }, () => []) : null
  if (large)
    for (let k = 0; k < items.length; k++) {
      const at = cell(items[k].s)
      for (let b = at - 1; b <= at + 1; b++) close[(b + bins) % bins].push(k)
    }

  function pickup(i, tick) {
    const s = body.s[i]
    const d = body.d[i]
    const bit = 1 << (i & 31)
    const start = bank(i)
    const lap = body.lap?.[i] ?? Math.floor(body.progress[i] / total)
    if (lap > state[lastLap + i]) {
      state[lastLap + i] = lap
      for (let k = 0; k < items.length; k++) claimed[start + k] &= ~bit
    }
    const near = large ? close[cell(s)] : null
    const active = large ? cooling[i] : null
    if (active)
      for (let p = active.length - 1; p >= 0; p--) {
        const k = active[p]
        if (Math.abs(wrap(s, items[k].s, total)) <= away) continue
        collected[start + k] &= ~bit
        active[p] = active[active.length - 1]
        active.pop()
      }
    const count = near ? near.length : items.length
    for (let p = 0; p < count; p++) {
      const k = near ? near[p] : p
      const item = items[k]
      const slot = start + k
      const far = Math.abs(wrap(s, item.s, total))
      if (collected[slot] & bit) {
        if (far > away) collected[slot] &= ~bit
        continue
      }
      if (far > ALONG || Math.abs(d - item.d) > REACH[item.kind]) continue
      if (item.up > 0.3 && Math.abs(body.y[i] - level[k]) > HIGH) continue
      // Sparse gold is a once-per-lap pickup, including its turbo charge.
      // A reversal or network rewind must not mint an invisible second row.
      if (
        item.charge &&
        (claimed[slot] & bit || lap < state[lastLap + i] || body.progress[i] < lap * total)
      )
        continue
      collected[slot] |= bit
      if (active) active.push(k)
      if (item.kind === 'nut') {
        give(i, TURBO.nut)
        if (i === me) state[found] |= 1 << item.index
        if (i === me) say('nut', { index: item.index })
        continue
      }
      // One compact pickup is worth about one old row of charge. Keep the
      // tank, turbine and module limits in give(), and the original maths
      // for an archived record or an explicitly supplied legacy row.
      give(i, item.charge ? TURBO.cell * item.charge : TURBO.cell / item.size)
      if (!(claimed[slot] & bit) && lap >= state[lastLap + i]) {
        claimed[slot] |= bit
        state[totals + i]++
        if (i === me) say('cell', { step: item.step, size: item.size })
      }
      const [row, had, last] = [field(i, 3), field(i, 4), field(i, 5)]
      if (state[row] !== item.row + 1 || tick - state[last] > ROW) state[had] = 0
      state[row] = item.row + 1
      state[last] = tick
      state[had] |= 1 << item.step
      if (state[had] !== (1 << item.size) - 1) continue
      state[had] = 0
      give(i, item.charge ? TURBO.perfect * item.charge * item.size : TURBO.perfect)
      if (i === me) say('perfect', { size: item.size })
    }
  }

  /** A slide that counts: it fills the tank, and its metres go to the achievements. */
  const slides = i => body.speed[i] > 3.4 && sim.sliding(i) && sim.touching(i) > 2

  // Draft only along the same stretch of road. Eight metres covers the
  // longest slipstream and leaves room for the inside of a bend.
  const legacyPlaces = !!options.legacyPlaces || !!track.legacyMelt
  // A one-time adjustment when the set of racers changes. Stores a
  // prefix count by previous place, never one pairwise graph per tick.
  const departed = new Uint16Array(n + 1)
  const sectors = Math.max(3, Math.floor(total / 8))
  const front = large ? new Int16Array(sectors) : null
  const link = large ? new Int16Array(n) : null
  const sector = s => Math.floor((s / total) * sectors) % sectors
  function draft(i) {
    const [fx, fz] = sim.ahead(i)
    const at = large ? sector(body.s[i]) : 0
    for (let c = large ? at - 1 : 0; c <= (large ? at + 1 : 0); c++) {
      let j = large ? front[(c + sectors) % sectors] : 0
      for (; j >= 0 && j < n; j = large ? link[j] : j + 1) {
        if (j === i || body.speed[j] < 3) continue
        if (!large && !legacyPlaces && (body.finished[j] || body.out?.[j])) continue
        const dx = body.x[j] - body.x[i]
        const dz = body.z[j] - body.z[i]
        const ahead = dx * fx + dz * fz
        if (ahead < 0.9 || ahead > 5.6 || Math.abs(-dx * fz + dz * fx) > 0.62) continue
        if (large && Math.abs(body.y[j] - body.y[i]) > 1.2) continue
        give(i, TURBO.draft * DT)
        return
      }
    }
  }
  function charge(tick) {
    let changed = false,
      arrivals = 0
    if (!legacyPlaces && n > 1) {
      // Finishers move to the head of the standings, retirees to the
      // back. Neither transition represents a pass between active rovers.
      for (let j = 0; j < n; j++) {
        if (!body.finished[j] && !body.out?.[j]) continue
        const index = field(j, 2)
        const prev = state[index]
        if (!prev) continue
        if (!changed) {
          departed.fill(0)
          changed = true
        }
        departed[prev]++
        if (body.finished[j]) arrivals++
        state[index] = 0
      }
      if (changed) for (let i = 1; i <= n; i++) departed[i] += departed[i - 1]
    }
    if (large && turbo) {
      front.fill(-1)
      for (let i = 0; i < n; i++) {
        if (body.finished[i] || body.out?.[i] || body.speed[i] < 3) continue
        const at = sector(body.s[i])
        link[i] = front[at]
        front[at] = i
      }
    }
    for (let i = 0; i < n; i++) {
      if (body.finished[i] || body.out?.[i]) continue
      const speed = body.speed[i]
      // A rover without a turbine cannot receive charge. It still
      // participates in drafting by others and collects normal pickups.
      if (turbo && engine[i].on) {
        const grip = sim.touching(i)
        const { trickle } = engine[i]
        if (trickle && !state[field(i, 1)]) give(i, trickle * Math.min(1.5, speed / 8) * DT)
        if (!grip && speed > 2.5) give(i, TURBO.air * DT)
        if (speed > 3.4 && sim.sliding(i) && grip > 2) give(i, TURBO.drift * DT)
        if (speed >= 4) draft(i)
      }
      const place = body.place[i]
      const before = state[field(i, 2)]
      if (place !== before || changed) {
        const delta = before ? before - place + (changed ? arrivals - departed[before - 1] : 0) : 0
        if (delta > 0 && tick > HZ * 2) give(i, TURBO.pass)
        if (delta && i === me && tick > HZ * 1.5) say(delta > 0 ? 'pass' : 'passed', { place })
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
      // Behind the line nobody steers any more: the rover drives on by itself.
      let input = body.finished[i] ? null : (list?.[i] ?? null)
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
      if (turbo && body.finished[i] && state[field(i, 1)]) {
        // The flame goes out at the line.
        state[field(i, 1)] = 0
        body.boost[i] = 0
        if (sim.solid) sim.blow(i, 0)
        else kit.free[i] = free[i]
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
    if (turbo && !sim.solid) for (let i = 0; i < n; i++) down[i] = body.tipped[i]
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
      if (large)
        for (let i = 0; i < n; i++) {
          cooling[i].length = 0
          for (let k = 0; k < items.length; k++)
            if (collected[bank(i) + k] & (1 << (i & 31))) cooling[i].push(k)
        }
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
    /** Is thing k still there for the player? */
    ready(k) {
      const i = bank(me) + k
      if ((collected[i] | claimed[i]) & (1 << (me & 31))) return false
      const item = items[k]
      // On a long starting grid (or after reversing over the line), the
      // previous lap's tail is physically close but hasn't earned a pickup.
      if (!item?.charge) return true
      const progress = body.progress[me] - state[lastLap + me] * total
      return progress >= 0 || item.s - progress < total / 2
    },
    creditsOf: i => state[totals + i],
    /** Each word holds 32 drivers. Index a driver directly with taken(k, i). */
    takers: (k, word = 0) => collected[word * items.length + k],
    taken: (k, i) => !!(collected[bank(i) + k] & (1 << (i & 31))),
    /** Which big coins the player took. */
    found: () =>
      items.flatMap(i => (i.kind === 'nut' && state[found] & (1 << i.index) ? [i.index] : [])),
    /** Hear what happened to the player on the live race. */
    hear(fn) {
      listen = fn
    },
  }
}
