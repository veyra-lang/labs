import test from 'node:test'
import assert from 'node:assert/strict'
import { contact, footprint } from '../web/rover-pack/sound/road.mjs'
import { aim, crank } from '../web/rover-pack/sound/crank.mjs'
import { studio } from '../web/rover-pack/sound/studio.mjs'
import { AT } from '../web/rover-pack/sound/layout.mjs'
import { loadout, trial } from '../web/rover-pack/arena.mjs'
import { world } from '../web/rover-server/racer.mjs'

function wheelSet({
  surface = 0,
  speed = 8,
  ratio = 0.89,
  radius = 0.105,
  slip = 0.2,
  load = 1,
  wet = 0,
  count = 6,
} = {}) {
  return Array.from({ length: count }, () => ({
    surface,
    slip,
    load,
    omega: (speed * ratio) / radius,
    radius,
    wet,
  }))
}
function pressure({
  brake = 1,
  speed = 8,
  grounded = 6,
  reverse = 0,
  upright = 1,
  film = null,
  ...options
} = {}) {
  const car = {
    speed,
    brake,
    reverse,
    grounded,
    upright,
    s: 18,
    d: 0,
    wheels: wheelSet({ ...options, speed }),
  }
  return contact(footprint(), car, film && { road: () => film }, 1, 0, 1 / 60).brake
}

test('forward shear on loaded dry asphalt is required, including for four-wheel bodies', () => {
  assert.ok(pressure() > 0.7)
  assert.ok(pressure({ brake: 0.45 }) > 0)
  assert.ok(pressure({ brake: 0.45 }) < pressure())
  assert.equal(pressure({ count: 4 }), pressure({ count: 6 }))
  assert.ok(pressure({ load: 0.3 }) < pressure())
  assert.ok(pressure({ speed: 2 }) < pressure({ speed: 7 }))
  assert.ok(pressure({ ratio: 0.97, slip: 0.03 }) < pressure())
  for (const radius of [0.075, 0.105, 0.175])
    assert.equal(pressure({ radius, ratio: 1, slip: 0 }), 0)
  for (const surface of [1, 2, 3, 4, 5, 6, 7, 8]) assert.equal(pressure({ surface }), 0)
  for (const state of [
    { wet: 0.4 },
    { film: { wet: 0.3 } },
    { film: { snow: 0.55 } },
    { film: { pool: 1 } },
    { film: { sand: 0.6 } },
    { speed: 1.5 },
    { speed: -6 },
    { brake: 0 },
    { brake: 0.04 },
    { ratio: -1 },
    { load: 0 },
    { grounded: 0 },
    { grounded: false },
    { reverse: 0.4 },
    { upright: -1 },
  ])
    assert.equal(pressure(state), 0, JSON.stringify(state))
})

const rms = x => Math.sqrt(x.reduce((sum, v) => sum + v * v, 0) / x.length)
const peak = x => x.reduce((a, v) => Math.max(a, Math.abs(v)), 0)
function render(states, rate, on, lite = 0) {
  const rack = studio(rate),
    build = { engine: 'electric' },
    motor = crank(build)
  const patch = footprint(),
    n = Math.floor((rate * states.length) / 120 / 128) * 128
  const road = new Float32Array(n),
    engine = new Float32Array(n)
  let tick = 0
  rack.fit(0, build)
  for (let i = 0; i < n; i += 128) {
    while (tick < states.length && tick * rate <= i * 120) {
      const car = states[tick++]
      contact(patch, car, null, tick / 120, 0, 1 / 120)
      if (!on) patch.brake = 0
      aim(rack.aims, 0, AT, motor.step(1 / 120, car), { patch, lite })
    }
    rack.lib.render(0)
    road.set(rack.contact.subarray(0, 128), i)
    engine.set(rack.out.subarray(0, 128), i)
  }
  return { road, engine }
}

test('a straight stop on Glass Arrow adds a small road-only squeak, fades out before reverse and never clips', () => {
  const race = world().race(trial({ track: 53, loadout: loadout({ kind: 'courier' }) }))
  const c = race.cars[0],
    states = []
  for (let tick = 0; tick < 480; tick++) {
    race.step([tick < 240 ? { throttle: 1 } : { brake: 1 }])
    states.push({
      speed: c.speed,
      drive: c.drive,
      brake: c.brake,
      reverse: c.reverse,
      grounded: c.grounded,
      upright: c.upright,
      wheels: c.wheels.map(w => ({ ...w })),
    })
  }
  assert.ok(states[239].speed > 7)
  assert.ok(states[470].speed < 0)
  for (const [rate, lite] of [
    [44100, 0],
    [48000, 0],
    [48000, 1],
    [96000, 0],
  ]) {
    const dry = render(states, rate, false, lite)
    const stop = render(states, rate, true, lite)
    assert.deepEqual(stop.engine, dry.engine)
    const added = stop.road.map((x, k) => x - dry.road[k])
    const section = (from, to) => added.subarray(Math.floor(from * rate), Math.floor(to * rate))
    const voice = rms(section(2.08, 2.66))
    assert.ok(voice > 0.001 && voice < 0.011, String(voice))
    assert.equal(peak(section(0, 2)), 0)
    assert.ok(rms(section(2, 2.005)) < voice * 0.2)
    assert.ok(rms(section(3.16, 3.8)) < voice * 0.008)
    assert.ok(peak(added) < 0.055)
    assert.ok(peak(stop.road) < 0.2)
    assert.ok(peak(stop.road.map((x, k) => x + stop.engine[k])) < 0.97)
    const jump = peak(added.map((x, k) => (k ? x - added[k - 1] : 0)))
    assert.ok(jump < 0.022, String(jump))
  }
})
