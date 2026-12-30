// What the crank of an engine does between the frames of the game: it follows
// the wheels through the gears, slips its clutch at the start, races when the
// wheels leave the road, dips when a gear changes and bounces off the limiter.
import { engineOf } from './engines.mjs'

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))
const near = (dt, tau) => 1 - Math.exp(-dt / tau)
const WHEEL = 0.105 // metres, the radius of a wheel in the simulation

/** Which gear for a part of the top speed. It does not hunt between two. */
function gearFor(tops, x, was) {
  let gear = 0
  while (gear < tops.length - 1 && x > tops[gear] * 0.96) gear++
  return gear === was - 1 && x > tops[gear] * 0.84 ? was : gear
}

export function crank(build) {
  const e = engineOf(build)
  const last = e.tops.length - 1
  const at = {
    engine: e.id,
    rpm: e.idle,
    revs: 0,
    gear: 0,
    gears: e.tops.length,
    throttle: 0,
    load: 0,
    on: true,
    cut: 0,
    overrun: 0,
    starter: 0,
    wheels: new Float32Array(6),
  }
  let shift = 0
  let blip = 0
  let limit = 0
  let air = 0
  let over = 0
  let fresh = true
  let key = -1 // seconds until the starter lets go, < 0: it runs or is off
  let wait = 0
  let flare = 0
  let lazy = 0

  /**
   * car: a rover of the race. motor: { gear, top } from the race, if it knows.
   * free: throttle of a rover that waits for the green light, else undefined.
   */
  function step(dt, car, motor, free) {
    dt = clamp(dt, 0, 0.1)
    if (!dt) return at
    const speed = Math.abs(car.speed || 0)
    let sum = 0
    let down = 0
    for (let k = 0; k < 6; k++) {
      const wheel = car.wheels?.[k]
      const turning = Math.abs(wheel?.omega ?? speed / WHEEL)
      const w = Number.isFinite(turning) ? Math.min(turning, 260) : 0
      at.wheels[k] = w / (2 * Math.PI)
      sum += w
      down += (wheel?.load ?? 1) > 0.02 ? 1 : 0
    }
    const top = motor?.top || 9
    const x = (sum / 6) * (WHEEL / top)
    const grip = down / 6
    const pull = clamp(Math.abs(car.drive || 0))
    const brake = clamp(car.brake || 0)
    const waiting = free !== undefined
    const want = waiting ? clamp(free) : brake > 0.06 ? 0 : pull
    air += (want - air) * near(dt, want > air ? 0.045 : 0.06)

    if (e.electric) {
      const force = waiting ? 0 : Math.max(pull, brake * 0.55)
      at.load += (force * (0.35 + 0.65 * grip) - at.load) * near(dt, 0.05)
      at.throttle = air
      at.revs = clamp(x)
      at.rpm = at.revs * e.top
      at.gear = 0
      fresh = false
      return at
    }

    if (wait > 0) {
      wait -= dt
      at.rpm = 0
      at.revs = at.load = at.throttle = 0
      return at
    }
    if (key > 0) {
      // The starter drags it through the first strokes, then it catches.
      key -= dt
      at.starter = key > 0 ? 1 : 0
      at.on = key <= 0
      at.rpm += (e.idle * 0.3 - at.rpm) * near(dt, 0.05)
      at.revs = at.rpm / e.top
      at.throttle = 0.25
      at.load = 0
      if (key <= 0) flare = 0.32
      return at
    }
    if (!at.on) {
      // Without fuel it runs down and rocks to a stop.
      at.rpm *= Math.exp(-dt / 0.3)
      at.revs = at.rpm / e.top
      at.load = at.throttle = at.overrun = 0
      return at
    }

    const gear = waiting ? 0 : (motor?.gear ?? gearFor(e.tops, speed / top, at.gear))
    if (gear !== at.gear && !fresh) {
      if (gear > at.gear) shift = e.shift
      else blip = e.shift * 1.2
    }
    at.gear = Math.min(gear, last)
    // The last gear is long. On a steady road with little throttle the driver
    // lets the revs sink, so that a long straight does not howl.
    const inLast = at.gear === last
    const calm = inLast && air < 0.45 && grip > 0.5 && !waiting ? 1 : 0
    lazy += (calm - lazy) * near(dt, calm ? 1.1 : 0.16)
    let wheels = e.top * (x / e.tops[at.gear]) * (inLast ? 0.8 - 0.13 * lazy : 0.96)
    // On the ground the last gear never reaches the limiter.
    const knee = 0.88 * e.top
    if (inLast && grip > 0.3 && wheels > knee)
      wheels = knee + 0.09 * e.top * (1 - Math.exp((knee - wheels) / (0.09 * e.top)))
    const held = e.idle + e.launch * air * (e.top - e.idle)
    const loose = waiting || (wheels < held && at.gear === 0)
    let target = waiting
      ? e.idle + (e.top * 1.06 - e.idle) * air ** 1.5
      : Math.max(e.idle, wheels, loose ? held : 0)
    let tau = waiting ? (target > at.rpm ? e.up : e.down) : loose ? 0.12 : 0.04
    if (shift > 0) {
      shift -= dt
      tau = e.shift / 2.4
    }
    if (blip > 0) {
      blip -= dt
      tau = e.shift / 2
    }
    if (at.rpm > e.top * 0.992 && target > e.top * 0.98) limit = 0.05
    if (limit > 0) {
      limit -= dt
      target = e.top * 0.9
      tau = 0.16
    } else target = Math.min(target, e.top * 1.03)
    if (flare > 0) {
      flare -= dt
      target = Math.max(target, e.idle + 0.2 * (e.top - e.idle))
      tau = 0.1
    }
    if (fresh) at.rpm = clamp(target, e.idle, e.top)
    fresh = false
    at.rpm += (target - at.rpm) * near(dt, tau)
    at.rpm = clamp(at.rpm, e.idle * 0.3, e.top * 1.01)
    at.revs = at.rpm / e.top
    at.cut = shift > 0 || limit > 0 ? 1 : 0
    const open = shift > 0 ? 0 : blip > 0 ? Math.max(air, 0.55) : air
    // A closed throttle still lets a little air by.
    at.throttle = clamp(0.06 + 0.94 * open ** 0.75)
    const works = waiting ? 0.3 * air : air * (0.4 + 0.6 * grip) * (loose ? 0.75 : 1)
    at.load += ((at.cut ? 0 : works) - at.load) * near(dt, 0.04)
    const closed = air < 0.07 && at.revs > 0.34 && !waiting ? 1 : 0
    over += (Math.max(closed, limit > 0 ? 0.5 : 0) - over) * near(dt, closed ? 0.05 : 0.09)
    at.overrun = over
    return at
  }
  return {
    at,
    step,
    engine: e,
    /** Turn the key, after some seconds. */
    start(after = 0) {
      if (e.electric) return
      wait = after
      key = e.id === 'diesel' ? 0.85 : 0.62
      at.on = false
      at.rpm = 0
      fresh = false
    },
    stop() {
      if (!e.electric) at.on = false
    },
  }
}

/** Write a crank into the block of numbers of its voice. */
export function aim(
  out,
  v,
  AT,
  at,
  { gain = 1, far = 2, ground = 0.0007, spin = 0, burn = 0, lite = 0 } = {},
) {
  const i = v * AT.AIM
  out[i + AT.A_REV] = at.rpm / 60
  out[i + AT.A_AIR] = at.throttle
  out[i + AT.A_LOAD] = at.load
  out[i + AT.A_CUT] = at.cut
  out[i + AT.A_OVER] = at.overrun
  out[i + AT.A_ON] = at.on ? 1 : 0
  out[i + AT.A_GAIN] = gain
  out[i + AT.A_FAR] = far
  out[i + AT.A_GROUND] = ground
  out[i + AT.A_SPIN] = spin
  out[i + AT.A_BURN] = burn
  out[i + AT.A_LITE] = lite
  out[i + AT.A_CRANK] = at.starter
  for (let k = 0; k < 6; k++) out[i + AT.A_WHEEL + k] = at.wheels[k]
}
