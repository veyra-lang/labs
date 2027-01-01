// A driver for rovers without a player.
//
// prepare(track) finds two ways around a circuit once: a careful one that takes the slow
// lanes, and a bold one that jumps and takes the narrow bridges. pilots(track, race)
// gives drive(i) -> { steer, throttle, brake, recover }. It reads the state of the race
// and its clock and remembers nothing, so races repeat exactly.
import { around, atan2, clamp, cos, far, mix, sin, turn } from './math.mjs'

const DT = 1 / 120
const ROW = 0.5 // metres between two rows of a way
const ROOM = 0.36 // half a rover and a hand
const G = 9.81
const STEEP = 0.72 // slope across the road that a rover cannot hold

/** Grip and drag of the grounds for a rover that has the right tires on. */
const PACE = [1, 0.98, 0.95, 0.66, 0.6, 0.64, 0.6, 0.9, 0.97]
/** Numbers that follow the simulation. physics: change them here when the grip changes. */
export const FEEL = {
  corner: 5.7, // m/s2 across at grip 1
  brake: 7, // m/s2 at grip 1
  soft: 2.4, // the same with the wheels turned
  early: 2, // metres before a bend where they turn
  look: [0.9, 0.32], // metres ahead, and seconds
  turn: 2.7, // how hard it steers
  wall: 0.2, // metres between its line and a wall, beyond the least
  lead: 0.4, // how steeply it goes back to its line, beyond the line itself
  tail: 3, // m/s2 that it counts on behind another rover
  catch: 1, // how much of that it gives up in a slide
  top: 1.15, // top speed for each m/s of kit.free
}

const STEP = 0.025 // of the root of a grip, which is what a speed in a bend goes by
const EARLY = 4.4 // metres before an obstacle where drivers are in line with it
const SOON = 14 // the same for a way that is closed to one side for long: choose early

const hash = (a, b, c) => {
  let h = Math.imul(a + 1, 374761393) ^ Math.imul(b + 7, 668265263) ^ Math.imul(c + 13, 2147483647)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

const end = (v, w) => (typeof v === 'function' ? v(w) : v)
/** What is closed and what is slow across the road at q metres of an element. With `early`
    a lane begins that many metres before it really does: time to get in line. */
function across(l, q, w, bold, early = 0) {
  const shut = []
  const slow = []
  for (const b of l.bars ?? []) {
    const sooner = b.wall !== undefined || b.belt !== undefined ? 0 : b.bridge ? early && 9 : early
    if (q < b.from - sooner || q > b.to) continue
    if (b.wall !== undefined) {
      if (b.reach !== undefined) shut.push(b.wall > 0 ? [w - b.reach, 99] : [-99, -w + b.reach])
      // The open lane lies on the other side of the rough one.
      else slow.push(b.wall > 0 ? [-w + b.open, 99, b.cost] : [-99, w - b.open, b.cost])
    } else if (b.bridge) slow.push([-99, b.a, 0.14, 1], [b.b, 99, 0.14, 1])
    else if (b.deck) {
      if (q > 0.5 && q < b.to) slow.push([b.a - 0.32, b.a + 0.3, 3], [b.b - 0.3, b.b + 0.32, 3])
    } else if (b.water !== undefined) {
      slow.push(b.side > 0 ? [-99, w - b.lane, b.water, 1] : [-w + b.lane, 99, b.water, 1])
    } else if (b.belt !== undefined) slow.push([b.a, b.b, -0.02 * b.belt])
    else shut.push([end(b.a, w), end(b.b, w)])
  }
  for (const a of l.air ?? []) {
    if (!a.lane) continue
    const cut = a.side * (w - a.lane)
    // From the rail on there is no way between the lane and the ramp.
    if (q > 0.6 - (early && SOON) && q < a.far + 1.3) {
      if (bold) shut.push(a.side > 0 ? [cut - 0.1, 99] : [-99, cut + 0.1])
      else shut.push(a.side > 0 ? [-99, cut] : [cut, 99])
    }
  }
  return { shut, slow }
}

function way(track, bold) {
  const count = Math.max(24, Math.round(track.length / ROW))
  const step = track.length / count
  const LANES = 21
  const rows = []
  const busy = []
  for (let r = 0; r < count; r++) {
    const s = r * step
    const p = track.sample(s, 0)
    const w = p.width - 0.02
    const shut = []
    const slow = []
    const real = [] // closed here, not only soon
    for (const l of track.shapes) {
      const q = around(s - l.s + SOON, track.length) - SOON
      if (q > l.length + step) continue
      const at = q > -step ? clamp(q, 0, l.length) : q
      const a = across(l, at, w, bold, EARLY)
      shut.push(...a.shut)
      slow.push(...a.slow)
      if (q > -step) real.push(...across(l, at, w, bold).shut)
    }
    busy.push(track.shapes.some(l => l.f && around(s - l.s, track.length) <= l.length))
    rows.push({ s, x: p.x, z: p.z, c: cos(p.yaw), n: sin(p.yaw), w, k: p.curve, shut, slow, real })
  }
  // Arrows that lead to a jump are no use for who goes round it.
  const pads = track.boosts.filter(
    b =>
      bold ||
      !track.shapes.some(l => l.air?.some(a => a.lane) && around(l.s - b.s, track.length) < 14),
  )
  // The cheapest row of lanes that is never closed.
  const reach = r => rows[r].w - ROOM
  const at = (r, c) => reach(r) * ((2 * c) / (LANES - 1) - 1)
  const cost = rows.map((a, r) =>
    Array.from({ length: LANES }, (_, c) => {
      const d = at(r, c)
      const p = track.sample(a.s, d)
      let v = (step * (1 - clamp(d * a.k, -0.6, 0.6))) / PACE[p.surface]
      // The edge of a raised lane or of a hole is no place to drive along.
      if (Math.abs(p.bank) > STEEP) v += 4 * step
      // Arrows on the road are worth a small way round.
      for (const b of pads)
        if (Math.abs(around(a.s - b.s + 9, track.length) - 9) < 1 && Math.abs(d - b.d) < 0.42)
          v -= 0.8
      for (const [lo, hi, more] of a.slow) if (d > lo && d < hi) v += more * step * 2
      for (const [lo, hi] of a.shut)
        if (d > lo - ROOM + 0.05 && d < hi + ROOM - 0.05)
          v += 40 + 10 * Math.min(d - lo + ROOM, hi + ROOM - d)
      return v
    }),
  )
  let sum = Array(LANES).fill(0)
  const from = rows.map(() => new Uint8Array(LANES))
  // Two laps, so that the end meets the beginning.
  for (let k = 0; k < count * 2; k++) {
    const r = k % count
    const next = Array(LANES).fill(1e9)
    for (let c = 0; c < LANES; c++)
      for (let b = Math.max(0, c - 4); b <= Math.min(LANES - 1, c + 4); b++) {
        const move = (at(r, c) - at((r + count - 1) % count, b)) / step
        const v = sum[b] + cost[r][c] + 0.9 * step * move * move
        if (v < next[c]) {
          next[c] = v
          from[r][c] = b
        }
      }
    const least = next.reduce((a, b) => Math.min(a, b))
    sum = next.map(v => v - least)
  }
  let c = sum.indexOf(Math.min(...sum))
  const lane = Array(count)
  for (let k = count * 2 - 1; k >= 0; k--) {
    const r = k % count
    lane[r] = c
    c = from[r][c]
  }
  // The free space around it.
  const d = new Float64Array(count)
  const lo = new Float64Array(count)
  const hi = new Float64Array(count)
  let blocked = null
  for (let r = 0; r < count; r++) {
    d[r] = at(r, lane[r])
    lo[r] = -reach(r)
    hi[r] = reach(r)
    for (const [a, b] of rows[r].shut)
      if (d[r] >= (Math.max(a, -rows[r].w) + Math.min(b, rows[r].w)) / 2)
        lo[r] = Math.max(lo[r], b + ROOM)
      else hi[r] = Math.min(hi[r], a - ROOM)
    if (lo[r] > hi[r]) {
      if (lo[r] - hi[r] > 0.16) blocked ??= rows[r].s
      lo[r] = hi[r] = (lo[r] + hi[r]) / 2
    }
    for (const [a, b, more, edge] of rows[r].slow)
      if ((edge || more > 0.1) && !(d[r] > a && d[r] < b)) {
        const hand = edge ? ROOM : 0.2
        if (d[r] >= b) lo[r] = Math.min(hi[r], Math.max(lo[r], b + hand))
        else hi[r] = Math.max(lo[r], Math.min(hi[r], a - hand))
      }
    d[r] = clamp(d[r], lo[r], hi[r])
    const steep = v => Math.abs(track.sample(rows[r].s, v).bank) > STEEP
    if (busy[r] && !steep(d[r])) {
      for (let v = d[r]; v < hi[r]; v += 0.1) if (steep(v + 0.1)) hi[r] = Math.max(d[r], v - 0.2)
      for (let v = d[r]; v > lo[r]; v -= 0.1) if (steep(v - 0.1)) lo[r] = Math.min(d[r], v + 0.2)
    }
  }
  // How wide the way is without the arrows.
  const room = hi.map((v, r) => v - lo[r])
  // Over the arrows, if they are on the way.
  for (const b of pads) {
    const r = Math.round(b.s / step) % count
    if (b.d < lo[r] || b.d > hi[r] || Math.abs(d[r] - b.d) > 1.6) continue
    for (let o = -1; o <= 1; o++) {
      const k = around(r + o, count)
      lo[k] = clamp(b.d - 0.25, lo[k], hi[k])
      hi[k] = clamp(b.d + 0.25, lo[k], hi[k])
    }
  }
  // Be in line a little before a lane begins and a little after it ends.
  for (const list of [lo, hi]) {
    const tight = list === lo ? Math.max : Math.min
    const was = Float64Array.from(list)
    for (let r = 0; r < count; r++)
      for (let o = -1; o <= 4; o++) list[r] = tight(list[r], was[around(r + o, count)])
  }
  for (let r = 0; r < count; r++) {
    if (lo[r] > hi[r]) lo[r] = hi[r] = (lo[r] + hi[r]) / 2
    // On a plank or in a lane: along the middle, not from edge to edge.
    const half = (hi[r] - lo[r]) / 2
    if (half < 0.8 && (rows[r].shut.length || rows[r].slow.some(a => a[3]))) {
      const mid = (hi[r] + lo[r]) / 2
      const keep = Math.max(0.04, 2 * half - 0.8)
      lo[r] = mid - Math.min(half, keep)
      hi[r] = mid + Math.min(half, keep)
    }
    d[r] = clamp(d[r], lo[r], hi[r])
  }
  // Bend it as little as possible inside that space, a hand away from its walls if it is
  // wide enough: nobody drives the line to the centimetre.
  const hand = lo.map((v, r) => clamp((hi[r] - v) / 2 - 0.3, 0, FEEL.wall))
  for (const h of [9, 6, 4, 3, 2, 1])
    for (let round = 0; round < 70; round++)
      for (let k = 0; k < count; k++) {
        const r = round % 2 ? count - 1 - k : k
        const a = rows[r]
        const pull = (o, side) => {
          const m = around(r + o * side, count)
          const b = rows[m]
          return (b.x + b.c * d[m] - a.x) * a.c + (b.z + b.n * d[m] - a.z) * a.n
        }
        const near = pull(h, 1) + pull(h, -1)
        const wide = pull(2 * h, 1) + pull(2 * h, -1)
        const want = (4 * near - wide) / 6
        d[r] = clamp(mix(d[r], want, 0.7), lo[r] + hand[r], hi[r] - hand[r])
      }
  const px = rows.map((a, r) => a.x + a.c * d[r])
  const pz = rows.map((a, r) => a.z + a.n * d[r])
  const bend = rows.map((_, r) => {
    const a = around(r - 2, count)
    const b = (r + 2) % count
    const one = atan2(px[r] - px[a], pz[a] - pz[r])
    const two = atan2(px[b] - px[r], pz[r] - pz[b])
    const l = far(px[b] - px[a], pz[b] - pz[a])
    return Math.abs(turn(two - one)) / Math.max(0.3, l * 0.5)
  })
  const ground = new Uint8Array(count)
  const slope = new Float64Array(count)
  const lean = new Float64Array(count)
  for (let r = 0; r < count; r++) {
    const p = track.sample(rows[r].s, d[r])
    ground[r] = p.surface
    slope[r] = (track.sample(rows[r].s + 0.5, d[r]).y - track.sample(rows[r].s - 0.5, d[r]).y) / 1
    lean[r] = p.bank * -Math.sign(rows[r].k)
  }
  // A driver checks walls up to seven metres ahead. Cover both partial rows, including across the finish line.
  const barriers = new Uint8Array(count)
  const look = Math.ceil(7 / step) + 1
  for (let r = 0; r < count; r++)
    if (rows[r].real.length) for (let j = 0; j <= look; j++) barriers[around(r - j, count)] = 1
  return { count, step, d, lo, hi, room, bend, ground, slope, lean, rows, busy, blocked, barriers }
}

export function prepare(track) {
  if (!track.ways) {
    const safe = way(track, false)
    const holes = track.shapes.some(l => l.air?.some(a => a.lane))
    Object.defineProperty(track, 'ways', { value: [safe, holes ? way(track, true) : safe] })
  }
  return track.ways
}

/** The free place across the road that is nearest to d. For the steering aid. */
export function guide(track, s, d = 0) {
  const w = prepare(track)[0]
  const r = Math.floor(around(s, track.length) / w.step) % w.count
  const width = w.rows[r].w - ROOM
  let best = clamp(d, -width, width)
  let least = 1e9
  for (const v of [best, ...w.rows[r].shut.flatMap(([a, b]) => [a - ROOM, b + ROOM])]) {
    if (Math.abs(v) > width + 0.01) continue
    if (w.rows[r].shut.some(([a, b]) => v > a - ROOM + 0.02 && v < b + ROOM - 0.02)) continue
    if (Math.abs(v - d) < least) {
      least = Math.abs(v - d)
      best = v
    }
  }
  return least < 1e9 ? best : w.d[r]
}

/** The fastest speed at every row that still allows the bends to come. */
function speeds(track, w, kit, feel, v = new Float64Array(w.count)) {
  const slowdown = (w.slowdown ??= new Float64Array(w.count))
  // The bend ahead is fixed for this line. Only the braking grip changes in rain.
  if (w.early !== feel.early) {
    w.early = feel.early
    w.softening = new Float64Array(w.count)
    for (let r = 0; r < w.count; r++) {
      let bend = 0
      for (let m = 0; m < feel.early; m += w.step)
        bend = Math.max(bend, w.bend[Math.floor(r + m / w.step) % w.count])
      w.softening[r] = clamp((bend - 0.04) / 0.05)
    }
  }
  for (let r = 0; r < w.count; r++) {
    const grip = kit.grip[w.ground[r]] ?? 0.8
    const side = feel.corner * grip + G * 0.75 * clamp(w.lean[r], -0.5, 0.8)
    v[r] = Math.min(18, Math.sqrt(Math.max(1.4, side) / (0.004 + w.bend[r])))
    const stiff = Math.max(1.2, feel.brake * grip * 0.8 + G * w.slope[r])
    const soft = Math.max(1, feel.soft * grip + G * w.slope[r])
    slowdown[r] = Math.min(stiff, mix(stiff, soft, w.softening[r]))
  }
  for (const l of track.shapes) {
    // Nothing slows a rover in the air.
    for (const a of l.flights ?? [])
      for (let q = 0; q < 5; q += w.step)
        slowdown[Math.floor(around(l.s + a.q + q, track.length) / w.step) % w.count] = 0.8
    const calm = { logs: 6.6, steps: 7.6, moguls: 7, rhythm: 7.5, pillar: 7.6 }[l.item?.type]
    if (calm)
      for (let q = 0; q < l.length; q += w.step) {
        const r = Math.floor(around(l.s + q, track.length) / w.step) % w.count
        v[r] = Math.min(v[r], calm)
      }
  }
  for (let lap = 0; lap < 2; lap++) {
    let next = v[0]
    for (let r = w.count - 1; r >= 0; r--) {
      next = v[r] = Math.min(v[r], Math.sqrt(next * next + 2 * slowdown[r] * w.step))
    }
  }
  return v
}

/** On which side of something between a and b to pass: true is right. */
const beside = (mine, plan, a, b) => (mine > a && mine < b ? plan : mine) >= (a + b) / 2
const row0 = (w, s) => Math.floor(s / w.step) % w.count

/** Drivers for the rovers of a race. options.skill 0 to 2, options.bold -1 none, 1 always. */
export function pilots(track, race, options = {}) {
  const { skill = 2, falls = () => 0, bold, seed = 1, memo = () => 0, help = () => {} } = options
  const { body, kit, rubber, mood } = race.data
  /** The grip of a rover on this ground, in the weather of the moment. */
  const holds = (i, ground) => rubber.grip[i * 9 + ground] * (mood ? mood.grip[i * 9 + ground] : 1)
  const open = race.data.route?.open
  const left = m => open[Math.floor(around(m, track.length) / track.step) % track.nodes.length]
  const n = race.cars.length
  const ways = prepare(track)
  const slots = n > 31 ? race.data.slot : null
  // The speed of each driver at each place follows from the grip of their tires. Tires and
  // parts are fitted after the drivers are made, and weather changes the grip as they drive,
  // so a plan is made when it is needed, and again when the grip has changed by a step. It
  // depends on the grip of this moment only: a race that was loaded goes on in the same way.
  const grounds = [...new Set(ways.flatMap(w => Array.from(w.ground)))]
  // Equal quantized grips imply exactly the same speed at every point.
  // Cache only within this race, in a bounded set of reusable buffers.
  const same = ways[0] === ways[1]
  const vectors = () => {
    const safe = new Float64Array(ways[0].count)
    return [safe, same ? safe : new Float64Array(ways[1].count)]
  }
  const bank = n > 31 ? new Map() : null
  const idle = bank && new Map()
  const plans = Array.from({ length: n }, () => ({
    steps: new Int16Array(9).fill(-1),
    grip: new Float64Array(9).fill(0.8),
    ways: bank ? null : vectors(),
    entry: null,
  }))
  function planned(i) {
    const mine = plans[i]
    let old = false
    for (const g of grounds) {
      const k = Math.round(Math.sqrt(holds(i, g)) / STEP)
      if (mine.steps[g] === k) continue
      mine.steps[g] = k
      mine.grip[g] = (k * STEP) ** 2
      old = true
    }
    if (!old) return mine
    if (!bank) {
      speeds(track, ways[0], mine, FEEL, mine.ways[0])
      if (!same) speeds(track, ways[1], mine, FEEL, mine.ways[1])
      return mine
    }
    // A driver keeps its exact line until its grip changes. Only a line
    // nobody is using can be recycled for the next combination.
    const id = mine.steps.join(',')
    const prior = mine.entry
    if (prior && --prior.users === 0) idle.set(prior.id, prior)
    let line = bank.get(id)
    if (!line) {
      if (idle.size > 32) {
        const key = idle.keys().next().value
        line = idle.get(key)
        idle.delete(key)
        bank.delete(key)
      } else line = { ways: vectors(), users: 0, id }
      line.id = id
      speeds(track, ways[0], mine, FEEL, line.ways[0])
      if (!same) speeds(track, ways[1], mine, FEEL, line.ways[1])
      bank.set(id, line)
    } else if (!line.users) idle.delete(id)
    line.users++
    mine.entry = line
    mine.ways = line.ways
    return mine
  }
  // Between the three levels there are any others.
  const pick = list => {
    const k = Math.min(1, Math.floor(clamp(skill, 0, 2)))
    return mix(list[k], list[k + 1], clamp(skill, 0, 2) - k)
  }
  const talent = pick([0.86, 0.94, 1])
  const calm = pick([0.7, 0.4, 0.22])
  const sway = pick([0.22, 0.1, 0.03])
  const daring = pick([0.45, 0.75, 0.92])
  const risky = track.shapes.map((l, k) => [l, k]).filter(([l]) => l.air?.some(a => a.lane))
  const waits = track.shapes.filter(l => l.wait || l.least)
  const wrap = d => d - Math.round(d / track.length) * track.length

  /** 1 for the bold way at this place, 0 for the careful one. */
  function choose(i, s, lap) {
    if (bold === -1 || ways[0] === ways[1]) return 0
    let best = null
    let gap = 1e9
    for (const [l, k] of risky) {
      const to = around(l.s + l.length + 1 - s, track.length)
      if (to < gap) {
        gap = to
        best = [l, k]
      }
    }
    if (!best) return 0
    if (bold === 1) return 1
    const nerve = daring - 0.4 * falls(i, best[1])
    return hash(i * 31 + seed, best[1], lap) < nerve ? 1 : 0
  }

  drive.plan = i => {
    const lines = planned(i).ways
    if (!bank) return lines
    // Diagnostics must not expose a shared mutable buffer.
    const safe = lines[0].slice()
    return [safe, same ? safe : lines[1].slice()]
  }
  /** The speed of its plan some metres ahead of a rover, for the turbo. */
  drive.pace = (i, metres) => {
    const [w] = ways
    return planned(i).ways[0][
      Math.floor(around(body.s[i] + metres, track.length) / w.step) % w.count
    ]
  }
  return drive

  function drive(i, ticks = 1, traffic = null) {
    const s = body.s[i]
    const speed = body.speed[i]
    const time = race.tick * DT
    const lap = Math.floor((body.progress[i] + 8) / track.length)
    let mode = choose(i, s, lap)
    // Before a jump: is there room to get in line for it, and speed enough? Who can do
    // neither slows down until the lane is in reach.
    let wait = 99
    let brave = 0
    if (ways[0] !== ways[1])
      for (const [l] of risky) {
        const gap = wrap(l.s - s)
        const [hole] = l.air
        if (gap < -hole.lip || gap > 16) continue
        const off = ways.map(a =>
          Math.abs(a.d[Math.floor(around(l.s, track.length) / a.step) % a.count] - body.d[i]),
        )
        const top = kit.free[i] * FEEL.top
        const grip = holds(i, ways[1].ground[row0(ways[1], s)])
        // The run to the ramp, then the climb.
        const force = v => 4.6 * Math.min(1, grip) * clamp(1 - v / (top * 1.25))
        let run = Math.sqrt(speed * speed + 2 * force(speed) * Math.max(0, gap))
        run = Math.min(run, Math.max(speed, top))
        // Arrows on the way there help.
        for (const b of track.boosts) {
          const to = wrap(b.s - s)
          if (to > 0.5 && to < gap && Math.abs(ways[1].d[row0(ways[1], b.s)] - b.d) < 0.5) run += 2
        }
        const up = clamp(1 + Math.min(0, gap) / hole.lip) * hole.lip
        run = Math.sqrt(
          Math.max(0, run * run + 2 * force(run) * up - 1.6 * G * hole.rise * (up / hole.lip)),
        )
        const reach = 0.5 + 0.28 * Math.max(0, gap)
        // Choose early: far away only a sure jump counts, near the hole the lane they are in.
        const sure = gap > 9 ? 0.6 : off[0] < off[1] ? 9 : -0.2
        const fast = run > hole.least + sure
        if (gap < 0) {
          brave = mode * hole.least
          break
        }
        if (mode === 1 && !fast) mode = 0
        if (mode === 0 && off[0] > reach) {
          if (fast && off[1] < reach) mode = 1
          else wait = Math.max(1.4, 0.9 * gap)
        }
        brave = mode * hole.least
        break
      }
    // On the wrong side of a rail the other way is the only one.
    const closed = (m, d) => {
      const a = ways[m]
      return a.rows[Math.floor(around(s + 0.4, track.length) / a.step) % a.count].real.some(
        ([x, y]) => d > x && d < y,
      )
    }
    if (closed(mode, body.d[i]) && !closed(1 - mode, body.d[i])) mode = 1 - mode
    // Full speed for the jump, but not before the bend is behind.
    if (brave)
      for (let m = 0; m < 6; m += 1) if (ways[1].bend[row0(ways[1], s + m)] > 0.045) brave = 0
    const w = ways[mode]
    const made = planned(i)
    const plan = made.ways[mode]
    const row = m => Math.floor(around(s + m, track.length) / w.step) % w.count
    const barriers = w.barriers[row(0)]
    const ahead = FEEL.look[0] + speed * FEEL.look[1]
    const r = row(ahead)
    let d = w.d[r]
    let lo = w.lo[r]
    let hi = w.hi[r]
    let narrow = 99
    // Everything between the rear wheels and that place counts, not the place alone.
    for (let m = -0.4; m < ahead; m += w.step) {
      const k = row(m)
      if (w.lo[k] > hi || w.hi[k] < lo) continue
      lo = Math.max(lo, w.lo[k])
      hi = Math.min(hi, w.hi[k])
    }
    // A road that closes in (survival): only what is left of it counts, and where the best
    // line does not fit any more the bend is as tight as the road itself.
    if (open) {
      let half = 99
      for (let m = -0.4; m < ahead + 0.4; m += 0.4) half = Math.min(half, left(s + m))
      half = Math.max(0.04, half - ROOM - 0.06)
      lo = clamp(lo, -half, half)
      hi = clamp(hi, -half, half)
      for (let m = 0.8; m < 2 + speed * 1.2; m += 0.8) {
        const k = row(m)
        const lost = Math.abs(w.d[k]) - left(s + m) + ROOM + 0.06
        if (lost < 0.05) continue
        const grip = holds(i, w.ground[k])
        const bend = mix(w.bend[k], Math.abs(w.rows[k].k), clamp(lost / 0.6))
        const fast = (FEEL.corner * grip) / (0.008 + bend)
        narrow = Math.min(narrow, Math.sqrt(fast + 2 * FEEL.brake * 0.7 * grip * m))
      }
    }
    d = clamp(d, lo, Math.max(lo, hi))
    // Every driver has a line of their own, a hand beside the best one.
    const wobble =
      (hash(i, seed, 3) - 0.5) * calm + sway * sin(time * (0.5 + 0.3 * hash(i, 5, seed)) + i * 2)
    d += hi - lo < 1.5 ? wobble * 0.25 : wobble
    // Hold the grid lane briefly while a full pack accelerates. Without
    // this each row tries to merge onto the same racing line at once.
    if (slots && time < 4 && !barriers && hi - lo > 2.2 && !w.busy[r]) {
      const lane = clamp(slots.lane[i], lo + 0.1, hi - 0.1)
      d = mix(d, lane, clamp((4 - time) * 0.6))
    }
    const own = talent * (1 - 0.03 * hash(i, 9, seed))
    const now = row(speed * 0.06)
    const g = w.ground[now]
    let limit = plan[now] * own * Math.sqrt(holds(i, g) / made.grip[g])
    // Who drives less well does not use all of the motor on a straight either.
    const pace = skill > 1.6 ? 99 : kit.free[i] * FEEL.top * (own + 0.04)
    limit = Math.min(wait, narrow * talent, brave ? Math.max(limit, brave + 1) : limit)

    // The best way is out of reach behind a hole or a rail: this side of it then, a bridge
    // instead of its lane.
    const mine = body.d[i]
    const between = ([a, b]) => (mine <= b && d >= b) || (mine >= a && d <= a)
    if (barriers)
      for (let m = 1; m <= 5; m += 0.5) {
        const k = row(m)
        const shut = w.rows[k].real
        if (Math.abs(w.d[k] - mine) < 1 + 0.6 * m || !shut.some(between)) continue
        let from = 0.3 - w.rows[k].w
        let to = -from
        for (const [a, b] of shut)
          if (beside(mine, w.d[k], a, b)) from = Math.max(from, b + ROOM)
          else to = Math.min(to, a - ROOM)
        if (to < from - 0.1) continue
        lo = from
        hi = Math.max(from, to)
        d = hi - lo < 1.5 ? (lo + hi) / 2 : clamp(d, lo, hi)
        limit = Math.min(limit, 4.2)
        break
      }

    // Somebody stands in the lane: around them then, over the steps or the rough side.
    let jam = false
    const count = traffic ? traffic.candidates(s, speed) : n
    for (let q = 0; q < count; q++) {
      const j = count === n ? q : traffic.ids[q]
      if (j === i || body.finished[j] || body.speed[j] > 0.7) continue
      const gap = wrap(body.s[j] - s)
      if (gap >= 0.4 && gap <= 4 && Math.abs(body.d[j] - mine) < 0.9) {
        jam = true
        break
      }
    }
    if (jam && ![0, 1, 2, 3, 4].some(m => w.rows[row(m)].real.length)) {
      hi = w.rows[r].w - ROOM
      lo = -hi
    }

    // Rovers in the way. On a plank nobody goes beside anybody, and who is not in line slows.
    const here = w.rows[r]
    const thin = hi - lo < 1.5 && w.room[r] < 1.5
    const plank = thin && here.shut.length > 0
    if (plank || (thin && here.slow.some(a => a[3]))) {
      const off = Math.max(lo - body.d[i], body.d[i] - hi) - (plank ? 0 : 0.08)
      if (off > -0.1) limit = Math.min(limit, 6.5 - 6 * clamp(off + 0.1, 0, 0.7))
    }
    // A bridge that is wide enough for two still asks for care: wind and a late turn-in.
    if (!brave && hi - lo < 2.2 && here.real.length) limit = Math.min(limit, 6.5)
    let push = 0
    for (let q = 0; q < count; q++) {
      const j = count === n ? q : traffic.ids[q]
      if (j === i || body.finished[j]) continue
      const gap = wrap(body.s[j] - s)
      if (gap < -0.7 || gap > 1.2 + speed * 0.5) continue
      const beside = body.d[j] - body.d[i]
      // Into a bend beside somebody: who is behind and inside waits, at least in the crowd
      // after the start. Two rovers at the inner wall turn each other round.
      const k = w.rows[row(gap)].k
      if (gap > 0.25 && gap < 2.2 && time < 14 && Math.abs(k) > 0.04 && Math.abs(beside) < 1.3)
        if (beside * k < 0) limit = Math.min(limit, Math.max(2, body.speed[j] - 0.2))
      if (gap > 0.7 && body.speed[j] > speed + 0.2) continue
      if (Math.abs(beside) > 0.8) continue
      // Never into the back of anybody: brake as soon as the gap asks for it.
      if (gap > 0.6 && Math.abs(beside) < 0.62) {
        const slow = Math.max(0, body.speed[j])
        limit = Math.min(limit, Math.sqrt(slow * slow + 2 * FEEL.tail * Math.max(0, gap - 1.1)))
      }
      const right = hi - body.d[j]
      const left = body.d[j] - lo
      const way = Math.abs(beside) > 0.12 ? -Math.sign(beside) : right > left ? 1 : -1
      const room = way > 0 ? right : left
      if ((gap > 0.6 && room < 0.62) || (plank && gap > 0.2)) {
        limit = Math.min(limit, Math.max(jam ? 0.2 : 1, body.speed[j] + (gap - 1) * 1.4))
        continue
      }
      push += way * (0.82 - Math.abs(beside)) * (gap > 0.6 ? 1 : 0.6)
    }
    d = clamp(d + (plank ? 0 : clamp(push, -0.9, 0.9)), lo, Math.max(lo, hi))
    // The faster, the further from the walls: a wave or a jump takes the grip away.
    const space = hi - lo > 4 ? 0.1 * clamp(speed - 6, 0, 6) : 0
    d = clamp(d, lo + space, Math.max(lo, hi) - space)

    // Moving things: find the free side at the time of arrival, or arrive later.
    for (const l of waits) {
      const mid = l.wait ? l.wait.q : l.length / 2
      const gap = wrap(l.s + mid - s)
      if (gap < 0.2 || gap > (l.least ? 16 + (speed * speed) / 7 : 16)) continue
      const half = w.rows[row(gap)].w - 0.34
      const soon = gap / Math.max(2.2, speed)
      if (l.least) {
        const must = l.least(time + soon)
        const can = Math.min(
          kit.free[i],
          Math.sqrt(speed * speed + 2 * 3 * Math.max(0, gap - l.length / 2)),
        )
        if (must > can && gap > l.length / 2 + 0.4) {
          const left = Math.max(0, gap - l.length / 2 - 0.8)
          limit = Math.min(limit, left * 1.1, Math.sqrt(5 * left))
        }
        continue
      }
      if (gap < 1.1) continue
      const place = t => {
        // A little earlier and later as well: nobody arrives to the tenth of a second.
        const shut = [t - 0.2, t, t + 0.2].flatMap(u => l.wait.at(u, half + 0.34))
        let best
        for (const v of [
          clamp(w.d[row(gap)], -half, half),
          ...shut.flatMap(([a, b]) => [a - 0.42, b + 0.42]),
        ]) {
          if (Math.abs(v) > half + 0.02) continue
          if (shut.some(([a, b]) => v > a - 0.38 && v < b + 0.38)) continue
          if (best === undefined || Math.abs(v - w.d[row(gap)]) < Math.abs(best - w.d[row(gap)]))
            best = v
        }
        return best
      }
      let v = place(time + soon)
      if (v === undefined) {
        let wait = soon
        while (v === undefined && wait < soon + 6) v = place(time + (wait += 0.2))
        limit = Math.min(limit, gap > 1.6 ? Math.max(0.6, (gap - 0.9) / wait) : 0)
      }
      if (v === undefined) continue
      d = mix(v, d, clamp((gap - 9) / 5))
      // Too far to the side for this speed: slower.
      const away = Math.abs(v - mine) - 0.3
      if (away > 0) limit = Math.min(limit, Math.max(2.2, (gap - 0.8) / (0.25 + away / 2.4)))
    }

    // With a wall between here and there, keep to this side of it.
    const near = speed < 3 ? [0.4, 0.9, 1.4] : [0.4]
    if (barriers && near.some(m => w.rows[row(m)].real.some(between)))
      for (const m of [...near, ahead])
        for (const [a, b] of w.rows[row(m)].real)
          if (beside(mine, w.d[row(m)], a, b)) d = Math.max(d, b + ROOM)
          else d = Math.min(d, a - ROOM)
    // Coming out of a bend too wide, with something solid ahead: turn in harder, and slow
    // down when that is not enough.
    if (barriers && speed > 3)
      out: for (let m = 0.9; m < 7; m += w.step)
        for (const [a, b] of w.rows[row(m)].real) {
          if (mine < a - ROOM + 0.05 || mine > b + ROOM - 0.05) continue
          const off = beside(mine, w.d[row(m)], a, b) ? b + ROOM - mine : mine - a + ROOM
          limit = Math.min(limit, Math.max(1.6, (1.6 * m) / Math.sqrt(off)))
          d += clamp(d - mine, -0.7, 0.7)
          break out
        }

    // Beside a raised lane nobody gets up its side: stay below until it ends.
    if ((w.busy[r] || w.busy[row(0.5)]) && Math.abs(d - body.d[i]) > 0.25) {
      const way = Math.sign(d - body.d[i])
      let level = track.sample(s + 0.5, body.d[i]).y
      for (let v = body.d[i] + way * 0.2; (d - v) * way > 0; v += way * 0.2) {
        const y = track.sample(s + 0.5, v).y
        if (y - level > 0.13) {
          d = v - way * (ROOM + 0.42)
          break
        }
        level = y
      }
    }

    // Back to the line, but not across the road: a rover that comes at an angle does not
    // stop there. Only an obstacle right ahead is a reason.
    if ((!barriers || !near.some(m => w.rows[row(m)].real.length)) && !w.rows[r].real.length) {
      const far = ahead * (FEEL.lead + Math.abs(w.d[r] - w.d[row(0)]) / ahead)
      d = clamp(d, mine - far, mine + far)
    }
    const p = track.sample(s + ahead, clamp(d, -w.rows[r].w + 0.3, w.rows[r].w - 0.3))
    const drift = body.vx[i] * cos(body.yaw[i]) + body.vz[i] * sin(body.yaw[i])
    // Never straight across the road: who comes off a wall goes along it as well.
    const where = track.sample(s, mine)
    const along = where.yaw
    const way = clamp(turn(atan2(p.x - body.x[i], body.z[i] - p.z) - along), -0.95, 0.95)
    const aim = turn(along + way - body.yaw[i])
    const tilt = turn(body.yaw[i] - along)
    let steer = clamp(
      ((aim * FEEL.turn - 0.141 * drift - 0.11 * body.yawRate[i]) * (1 + 0.012 * speed * speed)) /
        1.97,
      -1,
      1,
    )
    // In a slide the wheels have to come back towards the way the rover goes, or it lasts
    // until the wall.
    const slip = speed > 3 ? Math.abs(atan2(drift, speed)) : 0
    if (slip > 0.15) {
      const back = clamp(1.5 * atan2(drift, speed) - 0.25 * body.yawRate[i], -1, 1)
      steer = mix(steer, back, FEEL.catch * clamp((slip - 0.15) / 0.25))
    }
    // Who was turned round by a knock turns back slowly, not in a wide circle.
    const lost = clamp((Math.max(Math.abs(aim), Math.abs(tilt) - 0.4) - 0.4) / 0.6)
    if (lost > 0) limit = Math.min(limit, mix(8.5, 2.4, lost))
    // Wheels that dig into soft ground pull best when they point straight ahead.
    const under = speed < 1.6 ? where.surface : 0
    const soft = under > 2 && under < 7
    if (soft && Math.abs(aim) < 1.2) steer *= 0.25 + 0.45 * speed
    // Against a wall: back off, then try again. After three tries somebody helps.
    // With the nose at a post there is nothing to wait for, and it takes a run-up to get by.
    const post =
      !!barriers && w.rows[row(0.7)].real.some(([a, b]) => mine > a - 0.3 && mine < b + 0.3)
    const patience = post ? 0.4 : soft ? 1.7 : Math.abs(aim) > 0.6 ? 1.3 : 0.6
    if (body.stuck[i] > patience && !memo(i, 0)) {
      const same = Math.abs(wrap(s - memo(i, 2))) < 3
      memo(i, 1, same ? memo(i, 1) + 1 : 1)
      memo(i, 2, s)
      // Every try backs off further, to have room for the turn.
      memo(i, 0, 55 + 45 * memo(i, 1))
      if (memo(i, 1) > 2) {
        memo(i, 0, 0)
        memo(i, 1, 0)
        help(i)
      }
    }
    // Who wants to go on and crawls for 2.5 seconds, knocked round or caught, gets help too.
    const crawls = speed < 2 && limit > 2 && !body.tipped[i]
    memo(i, 4, clamp(memo(i, 4) + (crawls ? ticks : -3 * ticks), 0, 300))
    if (memo(i, 4) >= 300) {
      memo(i, 0, 0)
      memo(i, 1, 0)
      memo(i, 4, 0)
      help(i)
    }
    if (memo(i, 0)) {
      // Far enough, and the way looks free: go.
      const clear = Math.abs(tilt) < 0.7 && Math.abs(wrap(s - memo(i, 2))) > (post ? 1.3 : 0.7)
      memo(i, 0, clear ? 0 : Math.max(0, memo(i, 0) - ticks))
      const back = Math.abs(tilt) > 1.05 ? Math.sign(tilt) : -steer
      return {
        steer: soft && speed > -0.4 ? back * 0.4 : back,
        throttle: 0,
        brake: 1,
        recover: false,
      }
    }
    // Turned round: on the spot. With the nose at a wall, back off first; after that try it
    // forwards again, because something may stand behind as well.
    memo(i, 3, Math.max(0, memo(i, 3) - ticks))
    if (Math.abs(tilt) > 1.05 && speed < 2) {
      const nose = (mine + 0.9 * sin(tilt)) * Math.sign(sin(tilt))
      if (nose > w.rows[row(0)].w - 0.15 && !memo(i, 3)) {
        memo(i, 0, 80)
        memo(i, 3, 100)
        return { steer: Math.sign(tilt), throttle: 0, brake: 1, recover: false }
      }
      return { steer: -Math.sign(tilt), throttle: 0.8, brake: 0, recover: false }
    }
    const over = speed - limit
    let brake = over > 0.35 ? clamp((over - 0.2) * 0.7) : 0
    // A tap on the brake with the wheels turned starts a slide: brake softly there.
    const turned = Math.max(Math.abs(steer), Math.abs(body.steer?.[i] ?? 0))
    if (speed > 4.4 && turned > 0.25 && !(body.brake?.[i] > 0.25)) brake = Math.min(brake, 0.24)
    if (slip > 0.3) brake = 0 // it would only make the slide longer
    return {
      steer,
      throttle: over > 0.1 || speed > pace ? 0 : clamp(0.35 + (limit - speed) * 1.6),
      brake,
      recover: !!body.tipped[i],
    }
  }
}
