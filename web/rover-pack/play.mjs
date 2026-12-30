// An online race on the screen of one player.
//
// Every page runs the whole simulation. `sure` stands at the last tick for
// which the inputs of all rovers are known. `ahead` runs on from there to the
// moment on the screen: with the real inputs of this player and with a guess
// for the others. When a guess was wrong, `ahead` starts again from `sure`.
//
// The picture never jumps when that happens. Each rover keeps the distance
// between where it was drawn and where it now is, and a spring closes it. The
// spring also keeps the speed, so a correction shows as a slightly different
// line, not as a twitch. The own rover is never drawn moving backwards while it
// drives forwards.
import { BOT, REST, HZ, coarse, stream, unpack } from './wire.mjs'

const RING = 2048 // ticks for which the used inputs are remembered
const REACH = 2 * HZ // the furthest that `ahead` may run from `sure`
const JUMP = 4 // metres: beyond this a rover is moved at once
const POSE = ['x', 'y', 'z', 'yaw', 'pitch', 'roll']
const RATE = ['vx', 'vy', 'vz', 'yawRate', 'pitchRate', 'rollRate']
const turn = a => a - Math.PI * 2 * Math.round(a / (Math.PI * 2))

/**
 * What another driver probably does `age` ticks after the last known input.
 * People hold a pedal for long and a steering angle only for a moment, and the
 * rover follows its road better with the wheels a little straighter.
 */
export function guess(word, age, fade = 0) {
  if (word === BOT || !fade || age <= 0) return word
  const steer = (word & 2047) - 1023
  if (!steer) return word
  // In steps, so that the same guess holds for a while.
  const keep = Math.max(0, 1 - Math.floor(age / 6) * 6 * fade)
  return ((word & ~2047) | (1023 + Math.round(steer * keep))) >>> 0
}

export function play({
  make,
  copy,
  count,
  me,
  length,
  fade = 0,
  budget = 0.25,
  omega = 16,
  calm = 10,
  patience = 0.6,
  timer = () => performance.now(),
}) {
  const { ps, Fs, Xf } = copy
  const sure = make()
  const ahead = make()
  const view = ps(ahead)
  const before = ps(ahead)
  const now = ps(ahead)
  const known = Array.from({ length: count }, () => stream(REST))
  const mine = stream(REST)
  const used = new Uint32Array(RING * count)
  const wordsA = Array(count)
    .fill(null)
    .map(() => ({}))
  const wordsB = Array(count)
    .fill(null)
    .map(() => ({}))
  const inputs = Array(count).fill(null)
  const gap = Array.from({ length: count }, () => new Float64Array(12))
  const drawn = Array.from({ length: count }, () => new Float64Array(6))
  const places = Array.from({ length: count }, (_, i) => ({ place: i + 1, next: i + 1, since: 0 }))
  const checks = new Map()
  const stats = { ticks: 0, again: 0, longest: 0, fixes: 0 }
  let wrong = Infinity // the first tick that `ahead` drove with a wrong input
  let weight = 0 // how wrong
  let rest = 0 // seconds until the next restart is allowed
  let shown = false
  let heard = 0
  let hear = null
  let onCheck = null

  const wordAt = (j, tick) => {
    const s = known[j]
    if (tick < s.end) return s.at(tick)
    if (j === me) return mine.at(tick)
    return guess(s.last, tick - s.end + 1, fade)
  }
  function step(race, tick, own) {
    for (let j = 0; j < count; j++) {
      const word = wordAt(j, tick)
      if (own) used[(tick % RING) * count + j] = word
      inputs[j] = unpack(word, (own ? wordsA : wordsB)[j])
    }
    race.step(inputs)
    stats.ticks++
  }
  // Compare what is now known with what was assumed for ticks already driven.
  function compare(j, from, to) {
    const s = known[j]
    for (let t = Math.max(from, sure.tick); t < to && t < ahead.tick; t++) {
      const a = used[(t % RING) * count + j]
      const b = s.at(t)
      if (a === b) continue
      const big = ((a ^ b) & ~2047) !== 0 || j === me
      weight += big ? 1 : Math.abs((a & 2047) - (b & 2047)) / 1023
      if (t < wrong) wrong = t
    }
  }

  /** New inputs of rover j: known from `known[j].end` for `span` ticks. */
  function learn(j, span, changes) {
    const s = known[j]
    const from = s.end
    for (const [tick, word] of changes) s.set(tick, word)
    s.end = from + span
    compare(j, from, s.end)
  }

  function settle(limit = 240) {
    let to = Infinity
    for (const s of known) to = Math.min(to, s.end)
    for (let n = 0; sure.tick < to && n < limit; n++) {
      step(sure, sure.tick, false)
      if (sure.tick % 240 === 0) {
        const save = sure.save()
        checks.set(sure.tick, save)
        onCheck?.(sure.tick, save)
      }
    }
  }

  /** Start from a snapshot of the server. */
  function load(save) {
    sure.load(save)
    checks.set(sure.tick, save)
    if (ahead.tick < sure.tick || !shown) ahead.load(save)
    wrong = sure.tick
    weight = 9
    rest = 0
  }

  // Drive `ahead` again from `sure` and remember how far every rover moved.
  function again() {
    const to = ahead.tick
    ahead.load(sure.save())
    for (let t = sure.tick; t < to; t++) {
      if (t === to - 1) keep()
      step(ahead, t, true)
    }
    if (sure.tick >= to) keep()
    stats.again++
    stats.longest = Math.max(stats.longest, to - sure.tick)
    wrong = Infinity
    weight = 0
  }
  const keep = () => {
    for (let j = 0; j < count; j++) Fs(before.cars[j], ahead.cars[j])
    before.tick = ahead.tick
  }
  const blend = part => {
    for (let j = 0; j < count; j++) Xf(now.cars[j], before.cars[j], ahead.cars[j], part, length)
  }

  /** The picture at tick `at` (a real number), `dt` seconds after the last one. */
  function advance(at, dt, word) {
    settle()
    if (sure.tick > ahead.tick) {
      ahead.load(sure.save())
      wrong = Infinity
      keep()
    }
    const goal = Math.min(Math.max(at, ahead.tick - 1, 0), sure.tick + REACH)
    const whole = Math.ceil(goal)
    if (me >= 0) mine.set(Math.max(ahead.tick, mine.ticks[mine.ticks.length - 1]), coarse(word))
    rest -= dt
    // Small errors may wait a little. That saves most of the work on a phone.
    const due = weight > patience || ahead.tick - wrong > 18
    let moved = null
    if (wrong < Infinity && due && rest <= 0) {
      const part = shown ? Math.min(1, Math.max(0, goal - before.tick)) : 1
      blend(part)
      moved = now.cars.map(c => [...POSE, ...RATE].map(k => c[k]))
      const start = timer()
      again()
      blend(part)
      rest = (timer() - start) / 1000 / budget
    }
    if (moved)
      for (let j = 0; j < count; j++) {
        const c = now.cars[j]
        const e = gap[j]
        for (let k = 0; k < 6; k++) {
          const d = moved[j][k] - c[POSE[k]]
          e[k] += k > 2 ? turn(d) : d
          e[k + 6] += moved[j][k + 6] - c[RATE[k]]
        }
        if (Math.abs(moved[j][0] - c.x) + Math.abs(moved[j][2] - c.z) > 0.001) stats.fixes++
        if (Math.hypot(e[0], e[1], e[2]) > JUMP) e.fill(0)
      }
    while (ahead.tick < whole) {
      if (ahead.tick === whole - 1) keep()
      step(ahead, ahead.tick, true)
      if (hear && ahead.tick > heard) heard = ahead.tick
    }
    const part = ahead.tick === 0 ? 1 : Math.min(1, Math.max(0, goal - before.tick))
    for (let j = 0; j < count; j++) {
      const c = view.cars[j]
      if (part < 1) Xf(c, before.cars[j], ahead.cars[j], part, length)
      else Fs(c, ahead.cars[j])
      const e = gap[j]
      relax(e, dt, j === me ? calm : omega)
      if (shown && j === me) forwards(c, e, drawn[j])
      c.x += e[0]
      c.y += e[1]
      c.z += e[2]
      c.yaw += e[3]
      c.pitch += e[4]
      c.roll += e[5]
      POSE.forEach((k, i) => (drawn[j][i] = c[k]))
      rank(c, j, dt)
    }
    shown = true
    view.tick = before.tick + (ahead.tick - before.tick) * part
    return view
  }

  // A place changes on the screen when it has held for a moment.
  function rank(c, j, dt) {
    const p = places[j]
    if (c.place !== p.next) {
      p.next = c.place
      p.since = 0
    } else p.since += dt
    if (p.since > 0.12 || c.finished) p.place = p.next
    c.place = p.place
  }

  return {
    sure,
    ahead,
    view,
    known,
    mine,
    checks,
    stats,
    learn,
    load,
    settle,
    advance,
    get tick() {
      return sure.tick
    },
    get gap() {
      return gap
    },
    set check(fn) {
      onCheck = fn
    },
    /** Events of the own rover, each once, although ticks are driven again. */
    hear(fn) {
      hear = fn
      ahead.hear?.(event => ahead.tick > heard && fn(event))
    },
  }
}

/** Critically damped spring towards zero: exact for any time step. */
function relax(e, dt, omega) {
  const f = Math.exp(-omega * dt)
  for (let k = 0; k < 6; k++) {
    const v = e[k + 6] + omega * e[k]
    e[k] = (e[k] + v * dt) * f
    e[k + 6] = (v - omega * (e[k] / f)) * f
    if (Math.abs(e[k]) < 1e-5 && Math.abs(e[k + 6]) < 1e-4) e[k] = e[k + 6] = 0
  }
}

/** Never draw the own rover going back while it drives on. */
function forwards(c, e, last) {
  const fx = Math.sin(c.yaw)
  const fz = -Math.cos(c.yaw)
  const speed = c.vx * fx + c.vz * fz
  if (speed < 0.2) return
  const step = (c.x + e[0] - last[0]) * fx + (c.z + e[2] - last[2]) * fz
  if (step >= 0) return
  e[0] -= fx * step
  e[2] -= fz * step
}
