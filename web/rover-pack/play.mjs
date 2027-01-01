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
const REACH = 2 * HZ // ticks past the last confirmation of our own controls
const REPLAY = 3 * HZ // at most one extra second of work when a peer falls behind
const CHECK = 240 // ticks between authoritative checkpoints
const JUMP = 4 // metres: beyond this a rover is moved at once
const POSE = ['x', 'y', 'z', 'yaw', 'pitch', 'roll']
const RATE = ['vx', 'vy', 'vz', 'yawRate', 'pitchRate', 'rollRate']
const turn = a => a - Math.PI * 2 * Math.round(a / (Math.PI * 2))

/**
 * What another driver probably does `age` ticks after the last known input:
 * the same. Measured with model drivers on four circuits, holding the wheel beats
 * every other guess up to 0.45 s (12 mm off after 0.3 s; straightening it 17,
 * steering along the road 20). After that the bot of the simulation is better.
 */
const ALONE = 90
const guess = (word, age) => (age > ALONE ? BOT : word)

export function play({
  make,
  copy,
  count,
  me,
  length,
  budget = 0.25,
  omega = 16,
  calm = 10,
  patience = 2,
  timer = () => performance.now(),
}) {
  const { ps, Fs, Xf } = copy
  const sure = make()
  const ahead = make()
  const view = ps(ahead)
  const before = ps(ahead)
  const old = Array.from({ length: count }, () => new Float64Array(12))
  const fresh = Array.from({ length: count }, () => new Float64Array(12))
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
  const drawn = Array.from({ length: count }, () => new Float64Array(3))
  const places = Array.from({ length: count }, (_, i) => ({ place: i + 1, next: i + 1, since: 0 }))
  const checks = new Map()
  const stats = { ticks: 0, again: 0, longest: 0, fixes: 0, reused: 0 }
  // At most twelve candidate snapshots per page. Never expose them to
  // checks or replays unless all inputs leading up to them match exactly.
  const crowded = count >= 8
  const frames = []
  let anchor = Infinity
  // Until this tick there is no guess about another driver: only our own
  // commands still need their echo. A checkpoint there is especially useful
  // when the local screen is the slowest sender.
  let remote = Infinity
  function mark() {
    if (frames.length === 12) frames.shift()
    frames.push({ tick: ahead.tick, save: ahead.save() })
  }
  let wrong = Infinity // the first tick that `ahead` drove with a wrong input
  let weight = 0 // how wrong
  let late = 0 // seconds since then
  let rest = 0 // seconds until the next restart is allowed
  let shown = false
  let heard = 0
  let hear = null
  let onCheck = null

  const wordAt = (j, tick) => {
    const s = known[j]
    if (tick < s.end) return s.at(tick)
    if (j === me) return mine.at(tick)
    return guess(s.last, tick - s.end + 1)
  }
  function step(race, tick, own) {
    for (let j = 0; j < count; j++) {
      const word = wordAt(j, tick)
      if (own) used[(tick % RING) * count + j] = word
      inputs[j] = unpack(word, (own ? wordsA : wordsB)[j])
    }
    race.step(inputs)
    if (race.harm) gather(race)
    if (own && crowded && wrong === Infinity && race.tick === anchor) mark()
    stats.ticks++
  }
  // What was hit, for the picture and the sound: each hit once, although `ahead`
  // drives many ticks again.
  const hits = { events: [], struck: [] }
  const met = new Map() // thing and rover -> tick
  let told = 0
  function gather(race) {
    const { harm, tick } = race
    const events = harm.events()
    const struck = harm.struck()
    if (race !== ahead) return
    if (tick > told) {
      told = tick
      if (hits.events.length < 60) hits.events.push(...events)
    }
    for (const hit of struck) {
      const key = hit[0] * 64 + hit[1]
      if (Math.abs(tick - (met.get(key) ?? -999)) < 60) continue
      met.set(key, tick)
      if (hits.struck.length < 60) hits.struck.push(hit)
    }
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

  function confirmedThrough(limit) {
    remote = Infinity
    for (let j = 0; j < count; j++) if (j !== me) remote = Math.min(remote, known[j].end)
    return Math.min(remote, me < 0 ? Infinity : known[me].end, sure.tick + limit)
  }
  function settle(limit = CHECK) {
    catchUp(confirmedThrough(limit))
  }
  function catchUp(to) {
    while (sure.tick < to) {
      const top = Math.min(to, wrong, sure.tick + CHECK - (sure.tick % CHECK))
      let saved = null
      while (frames.length && frames[0].tick <= top) saved = frames.shift()
      // compare() has tested every newly confirmed input against the word
      // actually used to reach this state. Never cross a mismatch or a check.
      if (saved && saved.tick > sure.tick) {
        stats.reused += saved.tick - sure.tick
        sure.load(saved.save)
      } else step(sure, sure.tick, false)
      if (sure.tick % CHECK === 0) {
        const save = saved?.tick === sure.tick ? saved.save : sure.save()
        checks.set(sure.tick, save)
        onCheck?.(sure.tick, save)
      }
    }
  }

  /** Start from a snapshot of the server. */
  function load(save) {
    frames.length = 0
    late = 0
    sure.load(save)
    checks.set(sure.tick, save)
    if (ahead.tick < sure.tick || !shown) ahead.load(save)
    wrong = sure.tick
    weight = 9
    rest = 0
  }

  // Where the rovers of `ahead` stand and how they move.
  function poses(into) {
    for (let j = 0; j < count; j++) {
      const c = ahead.cars[j]
      const p = into[j]
      for (let k = 0; k < 6; k++) {
        p[k] = c[POSE[k]]
        p[k + 6] = c[RATE[k]]
      }
    }
  }

  // Drive `ahead` again from `sure` and remember how far every rover moved.
  function again(whole) {
    frames.length = 0
    late = 0 // a new mismatch in the next packet gets its own grace period
    const to = ahead.tick
    // A later frame will overwrite the interpolation pair. Only keep the
    // previous pose here when the display stays at this same tick.
    const stationary = whole <= to
    wrong = Infinity
    poses(old)
    ahead.load(sure.save())
    for (let t = sure.tick; t < to; t++) {
      if (stationary && t === to - 1) keep()
      step(ahead, t, true)
    }
    if (stationary && sure.tick >= to) keep()
    poses(fresh)
    for (let j = 0; j < count; j++) {
      const e = gap[j]
      let far = 0
      for (let k = 0; k < 12; k++) {
        const d = old[j][k] - fresh[j][k]
        e[k] += k > 2 && k < 6 ? turn(d) : d
        if (k < 3) far += Math.abs(d)
      }
      if (far > 0.001) stats.fixes++
      if (Math.hypot(e[0], e[1], e[2]) > JUMP) e.fill(0)
    }
    stats.again++
    stats.longest = Math.max(stats.longest, to - sure.tick)
    weight = 0
  }
  const keep = () => {
    for (let j = 0; j < count; j++) Fs(before.cars[j], ahead.cars[j])
    before.tick = ahead.tick
  }

  // Align with recent packets. A frame boundary just before or just after
  // a regular stream of confirmations would waste most of each snapshot.
  function candidate(whole) {
    const span = whole - ahead.tick
    const tick = whole - ((whole - sure.tick) % span)
    for (let j = 0; j < count; j++) {
      if (j === me) continue
      const s = known[j]
      // Don't buy a full snapshot during a frequent series of steering
      // changes. Only speculate as far as the current input has held.
      if (s.end < tick && s.end - s.ticks.at(-1) < tick - s.end) return remote
    }
    return tick
  }

  /** The picture at tick `at` (a real number), `dt` seconds after the last one. */
  function advance(at, dt, word, report) {
    const to = confirmedThrough(CHECK)
    const from = Math.max(ahead.tick, to)
    // A missing driver can hold back `sure` for 1.5 s plus the way back.
    // As long as our own inputs are getting through, keep the controls live.
    const confirmed = me < 0 ? to : known[me].end
    const goal = Math.min(Math.max(at, from - 1, 0), confirmed + REACH, to + REPLAY)
    const whole = Math.ceil(goal)
    if (me >= 0) {
      // On reconnect our confirmed line can be ahead of the snapshot, which
      // waits for every driver. The first new input must reach the next packet.
      mine.set(Math.max(from, known[me].end, mine.ticks[mine.ticks.length - 1]), coarse(word))
    }
    // These inputs are final. Put them on the wire before spending a frame
    // on physics so the server can confirm them while we draw this tick.
    report?.(Math.max(from, whole))
    catchUp(to)
    anchor = remote
    if (sure.tick > ahead.tick) {
      frames.length = 0
      late = 0
      weight = 0
      ahead.load(sure.save())
      wrong = Infinity
      keep()
    }
    rest -= dt
    // Small errors may wait a little. That saves most of the work on a phone.
    late = wrong < Infinity ? late + dt : 0
    const due = weight > patience || late > 0.1
    if (wrong < Infinity && due && rest <= 0) {
      const start = timer()
      again(whole)
      rest = (timer() - start) / 1000 / budget
    }
    if (crowded && whole > ahead.tick && wrong === Infinity) anchor = candidate(whole)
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
      for (let k = 0; k < 3; k++) drawn[j][k] = c[POSE[k]]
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
    /** Blows and things hit since the last call: { events, struck } of wreck.mjs. */
    hits: () => ({ events: hits.events.splice(0), struck: hits.struck }),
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
