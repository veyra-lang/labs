// An online race on the screen of one player.
//
// Every page runs the whole simulation. `sure` stands at the last tick for
// which the inputs of all rovers are known. `ahead` runs on from there to the
// moment on the screen: with the real inputs of this player and with a guess
// for the others. When a guess was wrong, `ahead` starts again from `sure`.
//
// A short rewind changes the picture through a damped correction. A long
// rewind runs in pieces while the player keeps steering. Once a driver is
// offline long enough for server takeover, the page can return to the new
// position without moving the camera through everything in between.
import { BOT, REST, HZ, LIMIT, coarse, stream, unpack } from './wire.mjs'
import { motionSync } from './motion-sync.mjs'

const RING = 2048 // ticks for which the used inputs are remembered
const REACH = 2 * HZ // ticks past the last confirmation of our own controls
const REPLAY = 3 * HZ // at most one extra second of work when a peer falls behind
const PILOT_RTT = 3500 // ms: even 200 ms of lead cannot beat the server's 1.5 s deadline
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
  track = null,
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
  const old = Array.from({ length: count }, () => new Float64Array(13))
  const fresh = Array.from({ length: count }, () => new Float64Array(13))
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
  const gap = Array.from({ length: count }, () => new Float64Array(13))
  const drawn = Array.from({ length: count }, () => new Float64Array(3))
  const places = Array.from({ length: count }, (_, i) => ({ place: i + 1, next: i + 1, since: 0 }))
  const motion = track ? motionSync({ me, count, track, gap, view, ahead }) : null
  let sampled = 0
  let returned = false
  let held = false
  let slowOpening = false
  let deferContact = false
  let eventTick = -1
  let stage = null
  let proxy = 0
  let contactAge = 2 * HZ
  const contactTicks = new Map()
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
    if (j === me) return proxy ? BOT : mine.at(tick)
    // On the grid a bot follows the lane. A car held at REST until the
    // first packet would stop in front of the player on a slow link.
    if (slowOpening && s.end === 0) return BOT
    const prediction = guess(s.last, tick - s.end + 1)
    // Recovery is edge-triggered. It should not be re-pressed on prediction.
    if (motion && prediction !== BOT && tick - s.end >= 2) return prediction & 0x7fffffff
    return prediction
  }
  function step(race, tick, history) {
    for (let j = 0; j < count; j++) {
      const word = wordAt(j, tick)
      if (history) history[(tick % RING) * count + j] = word
      inputs[j] = unpack(word, (history ? wordsA : wordsB)[j])
    }
    race.step(inputs)
    if (race.harm) gather(race)
    if (
      history === used &&
      crowded &&
      wrong === Infinity &&
      race.tick === anchor &&
      eventTick <= sure.tick
    )
      mark()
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
    if (held) return
    for (const event of events) {
      if (motion && event.with === 'rover') {
        if (race !== sure && (deferContact || race !== ahead)) {
          eventTick = Math.max(eventTick, tick)
          continue
        }
        const key = event.rover + '/' + (event.part ?? event.kind)
        if (tick - (contactTicks.get(key) ?? -999) < 24) continue
        if (race === sure && ahead.tick - tick > contactAge) continue
        contactTicks.set(key, tick)
      } else if (race !== ahead || tick <= told) continue
      if (hits.events.length < 60) hits.events.push(event)
    }
    if (race !== ahead) return
    told = Math.max(told, tick)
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
    for (let t = from; t < to && t < ahead.tick; t++) {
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
    compare(j, Math.max(from, sure.tick), s.end)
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
      } else step(sure, sure.tick)
      if (sure.tick % CHECK === 0) {
        const save = saved?.tick === sure.tick ? saved.save : sure.save()
        checks.set(sure.tick, save)
        onCheck?.(sure.tick, save)
      }
    }
  }

  /** Start from a snapshot of the server. */
  function load(save) {
    if (stage) stage.active = false
    frames.length = 0
    late = 0
    sure.load(save)
    checks.set(sure.tick, save)
    if (ahead.tick < sure.tick || !shown) {
      returned ||= shown && sure.tick - ahead.tick > HZ * 0.15
      ahead.load(save)
    }
    wrong = sure.tick
    weight = 9
    rest = 0
  }

  // Where the rovers of `ahead` stand and how they move.
  function poses(into) {
    for (let j = 0; j < count; j++) {
      const c = ahead.cars[j]
      const p = into[j]
      p[12] = c.heading ?? c.yaw
      for (let k = 0; k < 6; k++) {
        p[k] = c[POSE[k]]
        p[k + 6] = c[RATE[k]]
      }
    }
  }

  // Replaying several hundred ticks in one call blocks steering. A separate
  // simulation does that work in slices while ahead keeps moving. Neither is
  // authoritative: only the complete server input stream advances sure.
  function replay(whole, dt, begin) {
    const to = ahead.tick
    const stationary = whole <= to
    const run = Math.ceil(HZ * dt)
    const depth = to - sure.tick
    const cap = Math.max(run * 2, crowded ? 20 : 48)
    let resumed = false
    if (motion && (stage?.active || depth > cap)) {
      stage ??= { race: make(), words: new Uint32Array(used.length), active: false, from: 0 }
      const { race, words } = stage
      if (!stage.active || race.tick < sure.tick) {
        race.load(sure.save())
        stage.from = sure.tick
        stage.active = true
      }
      // Aim to converge within five frames. Even under load do enough
      // work to gain ground on the still-moving prediction every frame.
      const slice = Math.min(48, Math.ceil((to - stage.from) / 5))
      const target = Math.min(to, race.tick + Math.max(cap, run + slice))
      const floor = race.tick + Math.max(2 * run, 8)
      const due = begin + Math.min(18, Math.max(7, dt * 450))
      while (race.tick < target) {
        if (stationary && race.tick === to - 1) keep(race)
        step(race, race.tick, words)
        if (race.tick >= floor && race.tick % 4 === 0 && timer() >= due) break
      }
      if (race.tick < to) return
      poses(old)
      ahead.load(race.save())
      stage.active = false
      frames.length = 0
      late = 0
      weight = 0
      wrong = Infinity
      // Packets may have arrived while the replay was being computed.
      // Revalidate even the prefix which sure has already driven.
      for (let t = stage.from; t < to; t++) {
        const k = (t % RING) * count
        for (let j = 0; j < count; j++) used[k + j] = words[k + j]
      }
      for (let j = 0; j < count; j++) compare(j, stage.from, known[j].end)
      resumed = true
    } else {
      frames.length = 0
      late = 0
      weight = 0
      wrong = Infinity
      poses(old)
      ahead.load(sure.save())
      for (let t = sure.tick; t < to; t++) {
        if (stationary && t === to - 1) keep()
        step(ahead, t, used)
      }
    }
    if (stationary && sure.tick >= to) keep()
    poses(fresh)
    for (let j = 0; j < count; j++) {
      const e = gap[j]
      e[12] += turn(old[j][12] - fresh[j][12])
      let far = 0
      for (let k = 0; k < 12; k++) {
        const d = old[j][k] - fresh[j][k]
        e[k] += k > 2 && k < 6 ? turn(d) : d
        if (k < 3) far += Math.abs(d)
      }
      if (far > 0.001) stats.fixes++
      if (motion) motion.prepare(j)
      else if (Math.hypot(e[0], e[1], e[2]) > JUMP) e.fill(0)
    }
    stats.again++
    stats.longest = Math.max(stats.longest, to - sure.tick)
    rest = resumed ? 0 : (timer() - begin) / 1000 / budget
  }
  const keep = (race = ahead) => {
    for (let j = 0; j < count; j++) Fs(before.cars[j], race.cars[j])
    before.tick = race.tick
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

  function followBot(path, at, dt, latest) {
    const tooLate = path && path.rtt > PILOT_RTT && me >= 0 && known[me].last === BOT
    // A long-haul link can be outside the server's input deadline even
    // without packet loss. Follow the confirmed autopilot, buffered against
    // jitter, until genuine controls start reaching the server again.
    if (tooLate) {
      // The first automatic word can close the full timeout in one
      // packet. Later arrivals can hold its watermark still for that same
      // interval. A confirmed bot can keep using its real driving policy.
      const target = Math.max(1, Math.min(at - (path.rtt * 0.0005 + 0.34) * HZ, latest + 1.62 * HZ))
      if (!proxy) proxy = target
      else proxy += HZ * dt * Math.max(0.92, Math.min(1.08, 1 + (target - proxy) * 0.006))
      proxy = Math.min(proxy, latest + 1.72 * HZ)
    } else proxy = 0
    return tooLate
  }

  /** The picture at tick at (a real number), dt seconds after the last one. */
  function advance(at, dt, word, report, path) {
    slowOpening = !!path && (path.rtt >= 150 || path.age > 100)
    const latest = confirmedThrough(Infinity)
    const run = Math.ceil(HZ * dt)
    const window = path ? Math.max(2 * run, crowded ? 20 : 56) : CHECK
    const tooLate = followBot(path, at, dt, latest)
    const through = tooLate ? Math.max(sure.tick, Math.min(latest, Math.ceil(proxy))) : latest
    const to = Math.min(through, sure.tick + window)
    const from = Math.max(ahead.tick, to)
    const confirmed = me < 0 ? to : known[me].end
    const reach =
      path?.live && path.rtt <= PILOT_RTT
        ? Math.max(REACH, Math.ceil(((path.rtt + 280) * HZ) / 1000))
        : REACH
    const ceiling = Math.min(confirmed + reach, to + Math.max(REPLAY, reach + HZ))
    const target = tooLate ? proxy : Math.min(at, ceiling)
    const goal = Math.min(Math.max(target, from - 1, 0), from + window)
    let whole = Math.ceil(goal)
    if (me >= 0) {
      // Keep transmitting current inputs even when the downlink holds
      // the picture. A release must never be lost behind a stale turn.
      mine.set(
        Math.max(from, known[me].end, sampled, mine.ticks[mine.ticks.length - 1]),
        coarse(word),
      )
    }
    sampled = Math.max(from, whole, path?.live ? Math.min(LIMIT, Math.ceil(at)) : 0, sampled)
    report?.(Math.min(sampled, LIMIT))
    // Fade only near the end of the safe prediction window. A short
    // outage, even one that spans the entire hop back onto the wheels,
    // should remain completely playable.
    const starving =
      path && ceiling - at < HZ * 0.22 && (path.age > 900 || !path.live || at > ceiling)
    const blocked = path && at > 0 && (tooLate ? proxy < ahead.tick : starving)
    const backlog = path && ((!tooLate && latest - sure.tick > window) || target - whole > window)
    // A contact guessed from a human opponent's steering can disappear
    // completely on replay. Give the tyres and body their real impulse now,
    // but only emit the irreversible impact effect once the server agrees.
    deferContact = !!(
      path &&
      (remote < Infinity ||
        path.rtt > 175 ||
        path.age > 170 ||
        !path.live ||
        from - confirmed > HZ * 0.18)
    )
    contactAge = Math.max(2 * HZ, ((path?.rtt ?? 0) * HZ) / 1000 + HZ * 0.25)
    const hiding = blocked || (backlog && held)
    if (hiding && latest > ahead.tick) whole = Math.max(from, Math.min(whole, ahead.tick + run))
    motion?.state(dt, hiding, returned || (shown && to - ahead.tick > Math.max(3, run + 2)))
    held = hiding
    returned = false
    catchUp(to)
    anchor = remote
    if (sure.tick > ahead.tick) {
      if (stage) stage.active = false
      if (hiding) for (const e of gap) e.fill(0)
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
    if (!hiding && wrong < Infinity && due && rest <= 0) replay(whole, dt, timer())
    if (crowded && whole > ahead.tick && wrong === Infinity) anchor = candidate(whole)
    while (ahead.tick < whole) {
      if (ahead.tick === whole - 1) keep()
      step(ahead, ahead.tick, used)
      if (hear && ahead.tick > heard) heard = ahead.tick
    }
    const part = ahead.tick === 0 ? 1 : Math.min(1, Math.max(0, goal - before.tick))
    for (let j = 0; j < count; j++) {
      const c = view.cars[j]
      if (part < 1) Xf(c, before.cars[j], ahead.cars[j], part, length)
      else Fs(c, ahead.cars[j])
      const e = gap[j]
      relax(e, dt, j === me ? calm : omega, motion && (j === me ? 3.1 : 4.4))
      if (shown && j === me) forwards(c, e, drawn[j])
      if (motion) motion.show(c, j)
      else {
        c.x += e[0]
        c.y += e[1]
        c.z += e[2]
        c.yaw += e[3]
        c.pitch += e[4]
        c.roll += e[5]
      }
      for (let k = 0; k < 3; k++) drawn[j][k] = c[POSE[k]]
      rank(c, j, dt)
    }
    motion?.finish()
    if (tooLate && !view.resyncKind) view.resyncKind = 'following'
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
    get sampled() {
      return sampled
    },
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
function relax(e, dt, omega, limit) {
  const x = e[0],
    y = e[1],
    z = e[2]
  const f = Math.exp(-omega * dt)
  for (let k = 0; k < 6; k++) {
    const v = e[k + 6] + omega * e[k]
    e[k] = (e[k] + v * dt) * f
    e[k + 6] = (v - omega * (e[k] / f)) * f
    if (Math.abs(e[k]) < 1e-5 && Math.abs(e[k + 6]) < 1e-4) e[k] = e[k + 6] = 0
  }
  if (limit) {
    e[12] *= f
    if (Math.abs(e[12]) < 1e-5) e[12] = 0
    const dx = e[0] - x,
      dy = e[1] - y,
      dz = e[2] - z
    const len = Math.sqrt(dx * dx + dy * dy + dz * dz)
    if (len > limit * dt) {
      const k = (limit * dt) / len
      e[0] = x + dx * k
      e[1] = y + dy * k
      e[2] = z + dz * k
    }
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
