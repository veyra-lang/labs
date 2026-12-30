// The figures of a rover that the garage shows: top speed, start, turbo and so
// on, worked out from the same numbers that go into the simulation. The test
// drives the simulation and checks that they are true.
import { spec } from './upgrades.mjs'

const G = 9.81
const KMH = 3.6
const PEDAL = 0.33 // seconds until the simulation gives full power
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))

/** How hard the motor pushes at a speed, in m/s2, without the tires. */
function push(s, v, slope = 0) {
  const bend = s.curve[0] + (s.curve[1] - s.curve[0]) * Math.min(1, v / s.free)
  const motor = ((6 * s.torque * bend) / s.mass) * clamp((s.free - v) * 0.57)
  return motor - slope * G - drag(s, v, 0)
}
const drag = (s, v, road) =>
  ((0.158 + 0.022 * s.wing) * v * v) / s.mass + (s.road[road] + s.drag) * G * 1.5

function top(s) {
  let v = 0
  while (v < 40 && push(s, v) > 0) v += 0.02
  return v
}
/** Seconds from a standstill to a speed on asphalt. */
function until(s, speed) {
  let v = 0
  let t = 0
  const grip = s.grip[0] * G * 0.92
  while (v < speed && t < 20) {
    v += Math.min(grip, push(s, v)) * 0.01
    t += 0.01
  }
  return t
}
/** The steepest hill that it still climbs at a walk, in percent. */
function climb(s) {
  const pull = Math.min(((6 * s.torque * s.curve[0]) / s.mass) * 1, s.grip[8] * G)
  return Math.tan(Math.asin(clamp((pull - s.road[8] * G) / G, 0, 0.9))) * 100
}

const SOFT = [3, 4, 5, 6]
const ROUGH = [1, 2, 8]
const mean = (list, of) => list.reduce((a, k) => a + of(k), 0) / list.length

// name, unit, the bar runs from `low` to `high`, `less`: a smaller number is better.
export const FIGURES = {
  top: { name: 'Top speed', unit: 'km/h', low: 24, high: 44, digits: 1 },
  start: { name: '0 to 20 km/h', unit: 's', low: 2, high: 0.8, digits: 2, less: true },
  climb: { name: 'Climbs', unit: '%', low: 30, high: 110, digits: 0 },
  loose: { name: 'Grip on loose ground', unit: 'g', low: 0.2, high: 1.05, digits: 2 },
  bumps: { name: 'Grip on bumps', unit: 'g', low: 0.6, high: 1.2, digits: 2 },
  corner: { name: 'Grip at 30 km/h', unit: 'g', low: 0.8, high: 1.6, digits: 2 },
  mass: { name: 'Weight', unit: 'kg', low: 36, high: 19, digits: 1, less: true },
  range: { name: 'Battery', unit: 's', low: 60, high: 285, digits: 0 },
  armour: { name: 'Speed kept in a hit', unit: '%', low: 0, high: 30, digits: 0 },
  peak: { name: 'Turbo speed', unit: 'km/h', low: 24, high: 66, digits: 0 },
  kick: { name: 'Turbo push', unit: 'g', low: 0, high: 2.1, digits: 2 },
  burn: { name: 'Turbo burns', unit: 's', low: 0, high: 6.8, digits: 1 },
  refill: { name: 'Fuel from the air', unit: '% a minute', low: 0, high: 440, digits: 0 },
}

/** All figures of a build. */
export function figures(build, turbo = { drain: 0.36, kick: 2.4 }) {
  const s = spec(build)
  const { on, cap, peak, thrust, thirst, trickle } = s.turbo
  const free = top(s)
  return {
    top: free * KMH,
    start: until(s, 20 / KMH) + PEDAL,
    climb: climb(s),
    loose: mean(SOFT, k => s.grip[k]),
    bumps: mean(ROUGH, k => s.grip[k]),
    corner: s.grip[0] * (1 + s.press * Math.min(1.6, (30 / KMH / 10) ** 2)),
    mass: s.mass,
    range: s.range,
    armour: s.plate * 10,
    peak: on ? Math.max(free, peak) * KMH : free * KMH,
    kick: on ? (thrust * turbo.kick) / G : 0,
    // The first half second drinks more.
    burn: on ? Math.max(0, cap / (turbo.drain * thirst) - (turbo.kick - 1) / 4) : 0,
    refill: on ? ((trickle * 60) / cap) * 100 : 0,
  }
}

/** One bar: how full it was, how full it will be, and whether that is good. */
export function bar(key, before, after) {
  const { low, high, less, digits, unit, name } = FIGURES[key]
  const part = v => clamp((v - low) / (high - low), 0.02, 1)
  const step = 0.5 * 10 ** -digits
  const same = Math.abs(after - before) < step
  return {
    name,
    unit,
    was: part(before),
    is: part(after),
    before: before.toFixed(digits),
    after: after.toFixed(digits),
    change: same ? 0 : after > before !== !!less ? 1 : -1,
  }
}
