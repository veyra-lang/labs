// Last Rover: the road closes in with every lap of the leader, and the last
// rover of each lap is out, until one is left.
//
//   const race = survival(bare, track, { laps })
//
// wraps a race of the simulation (sim/rover.mjs, or live() around it) and
// answers with the same object. No browser code, no clock but race.tick, no
// random numbers, and everything it remembers travels in save(): page and
// server run the same race.
//
// A lap counts for all: when only one rover has not finished it, that one is
// out. Nobody waits for a rover that stands still: it is also out when the
// leader is a whole lap ahead or when the lap takes much too long.
import { closing, lapTime, lapsFor } from './road.mjs'

const HZ = 120
export const WARN = 3 * HZ // the lamps blink before anything moves
export const WAVE = 2 * HZ // the far side of the circuit goes first, the start line last
export const MOVE = 3 * HZ // how long one barrier rolls
const EARLY = HZ // when drivers begin to make room
export const ALL = WARN + WAVE + MOVE
const TAIL = 2.4 * HZ // the race stays on for a moment when it is decided

const smooth = v => (v <= 0 ? 0 : v >= 1 ? 1 : v * v * (3 - 2 * v))

/** Ticks after the start of a closing at which the barriers at `s` begin to roll. */
export const delay = (s, length) => {
  const line = Math.min(s, length - s) / (length / 2) // 0 at the line, 1 on the far side
  return WARN + WAVE * (1 - line)
}

export function survival(race, track, { laps } = {}) {
  // The first simulation of the game cannot close a road: then it is a race like any other.
  if (!race.edge) return race
  const { body, route } = race.data
  const n = race.cars.length
  // Fewer rovers need fewer laps.
  laps = Math.min(laps, lapsFor(track, n))
  const steps = Math.max(1, laps - 1)
  const plan = closing(track, steps)
  const { nodes, half, length } = plan
  const usual = lapTime(track) * HZ
  const patience = Math.round(usual * 2.2 + 12 * HZ)

  // lap that is being decided, ticks of the last decision and of the last
  // closing, closings so far, tick of the end, rovers left; then for each rover
  // the tick when it was out, its place and the lap it was on; then the tick of
  // each closing, so that a replay can show any moment
  const HEAD = 6
  const state = new Int32Array(HEAD + 3 * n + steps)
  const closed = k => state[HEAD + 3 * n + k - 1]
  const [LAP, SINCE, AT, STEP, END, LEFT] = [0, 1, 2, 3, 4, 5]
  // Laps without a decision come first. Nobody is late in them.
  state[LAP] = Math.max(1, laps - n + 2)
  state[SINCE] = Math.round((state[LAP] - 1) * usual * 1.3)
  state[LEFT] = n
  const out = i => state[HEAD + i]
  let listen = null

  /** Half width that is left at node i. */
  function open(i, tick) {
    const k = state[STEP]
    const to = half[k * nodes + i]
    if (!k) return to
    const u = (tick - state[AT] - delay(i * plan.step, length)) / MOVE
    if (u >= 1) return to
    const from = half[(k - 1) * nodes + i]
    return u <= 0 ? from : from + (to - from) * smooth(u)
  }
  const still = tick => !state[STEP] || tick > state[AT] + ALL

  // The simulation asks for the road only when the stamp changes. Drivers look at
  // it before a step, so it is there before a step, also after a load.
  const stamp = tick => (still(tick) ? -1 - state[STEP] : tick)
  const now = new Float32Array(nodes)
  let stamped = NaN
  function narrow() {
    const tick = race.tick
    if (stamp(tick) === stamped) return
    stamped = stamp(tick)
    for (let i = 0; i < nodes; i++) {
      now[i] = open(i, tick)
      route.open[i] = Math.min(route.width[i], now[i])
    }
  }
  const edge = s => now[Math.min(nodes - 1, Math.round(s / plan.step))]
  const WALL = { gone: false, stamp }
  narrow()
  race.edge(edge, WALL)

  // One line for the built-in driver after each step. Drivers leave the edges
  // while the lamps still blink.
  const lines = (plan.lines ??= race.replan ? plans() : null)
  let driven = 0
  function plans() {
    const list = []
    for (let k = 0; k <= steps; k++) {
      route.open.set(half.subarray(k * nodes, (k + 1) * nodes))
      list.push(race.replan())
    }
    stamped = NaN
    return list
  }
  function drivers(tick) {
    const k = state[STEP] && tick < state[AT] + EARLY ? state[STEP] - 1 : state[STEP]
    if (!lines || k === driven) return
    driven = k
    route.line.set(lines[k].line)
    route.bend.set(lines[k].bend)
  }
  driven = -1
  drivers(0)

  function drop(i, tick) {
    state[HEAD + n + i] = state[LEFT]--
    state[HEAD + 2 * n + i] = body.lap[i] + 1
    state[HEAD + i] = tick
    race.retire(i)
    listen?.({ kind: 'out', index: i, left: state[LEFT], tick })
  }
  /** The rover with the least progress that still drives. */
  function last() {
    let at = -1
    for (let i = 0; i < n; i++)
      if (!out(i) && (at < 0 || body.progress[i] < body.progress[at])) at = i
    return at
  }

  function judge(tick) {
    let lead = 0
    for (let i = 0; i < n; i++) if (!out(i)) lead = Math.max(lead, body.lap[i])
    // The road.
    if (lead > state[STEP] && state[STEP] < steps) {
      state[STEP]++
      state[AT] = state[HEAD + 3 * n + state[STEP] - 1] = tick
      listen?.({ kind: 'close', step: state[STEP], tick })
    }
    // The rovers.
    while (!state[END]) {
      const lap = state[LAP]
      let through = 0
      for (let i = 0; i < n; i++) if (!out(i) && body.lap[i] >= lap) through++
      const late = state[LEFT] - through
      if (late > 1 && lead <= lap && tick - state[SINCE] < patience) break
      const i = last()
      if (late > 1 && lead <= lap) state[SINCE] = tick - Math.round(patience * 0.75)
      drop(i, tick)
      // Everybody else has done this lap: on to the next.
      if (late <= 1) {
        state[LAP]++
        state[SINCE] = tick
      }
      if (state[LEFT] === 1) {
        state[END] = tick
        const best = last()
        if (!body.finished[best]) body.finished[best] = tick / HZ
        listen?.({ kind: 'end', index: best, tick })
      }
    }
    // Who is out keeps the place that rover had then.
    for (let i = 0; i < n; i++) if (out(i)) body.place[i] = state[HEAD + n + i]
  }

  function step(list = race.inputs) {
    narrow()
    drivers(race.tick)
    const result = race.step(list)
    if (!state[END]) judge(race.tick)
    else for (let i = 0; i < n; i++) if (out(i)) body.place[i] = state[HEAD + n + i]
    return result
  }

  const extra = state.byteLength
  const rule = {
    plan,
    laps,
    /** Things on the road, moved to where one can still reach them at the end. */
    goods: items => reachable(items, track, laps),
    open: s => {
      const u = (s - length * Math.floor(s / length)) / plan.step
      const i = Math.min(nodes - 1, Math.floor(u))
      const a = open(i, race.tick)
      return a + (open((i + 1) % nodes, race.tick) - a) * (u - i)
    },
    /** Closings so far and the tick when the last one began. */
    get step() {
      return state[STEP]
    },
    get since() {
      return state[AT]
    },
    /** The lap whose last rover is out next, from 1. */
    get lap() {
      return state[LAP]
    },
    get left() {
      return state[LEFT]
    },
    get end() {
      return state[END]
    },
    /** Tick when a rover was out, 0 while it drives. */
    outAt: out,
    placeOf: i => state[HEAD + n + i],
    /** The lap on which a rover was out, from 1. */
    lapOf: i => state[HEAD + 2 * n + i],
    /** Closings that had begun at a tick: for pictures, also of a replay. */
    stepAt(tick) {
      let k = state[STEP]
      while (k && closed(k) > tick) k--
      return k
    },
    /** The tick when closing k began, from 1. */
    closedAt: k => (k ? closed(k) : 0),
    /** Who is out if the lap ended now. -1 when it is decided. */
    get danger() {
      return state[END] ? -1 : last()
    },
  }
  return Object.defineProperties(
    {
      ...race,
      cars: race.cars,
      data: race.data,
      inputs: race.inputs,
      survival: rule,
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
        // First the rule: the simulation asks for the road when it loads.
        new Uint8Array(state.buffer).set(bytes.subarray(cut))
        race.load(bytes.slice(0, cut))
        // Now the clock is right too.
        stamped = NaN
        narrow()
        race.edge(edge, WALL)
        return this
      },
      /** Hear what the rule decides: out, close, end. */
      referee(fn) {
        listen = fn
      },
    },
    {
      tick: { enumerable: true, get: () => race.tick },
      contacts: { enumerable: true, get: () => race.contacts ?? [] },
      /** True a moment after one rover is left. */
      over: { enumerable: true, get: () => state[END] > 0 && race.tick >= state[END] + TAIL },
    },
  )
}

/**
 * Things beside the road that the barriers would roll over are not there.
 * `foot(prop)` answers with how far one reaches around its middle.
 */
export function unswept(props, track, foot) {
  const plan = closing(track, 5) // the end is the same for any number of laps
  return props.filter(p => {
    const i = Math.min(plan.nodes - 1, Math.floor(p.s / plan.step))
    const { width } = track.nodes[i]
    const least = plan.half[plan.steps * plan.nodes + i]
    if (width - least < 0.12) return true
    const d = Math.abs(p.d)
    const r = foot(p)
    return d + r < least || d - r > width + 0.4
  })
}

/** Goods stand where a rover can still reach them at the end. */
export function reachable(items, track, laps) {
  const plan = closing(track, Math.max(1, laps - 1))
  return items.map(item => {
    const i = Math.min(plan.nodes - 1, Math.floor(item.s / plan.step))
    const most = Math.max(0, plan.half[plan.steps * plan.nodes + i] - 0.42)
    return { ...item, d: Math.max(-most, Math.min(most, item.d)) }
  })
}
