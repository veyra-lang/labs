// The test bench of the garage. Every number on its screens comes from here:
// the simulation of the game drives a build, and we read the clock.
import { HZ, layout, tuned } from './race.mjs'
import { outfit, plain, LINES, TIRES, ENGINES } from './upgrades.mjs'
import { suited } from './rivals.mjs'
import { figures } from './figures.mjs'
import { DEFAULT, chassis } from './kinds.mjs'

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))
const turn = a => Math.atan2(Math.sin(a), Math.cos(a))

/**
 * A driver that uses all the grip and speed a build has. The bots of the game
 * stop at the grip of a road tire, so they cannot tell a slick from it.
 */
export function tester(race, track, { limit = Infinity } = {}) {
  const { kit, rubber } = race.data
  const car = race.cars[0]
  const { nodes, step } = track
  const at = s => nodes[((Math.floor(s / step) % nodes.length) + nodes.length) % nodes.length]
  const input = { steer: 0, throttle: 0, brake: 0, turbo: false, recover: false }
  const splits = (track.features ?? []).filter(f => f.type === 'fork' || f.type === 'steps')
  let aim = car.d
  let burning = false
  // boost: how much more speed the road must allow to light the turbo, 0 = never.
  return (boost = 0) => {
    const v = car.speed
    const ahead = 1.53 + clamp(v, 0, 9) * 0.417
    const to = at(car.s + ahead)
    let line = clamp((to.curve ?? 0) * 5.3, -1, 1) * 0.62
    for (const f of splits) {
      const near = Math.abs(turn(((car.s + ahead - f.s) / track.length) * Math.PI * 2))
      const gap = (near * track.length) / Math.PI / 2 - f.length / 2
      if (gap < 2.65) {
        const side = f.type === 'steps' ? -f.side : f.side
        line += (side * 1.35 - line) * clamp(1 - gap * 0.373)
      }
    }
    const edge = Math.min(to.width, at(car.s).width) - 0.59
    aim += clamp(clamp(line, -edge, edge) - aim, -2.8 / HZ, 2.8 / HZ)
    let want = Math.min(limit, 40)
    for (let k = 0; k < 18; k++) {
      const far = k * 1.6
      const n = at(car.s + far)
      const grip = rubber.grip[n.surface ?? 0]
      const slow = Math.sqrt((grip * 6.9) / (0.012 + Math.abs(n.curve || 0)))
      want = Math.min(want, Math.sqrt(slow * slow + far * Math.min(9.7, grip * 8.3)))
    }
    const x = to.x + Math.cos(to.yaw) * aim - car.x
    const z = to.z + Math.sin(to.yaw) * aim - car.z
    const off = turn(Math.atan2(x, -z) - car.yaw)
    const slide = car.vx * Math.cos(car.yaw) + car.vz * Math.sin(car.yaw)
    const most = 1.97 / (1 + 0.012 * v * v)
    input.steer = clamp((off * 3.1 - 0.153 * slide - 0.067 * car.yawRate) / most, -1, 1)
    want *= clamp(1.23 - Math.abs(off) * 0.71)
    // Light it where the road stays open for much more speed, then let it burn:
    // the first half second drinks most, so short burns are a waste.
    const open = want - v
    const straight = Math.abs(off) < 0.2 && Math.abs(slide) < 0.7
    burning = boost > 0 && v > 2 && straight && open > (burning ? 0.4 : boost)
    // Lift when the tail comes round, as a good driver does.
    const sliding = v > 2 ? clamp((Math.abs(slide) / v - 0.07) * 9) : 0
    input.throttle = clamp(0.3 + 0.9 * (want - v)) * (1 - 0.75 * sliding)
    input.brake = clamp((v - want - 0.06) * 0.5)
    // A firm tap on the brake with the wheels turned starts a slide. That is for
    // players: here it would cost a second by chance.
    if (Math.abs(input.steer) > 0.4) input.brake = Math.min(input.brake, 0.55)
    input.recover = !!car.tipped
    input.turbo = burning
    return input
  }
}

/** A circuit of one kind of road, as rough as that road is in the game. */
const ROUGH = [0, 0.0019, 0.0026, 0.01, 0.013, 0.008, 0.0015, 0.0006, 0.005]
const bump = (surface, s, d) =>
  ROUGH[surface] *
  (Math.sin(7.23 * s + 1.3 * d) * 0.51 +
    Math.sin(16.78 * s - 4 * d) * 0.35 +
    Math.cos(5.5 * s + 5.721 * d) * 0.48)
export function yard(surface, { straight = 20, radius = 5, width = 3, rough = 1 } = {}) {
  const arc = Math.PI * radius
  const length = 2 * (straight + arc)
  const count = Math.ceil(length / 0.215)
  const step = length / count
  const bumps = (s, d) => bump(surface, s, d) * rough
  // A stadium: it starts in the middle of a straight and turns right.
  const spot = (s, d = 0) => {
    s = ((s % length) + length) % length
    const half = straight / 2
    let x = 0
    let z = 0
    let yaw = 0
    let curve = 0
    if (s < half) z = -s
    else if (s < half + arc) {
      yaw = (s - half) / radius
      x = radius * (1 - Math.cos(yaw))
      z = -half - radius * Math.sin(yaw)
      curve = 1 / radius
    } else if (s < half + arc + straight) {
      yaw = Math.PI
      x = radius * 2
      z = -half + (s - half - arc)
    } else if (s < length - half) {
      yaw = Math.PI + (s - half - arc - straight) / radius
      x = radius * 2 - radius * (1 - Math.cos(yaw - Math.PI))
      z = half + radius * Math.sin(yaw - Math.PI)
      curve = 1 / radius
    } else {
      yaw = Math.PI * 2
      z = length - s
    }
    const y = bumps(s, d)
    return {
      x: x + Math.cos(yaw) * d,
      y,
      z: z + Math.sin(yaw) * d,
      yaw: turn(yaw),
      s,
      bank: 0,
      grade: 0,
      width,
      surface,
      curve,
    }
  }
  const nodes = Array.from({ length: count }, (_, k) => spot(k * step))
  return { id: 0, laps: 1, length, step, nodes, boosts: [], features: [], sample: spot }
}

/**
 * A circuit without its ramps, forks and patches: the same bends, climbs and
 * roads. A jump can cost or save a second by luck, and that would hide what an
 * upgrade does.
 */
export function clear(track) {
  const { nodes, length, step } = track
  const mix = (a, b, k) => a + (b - a) * k
  const height = (n, s, d) =>
    (n.floor ?? n.y) + (n.slope ?? 0) * d + bump(n.surf ?? n.surface, s, d)
  const sample = (s, d = 0) => {
    s = ((s % length) + length) % length
    const k = Math.min(nodes.length - 1, Math.floor(s / step))
    const a = nodes[k]
    const b = nodes[(k + 1) % nodes.length]
    const t = clamp((s - a.s) / step)
    const yaw = a.yaw + turn(b.yaw - a.yaw) * t
    return {
      x: mix(a.x, b.x, t) + Math.cos(yaw) * d,
      y: mix(height(a, a.s, d), height(b, b.s, d), t),
      z: mix(a.z, b.z, t) + Math.sin(yaw) * d,
      yaw,
      s,
      bank: mix(a.slope ?? 0, b.slope ?? 0, t),
      grade: 0,
      width: mix(a.width, b.width, t),
      surface: (t < 0.5 ? a : b).surf ?? a.surface,
      curve: mix(a.curve, b.curve, t),
    }
  }
  return {
    ...track,
    features: [],
    boosts: [],
    sample,
    nodes: nodes.map(n => ({ ...n, surface: n.surf ?? n.surface, y: height(n, n.s, 0) })),
  }
}

/** A race of a build alone on a circuit: seconds per lap. */
export function* drive(sim, track, build, { seed = 7, laps = 1, max = 120, kind = DEFAULT } = {}) {
  const base = sim(track, {
    players: [{ chassis: chassis({ kind, build }) }],
    laps,
    skill: 2,
    seed,
  })
  const specs = outfit(base, [build], [kind])
  const race = tuned(base, track, { skill: 2, specs, items: layout(track, { nuts: false }) })
  const go = tester(base, track)
  const car = race.cars[0]
  // A strong jet needs a longer straight.
  const light = 0.8 + (specs[0]?.turbo.thrust ?? 0) * 0.12
  while (!car.finished && race.tick < max * laps * HZ) {
    race.step([go(light)])
    if (race.tick % 60 === 0) yield
  }
  return (car.finished || max * laps) / laps
}

const run = job => {
  let r
  while (!(r = job.next()).done);
  return r.value
}
const mean = list => list.reduce((a, b) => a + b, 0) / list.length
/** The mean without the best and the worst fifth: one lucky or lost bend says nothing. */
const fair = list => {
  const cut = Math.floor(list.length / 5)
  return mean(list.toSorted((a, b) => a - b).slice(cut, list.length - cut))
}

/**
 * Lap times of builds on many circuits, each with its own number of laps. The
 * tire 'best' is the one that suits a circuit: nobody drives road tires on ice.
 */
function clock(sim, tracks) {
  const roads = tracks.map(clear)
  const best = roads.map(t => suited(t)[0])
  const known = new Map()
  return build => {
    const key = JSON.stringify(build)
    if (!known.has(key))
      known.set(
        key,
        roads.map((t, i) => {
          const tire = build.tire === 'best' ? best[i] : build.tire
          return run(drive(sim, t, { ...build, tire }, { laps: t.laps }))
        }),
      )
    return known.get(key)
  }
}

/**
 * What each step saves on average, in thousandths of a second per lap. The
 * rest of the rover has the first step of everything, like in a young garage:
 * on a rover that has it all, one more part has little left to win.
 */
export function gains(sim, tracks, want = () => true, tell = () => {}) {
  const time = clock(sim, tracks)
  const young = {
    ...plain(),
    tire: 'best',
    stage: 1,
    ...Object.fromEntries(LINES.map(l => [l.id, 1])),
  }
  const steps = (count, put) => {
    const at = Array.from({ length: count + 1 }, (_, k) => time({ ...young, ...put(k) }))
    return at.slice(1).map((list, k) => Math.round(fair(list.map((t, i) => at[k][i] - t)) * 1000))
  }
  const out = {}
  const add = (id, count, put) => {
    if (want(id)) tell(id, (out[id] = steps(count, put)))
  }
  for (const l of LINES) add(l.id, l.steps.length, k => ({ [l.id]: k }))
  for (const e of ENGINES) add(e.id, 3, k => ({ engine: e.id, stage: k }))
  return out
}

/**
 * What a set of tires or an engine saves where it is at home: on the fifth of
 * the circuits that suits it best, against the one every rover starts with.
 */
export function homes(sim, tracks, want = () => true) {
  const time = clock(sim, tracks)
  const gain = (from, build) => {
    const base = time(from)
    const saved = time(build)
      .map((t, i) => base[i] - t)
      .sort((a, b) => b - a)
    return Math.round(mean(saved.slice(0, Math.ceil(saved.length / 5))) * 1000)
  }
  const shod = { ...plain(), tire: 'best' }
  return {
    ...Object.fromEntries(
      TIRES.slice(1)
        .filter(t => want(t.id))
        .map(t => [t.id, gain(plain(), { ...plain(), tire: t.id })]),
    ),
    ...Object.fromEntries(
      ENGINES.slice(1)
        .filter(e => want(e.id))
        .map(e => [e.id, gain(shod, { ...shod, engine: e.id })]),
    ),
  }
}

const KMH = 3.6
/** What a build really does: top speed in km/h, seconds to 20 km/h, on a hill too. */
export function truth(sim, build, kind = DEFAULT) {
  const flat = yard(0, { straight: 120, radius: 10, rough: 0 })
  const { length } = flat
  const top = 45
  // Up for 45 metres, from well behind the start line, then gently down again.
  const high = s => {
    s = (((s + 15) % length) + length) % length
    return 0.3 * (s < top ? s : (top * (length - s)) / (length - top))
  }
  const hill = {
    ...flat,
    sample: (s, d) => ({ ...flat.sample(s, d), y: high(s) }),
    nodes: flat.nodes.map(n => ({ ...n, y: high(n.s) })),
  }
  const go = (road, seconds) => {
    const base = sim(road, {
      players: [{ chassis: chassis({ kind, build }) }],
      laps: 9,
      skill: 2,
      seed: 7,
    })
    const race = tuned(base, road, { skill: 2, specs: outfit(base, [build], [kind]) })
    const [car] = race.cars
    let most = 0
    let start = 0
    // The straight ends at 60 metres: a rover that nobody steers is past it then.
    while (race.tick < seconds * HZ && (car.s < 58 || car.s > length - 20)) {
      race.step([{ steer: 0, throttle: 1, brake: 0, turbo: false, recover: false }])
      if (!start && car.speed > 20 / KMH) start = race.tick / HZ
      most = Math.max(most, car.speed * KMH)
    }
    return { top: most, start }
  }
  const { top: fast, start } = go(flat, 12)
  return { top: fast, start, climb: go(hill, 6).start }
}
/** How far the sums of figures.mjs are from the simulation, over a few builds. */
export const PROBES = [
  {},
  { engine: 'petrol', stage: 3 },
  { engine: 'diesel' },
  { engine: 'v8', stage: 3 },
  { frame: 4 },
  { gears: 4, wing: 4 },
].map(b => ({ ...plain(), ...b }))
export function feel(sim) {
  const list = PROBES.map(b => [truth(sim, b), figures(b, DEFAULT, { top: 1, start: 0, climb: 0 })])
  const round = v => Math.round(v * 1000) / 1000
  return {
    top: round(mean(list.map(([real, sum]) => real.top / sum.top))),
    start: round(mean(list.map(([real, sum]) => real.start - sum.start))),
    climb: round(mean(list.map(([real, sum]) => real.climb - sum.climb))),
  }
}

/** The mean speed of every set of tires on every kind of road, in km/h. */
export function paces(sim) {
  const roads = ROUGH.map((_, k) => yard(k))
  return Object.fromEntries(
    TIRES.map(t => [
      t.id,
      roads.map(road => {
        const time = run(drive(sim, road, { ...plain(), tire: t.id }, { laps: 2 }))
        return Math.round((road.length / time) * 36) / 10
      }),
    ]),
  )
}
