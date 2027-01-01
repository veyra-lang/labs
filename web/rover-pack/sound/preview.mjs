// Hear a part before you buy it. A preview is a little plan in time: throttle,
// key and turbine. The picture can follow it with revs() and burn(), also when
// the sound is off.
import { crank } from './crank.mjs'

const STEP = 1 / 60
const between = (t, a, b) => t >= a && t < b

/** Throttle, starter and turbine at a time. */
function plan(build, show, bought) {
  const jet = (build?.turbine | 0) > 0
  if (show === 'turbine' && jet)
    return {
      seconds: 3.1,
      fire: t => between(t, 0.35, 1.75 + (bought ? 0.4 : 0)),
      pedal: () => 0.12,
      fuel: false,
    }
  const fuel = build?.engine && build.engine !== 'electric'
  if (!fuel)
    return { seconds: 2.7, fire: () => false, pedal: t => (between(t, 0.12, 1.45) ? 1 : 0), fuel }
  const long = build.engine === 'diesel' ? 1.25 : 1
  const last = bought ? 5.4 : 4.3
  return {
    seconds: last,
    fuel,
    fire: () => false,
    off: last - 0.75,
    pedal: t =>
      between(t, 1.25, 1.25 + 0.42 * long)
        ? 0.62
        : between(t, 2.15, 2.15 + 0.62 * long)
          ? 1
          : bought && between(t, 3.45, 4.05)
            ? 0.85
            : 0,
  }
}

export function preview(rack, out, build, { show = 'engine', bought = false, tone } = {}) {
  const way = plan(build, show, bought)
  const motor = crank(build)
  const wheels = Array.from({ length: 6 }, () => ({ omega: 0, load: 1 }))
  const car = { speed: 0, drive: 0, brake: 0, wheels }
  const where = { gain: 1, far: 1.7, ground: 0.0006, spin: 0, burn: 0, lite: 0 }
  where.body = (tone?.body ?? 0) / 100
  where.edge = (tone?.edge ?? 0) / 100
  where.crackle = (tone?.crackle ?? 0) / 100
  const from = performance.now()
  let t = 0
  let slot = -1
  let over = false
  let cut = Infinity
  if (way.fuel) motor.start()

  function step() {
    const pedal = t < cut ? way.pedal(t) : 0
    const fire = t < cut && way.fire(t)
    if (way.fuel) motor.step(STEP, car, null, pedal)
    else {
      // The wheels hang free: they run up fast and roll out.
      const want = pedal * 74
      for (let k = 0; k < 6; k++) {
        const w = wheels[k]
        w.omega += (want * (1 - 0.012 * k) - w.omega) * (want > w.omega ? 0.055 : 0.045)
      }
      car.speed = wheels[0].omega * 0.105
      car.drive = pedal * (1 - 0.72 * Math.min(1, wheels[0].omega / 74))
      motor.step(STEP, car, null)
    }
    if (way.off && t >= Math.min(way.off, cut)) motor.stop()
    where.spin +=
      ((fire ? 1 : t < 0.35 && show === 'turbine' ? 0.45 : 0) - where.spin) * (fire ? 0.13 : 0.03)
    where.burn = fire ? 1 : 0
    if (cut < Infinity) where.gain = Math.max(0, where.gain - 0.12)
    t += STEP
  }
  function follow() {
    if (over) return
    const due = (performance.now() - from) / 1000
    let guard = 0
    while (t < due && guard++ < 30) step()
    if (t < due - 1) t = due
    if (slot < 0 && rack.ready && t < way.seconds - 0.4 && out())
      slot = rack.take(run, build, out(), motor.at, where, true)
    if (slot >= 0) rack.set(slot, motor.at, where)
    if (t >= Math.min(way.seconds, cut + 0.25)) finish()
  }
  function finish() {
    if (over) return
    over = true
    clearInterval(timer)
    if (slot >= 0) rack.drop(slot, out())
    slot = -1
  }
  const run = {
    seconds: way.seconds,
    revs() {
      follow()
      return over ? 0 : motor.at.revs
    },
    burn() {
      follow()
      return over ? 0 : where.burn
    },
    done() {
      follow()
      return over
    },
    stop() {
      cut = Math.min(cut, t)
    },
    /** At once, because the next one takes its place. */
    cut: finish,
    at: motor.at,
  }
  const timer = setInterval(() => {
    follow()
    rack.send()
  }, 16)
  follow()
  return run
}
