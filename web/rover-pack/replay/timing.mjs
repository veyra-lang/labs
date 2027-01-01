// Replay-only timing. Nothing here supplies a command to the race. Store
// first crossings, not a second six-minute recording of every simulation.
import { splitsOf } from '../attack.mjs'
import { HZ } from '../wire.mjs'
import { nitroLog } from './nitro-log.mjs'

export const MODES = [
  ['manual', 'Manual', 'Stay with one driver'],
  ['leader', 'Leader', 'Follow the race lead'],
  ['battle', 'Battles', 'Follow the closest pairs'],
  ['action', 'Highlights', 'Passes, impacts and finishes'],
]
const EVERY = 12 // direction samples, ten per second
const CUT = HZ * 4
const TAKE = HZ * 3
const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, hi))
export function timeline(track, laps, count, owner = 0) {
  const marks = [...splitsOf(track, laps), track.length * laps]
  const cols = marks.length
  const crossings = new Float64Array(cols * count).fill(Infinity)
  const first = new Float64Array(cols).fill(Infinity)
  const seen = new Uint16Array(count)
  const heat = nitroLog(count)
  const distances = new Float64Array(count)
  const order = new Int16Array(count)
  const previous = new Uint16Array(count)
  const impacts = new Float32Array(count)
  const flights = new Uint8Array(count)
  const final = new Uint8Array(count)
  const leaders = [],
    battles = [],
    takes = [],
    events = []
  let tick = -1
  function choose(into, k, i, score, kind) {
    if (!into[k] || into[k].score < score) into[k] = { i, score, kind, at: tick }
  }
  function event(i, score, kind) {
    choose(takes, Math.floor(tick / TAKE), i, score, kind)
    if (kind) choose(events, Math.floor(tick / HZ), i, score + (i === owner ? 4 : 0), kind)
  }
  function sample(sim) {
    const step = sim.tick
    if (!Number.isInteger(step) || step <= tick) return
    const old = tick
    tick = step
    heat.sample(sim)
    const b = sim.data?.body
    const inspect = !(tick % EVERY)
    if (inspect) order.fill(-1)
    for (let i = 0; i < count; i++) {
      const car = sim.cars[i]
      const now = b?.progress?.[i] ?? car.progress
      let gate = seen[i]
      if (gate < cols && !final[i]) {
        const last = distances[i]
        while (gate < cols && now >= marks[gate]) {
          if (old >= 0 && now > last) {
            const at = old + (step - old) * clamp((marks[gate] - last) / (now - last), 0, 1)
            crossings[i * cols + gate] = at
            first[gate] = Math.min(at, first[gate])
          }
          gate++
        }
        seen[i] = gate
        distances[i] = now
      }
      if (final[i]) continue
      const finished = b?.finished?.[i] ?? car.finished
      const out = b?.out?.[i] ?? car.out
      if (finished || out) {
        final[i] = 1
        if (finished) {
          const at = finished * HZ
          crossings[i * cols + cols - 1] = at
          first[cols - 1] = Math.min(first[cols - 1], at)
          seen[i] = cols
        }
        const place = car.place
        event(
          i,
          place === 1 ? 16 : i === owner ? 13 : place <= 3 ? 9 : 3,
          finished ? 'Finish' : 'Out',
        )
        continue
      }
      if (!inspect) continue
      const place = b?.place?.[i] ?? car.place
      if (place > 0 && place <= count) order[place - 1] = i
      const delta = previous[i] - place
      const speed = Math.abs(b?.speed?.[i] ?? car.speed)
      const hit = b?.bump?.[i] ?? car.bump
      const airborne = (b?.hop?.[i] ?? car.hop) > 0
      if (tick > HZ && count > 1 && delta > 0 && speed > 2)
        event(
          i,
          place === 1 ? 14 : 6 + Math.min(4, delta) + (place < 5 ? 2 : 0),
          place === 1 ? 'New leader' : 'Overtake',
        )
      if (hit > impacts[i] + 0.42 && tick > HZ) event(i, 8 + Math.min(4, hit), 'Impact')
      if (airborne && !flights[i] && speed > 3) event(i, 7, 'Jump')
      previous[i] = place
      impacts[i] = hit || 0
      flights[i] = Number(airborne)
    }
    if (!inspect || count < 2) return
    let ahead = -1,
      leader = -1
    for (let p = 0; p < count; p++) {
      const i = order[p]
      if (i < 0) continue
      if (leader < 0) leader = i
      if (ahead >= 0) {
        const gap = distances[ahead] - distances[i]
        if (gap >= 0 && gap < 5) {
          const diff = Math.abs(
            (b?.speed?.[i] ?? sim.cars[i].speed) - (b?.speed?.[ahead] ?? sim.cars[ahead].speed),
          )
          const score = 5 - gap + Math.min(3, diff) + (p === 1 ? 2 : p < 5 ? 1 : 0)
          choose(battles, Math.floor(tick / CUT), i, score, 'Battle')
        }
      }
      ahead = i
    }
    if (leader >= 0) {
      leaders[tick / EVERY] = leader
      event(leader, 1, null)
    }
  }
  function split(index, at) {
    let k = seen[index] - 1
    const row = index * cols
    while (k >= 0 && crossings[row + k] > at) k--
    if (k < 0) return null
    const time = crossings[row + k]
    return {
      index: k + 1,
      lap: Math.floor(k / (cols / laps)) + 1,
      finish: k === cols - 1,
      at: time,
      gap: Math.max(0, (time - first[k]) / HZ),
    }
  }
  function target(mode, manual, at, cars) {
    if (count < 2 || mode === 'manual') return manual
    if (mode === 'battle' || mode === 'action') {
      const cuts = mode === 'battle' ? battles : takes
      const slot = Math.floor(at / (mode === 'battle' ? CUT : TAKE))
      const pick = cuts[slot]?.i
      if (
        pick != null &&
        cars[pick] &&
        !cars[pick].out &&
        (!cars[pick].finished || at <= cars[pick].finished * HZ + HZ)
      )
        return pick
    }
    const lead = leaders[Math.floor(at / EVERY)]
    if (lead != null && cars[lead] && !cars[lead].out && !cars[lead].finished) return lead
    let best = -1
    for (let i = 0; i < count; i++) {
      const c = cars[i]
      if (c && !c.out && !c.finished && (best === -1 || cars[best].place > c.place)) best = i
    }
    if (best >= 0) return best
    const winner = cars.findIndex(c => c.place === 1)
    return winner >= 0 ? winner : manual
  }
  function highlights(from, to, limit = 12) {
    const best = events
      .filter(e => e && e.at >= from && e.at <= to)
      .sort((a, b) => b.score - a.score)
    const points = []
    for (const e of best) {
      if (points.every(p => Math.abs(p.at - e.at) > HZ * 1.2)) points.push(e)
      if (points.length >= limit) break
    }
    if (!points.length) {
      for (let k = 0; k < cols; k++) {
        const at = crossings[owner * cols + k]
        if (at > from && at < to)
          points.push({ kind: k === cols - 1 ? 'Finish' : 'Checkpoint ' + (k + 1), at, i: owner })
        if (points.length >= limit) break
      }
    }
    return points.sort((a, b) => a.at - b.at)
  }
  return {
    sample,
    nitro: heat.active,
    split,
    target,
    highlights,
    marks,
    crossings,
    get tick() {
      return tick
    },
  }
}

// Watch the live simulator, including asynchronous bot finishes. This hook
// never runs on the second simulator used for scrubbing through the replay.
export function timingFor(sim, track, laps) {
  const clock = timeline(track, laps, sim.cars.length)
  clock.sample(sim)
  const step = sim.step
  sim.step = function (...args) {
    const result = step.apply(this, args)
    clock.sample(sim)
    return result
  }
  sim.timing = clock
  return clock
}

// Online replays have checkpoints that can be loaded without revisiting
// earlier ticks. Index only when the replay is opened, on independent state.
export function indexOnline(race, clock, refresh) {
  if (!race.replay.observe || clock.tick >= race.replay.tick) return () => {}
  const cursor = race.replay.observe(clock.sample)
  let id,
    done = false
  function slice() {
    if (!document.hidden) {
      const deadline = performance.now() + 3
      do {
        done = cursor.next().done
      } while (!done && performance.now() < deadline)
      refresh(done)
    }
    if (!done) id = requestAnimationFrame(slice)
  }
  id = requestAnimationFrame(slice)
  return () => {
    cancelAnimationFrame(id)
    cursor.return?.()
  }
}
