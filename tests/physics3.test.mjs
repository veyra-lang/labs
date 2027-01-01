import assert from 'node:assert/strict'
import test from 'node:test'
import { load } from '../src/index.mjs'
import {
  bindPhysics3,
  createWorld3,
  physics3Limits,
  physics3Source,
  world3Limits,
} from '../packages/engine/physics3/index.mjs'

const degrees = Math.PI / 180
const near = (value, expected, tolerance, label = 'value') =>
  assert.ok(
    Math.abs(value - expected) <= tolerance,
    label + ' is ' + value + ', expected ' + expected + ' within ' + tolerance,
  )
const length = v => Math.hypot(...v)
/** A repeatable random number generator for scenes. */
function dice(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
function ramp(angle, options) {
  const world = createWorld3()
  const normal = [Math.sin(angle), Math.cos(angle), 0]
  world.plane({ normal, ...options })
  return { world, at: height => normal.map(v => v * height) }
}
function heap(world, count, seed = 4) {
  const random = dice(seed)
  world.plane({})
  for (const [x, z, w, d] of [
    [3, 0, 1, 7],
    [-3, 0, 1, 7],
    [0, 3, 7, 1],
    [0, -3, 7, 1],
  ])
    world.box({ position: [x, 4, z], size: [w, 8, d], mass: 0 })
  return Array.from({ length: count }, (_, i) => {
    const options = {
      position: [random() * 4 - 2, 1 + i * 0.35, random() * 4 - 2],
      rotation: [random() - 0.5, random() - 0.5, random() - 0.5, random() - 0.5],
      mass: 0.5 + random(),
    }
    if (i % 3 === 0) return world.sphere({ ...options, radius: 0.3 })
    if (i % 3 === 1) return world.capsule({ ...options, radius: 0.2, height: 0.9 })
    return world.box({ ...options, size: [0.7, 0.4, 0.5] })
  })
}

test('a stack of ten boxes stands for ten seconds and falls asleep', () => {
  const world = createWorld3()
  world.plane({})
  const boxes = Array.from({ length: 10 }, (_, i) => world.box({ position: [0, 0.5 + i, 0] }))
  const start = world.energy
  let highest = -Infinity
  for (let tick = 0; tick < 600; tick++) {
    world.step()
    highest = Math.max(highest, world.energy)
  }
  boxes.forEach((id, i) => {
    const [x, y, z] = world.position(id)
    near(x, 0, 0.04, 'x of box ' + i)
    near(z, 0, 0.04, 'z of box ' + i)
    near(y, 0.5 + i, 0.05, 'height of box ' + i)
    assert.ok(world.body(id).asleep)
  })
  assert.ok(highest <= start * 1.0001, 'energy grew from ' + start + ' to ' + highest)
  assert.equal(world.stats.awake, 0)
})

test('the stack also stands when it is not allowed to sleep', () => {
  const world = createWorld3()
  world.plane({})
  const boxes = Array.from({ length: 10 }, (_, i) => world.box({ position: [0, 0.5 + i, 0] }))
  for (let tick = 0; tick < 600; tick++) {
    world.wake(boxes[0])
    world.step()
  }
  assert.equal(world.stats.awake, 10)
  near(world.position(boxes[9])[1], 9.5, 0.06)
  assert.ok(length(world.velocity(boxes[9])) < 0.01)
})

test('energy does not grow in a falling heap', () => {
  const world = createWorld3()
  heap(world, 90)
  let last = world.energy,
    rise = 0
  const start = last
  for (let tick = 0; tick < 600; tick++) {
    world.step()
    rise = Math.max(rise, world.energy - last)
    last = Math.min(last, world.energy)
  }
  // Pushing overlap apart lifts bodies a little.
  assert.ok(rise < start * 0.002, 'energy rose by ' + rise + ' of ' + start)
  assert.equal(world.stats.overflow, false)
})

test('a heap stays inside its walls and comes to rest', () => {
  const world = createWorld3()
  const bodies = heap(world, 120)
  world.step(1500)
  for (const id of bodies) {
    const [x, y, z] = world.position(id)
    assert.ok(Math.abs(x) < 2.5 && Math.abs(z) < 2.5 && y > 0.15 && y < 8, [x, y, z].join())
  }
  assert.equal(world.stats.awake, 0)
})

test('round bodies roll down a slope with the analytic acceleration', () => {
  for (const angle of [10, 20, 30]) {
    const pull = 9.81 * Math.sin(angle * degrees)
    const { world, at } = ramp(angle * degrees)
    const ball = world.sphere({ position: at(0.5), angularDamping: 0 })
    world.step(120)
    // Two seconds, and 5/7 of the pull for a solid sphere.
    near(length(world.velocity(ball)) / ((2 * pull * 5) / 7), 1, 0.005, 'sphere at ' + angle)
    near(length(world.spin(ball)) * 0.5, length(world.velocity(ball)), 0.05, 'rolling')
  }
  const { world, at } = ramp(20 * degrees)
  const log = world.capsule({
    position: at(0.3),
    radius: 0.3,
    height: 1.2,
    rotation: [Math.SQRT1_2, 0, 0, Math.SQRT1_2],
    angularDamping: 0,
  })
  world.step(120)
  const inertia = 1 / world.lanes.iy[log] / 0.09
  near(
    length(world.velocity(log)) / ((2 * 9.81 * Math.sin(20 * degrees)) / (1 + inertia)),
    1,
    0.005,
    'capsule',
  )
})

test('friction holds or slides a box as Coulomb says', () => {
  for (const [mu, angle] of [
    [0.7, 30],
    [0.3, 30],
    [0.2, 15],
    [0, 15],
  ]) {
    const a = angle * degrees
    const { world, at } = ramp(a, { friction: mu })
    const box = world.box({
      position: at(0.25),
      size: [1, 0.5, 1],
      rotation: [0, 0, -Math.sin(a / 2), Math.cos(a / 2)],
      friction: mu,
    })
    world.step(120)
    const expected = Math.max(0, 2 * 9.81 * (Math.sin(a) - mu * Math.cos(a)))
    near(length(world.velocity(box)), expected, 0.07, mu + ' at ' + angle)
  }
})

test('restitution returns the speed of the hit', () => {
  for (const restitution of [0, 0.5, 0.8]) {
    const world = createWorld3()
    world.plane({})
    const ball = world.sphere({ position: [0, 3, 0], restitution })
    let hit = 0,
      peak = 0
    for (let tick = 0; tick < 110; tick++) {
      world.step()
      const [event] = world.events()
      if (event && !hit) hit = event.speed
      if (hit) peak = Math.max(peak, world.position(ball)[1] - 0.5)
    }
    near(hit, Math.sqrt(2 * 9.81 * 2.5), 0.2, 'speed')
    near(peak, 2.5 * restitution ** 2, 0.12, 'height after ' + restitution)
  }
})

test('collisions keep linear momentum and do not create energy', () => {
  const random = dice(11),
    swing = n => (random() - 0.5) * 2 * n
  let hits = 0
  for (let round = 0; round < 400; round++) {
    const world = createWorld3({ gravity: [0, 0, 0] })
    const make = (x, speed) => {
      const options = {
        position: [x, swing(0.3), swing(0.3)],
        rotation: [swing(1), swing(1), swing(1), 0.1],
        velocity: [speed, swing(1), swing(1)],
        spin: [swing(6), swing(6), swing(6)],
        mass: 0.5 + random() * 3,
        restitution: round % 2 ? random() : 0,
        angularDamping: 0,
      }
      const kind = Math.floor(random() * 3)
      if (kind === 0) return world.sphere({ ...options, radius: 0.35 })
      if (kind === 1) return world.capsule({ ...options, radius: 0.2, height: 1 })
      return world.box({ ...options, size: [0.4, 0.7, 0.9] })
    }
    const ids = [make(-1.2, 1 + random() * 5), make(1.2, -random() * 5)]
    const momentum = () =>
      [0, 1, 2].map(k =>
        ids.reduce((sum, id) => sum + world.lanes.mass[id] * world.velocity(id)[k], 0),
      )
    const before = momentum(),
      start = world.energy
    let top = start
    for (let tick = 0; tick < 90; tick++) {
      world.step()
      hits += world.events().length
      top = Math.max(top, world.energy)
    }
    assert.ok(length(momentum().map((v, k) => v - before[k])) < 0.0002)
    assert.ok(top < start * 1.01 + 0.001, 'round ' + round + ': ' + start + ' to ' + top)
  }
  assert.ok(hits > 250)
})

test('an uneven body tumbles without gaining or losing energy', () => {
  const world = createWorld3({ gravity: [0, 0, 0] })
  // The middle axis is unstable, so the box flips again and again.
  const box = world.box({ size: [1, 0.2, 0.5], spin: [0.05, 0.02, 8], angularDamping: 0 })
  const start = world.energy
  let flips = 0,
    side = 1
  for (let tick = 0; tick < 1200; tick++) {
    world.step()
    const { zx, zy, zz } = world.lanes
    const along = zx[box] * 0 + zy[box] * 0 + zz[box]
    if (along * side < -0.5) {
      side = -side
      flips++
    }
  }
  assert.ok(flips >= 2, flips + ' flips')
  near(world.energy / start, 1, 0.002, 'energy')
})

test('a ball joint swings with the period of a pendulum', () => {
  const world = createWorld3()
  const swing = 5 * degrees
  const ball = world.sphere({
    position: [Math.sin(swing) * 2, 5 - Math.cos(swing) * 2, 0],
    radius: 0.1,
    angularDamping: 0,
  })
  world.ball(0, ball, { anchor: [0, 5, 0] })
  const crossings = []
  let last = world.position(ball)[0],
    stretch = 0
  for (let tick = 1; tick <= 1200; tick++) {
    world.step()
    const [x, y, z] = world.position(ball)
    if (last > 0 && x <= 0) crossings.push(tick - 1 + last / (last - x))
    last = x
    stretch = Math.max(stretch, Math.abs(Math.hypot(x, y - 5, z) - 2))
  }
  const period = (crossings.at(-1) - crossings[0]) / (crossings.length - 1) / 60
  const expected =
    2 * Math.PI * Math.sqrt((4 + 0.4 * 0.01) / (9.81 * 2)) * (1 + (swing * swing) / 16)
  near(period, expected, 0.005, 'period')
  assert.ok(stretch < 0.001, 'stretch ' + stretch)
})

test('a hinge keeps its axis, obeys limits and drives with a motor', () => {
  const world = createWorld3()
  const door = world.box({ position: [0.5, 1, 0], size: [1, 2, 0.1], mass: 5 })
  const hinge = world.hinge(0, door, {
    anchor: [0, 1, 0],
    axis: [0, 1, 0],
    limits: [-1.5, 1],
    motor: { speed: 2, torque: 50 },
  })
  world.step(20)
  near(world.spin(door)[1], 2, 0.02, 'motor speed')
  world.step(100)
  near(world.joint(hinge).angle, 1, 0.01, 'upper limit')
  world.setMotor(hinge, { speed: -2, torque: 50 })
  world.step(120)
  near(world.joint(hinge).angle, -1.5, 0.01, 'lower limit')
  const { yx, yz } = world.lanes
  assert.ok(Math.hypot(yx[door], yz[door]) < 0.002, 'the axis stays upright')
  near(world.position(door)[1], 1, 0.002, 'height')
  assert.throws(() => world.setLimits(hinge, [2, 1]), /limits in order/)
})

test('distance joints act as rod, rope and spring', () => {
  const world = createWorld3()
  const free = world.sphere({ position: [1, 4, 0], radius: 0.1 })
  world.distance(0, free, { start: [0, 5, 0], max: 2 })
  const rod = world.sphere({ position: [6, 5, 0], radius: 0.1 })
  world.distance(0, rod, { start: [5, 5, 0], length: 1 })
  let longest = 0,
    error = 0
  for (let tick = 0; tick < 600; tick++) {
    world.step()
    const p = world.position(free),
      q = world.position(rod)
    longest = Math.max(longest, Math.hypot(p[0], p[1] - 5, p[2]))
    error = Math.max(error, Math.abs(Math.hypot(q[0] - 5, q[1] - 5, q[2]) - 1))
  }
  near(longest, 2, 0.01, 'rope')
  assert.ok(error < 0.002, 'rod ' + error)

  const calm = createWorld3({ gravity: [0, 0, 0] })
  const mass = calm.sphere({ position: [1.2, 0, 0], radius: 0.1 })
  calm.distance(0, mass, { start: [0, 0, 0], min: 1, max: 5, hertz: 1, damping: 0 })
  const rises = []
  let last = 0.2
  for (let tick = 1; tick <= 600; tick++) {
    calm.step()
    const x = calm.position(mass)[0] - 1
    if (last < 0 && x >= 0) rises.push(tick)
    last = x
  }
  near((rises.at(-1) - rises[0]) / (rises.length - 1) / 60, 1, 0.02, 'spring period')
})

test('a joint with a strength breaks under too much load', () => {
  const run = strength => {
    const world = createWorld3()
    const load = world.box({ position: [0, 3, 0], mass: 10 })
    const joint = world.ball(0, load, { anchor: [0, 3.5, 0], strength })
    world.step(30)
    const carried = world.hasJoint(joint) ? world.joint(joint).load : 0
    return [world.position(load)[1], carried]
  }
  const [height, carried] = run(150)
  near(height, 3, 0.01)
  near(carried, 98.1, 2, 'load')
  assert.ok(run(80)[0] < 2)
})

test('the program needs nothing from its host that could round differently', () => {
  const { module } = createWorld3().vm
  assert.deepEqual(WebAssembly.Module.imports(module), [])
})

test('equal worlds give equal hashes, and a snapshot continues exactly', () => {
  const run = () => {
    const world = createWorld3()
    heap(world, 60, 9)
    const hashes = []
    for (let k = 0; k < 6; k++) {
      world.step(40)
      hashes.push(world.hash)
    }
    return { world, hashes }
  }
  const one = run(),
    two = run()
  assert.deepEqual(one.hashes, two.hashes)
  assert.equal(new Set(one.hashes).size, 6)

  const saved = one.world.snapshot()
  one.world.step(100)
  const later = one.world.hash
  one.world.kick(8, [30, 0, 0])
  one.world.remove(9)
  one.world.step(50)
  assert.notEqual(one.world.hash, later)
  one.world.restore(saved)
  assert.equal(one.world.hash, two.hashes[5])
  one.world.step(100)
  assert.equal(one.world.hash, later)
  // The snapshot also continues in another instance.
  const other = createWorld3()
  other.restore(saved)
  other.step(100)
  assert.equal(other.hash, later)
})

test('sleeping bodies wake when they are hit or lose their ground', () => {
  const world = createWorld3()
  world.plane({})
  const table = world.box({ position: [0, 0.5, 0], size: [2, 1, 2], mass: 0 })
  const low = world.box({ position: [0, 1.5, 0] }),
    high = world.box({ position: [0, 2.5, 0] })
  const apart = world.box({ position: [8, 0.5, 0] })
  world.step(120)
  assert.ok([low, high, apart].every(id => world.body(id).asleep))
  const ball = world.sphere({
    position: [-4, 2.5, 0],
    radius: 0.3,
    mass: 3,
    velocity: [12, 1.5, 0],
  })
  while (!world.events().length) world.step()
  // The hit passes on its momentum in the same step.
  near(3 * world.velocity(ball)[0] + world.velocity(high)[0], 36, 1.5, 'momentum')
  assert.ok(world.velocity(high)[0] > 5)
  assert.equal(world.body(apart).asleep, true)
  world.step(400)
  world.remove(table)
  world.step(120)
  near(world.position(low)[1], 0.5, 0.2, 'the lower box reaches the floor')
})

test('kinematic platforms carry riders, sensors only report', () => {
  const world = createWorld3()
  const lift = world.box({ size: [4, 0.5, 4], kinematic: true })
  const rider = world.box({ position: [0, 0.75, 0] })
  const zone = world.box({ position: [2, 0.8, 0], size: [0.5, 1, 1], sensor: true, mass: 0 })
  let entered = 0
  for (let tick = 1; tick <= 120; tick++) {
    world.drive(lift, [tick / 60, 0, 0])
    world.step()
    entered += world.events().filter(e => e.a === zone || e.b === zone).length
  }
  near(world.position(lift)[0], 2, 0.001, 'lift')
  near(world.position(rider)[0], 2, 0.12, 'rider')
  assert.equal(entered, 1)
  assert.equal(world.touching(rider, zone), true)
  assert.equal(world.body(rider).floor > 0.99, true)
  world.step(2)
  assert.deepEqual(world.velocity(lift), [0, 0, 0])
})

test('fast spheres stop at thin walls', () => {
  for (const speed of [50, 200, 800]) {
    const world = createWorld3({ gravity: [0, 0, 0] })
    world.box({ position: [5, 0, 0], size: [0.05, 4, 4], mass: 0 })
    const ball = world.sphere({ radius: 0.1, velocity: [speed, 0, 0] })
    world.step(60)
    assert.ok(world.position(ball)[0] < 5, speed + ' m/s: ' + world.position(ball))
  }
})

test('layers filter contacts and rays', () => {
  const world = createWorld3()
  world.plane({ layer: 1 })
  const ghost = world.sphere({ position: [0, 2, 0], layer: 2, accepts: 2 })
  const solid = world.sphere({ position: [3, 2, 0], layer: 4 })
  assert.equal(world.ray([-5, 2, 0], [1, 0, 0]).body, ghost)
  assert.equal(world.ray([-5, 2, 0], [1, 0, 0], { layers: 4 }).body, solid)
  assert.equal(world.ray([-5, 2, 0], [1, 0, 0], { skip: ghost }).body, solid)
  assert.equal(world.ray([-5, 2, 0], [1, 0, 0], { reach: 2 }), null)
  world.step(120)
  assert.ok(world.position(ghost)[1] < -5)
  near(world.position(solid)[1], 0.5, 0.01)
})

test('rays report the first surface, its point and its normal', () => {
  const world = createWorld3()
  world.plane({ position: [0, -1, 0] })
  const ball = world.sphere({ position: [0, 0, 5], mass: 0 })
  const box = world.box({
    position: [4, 0, 0],
    size: [2, 2, 2],
    rotation: [0, Math.sin(Math.PI / 8), 0, Math.cos(Math.PI / 8)],
    mass: 0,
  })
  const pole = world.capsule({ position: [-4, 0, 0], radius: 0.5, height: 3, mass: 0 })
  const check = (origin, direction, body, distance, normal) => {
    const hit = world.ray(origin, direction)
    assert.equal(hit.body, body)
    near(hit.distance, distance, 0.0005, 'distance')
    normal.forEach((v, k) => near(hit.normal[k], v, 0.001, 'normal ' + k))
    hit.point.forEach((v, k) =>
      near(v, origin[k] + (direction[k] / length(direction)) * distance, 0.001, 'point ' + k),
    )
  }
  check([0, 0, 0], [0, 0, 2], ball, 4.5, [0, 0, -1])
  check([0, 0.7, 0.1], [1, 0, 0], box, 4 - Math.SQRT2 + 0.1, [-Math.SQRT1_2, 0, Math.SQRT1_2])
  check([0, 0.2, 0], [-1, 0, 0], pole, 3.5, [1, 0, 0])
  check([-4, 6, 0], [0, -1, 0], pole, 4.5, [0, 1, 0])
  check([1, 1, -3], [0, -3, 0], 1, 2, [0, 1, 0])
  assert.equal(world.ray([0, 3, 0], [0, 1, 0]), null)
})

test('rays agree with a fine march over random shapes', () => {
  const random = dice(3),
    world = createWorld3()
  const spread = () => random() * 8 - 4
  for (let i = 0; i < 40; i++) {
    const options = {
      position: [spread(), spread(), spread()],
      rotation: [spread(), spread(), spread(), spread()],
      mass: 0,
    }
    if (i % 3 === 0) world.sphere({ ...options, radius: 0.2 + random() * 0.5 })
    else if (i % 3 === 1) world.capsule({ ...options, radius: 0.3, height: 1 + random() })
    else world.box({ ...options, size: [0.3 + random(), 0.3 + random(), 0.3 + random()] })
  }
  // Signed distance to one body, written without the kernel.
  const distance = (id, p) => {
    const l = world.lanes,
      d = [p[0] - l.x[id], p[1] - l.y[id], p[2] - l.z[id]]
    const q = [
      ['xx', 'xy', 'xz'],
      ['yx', 'yy', 'yz'],
      ['zx', 'zy', 'zz'],
    ].map(axis => axis.reduce((sum, name, k) => sum + l[name][id] * d[k], 0))
    if (l.shape[id] === 1) return length(q) - l.hx[id]
    if (l.shape[id] === 2) {
      const t = Math.max(-l.hy[id], Math.min(l.hy[id], q[1]))
      return Math.hypot(q[0], q[1] - t, q[2]) - l.hx[id]
    }
    const o = [l.hx, l.hy, l.hz].map((h, k) => Math.abs(q[k]) - h[id])
    return length(o.map(v => Math.max(0, v))) + Math.min(0, Math.max(...o))
  }
  let found = 0
  for (let n = 0; n < 200; n++) {
    const direction = [spread(), spread(), spread()],
      size = length(direction),
      origin = direction.map(v => (-v / size) * 12)
    let t = 0,
      first = null
    while (t < 24 && first === null) {
      let gap = Infinity
      for (let id = 1; id <= 40; id++) {
        const g = distance(
          id,
          origin.map((v, k) => v + (direction[k] / size) * t),
        )
        if (g < 0.0004) first = id
        gap = Math.min(gap, g)
      }
      t += Math.max(gap, 0.0002)
    }
    const hit = world.ray(origin, direction)
    if (first === null) {
      assert.equal(hit, null)
      continue
    }
    assert.equal(hit?.body, first, 'ray ' + n)
    near(hit.distance, t, 0.02, 'ray ' + n)
    found++
  }
  assert.ok(found > 60, found + ' hits')
})

test('the broad phase finds every touching pair', () => {
  const world = createWorld3({ gravity: [0, 0, 0] })
  const random = dice(21),
    balls = []
  // Very different sizes, negative coordinates and a large body.
  for (let i = 0; i < 300; i++) {
    const radius = i === 0 ? 5 : 0.1 + random() ** 4 * 0.9
    balls.push([
      world.sphere({
        position: [random() * 12 - 6, random() * 12 - 6, random() * 12 - 6],
        radius,
        mass: i % 5 === 1 ? 0 : 1,
      }),
      radius,
    ])
  }
  const expected = new Set()
  for (const [a, ra] of balls)
    for (const [b, rb] of balls)
      if (a < b && (world.lanes.im[a] || world.lanes.im[b])) {
        const p = world.position(a),
          q = world.position(b)
        if (Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < ra + rb) expected.add(a + ' ' + b)
      }
  world.step()
  const pair = world.vm.arrays,
    found = new Set()
  for (let p = 0; p < pair['p3Pair.a'].length; p++)
    if (pair['p3Pair.count'][p] > 0)
      found.add([pair['p3Pair.a'][p], pair['p3Pair.b'][p]].sort((x, y) => x - y).join(' '))
  assert.ok(expected.size > 100)
  for (const key of expected) assert.ok(found.has(key), 'pair ' + key)
})

test('slots return, capacities report and wrong input is refused', () => {
  const vm = load(physics3Source('', { bodies: 4, joints: 1 }))
  const world = bindPhysics3(vm)
  world.reset()
  assert.deepEqual(world.capacity, { bodies: 4, pairs: 64, joints: 1, events: 128 })
  const a = world.box({}),
    b = world.box({ position: [0, 3, 0] })
  world.box({ position: [0, 6, 0] })
  assert.throws(() => world.box({}), /capacity exhausted/)
  assert.equal(world.stats.overflow, true)
  world.ball(a, b, { anchor: [0, 1.5, 0] })
  assert.throws(() => world.ball(0, b, { anchor: [0, 0, 0] }), /joint capacity/)
  world.remove(a)
  assert.equal(world.stats.joints, 0)
  assert.throws(() => world.position(a), /does not exist/)
  assert.equal(world.sphere({ position: [0, -3, 0] }), a)
  assert.deepEqual(world.velocity(a), [0, 0, 0])

  assert.throws(() => world.sphere({ radius: 0 }), RangeError)
  assert.throws(() => world.box({ size: [1, 1] }), /list of 3 numbers/)
  assert.throws(() => world.box({ position: [NaN, 0, 0] }), RangeError)
  assert.throws(() => world.box({ colour: 'red' }), /Unknown option colour/)
  assert.throws(() => world.drive(b, [0, 0, 0]), /kinematic/)
  assert.throws(() => world.remove(0), /world body/)
  assert.throws(() => world.restore({}), /different program/)
  assert.throws(() => bindPhysics3({ exports: {} }), /3D physics module/)
  assert.throws(() => physics3Source('', { bodies: 1 }), /from 2 through 16384/)
  assert.throws(() => physics3Source('', { boxes: 1 }), /Unknown physics capacity/)
  assert.throws(() => physics3Source(3), TypeError)
  assert.equal(world3Limits.bodies, createWorld3().capacity.bodies)
  assert.equal(world3Limits.pairs, createWorld3().capacity.pairs)
  assert.ok(Object.isFrozen(physics3Limits))
})

test('Veyra rules use the kernel directly, and match JavaScript calls', () => {
  const vm = load(
    physics3Source(
      `state ball = 0
pub fn begin() {
    p3Reset()
    p3Plane(0.0, 0.0, 0.0, 0.0, 1.0, 0.0)
    ball = p3Sphere(0.0, 4.0, 0.0, 0.5, 2.0)
    p3Material(ball, 0.6, 0.5, 1, P3_ALL)
}
pub fn update() {
    if p3Tick == 90 { p3Kick(ball, 3.0, 0.0, 0.0) }
    p3Step()
}`,
      { bodies: 16 },
    ),
  )
  vm.exports.begin()
  const world = createWorld3()
  world.plane({})
  const ball = world.sphere({ position: [0, 4, 0], mass: 2, restitution: 0.5 })
  for (let tick = 0; tick < 200; tick++) {
    if (tick === 90) world.kick(ball, [3, 0, 0])
    world.step()
    vm.exports.update()
  }
  assert.equal(vm.exports.p3Print(), world.vm.exports.p3Print())
  assert.deepEqual(bindPhysics3(vm).position(ball), world.position(ball))
})
