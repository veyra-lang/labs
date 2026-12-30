// Turbo and pickups on top of the Wasm rover simulation.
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
  const { body, wheel, kit } = race.data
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
  const events = []
  let listen = null
  const inputs = Array(n).fill(null)
  const down = new Uint8Array(n)
  const say = (kind, data) => listen && events.push({ kind, ...data })
  const field = (i, k) => i * FIELD + k

  function give(i, amount) {
    const at = field(i, 0)
    state[at] = Math.min(1, state[at] + amount)
  }

  // Whom the bots keep close to: the player of this page. In an online race
  // every page must drive the same bots, so there it is nobody (-1).
  const rival = options.rival ?? me

  // A bot saves its charge for a straight. Close races stay close: a rover
  // behind the player spends earlier and a rover far ahead saves it.
  function bot(i) {
    const tank = state[field(i, 0)]
    if (body.speed[i] < 3 || body.stuck[i] > 0.3 || body.tipped[i]) return false
    const turn = bend(track, body.s[i], 7)
    if (state[field(i, 1)]) return tank > 0.03 && turn < 0.17
    const gap = rival < 0 ? 0 : body.progress[i] - body.progress[rival]
    const start = [0.92, 0.72, 0.5][skill] + (gap > 7 ? 0.3 : gap < -6 ? -0.18 : 0)
    return tank > start && turn < 0.085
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

  function charge(tick) {
    for (let i = 0; i < n; i++) {
      if (body.finished[i]) continue
      const speed = body.speed[i]
      let grip = 0
      for (let w = 0; w < 6; w++) if (wheel.load[i * 6 + w] > 0.04) grip++
      if (turbo) {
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
      if (!turbo || body.finished[i]) continue
      const tank = field(i, 0)
      const burn = field(i, 1)
      if (rule === 'endless') state[tank] = 1
      if (tick === 0 && input?.turbo) {
        give(i, TURBO.launch)
        body.boost[i] = 0.7
        if (i === me) say('launch', {})
        continue
      }
      const want = input ? !!input.turbo : bot(i)
      const can = state[burn] ? state[tank] > 0 : state[tank] >= TURBO.arm
      if (want && can && !body.tipped[i]) {
        if (!state[burn] && i === me) say('turbo', {})
        state[burn]++
        if (state[burn] <= TURBO.lit) kick(i)
        state[tank] = Math.max(0, state[tank] - TURBO.drain * DT)
        if (body.boost[i] < TURBO.hold) body.boost[i] = TURBO.hold
      } else state[burn] = 0
      kit.free[i] = free[i] * (state[burn] ? TURBO.speed : 1)
      kit.torque[i] = torque[i] * (state[burn] ? TURBO.pull : 1)
    }
    for (let i = 0; i < n; i++) down[i] = body.tipped[i]
    const result = race.step(inputs)
    if (turbo) for (let i = 0; i < n; i++) upright(i, down[i])
    charge(race.tick)
    if (listen && events.length) for (const e of events.splice(0)) listen(e)
    return result
  }

  const extra = state.byteLength
  return {
    cars: race.cars,
    inputs: race.inputs,
    items,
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
    tank: i => state[field(i, 0)],
    burning: i => state[field(i, 1)] > 0,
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
