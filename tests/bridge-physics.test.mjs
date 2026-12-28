import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { compile, instantiate, load } from '../src/index.mjs'
import { TickLoop } from '../packages/engine/runtime.mjs'
import {
  physicsSource,
  physicsKernel,
  physicsLimits,
  bindPhysics,
} from '../packages/engine/physics/index.mjs'

const library = compile(physicsSource())
const world = () => bindPhysics(instantiate(library))
function near(x, y, tolerance = 1e-4) {
  assert.ok(Math.abs(x - y) < tolerance, 'Expected ' + y + ', received ' + x)
}
function levelField(options = {}) {
  const p = world()
  p.configure({ gravityY: 0, drag: 0, substeps: 1, ...options })
  return p
}

test('Engine physics: the canonical source is directly reusable and capacities are checked before changes', () => {
  const text = read(new URL('../packages/engine/physics/physics.vey', import.meta.url), 'utf8')
  assert.equal(physicsKernel, text)
  assert.equal(physicsSource(), text)
  assert.deepEqual(world().capacity, physicsLimits)
  for (const options of [{ particles: 1 }, { contacts: 0 }, { joints: 2.5 }, { bogus: 42 }])
    assert.throws(() => physicsSource('', options), RangeError)
  const limits = { particles: 2, joints: 1, contacts: 1 }
  const p = bindPhysics(load(physicsSource('', limits)))
  assert.deepEqual(p.capacity, limits)
  assert.throws(() => bindPhysics(load('pub fn empty() {}')), TypeError)
  for (const bad of [
    { x: NaN, y: 0 },
    { x: 0, y: Infinity },
    { x: 0, y: 0, mass: -1 },
    { x: 0, y: 0, mass: 0, vx: 3 },
    { x: 0, y: 0, friction: 5 },
  ])
    assert.throws(() => p.particle(bad), RangeError)
  assert.equal(p.particleCount, 0)
  const a = p.particle({ x: 0, y: 0, mass: 0 }),
    b = p.particle({ x: 0, y: 0 })
  assert.throws(() => p.particle({ x: 1, y: 0 }), /capacity/)
  assert.throws(() => p.joint(a, b), /rest length/)
  assert.throws(() => p.joint(a, b, { rest: 1, mode: 'unknown' }), /bar/)
  assert.throws(() => p.joint(a, b, { rest: 1, delay: 0 }), /delay/)
  assert.equal(p.jointCount, 0)
  const bond = p.joint(a, b, { rest: 1 })
  assert.throws(() => p.joint(a, b, { rest: 1 }), /capacity/)
  p.step()
  near(Math.hypot(p.point(b).x, p.point(b).y), 1)
  assert.ok(p.cut(bond))
  assert.equal(p.cut(bond), false)
  p.reset()
  assert.equal(p.particleCount, 0)
  assert.equal(p.jointCount, 0)
  assert.throws(() => p.point(a), RangeError)
  assert.throws(() => p.link(bond), RangeError)
})

test('Engine physics: a free force spans all substeps once and a separate impulse is mass-weighted', () => {
  for (const substeps of [1, 2, 4, 8]) {
    const p = levelField({ substeps })
    const pin = p.particle({ x: 0, y: 0, mass: 0 })
    const ball = p.particle({ x: 2, y: 0, mass: 2 })
    assert.equal(p.force(pin, 0, 20), false)
    assert.equal(p.velocity(pin, 1, 1), false)
    p.impulse(ball, 8, 2)
    p.force(ball, 0, -240)
    p.step()
    near(p.point(ball).vx, 4)
    near(p.point(ball).vy, 0)
    for (let i = 1; i < 120; i++) p.step()
    near(p.point(ball).x, 6, 0.0002)
    near(p.point(ball).vy, 0)
    assert.equal(p.tick, 120)
    assert.equal(p.rate, 120)
  }
})

test('Engine physics: one-sided links permit motion on the slack side and bars hold a pendulum', () => {
  for (const [mode, x, expected] of [
    ['rope', 0.7, 0.7],
    ['rope', 1.5, 1],
    ['strut', 0.7, 1],
    ['strut', 1.5, 1.5],
    ['bar', 1.5, 1],
  ]) {
    const p = levelField()
    const anchor = p.particle({ x: 0, y: 0, mass: 0 }),
      bob = p.particle({ x, y: 0 })
    const id = p.joint(anchor, bob, { rest: 1, mode })
    p.step()
    near(p.point(bob).x, expected)
    assert.equal(p.link(id).mode, mode)
    assert.equal(p.link(id).active, true)
  }
  const p = world()
  const pin = p.particle({ x: 0, y: 0, mass: 0 })
  const bob = p.particle({ x: 1, y: 0 })
  p.joint(pin, bob)
  let minX = 1
  for (let i = 0; i < 720; i++) {
    p.step()
    const { x, y } = p.point(bob)
    near(Math.hypot(x, y), 1, 0.00002)
    minX = Math.min(minX, x)
  }
  assert.ok(minX < -0.8)
})

test('Engine physics: a head-on elastic collision conserves momentum and kinetic energy', () => {
  const p = levelField()
  const a = p.particle({ x: -1, y: 0, radius: 0.25, mass: 2, vx: 2, restitution: 1 })
  const b = p.particle({ x: 1, y: 0, radius: 0.25, mass: 1, vx: -1 })
  let hit
  for (let i = 0; i < 120; i++) {
    p.step()
    if (p.contactCount) hit = p.contacts()[0]
  }
  assert.equal(hit.link, -1)
  near(hit.closing, 3)
  near(hit.normal, 4)
  near(p.point(a).vx, 0)
  near(p.point(b).vx, 3)
  near(2 * p.point(a).vx + p.point(b).vx, 3)
  near(2 * p.point(a).vx ** 2 + p.point(b).vx ** 2, 9)
})

test('Engine physics: contact applies the wheel load to both ends of a moving segment', () => {
  const p = levelField({ iterations: 1 })
  const a = p.particle({ x: 0, y: 0, mass: 2 }),
    b = p.particle({ x: 2, y: 0, mass: 2 })
  const edge = p.joint(a, b, { radius: 0.05, friction: 0, layer: 4, accepts: 2 })
  const wheel = p.particle({
    x: 1.5,
    y: 0.255,
    mass: 1,
    radius: 0.2,
    vy: -1.5,
    layer: 2,
    accepts: 4,
  })
  p.step()
  const [hit] = p.contacts()
  assert.equal(hit.point, wheel)
  assert.equal(hit.link, edge)
  near(hit.along, 0.75)
  near(hit.ny, 1)
  near(p.point(b).vy, 3 * p.point(a).vy)
  near(p.point(wheel).vy + 2 * p.point(a).vy + 2 * p.point(b).vy, -1.5)
  assert.ok(p.point(a).vy < 0)
  assert.equal(p.point(b).hits, 1)
  assert.equal(p.point(wheel).hits, 1)
})

test('Engine physics: sliding friction, end caps and both sides of the collision mask', () => {
  for (const [accepts, layers] of [
    [4, 2],
    [4, 1],
    [1, 2],
  ]) {
    const p = levelField()
    const a = p.particle({ x: -1, y: 0, mass: 0 }),
      b = p.particle({ x: 1, y: 0, mass: 0 })
    p.joint(a, b, { radius: 0.1, friction: 0.5, layer: 4, accepts: layers })
    const ball = p.particle({
      x: 0,
      y: 0.303,
      vx: 2,
      vy: -1,
      radius: 0.2,
      friction: 0.5,
      layer: 2,
      accepts,
    })
    p.step()
    const collides = accepts === 4 && layers === 2
    assert.equal(p.contactCount, collides ? 1 : 0)
    near(p.point(ball).vx, collides ? 1.5 : 2)
    near(p.point(ball).vy, collides ? 0 : -1)
    if (collides) {
      p.move(ball, 1.12, 0.11)
      p.step()
      assert.equal(p.contacts()[0].along, 1)
      near(Math.hypot(p.point(ball).x - 1, p.point(ball).y), 0.3)
    }
  }
})

test('Engine physics: contact overflow is reported and later clears, while position correction still runs', () => {
  const p = bindPhysics(load(physicsSource('', { particles: 4, joints: 1, contacts: 1 })))
  p.configure({ gravityY: 0, drag: 0, substeps: 1 })
  for (const x of [0, 0.3, 4, 4.3]) p.particle({ x, y: 0, radius: 0.2 })
  p.step()
  assert.equal(p.contactCount, 1)
  assert.equal(p.overflow, true)
  near(p.point(1).x - p.point(0).x, 0.4)
  near(p.point(3).x - p.point(2).x, 0.4)
  p.move(1, 1, 0)
  p.move(3, 5, 0)
  p.step()
  assert.equal(p.overflow, false)
  assert.equal(p.contactCount, 0)
})

test('Engine physics: overstrain must be consecutive and each rupture emits exactly one event', () => {
  const p = levelField({ substeps: 4 })
  const a = p.particle({ x: 0, y: 0, mass: 0 }),
    b = p.particle({ x: 1, y: 0, mass: 0 })
  const joint = p.joint(a, b, { compression: 0.12, tension: 0.1, delay: 2 })
  p.move(b, 1.2, 0)
  p.step()
  assert.equal(p.link(joint).excess, 1)
  near(p.link(joint).stress, 2)
  p.move(b, 1, 0)
  p.step()
  assert.equal(p.link(joint).excess, 0)
  p.move(b, 0.8, 0)
  p.step()
  assert.deepEqual(p.fractures(), [])
  p.step()
  assert.deepEqual(p.fractures(), [joint])
  assert.equal(p.link(joint).brokenAt, 4)
  assert.equal(p.link(joint).active, false)
  p.step()
  assert.deepEqual(p.fractures(), [])
  assert.equal(p.link(joint).brokenAt, 4)
})

test('Engine physics: a second game can use a small kernel inside TickLoop and branch after rewind', () => {
  const source = physicsSource(
    `
pub fn start(){
    p2Reset()
    let a=p2Particle(0.0,0.0,0.0)
    let b=p2Particle(1.0,0.0,1.0)
    p2Joint(a,b,1.0,.0001,P2_ROPE)
}
pub fn advance(input: int) {
    if input!=0 { p2Impulse(1,real(input),0.0) }
    p2Step()
}
`,
    { particles: 2, joints: 1, contacts: 1 },
  )
  const loop = new TickLoop(source, { interval: 12, historyTicks: 500 })
  try {
    for (let i = 0; i < 200; i++) loop.step(i === 79 ? 1 : 0)
    const p = bindPhysics(loop.vm)
    const final = p.point(1)
    loop.seek(22)
    assert.equal(p.tick, 22)
    loop.seek(200)
    assert.deepEqual(p.point(1), final)
    loop.seek(76)
    for (let i = 76; i < 200; i++) loop.step(i === 79 ? -1 : 0)
    assert.notDeepEqual(p.point(1), final)
  } finally {
    loop.dispose()
  }
})
