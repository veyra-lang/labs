import assert from 'node:assert/strict'
import test from 'node:test'
import { KIND, air } from '../web/rover-pack/air.mjs'
import { marksOf } from '../web/rover-pack/damage.mjs'
import { faults, strain, vent } from '../web/rover-pack/faults.mjs'
import { COURIER } from '../web/rover-pack/parts/mounts.mjs'
import { wounds } from '../web/rover-pack/repair.mjs'
import { Data, T } from './rover-parts-scene.mjs'

const crash = {
  hits: [
    [21, 45, 39, 180, 92, 0],
    [23, 42, 18, 90, 74, 0],
  ],
}
const scratch = { hits: [[21, 45, 39, 180, 100, 1]] }
const right = { x: 0.154, y: 0.39, z: 0.52, r: 0.056, part: 'turbine-2' }
const motor = { load: 0.85, revs: 0.8 }
const fake = engine => {
  const kit = {
    hero: true,
    build: { engine, stage: 2, turbine: 3 },
    body: new T.Group(),
    nozzles: [{ ...right, x: -right.x, part: 'turbine-1' }, right],
    at: () => COURIER,
    gone: () => false,
    material: { userData: { rig: { distress: { value: new T.V4() } } } },
  }
  const particles = []
  const now = {
    index: 0,
    much: 1,
    near: true,
    left: 1,
    air: { add: (...args) => particles.push(args) },
  }
  const car = Object.freeze({ speed: 5, vz: -5, vx: 1.5, y: 0, boost: 0 })
  const d = faults(T, kit)
  const tick = t => d.step(t, car, motor, now, false)
  const run = () => {
    const pulse = []
    for (let i = 0; i < 180; i++) {
      const v = tick(i / 60)
      if (v) pulse.push([v.nozzle.x, v.power])
    }
    return pulse
  }
  return { d, kit, car, now, tick, run, particles }
}

test('paint and glancing blows do not start a mechanical effect', () => {
  assert.equal(strain(marksOf(null)), null)
  assert.equal(strain(marksOf(scratch)), null)
  assert.equal(strain(marksOf({ hits: [[20, 33, 38, 180, 19, 0]] })), null)
  const frontal = strain(marksOf({ hits: [[10, 31, -39, 0, 83, 0]] }))
  assert.equal(frontal.left + frontal.right, 0)
  const hit = strain(marksOf(crash))
  assert.equal(hit.left, 0)
  assert.equal(hit.right, 1)
  assert.ok(hit.engine > 0.88 && hit.engine <= 1)
  assert.equal(vent(0.1, 0, hit, 0, false), 0)
  assert.ok(vent(0.1, 0, hit, 0, true) > 0)
})

test('a rear hit spits from the struck turbine only, never a detached one', () => {
  const a = fake('diesel'),
    b = fake('diesel')
  for (const { d } of [a, b]) d.inspect(marksOf(crash), [])
  const first = a.run()
  assert.ok(first.length > 3 && first.length < 50)
  assert.ok(first.every(([x, power]) => x > 0 && power > 0 && power <= 1))
  assert.deepEqual(first, b.run())
  assert.deepEqual(a.particles, b.particles)
  assert.ok(a.particles.some(([, , o]) => o.kind === KIND.fire))
  a.kit.gone = name => name === right.part
  assert.deepEqual(a.run(), [])
  a.d.inspect(null)
  assert.equal(a.d.active, false)
  assert.deepEqual(a.kit.material.userData.rig.distress.value.toArray(), [0, 0, 0, 0])
})

test('a diesel leaves darker smoke than petrol, and an electric motor only sends sparks', () => {
  const soot = {}
  for (const engine of ['diesel', 'petrol', 'v8', 'electric']) {
    const { d, kit, particles, run } = fake(engine)
    kit.nozzles = []
    d.inspect(marksOf(crash), [])
    run()
    assert.ok(particles.length > 0 && particles.length < 95)
    assert.ok(particles.every(([p, v]) => [...p, ...v].every(Number.isFinite)))
    const emitted = particles.map(([, , o]) => o)
    if (engine === 'electric') assert.ok(emitted.every(o => o.kind === KIND.spark))
    else {
      assert.ok(emitted.every(o => o.kind === KIND.smoke))
      soot[engine] = Math.min(...emitted.map(o => o.colour[0]))
    }
  }
  assert.ok(soot.diesel < soot.petrol && soot.diesel < soot.v8)
})

test('occluded and distant incidents do not spend particle budget or replay on return', () => {
  const { now, particles, d, tick } = fake('diesel')
  now.near = false
  d.hit({ x: 0.2, y: 0.3, z: 0.36, nx: 0, ny: 0, nz: -1, speed: 6 })
  tick(0.4)
  now.near = true
  tick(0.5)
  assert.equal(particles.length, 0)
  d.inspect(marksOf(crash), [])
  now.left = 0.2
  tick(1)
  assert.equal(particles.length, 0)
})

test('a damaged bumper alone cannot make the engine smoke and reduced motion omits bursts', () => {
  const { d, run, now, particles } = fake('diesel')
  d.inspect(marksOf(null), ['bumper'])
  run()
  assert.ok(particles.every(([, , o]) => o.kind !== KIND.smoke))
  particles.length = 0
  d.inspect(marksOf(crash), [])
  now.reduced = true
  d.hit({ x: 0.2, y: 0.3, z: 0.36, nx: 0, ny: 0, nz: -1, speed: 8 })
  assert.deepEqual(run(), [])
  assert.equal(d.jet, 0)
  assert.ok(particles.length > 0 && particles.every(([, , o]) => o.kind === KIND.smoke))
})

test('a crowded grid cannot evict a fresh spark on the player', () => {
  const field = air(T, Data, new T.Group(), { room: 130 })
  const o = { kind: KIND.spark, life: 0.5, from: 0.003, colour: [1, 0.22, 0.03], seed: 0.117 }
  field.focus = true
  field.add([73, 0.4, 1], [0, 1, 2], o)
  field.focus = false
  for (let i = 0; i < 500; i++) field.add([0, 0.2, 0], [1, 1, 1], o)
  const a = field.mesh.geometry.attributes.origin.array
  assert.ok(a.includes(73))
  field.clear()
  assert.ok(!a.includes(73))
  field.dispose()
})

test('repair describes engine and turbine effects without charging for extra entries', () => {
  const normal = wounds(crash)
  const diesel = wounds(crash, { engine: 'diesel', turbine: 2 })
  assert.equal(diesel.credits, normal.credits)
  assert.ok(diesel.list.some(x => x.id === 'motor-vent' && !x.slow))
  assert.ok(diesel.list.some(x => x.id === 'jet-vent' && !x.slow))
  assert.ok(
    !wounds(scratch, { engine: 'diesel', turbine: 2 }).list.some(x => x.id.endsWith('-vent')),
  )
})
