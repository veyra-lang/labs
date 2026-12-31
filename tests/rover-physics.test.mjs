// The new rover simulation: web/rover-pack/sim and files/rover.wasm.
// LONG=1 drives a million random steps instead of a few ten thousand.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { between, rescue } from '../web/rover-pack/physics.mjs'
import { circuit as salvage } from '../web/rover-pack/course/index.mjs'
import { feel, weatherOf } from '../web/rover-pack/forecast.mjs'
import { KINDS, chassis } from '../web/rover-pack/kinds.mjs'
import { dice, tuned } from '../web/rover-pack/race.mjs'
import { SLOPE, STEP } from '../web/rover-pack/sim/climb.mjs'
import { CHASSIS, rover } from '../web/rover-pack/sim/rover.mjs'

const HZ = 120
const binary = new WebAssembly.Module(
  readFileSync(new URL('../web/rover-pack/files/rover.wasm', import.meta.url)),
)

/** A closed road: a wobbly ring with hills, banks and one surface or more. */
function circuit({
  size = 28,
  wobble = 0.22,
  hills = 0.5,
  bank = 0,
  width = 2.6,
  surface = 0,
  bumps = null,
} = {}) {
  const fine = 6000
  const at = a => {
    const r = size * (1 + wobble * Math.cos(3 * a) + wobble * 0.4 * Math.sin(2 * a))
    return [Math.sin(a) * r, -Math.cos(a) * r]
  }
  const way = [0]
  for (let i = 1; i <= fine; i++) {
    const [x0, z0] = at(((i - 1) / fine) * Math.PI * 2)
    const [x1, z1] = at((i / fine) * Math.PI * 2)
    way.push(way[i - 1] + Math.hypot(x1 - x0, z1 - z0))
  }
  const length = way[fine]
  const count = Math.min(1500, Math.round(length / 0.2))
  const step = length / count
  const mid = []
  for (let i = 0, k = 0; i < count; i++) {
    while (way[k + 1] < i * step) k++
    const f = (i * step - way[k]) / (way[k + 1] - way[k])
    mid.push(at(((k + f) / fine) * Math.PI * 2))
  }
  const node = i => mid[((i % count) + count) % count]
  const yaws = mid.map((_, i) => {
    const [x0, z0] = node(i - 1)
    const [x1, z1] = node(i + 1)
    return Math.atan2(x1 - x0, z0 - z1)
  })
  const round = s => ((s % length) + length) % length
  const sample = (s, d = 0) => {
    s = round(s)
    const i = Math.floor(s / step) % count
    const f = s / step - Math.floor(s / step)
    const [x0, z0] = node(i)
    const [x1, z1] = node(i + 1)
    const turn = Math.atan2(
      Math.sin(yaws[(i + 1) % count] - yaws[i]),
      Math.cos(yaws[(i + 1) % count] - yaws[i]),
    )
    const yaw = yaws[i] + turn * f
    const wave = (s / length) * Math.PI * 2
    return {
      s,
      yaw,
      x: x0 + (x1 - x0) * f + Math.cos(yaw) * d,
      z: z0 + (z1 - z0) * f + Math.sin(yaw) * d,
      y: hills * (Math.sin(wave * 4) + 1) - d * bank + (bumps?.(s, d) ?? 0),
      width,
      surface: typeof surface === 'function' ? surface(s, d) : surface,
      curve: turn / step,
      bank: 0,
      grade: 0,
    }
  }
  return {
    id: 900,
    name: 'Test ring',
    region: 0,
    laps: 2,
    length,
    step,
    width,
    nodes: Array.from({ length: count }, (_, i) => sample(i * step)),
    features: [],
    boosts: [],
    sample,
  }
}

const flat = circuit({ size: 60, wobble: 0, hills: 0, width: 3 })
const hilly = circuit({ hills: 0.6, bank: 0.05 })
const go = (track, players = [{}], more = {}) =>
  rover(binary, track, { players, laps: 90, seed: 3, ...more })
const drive = (throttle = 0, brake = 0, steer = 0, more = {}) => ({
  throttle,
  brake,
  steer,
  recover: false,
  ...more,
})
const none = Array(6).fill(null)
/** Two rows of wheels, as many as the list has places along the rover. */
const axles = list => list.flatMap(z => [-0.235, 0.235].map(x => [x, z]))

/** Steering that keeps a rover on the middle of the road. */
function along(track, car, ahead = 2.5) {
  const p = track.sample(car.s + ahead)
  const e = Math.atan2(p.x - car.x, car.z - p.z) - car.yaw
  return Math.max(-1, Math.min(1, Math.atan2(Math.sin(e), Math.cos(e)) * 3))
}

/** Lay a rover down: a turn about its long axis. */
function lay(race, i, roll) {
  const { body } = race.data
  const [x, y, z, w] = [body.qx[i], body.qy[i], body.qz[i], body.qw[i]]
  const a = Math.sin(roll / 2)
  const b = Math.cos(roll / 2)
  body.qx[i] = x * b + y * a
  body.qy[i] = y * b - x * a
  body.qz[i] = z * b + w * a
  body.qw[i] = w * b - z * a
  body.gy[i] += 0.35
  race.reset()
}

test('a rover at rest stands still on its wheels', () => {
  for (const kind of [CHASSIS, { ...CHASSIS, wheels: axles([-0.29, 0.27]) }]) {
    const race = go(flat, [{ chassis: kind }])
    const car = race.cars[0]
    for (let i = 0; i < HZ; i++) race.step([drive()])
    const { x, y, z, yaw } = car
    for (let i = 0; i < 4 * HZ; i++) {
      race.step([drive()])
      assert.ok(Math.abs(car.y - y) < 0.0005, 'height ' + car.y)
      for (let w = 0; w < kind.wheels.length; w++)
        assert.ok(Math.abs(car.wheels[w].load - 1) < 0.25)
    }
    assert.ok(Math.hypot(car.x - x, car.z - z) < 0.005)
    assert.ok(Math.abs(car.yaw - yaw) < 0.002)
    assert.ok(car.upright > 0.999)
  }
})

test('speed, brakes and rolling out are where the notes say', () => {
  const race = go(flat)
  const car = race.cars[0]
  let six = 0
  while (race.tick < 12 * HZ) {
    race.step([drive(1, 0, along(flat, car))])
    if (!six && car.speed > 6) six = race.tick / HZ
  }
  assert.ok(six > 1 && six < 1.9, 'to 6 m/s in ' + six)
  assert.ok(car.speed > 9 && car.speed < 11, 'top ' + car.speed)
  const from = car.progress
  const top = car.speed
  while (car.speed > 0.1) race.step([drive(0, 1, along(flat, car))])
  const way = car.progress - from
  assert.ok(way > (top * top) / 2 / 11 && way < (top * top) / 2 / 6, 'braking ' + way)
})

test('a slide starts with the brake, holds with the steering and ends with it', () => {
  const wide = circuit({ size: 60, wobble: 0, hills: 0, width: 30 })
  const race = go(wide)
  const car = race.cars[0]
  while (car.speed < 8 && race.tick < 9 * HZ) race.step([drive(1, 0, along(wide, car))])
  let most = 0
  for (let i = 0; i < 1.2 * HZ; i++) {
    race.step([drive(1, i < 14 ? 1 : 0, 1)])
    most = Math.max(most, Math.abs(car.angle))
  }
  assert.ok(most > 0.3 && most < 0.9, 'angle ' + most)
  for (let i = 0; i < 0.7 * HZ; i++) race.step([drive(1, 0, 0)])
  assert.ok(Math.abs(car.angle) < 0.12, 'straight again ' + car.angle)
  assert.ok(car.upright > 0.9)
})

/**
 * What a race gets from fingers: `steer` and `brake` go down at these seconds, the
 * brake for `hold`, and the page looks `fps` times a second.
 */
function hands(how, fps, steer, brake, hold) {
  const input = drive(1)
  const pull = (t, from, to, rise) =>
    Math.max(0, Math.min(1, (t - from) / rise, 1 - (t - to) / rise))
  return tick => {
    if (tick % (HZ / fps)) return input
    const t = tick / HZ
    if (how === 'keys') {
      // The keys and the buttons on a phone: the page turns the wheels over at 6.7 a second.
      if (t >= steer) input.steer = Math.min(1, input.steer + 6.7 / fps)
      input.brake = t >= brake && t < brake + hold ? 1 : 0
    } else {
      input.steer = pull(t, steer, 9, 0.12) * 0.95
      input.brake = pull(t, brake, brake + hold, 0.05)
    }
    input.throttle = input.brake > 0.28 ? 0 : 1
    return input
  }
}

test('a tap of the brake starts a slide before, with and after the steering, a long press never does', () => {
  for (const surface of [0, 2, 3, 6, 7]) {
    const track = circuit({ size: 60, wobble: 0, hills: 0, width: 30, surface })
    for (const how of ['keys', 'stick'])
      for (const fps of [30, 60, 120])
        for (const order of [-0.25, -0.1, 0, 0.1, 0.25])
          for (const hold of [0.08, 0.2, 0.6]) {
            const race = go(track)
            const { body } = race.data
            const [car] = race.cars
            for (let i = 0; i < 30; i++) race.step([drive()])
            const { yaw } = car
            body.vx[0] = Math.sin(yaw) * 7
            body.vz[0] = -Math.cos(yaw) * 7
            const from = race.tick
            const hand = hands(how, fps, 0.3 + Math.max(0, order), 0.3 + Math.max(0, -order), hold)
            let slides = 0
            while (race.tick < from + 1.6 * HZ) {
              race.step([hand(race.tick - from)])
              if (body.drift[0]) slides++
            }
            const text = `ground ${surface}, ${how}, ${fps} a second, steering ${order} s after the brake, held ${hold} s: ${slides} ticks`
            if (hold < 0.3) assert.ok(slides > 0.6 * HZ, text)
            else assert.equal(slides, 0, text)
          }
  }
})

test('a rover turned round comes about on a small circle', () => {
  const track = circuit({ size: 60, wobble: 0, hills: 0, width: 4 })
  const race = go(track)
  const { body } = race.data
  const [car] = race.cars
  for (let i = 0; i < 30; i++) race.step([drive()])
  const [x, y, z, w] = [body.qx[0], body.qy[0], body.qz[0], body.qw[0]]
  Object.assign(body.qx, { 0: -z })
  Object.assign(body.qy, { 0: w })
  Object.assign(body.qz, { 0: x })
  Object.assign(body.qw, { 0: -y })
  race.reset()
  const off = () => {
    const e = car.yaw - track.sample(car.s).yaw
    return Math.atan2(Math.sin(e), Math.cos(e))
  }
  race.step([drive()])
  assert.ok(Math.abs(off()) > 3, 'it stands the wrong way round')
  const from = race.tick
  while (race.tick < from + 9 * HZ && !(car.speed > 7 && Math.abs(off()) < 0.4))
    race.step([drive(1, 0, Math.max(-1, Math.min(1, -3 * off() - 0.1 * car.d)))])
  const time = (race.tick - from) / HZ
  assert.ok(time < 3.4, `${time} s until it is back at 7 m/s`)
})

test('the same inputs give the same bits, also after a save and a load', () => {
  const roll = dice(11)
  const a = go(hilly, Array(6).fill({}))
  const b = go(hilly, Array(6).fill({}))
  const inputs = Array.from({ length: 6 }, () => drive(1))
  for (let round = 0; round < 12; round++) {
    const saved = a.save()
    const log = []
    for (let i = 0; i < 40 + Math.floor(roll() * 200); i++) {
      for (const one of inputs) {
        if (roll() < 0.05) one.steer = roll() * 2 - 1
        if (roll() < 0.02) one.brake = roll() < 0.4 ? 1 : 0
        one.recover = roll() < 0.02
      }
      const list = inputs.map((one, k) => (k > 3 ? null : { ...one }))
      log.push(list)
      a.step(list)
    }
    b.load(saved)
    for (const list of log) b.step(list)
    assert.deepEqual(b.save(), a.save(), 'round ' + round)
  }
})

test('nothing explodes', () => {
  const steps = process.env.LONG ? 1e6 : 3e4
  const roll = dice(29)
  const race = go(circuit({ hills: 0.9, bank: 0.12 }), Array(6).fill({}))
  const { body } = race.data
  const inputs = Array.from({ length: 6 }, () => drive(1))
  // All rovers together, in J for each kg: height, speed and turning.
  const { gy, vx, vy, vz, wx, wy, wz, hop, falls } = body
  const energy = () => {
    let sum = 0
    for (let k = 0; k < 6; k++)
      sum +=
        9.81 * gy[k] +
        (vx[k] ** 2 + vy[k] ** 2 + vz[k] ** 2) / 2 +
        (wx[k] ** 2 + wy[k] ** 2 + wz[k] ** 2) * 0.0275
    return sum
  }
  // The jump back onto the wheels and the way back to the road do not count.
  const helped = () => hop.slice(0, 6).some(h => h > 0)
  const put = () => falls.slice(0, 6).reduce((a, b) => a + b)
  for (let i = 0; i < steps; i++) {
    for (const one of inputs) {
      if (roll() < 0.02) one.steer = roll() * 2 - 1
      if (roll() < 0.01) one.throttle = roll() < 0.8 ? 1 : 0
      if (roll() < 0.01) one.brake = roll() < 0.3 ? 1 : 0
      one.recover = roll() < 0.02
    }
    if (i % 900 === 899) {
      const k = Math.floor(roll() * 6)
      body.vx[k] += roll() * 24 - 12
      body.vz[k] += roll() * 24 - 12
      body.vy[k] += roll() * 5
      body.wx[k] += roll() * 16 - 8
      body.wz[k] += roll() * 16 - 8
    }
    const before = energy()
    const skip = helped()
    const old = put()
    race.step(inputs)
    if (!skip && !helped() && put() === old) {
      const more = energy() - before
      // Six motors at full power give less than 6 J/kg in one tick.
      assert.ok(more < 6, `energy + ${more} at ${i}`)
    }
    for (const car of race.cars) {
      const fast = Math.hypot(car.vx, car.vy, car.vz)
      assert.ok(fast < 25, `speed ${fast} at ${i}`)
      assert.ok(car.y > -1.5 && car.y < 30, `height ${car.y} at ${i}`)
    }
  }
})

test('a rover that lies down stays down until the button brings it back', () => {
  for (const roll of [Math.PI / 2, Math.PI, -Math.PI / 2]) {
    const race = go(flat)
    const car = race.cars[0]
    for (let i = 0; i < HZ; i++) race.step([drive()])
    lay(race, 0, roll)
    for (let i = 0; i < 1.5 * HZ; i++) race.step([drive()])
    assert.equal(!!car.tipped, true, 'lies')
    assert.match(rescue(car), /^Press R/)
    assert.match(rescue(car, true), /^Tap/)
    const from = car.progress
    race.step([drive(0, 0, 0, { recover: true })])
    let ticks = 0
    while (car.hop > 0) {
      race.step([drive()])
      ticks++
    }
    assert.ok(ticks < HZ, 'about a second, ' + ticks)
    for (let i = 0; i < HZ / 2; i++) race.step([drive()])
    assert.ok(car.upright > 0.98 && !car.tipped)
    assert.equal(rescue(car), '')
    assert.ok(car.progress - from < 0.6, 'no way gained')
  }
})

test('nobody gets up into another rover', () => {
  const race = go(flat, Array(2).fill({}))
  const [a, b] = race.cars
  race.place(0, 20, 0)
  race.place(1, 24, 0)
  for (let i = 0; i < HZ; i++) race.step([drive(), drive()])
  lay(race, 0, Math.PI)
  for (let i = 0; i < HZ; i++) race.step([drive(), drive()])
  race.data.body.gx[1] = race.data.body.gx[0]
  race.data.body.gz[1] = race.data.body.gz[0] + 0.95
  race.reset()
  let power = 0
  for (let i = 0; i < 2 * HZ; i++) {
    race.step([drive(0, 0, 0, { recover: i === 20 }), drive()])
    if (i > 20)
      for (const c of race.contacts) if (c.with === 'rover') power = Math.max(power, c.power)
  }
  assert.ok(a.upright > 0.95 && b.upright > 0.95)
  assert.ok(power < 1.5, 'a gentle touch at most, ' + power)
})

test('the button does nothing for a rover that drives', () => {
  const race = go(flat)
  const car = race.cars[0]
  for (let i = 0; i < 4 * HZ; i++) {
    race.step([drive(1, 0, along(flat, car), { recover: i % 7 === 0 })])
    assert.equal(car.hop, 0)
  }
})

test('six bots finish, on hills, sand and snow', () => {
  const kinds = [
    [hilly, 0],
    [circuit({ surface: 3 }), 1],
    [circuit({ surface: 5, wobble: 0.3 }), 2],
  ]
  for (const [track, tires] of kinds)
    for (const skill of [0, 2]) {
      const race = go(track, Array(6).fill({ tires }), { laps: 1, skill })
      let down = 0
      // The quickest quarter of a second: other work on this machine does not count.
      let each = Infinity
      let start = performance.now()
      while (race.cars.some(c => !c.finished) && race.tick < 90 * HZ) {
        race.step(none)
        for (const car of race.cars) if (car.tipped) down++
        if (race.tick % 30) continue
        const now = performance.now()
        each = Math.min(each, ((now - start) * 1000) / 30)
        start = now
      }
      assert.ok(
        race.cars.every(c => c.finished > 0),
        'finished',
      )
      assert.ok(down < 6 * HZ, 'on the roof for ' + down)
      assert.ok(each < 400, 'µs a tick: ' + each)
    }
})

test('kinds with four and eight wheels drive like the others', () => {
  const kinds = [
    { ...CHASSIS, wheels: axles([-0.28, 0.28]), radius: 0.135 },
    { ...CHASSIS, wheels: axles([-0.32, -0.11, 0.11, 0.32]), radius: 0.09 },
  ]
  for (const chassis of kinds) {
    const race = go(hilly, Array(3).fill({ chassis }), { laps: 1, skill: 2 })
    while (race.cars.some(c => !c.finished) && race.tick < 90 * HZ) race.step(none)
    assert.ok(race.cars.every(c => c.finished > 0))
  }
})

test('a circuit can block the road, push rovers, narrow the road and take rovers out', () => {
  const race = go(flat, Array(2).fill({}))
  const [a, b] = race.cars
  race.place(0, 20, 0)
  race.place(1, 60, 0)
  const { solid, outer } = race.data
  const at = flat.sample(26)
  Object.entries({ x: at.x, z: at.z, yaw: at.yaw, hx: 1.5, hz: 0.3, y0: 0, y1: 1 }).forEach(
    ([key, value]) => (solid[key][0] = value),
  )
  solid.count[0] = 1
  let hit = false
  for (let i = 0; i < 4 * HZ; i++) {
    race.step([drive(1, 0, along(flat, a)), drive()])
    hit ||= race.contacts.some(c => c.rover === 0 && c.with === 'thing')
  }
  assert.ok(hit && a.s < 26, 'stopped by the box at ' + a.s)
  outer.ax[1] = 14
  const x = b.x
  for (let i = 0; i < HZ; i++) race.step([drive(), drive()])
  assert.ok(b.x - x > 0.5, 'blown away ' + (b.x - x))
  outer.ax[1] = 0
  race.retire(1)
  race.step([drive(), drive()])
  assert.equal(b.out, 1)
  assert.equal(b.place, 2)
  race.place(0, 90, 0)
  race.edge(() => 1.2, { gone: false })
  for (let i = 0; i < 3 * HZ; i++) race.step([drive(1, 0, 1), drive()])
  assert.ok(Math.abs(a.d) < 1.35, 'a wall at 1.2 m, ' + a.d)
  // The road ends at 1.2 m: over the edge it goes down, and then back to the road.
  race.edge(() => 1.2)
  race.place(0, 90, 0)
  const falls = a.falls
  let low = 0
  for (let i = 0; i < 5 * HZ && a.falls === falls; i++) {
    race.step([drive(1, 0, 1), drive()])
    low = Math.min(low, a.y)
  }
  assert.ok(low < -2, 'fell ' + low)
  assert.equal(a.falls, falls + 1)
})

test('nobody can push a rover off its way back onto the wheels', () => {
  // The highest speed upwards after the jump, when another rover drives into it
  // from `side` with `speed` in the tick in which it leaves the ground.
  const jump = (side, speed, roll) => {
    const race = go(flat, [{}, {}])
    const [car] = race.cars
    const { body } = race.data
    for (let i = 0; i < HZ; i++) race.step([drive(), drive()])
    lay(race, 0, roll)
    for (let i = 0; i < HZ; i++) race.step([drive(), drive()])
    if (side) {
      const x = side * Math.cos(body.yaw[0])
      const z = side * Math.sin(body.yaw[0])
      body.gx[1] = body.gx[0] + 0.5 * x
      body.gz[1] = body.gz[0] + 0.5 * z
      body.vx[1] = -speed * x
      body.vz[1] = -speed * z
    }
    let high = 0
    let start = false
    for (let i = 0; i < 3 * HZ; i++) {
      race.step([drive(0, 0, 0, { recover: i === 0 }), drive()])
      start ||= car.hop > 0
      if (start && car.hop === 0) high = Math.max(high, car.vy)
    }
    assert.ok(start, 'jumps')
    return high
  }
  for (const roll of [Math.PI / 2, Math.PI, -Math.PI / 2]) {
    const alone = jump(0, 0, roll)
    assert.ok(alone < 2.5, `comes up with ${alone} alone`)
    for (const side of [-1, 1])
      for (const speed of [0, 3, 6]) {
        const high = jump(side, speed, roll)
        assert.ok(
          high < alone + 0.5,
          `${high} after a push, ${alone} alone (${side}, ${speed}, ${roll})`,
        )
      }
  }
})

test('from standing every kind of rover climbs what climb.mjs says', () => {
  const ring = (surface, bumps) =>
    circuit({ size: 20, wobble: 0, hills: 0, width: 4, surface, bumps })
  const climbs = (track, kind, start, rain) => {
    const race = go(track, [{ tires: 0, kind, chassis: chassis({ kind }) }], { laps: 9 })
    const [car] = race.cars
    const { rubber, film } = race.data
    const row = rubber.grip.slice(0, 9)
    const on = track.sample(0).surface
    // Wet as it gets in the rain, for a rover that is slow.
    if (rain) {
      const soft = on > 2 && on < 7
      const road = { wet: soft ? 1 : 0.4, pool: soft ? 0 : 0.18, snow: 0, sand: 0 }
      const out = feel(on, row, road)
      film.hold.fill(out.grip / row[on])
      film.wade.fill(out.drag)
      film.more.fill(out.more)
    }
    race.place(0, start, 0)
    for (let i = 0; i < HZ / 2; i++) race.step([drive(0, 1)])
    const from = car.progress
    for (let i = 0; i < 8 * HZ && car.progress < from + 4; i++) race.step([drive(1)])
    return car.progress >= from + 4
  }
  for (let on = 0; on < 9; on++) {
    const step = on % 2 ? null : ring(on, s => (s > 20 && s < 40 ? STEP : 0))
    for (const weather of ['dry', 'wet']) {
      const g = SLOPE[weather][on]
      const hill = ring(on, s => (s < 60 ? Math.min(12, Math.max(0, s - 10)) * g : 0))
      for (const { id } of KINDS) {
        const wet = weather === 'wet'
        assert.ok(climbs(hill, id, 14, wet), `${id} slope ${g} ${weather} on ${on}`)
        if (step) assert.ok(climbs(step, id, 19.2, wet), `${id} step ${weather} on ${on}`)
      }
    }
  }
})

test('a rover that cannot go on is carried past the place the third time', () => {
  // A step that nobody climbs, just before a sixteenth part of the lap ends.
  const size = { size: 40, wobble: 0, hills: 0, width: 4 }
  const part = circuit(size).length / 16
  const high = s => (s > 2 * part - 2 && s < 2 * part + 4 ? 0.7 : 0)
  const track = circuit({ ...size, bumps: high })
  const race = go(track, [{}], { laps: 1 })
  const [car] = race.cars
  const at = []
  let falls = 0
  while (!car.finished && race.tick < 90 * HZ) {
    const p = track.sample(car.s + 1.5 + car.speed * 0.4)
    const want = Math.atan2(p.x - car.x, car.z - p.z) - car.yaw
    const steer = Math.max(-1, Math.min(1, 2.2 * Math.atan2(Math.sin(want), Math.cos(want))))
    race.step([drive(1, 0, steer, { recover: car.stuck > 1.2 || !!car.tipped })])
    if (car.falls !== falls) at.push(car.s)
    falls = car.falls
  }
  assert.ok(car.finished, `stands at ${car.progress} of ${track.length}`)
  assert.ok(at.length >= 1 && at.length <= 3, 'put back at ' + at)
  assert.ok(at.at(-1) > 2 * part + 4, 'past the step: ' + at)
  assert.ok(at.at(-1) < 2 * part + 16, 'not further than it has to: ' + at)
})

test('a thin post does not hold a rover: it steers free or is carried past', () => {
  const track = circuit({ size: 40, wobble: 0, hills: 0, width: 5 })
  const p = track.sample(16)
  // The post stands with an edge towards the rover, `off` metres beside its middle.
  const hit = (off, how) => {
    const race = go(track)
    const [car] = race.cars
    const { solid } = race.data
    const x = p.x + Math.cos(p.yaw) * off
    const z = p.z + Math.sin(p.yaw) * off
    const post = {
      x,
      z,
      yaw: p.yaw + Math.PI / 4,
      hx: 0.15,
      hz: 0.15,
      y0: 0,
      y1: 0.6,
      vx: 0,
      vz: 0,
    }
    for (const k in post) solid[k][0] = post[k]
    solid.count[0] = 1
    race.place(0, 12, 0)
    let since = 0
    for (let i = 0; i < 14 * HZ; i++) {
      const q = track.sample(car.s + 1.5 + car.speed * 0.4)
      const want = Math.atan2(q.x - car.x, car.z - q.z) - car.yaw
      const steer = Math.max(-1, Math.min(1, 2.2 * Math.atan2(Math.sin(want), Math.cos(want))))
      since ||= race.contacts.some(c => c.with === 'thing') ? i : 0
      const free = how && since && i > since + 0.7 * HZ
      const recover = !how && (car.stuck > 1.2 || !!car.tipped)
      race.step([drive(car.speed < 3 ? 1 : 0, 0, free ? how : steer, { recover })])
      assert.ok(car.upright > 0.9, `leans ${car.upright} at ${off}`)
      if (car.s > 17.5 || (free && Math.hypot(car.x - x, car.z - z) > 0.95)) return (i - since) / HZ
    }
    return Infinity
  }
  for (const off of [0, 0.03, 0.1, 0.2]) {
    for (const how of [-1, 1]) assert.ok(hit(off, how) < 3.5, `steers free at ${off} to ${how}`)
    assert.ok(hit(off, 0) < 9, `carried past at ${off}`)
  }
})

test('a wall that comes closer along the road holds a rover', () => {
  const race = go(flat)
  const car = race.cars[0]
  const edge = s => (s < 40 ? 3 : Math.max(1, 3 - (s - 40) * 0.3))
  race.place(0, 20, 1.9)
  race.edge(edge, { gone: false })
  for (let i = 0; i < 8 * HZ; i++) {
    race.step([drive(1, 0, 0.05)])
    assert.ok(Math.abs(car.d) + 0.27 < edge(car.s) + 0.1, `outside at ${car.s}: ${car.d}`)
  }
  assert.equal(car.falls, 1)
  assert.ok(car.s > 60 && car.speed > 6)
  let asked = 0
  let when = 0
  race.edge(() => (asked++, 2), { gone: false, stamp: () => when })
  const each = asked
  for (let i = 0; i < 20; i++) race.step([drive()])
  assert.equal(asked, each, 'a road that stands still is not asked again')
  when = 1
  race.step([drive()])
  assert.equal(asked, 2 * each)
  const { line } = race.replan()
  assert.ok(line.every(d => Math.abs(d) <= 2 - 0.72 + 1e-6))
})

test('weather: every wheel feels the road under it, and time can go back', () => {
  const make = () => {
    const race = tuned(go(hilly, [{}, {}], { laps: 3 }), hilly, {
      weather: weatherOf(hilly, { seed: 4, laps: 3, mode: 'race', kind: 'rain' }),
    })
    return race
  }
  const race = make()
  const { film, mood, gust } = race.data
  const same = v => v.every((x, k) => x === v[0] || k >= 6)
  let apart = 0
  for (let i = 0; i < 40 * HZ; i++) {
    race.step([null, null])
    if (!same(film.hold)) apart++
  }
  assert.ok(apart > 100, 'wheels of one rover never felt different water')
  assert.ok(film.hold.every(v => v > 0.2 && v <= 1.2))
  assert.ok(mood.grip.some(v => v < 0.95))
  assert.ok(gust.x.every(Number.isFinite))
  const saved = race.save()
  for (let i = 0; i < 400; i++) race.step([null, null])
  const there = race.save()
  race.load(saved)
  for (let i = 0; i < 400; i++) race.step([null, null])
  assert.deepEqual(race.save(), there)
  const again = make().load(saved)
  for (let i = 0; i < 400; i++) again.step([null, null])
  assert.deepEqual(again.save(), there)
})

test('damage: a bent wheel pulls, a weak motor is slower', () => {
  const run = change => {
    const race = go(flat)
    const car = race.cars[0]
    change(race.data)
    for (let i = 0; i < 6 * HZ; i++) race.step([drive(1, 0, along(flat, car))])
    const { speed } = car
    const from = car.yaw
    for (let i = 0; i < HZ / 2; i++) race.step([drive(1, 0, 0)])
    return { speed, turned: car.yaw - from, race }
  }
  const whole = run(() => {})
  const weak = run(data => (data.body.weak[0] = 0.4))
  const bent = run(data => (data.body.pull[0] = 1))
  assert.ok(weak.speed < whole.speed - 0.3)
  assert.ok(bent.turned - whole.turned > 0.02, bent.turned + ' ' + whole.turned)
  const other = go(flat)
  other.load(bent.race.save())
  assert.equal(other.data.body.pull[0], 1, 'part of the save')
})

test('nitro kicks, tops out and is part of the save', () => {
  const race = tuned(go(flat), flat, {
    turbo: true,
    specs: [{ turbo: { on: true, cap: 1, thrust: 8.4, peak: 17.6, thirst: 1, trickle: 0 } }],
  })
  const car = race.cars[0]
  race.step([drive()])
  while (car.speed < 9 && race.tick < 9 * HZ) race.step([drive(1, 0, along(flat, car))])
  const from = car.speed
  let saved = null
  let top = 0
  const seen = []
  for (let i = 0; i < 4 * HZ; i++) {
    race.fill(0, 1)
    race.step([drive(1, 0, along(flat, car, 4), { turbo: true })])
    if (i === 11) assert.ok(car.speed - from > 0.7, 'the kick ' + (car.speed - from))
    if (i === 60) saved = race.save()
    if (i > 60 && i <= 100) seen.push(car.x)
    top = Math.max(top, car.speed)
  }
  assert.ok(top > 15.5 && top < 18.5, 'top ' + top)
  assert.ok(car.upright > 0.95)
  race.load(saved)
  for (const x of seen) {
    race.fill(0, 1)
    race.step([drive(1, 0, along(flat, car, 4), { turbo: true })])
    assert.equal(car.x, x)
  }
})

test('between two ticks a rover turns the short way, also over its roof', () => {
  const race = go(flat)
  race.step([drive()])
  const [car] = race.cars
  const a = { ...car }
  lay(race, 0, 3)
  const b = { ...car }
  const to = {}
  between(to, a, b, 0)
  assert.ok(Math.abs(to.yaw - a.yaw) < 1e-5 && Math.abs(to.roll) < 0.01)
  between(to, a, b, 1)
  assert.ok(Math.abs(Math.abs(to.roll) - 3) < 0.01, 'roll ' + to.roll)
  between(to, a, b, 0.5)
  assert.ok(Math.abs(Math.abs(to.roll) - 1.5) < 0.05, 'half way ' + to.roll)
})

test('the direction for the camera is right again after a spin', () => {
  // Between the wrecks rovers are hit, spin round and roll over. One of them once kept
  // looking backwards for the rest of the race, and the camera stood in front of it.
  const race = rover(binary, salvage(12), {
    players: Array(6).fill({}),
    laps: 2,
    skill: 2,
    seed: 5,
  })
  const wrong = Array(6).fill(0)
  for (let k = 0; k < 2400; k++) {
    race.step([])
    race.cars.forEach((c, i) => {
      const upright = Math.cos(c.roll) * Math.cos(c.pitch) > 0.5
      const off = Math.abs(Math.atan2(Math.sin(c.heading - c.yaw), Math.cos(c.heading - c.yaw)))
      wrong[i] = upright && off > 0.6 ? wrong[i] + 1 : 0
      assert.ok(wrong[i] < 60, `rover ${i} at tick ${k}: ${off.toFixed(2)} rad`)
    })
  }
})
