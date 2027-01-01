// The figures of a rover that the garage shows: top speed, start, turbo and so
// on, worked out from the same numbers that go into the simulation. The test
// drives the simulation and checks that they are true.
import { GAINS } from './gains.mjs'
import { DEFAULT, MOUNTS, chassis, mounts } from './kinds.mjs'
import { JET } from './jet.mjs'
import { HZ, TURBO } from './race.mjs'
import { spec } from './upgrades.mjs'

const G = 9.81
const KMH = 3.6
// These come from the simulation: sim/drive.vey and sim/wheels.vey.
const GRIP = 0.69
const PULL = 1.13
const FREE = 1.16
const RIMS = 8.7 // kg: what six wheels and their motors feel like when they speed up
const PEDAL = 0.15 // seconds until the tires bite
const LOCK = 1.97 // rad/s with the wheels hard over
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))

/** How a rover holds the road for its weight: a light one better. */
const bite = s => clamp(1 + 0.2 * (27.1 / s.mass - 1), 0.88, 1.1)
/** Grip on a kind of road, in g. */
const holds = (s, road) => s.grip[road] * GRIP * bite(s)

/** What the motor pushes at a speed, and what holds the rover back, in newtons. */
function motor(s, v) {
  const bend = s.curve[0] + (s.curve[1] - s.curve[0]) * Math.min(1, v / s.free)
  return 6 * s.torque * PULL * bend * clamp((s.free * FREE * (1 - 0.9 * s.road[0]) - v) * 0.6)
}
function drag(s, v, road) {
  const air = Math.max(0.05, 0.158 * s.air + 0.022 * s.wing) * v * v
  return air + (s.road[road] + s.drag) * s.mass * G
}

function top(s) {
  let v = 0
  while (v < 40 && motor(s, v) > drag(s, v, 0)) v += 0.02
  return v
}
/** Seconds from a standstill to 20 km/h, on asphalt or up a hill of 30 %. */
function start(s, road = 0, slope = 0) {
  let v = 0
  let t = 0
  // Uphill the front wheels carry less, so they pull less.
  const most = holds(s, road) * G * (slope ? s.uphill : 1)
  while (v < 20 / KMH && t < 9) {
    const push = motor(s, v) - drag(s, v, road)
    v += (Math.min(most, push / (s.mass + RIMS)) - slope * G) * 0.01
    t += 0.01
  }
  return t + PEDAL
}
/** The hill of the bar: it climbs 0.3 m per metre of road. This is its sine. */
const HILL = 0.287

const SOFT = [3, 4, 5, 6]
const ROUGH = [1, 2, 8]
const mean = (list, of) => list.reduce((a, k) => a + of(k), 0) / list.length

// name, unit, the bar runs from `low` to `high`, `less`: a smaller number is better.
export const FIGURES = {
  top: { name: 'Top speed', unit: 'km/h', low: 28, high: 50, digits: 1 },
  start: { name: '0 to 20 km/h', unit: 's', low: 1.8, high: 0.7, digits: 2, less: true },
  climb: { name: '0 to 20 km/h uphill', unit: 's', low: 4, high: 1.4, digits: 1, less: true },
  loose: { name: 'Grip on loose ground', unit: 'g', low: 0.15, high: 0.75, digits: 2 },
  bumps: { name: 'Grip on bumps', unit: 'g', low: 0.4, high: 0.85, digits: 2 },
  corner: { name: 'Grip at 30 km/h', unit: 'g', low: 0.55, high: 1.05, digits: 2 },
  turn: { name: 'Turning at 30 km/h', unit: '°/s', low: 45, high: 76, digits: 0 },
  air: { name: 'Air drag', unit: '%', low: 150, high: 55, digits: 0, less: true },
  mass: { name: 'Weight', unit: 'kg', low: 46, high: 19, digits: 1, less: true },
  wheel: { name: 'Wheels', unit: 'cm', low: 12, high: 32, digits: 1 },
  clear: { name: 'Ground clearance', unit: 'cm', low: 5, high: 30, digits: 1 },
  range: { name: 'Full power for', unit: 's', low: 40, high: 480, digits: 0 },
  armour: { name: 'Hits softened by', unit: '%', low: 0, high: 30, digits: 0 },
  peak: { name: 'Turbo speed', unit: 'km/h', low: 24, high: 66, digits: 0 },
  kick: { name: 'Turbo push', unit: 'g', low: 0, high: 2.1, digits: 2 },
  burn: { name: 'Turbo burns', unit: 's', low: 0, high: 6.8, digits: 1 },
  light: { name: 'Light reaches', unit: 'm', low: 5, high: 38, digits: 0 },
  sight: { name: 'Lidar watches', unit: 'm', low: 0, high: 45, digits: 0 },
  refill: { name: 'Fuel from the air', unit: '% a minute', low: 0, high: 440, digits: 0 },
  wet: { name: 'Wet grip', unit: 'g', low: 0.22, high: 0.83, digits: 2 },
}

/** All figures of a build on a kind of rover. */
// feel: what measure.mjs found when it drove some builds: how far the sums here
// are from the simulation. So the bars stay true when the simulation changes.
export function figures(build, kind = DEFAULT, feel = GAINS.feel) {
  const frame = chassis({ kind, build })
  const m = mounts({ kind, build })
  const s = spec(build, kind)
  s.mass += frame.mass - 27.1
  s.air = frame.air
  // Four wheels, or belts, lose more of their hold when the weight goes back.
  s.uphill = frame.wheels.length > 4 && !MOUNTS[kind].track ? 0.77 : 0.7
  const { on, cap, peak, thrust, thirst, trickle } = s.turbo
  const free = top(s)
  return {
    top: free * KMH * feel.top,
    start: start(s) + feel.start,
    climb: start(s, 0, HILL) + feel.climb,
    loose: mean(SOFT, k => holds(s, k)),
    bumps: mean(ROUGH, k => holds(s, k)),
    corner: holds(s, 0) * (1 + s.press * Math.min(1.6, (30 / KMH / 10) ** 2)),
    turn: (frame.agile * LOCK * 180) / Math.PI / (1 + 0.012 * (30 / KMH) ** 2),
    air: (Math.max(0.05, 0.158 * s.air + 0.022 * s.wing) / 0.158) * 100,
    mass: s.mass,
    range: s.range,
    light: s.reach,
    sight: s.sight,
    wheel: frame.radius * 200,
    clear: (m.floor + (m.up ?? 0)) * 100,
    armour: Math.min(2, s.plate) * 13,
    peak: Math.max(free * feel.top, on ? peak : 0) * KMH,
    kick: on ? (thrust * (1 + JET.kick)) / G : 0,
    // The first moment drinks more.
    burn: on ? Math.max(0, cap / (TURBO.drain * thirst) - (JET.kick * JET.fade) / HZ / 2) : 0,
    refill: on ? ((trickle * 60) / cap) * 100 : 0,
    wet: holds(s, 7),
  }
}

/** One bar: how full it was, how full it will be, and whether that is good. */
export function bar(key, before, after) {
  const { low, high, less, digits, unit, name } = FIGURES[key]
  const part = v => clamp((v - low) / (high - low), 0.02, 1)
  const [a, b] = [before, after].map(v => v.toFixed(digits))
  return {
    name,
    unit,
    was: part(before),
    is: part(after),
    before: a,
    after: b,
    change: a === b ? 0 : after > before !== !!less ? 1 : -1,
  }
}
