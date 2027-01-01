// Visual-only contact history. Never move the live simulation. The seek
// cursor owns mutable frame buffers, so retain a small copy of each pose
// before asking for the next one. This cache belongs to one open viewer.
import { HZ } from '../wire.mjs'

const CAR = [
  's',
  'd',
  'x',
  'y',
  'z',
  'yaw',
  'yawRate',
  'vx',
  'vy',
  'vz',
  'speed',
  'tires',
  'pitch',
  'roll',
  'finished',
  'out',
]
const WHEEL = [
  'surface',
  'contactY',
  'load',
  'turn',
  'mud',
  'snow',
  'wet',
  'archMud',
  'archSnow',
  'slip',
  'shed',
  'radius',
  'omega',
  'travel',
  'spin',
  'hub',
  'grade',
  'bank',
]
const EVERY = HZ / 20

function snapshot(into, car) {
  for (const key of CAR) into[key] = car[key]
  const wheels = (into.wheels ??= [])
  const list = car.wheels ?? []
  wheels.length = list.length
  for (let i = 0; i < list.length; i++) {
    const w = (wheels[i] ??= {})
    for (const key of WHEEL) w[key] = list[i][key]
  }
  return into
}

// Follow the weather map at the pose's own time, including an archived
// daily's sky. Existing deep sand, mud, snow and ice keep their material.
export function coat(car, seconds, sky, road) {
  if (!sky?.road || sky.idle) return
  sky.road(car.s, car.d, seconds, road)
  const on = road.snow > 0.4 ? 5 : road.sand > 0.4 ? 3 : road.wet > 0.35 ? 7 : -1
  if (on < 0) return
  for (const w of car.wheels ?? []) if (w.surface <= 2 || w.surface === 8) w.surface = on
}

// At 20 Hz this covers the last ~1.2 seconds in a record and up to
// 0.6 s of a large grid. A continuous shot does no extra simulation.
export function roadHistory(race) {
  const age = race.players.length > 31 ? 0.55 : race.players.length > 6 ? 0.8 : 1.2
  const slots = []
  const road = {}
  let last = -1,
    subject = -1
  function warm(at, focus, sky) {
    if (last === at && subject === focus) return slots
    last = at
    subject = focus
    let i = 0
    for (let tick = Math.max(0, at - Math.round(age * HZ)); tick < at - 1e-6; tick += EVERY) {
      const car = race.replay.seek(tick).cars[focus]
      if (!car) break
      const row = (slots[i] ??= { cars: [{}] })
      row.at = tick
      coat(snapshot(row.cars[0], car), tick / HZ, sky, road)
      i++
    }
    slots.length = i
    return slots
  }
  return (state, settings, angle, at, cut) => {
    const prior = state.last
    const sky = race.plan?.weather ?? race.weather
    const delta = prior ? (at - prior.at) / HZ : 0
    const start = !prior || cut || prior.angle !== angle || delta < 0 || delta > 0.18
    let samples = null
    // In a manual cut, wind back before the requested time in one pass.
    if (settings.mode === 'manual' && (start || prior.focus !== settings.manual))
      samples = warm(at, settings.manual, sky)
    let { cars } = race.replay.seek(at)
    const focus = state.clock.target(settings.mode, settings.manual, at, cars)
    if ((start || prior.focus !== focus) && (!samples || subject !== focus)) {
      samples = warm(at, focus, sky)
      cars = race.replay.seek(at).cars
    }
    if (sky?.road && !sky.idle) for (const car of cars) coat(car, at / HZ, sky, road)
    const step = samples ? (samples.length ? (at - samples.at(-1).at) / HZ : 0) : Math.max(0, delta)
    return { cars, focus, samples, step, at }
  }
}
