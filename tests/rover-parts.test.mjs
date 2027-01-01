import test from 'node:test'
import assert from 'node:assert/strict'
import { models, bounds, kit3d, running } from '../web/rover-pack/parts/kit.mjs'
import { COURIER, places } from '../web/rover-pack/parts/mounts.mjs'
import { plan } from '../web/rover-pack/parts/plan.mjs'
import { cut, outline, room, skin } from '../web/rover-pack/parts/cradle.mjs'
import { wheel } from '../web/rover-pack/parts/tires.mjs'
import * as types from '../web/rover-pack/types.mjs'
import { parts } from '../web/rover-pack/parts.mjs'
import { marksOf } from '../web/rover-pack/damage.mjs'
import { Data, Paint, T } from './rover-parts-scene.mjs'
import { burnt, space } from './rover-parts-space.mjs'

const TIRES = 'road mud rain studs cobble terrain tracks winter slick balloon paddle spikes'.split(
  ' ',
)
const LEVELS = {
  ...{ turbine: 5, tank: 4, intake: 4, wing: 4, kit: 4, frame: 4 },
  ...{ nose: 4, shell: 4, lights: 4, lidar: 4 },
}
const bare = {
  tire: 'road',
  engine: 'electric',
  stage: 0,
  turbine: 0,
  tank: 0,
  intake: 0,
  gears: 0,
  springs: 0,
  wing: 0,
  kit: 0,
  frame: 0,
  nose: 0,
  shell: 0,
  lights: 0,
  lidar: 0,
}
const full = engine => ({
  ...bare,
  engine,
  stage: 3,
  turbine: 5,
  tank: 4,
  intake: 4,
  gears: 4,
  springs: 4,
  wing: 4,
  kit: 4,
  frame: 4,
  nose: 4,
  shell: 4,
  lights: 4,
  lidar: 4,
})
const ENGINES = ['electric', 'petrol', 'diesel', 'v8', 'v6', 'v10', 'v12']
// The kinds of rovers, as soon as that area is there.
const bodies = types.MOUNTS ? Object.values(types.MOUNTS) : [COURIER]

/** Builds that show every level of every line at least once. */
function* builds() {
  for (const [line, top] of Object.entries(LEVELS))
    for (let k = 1; k <= top; k++) yield { ...bare, turbine: 1, [line]: k }
  for (const engine of ENGINES)
    for (let stage = 0; stage < 4; stage++) yield { ...bare, engine, stage }
  for (const engine of ENGINES) yield full(engine)
}
const name = (b, m) =>
  m.id +
  ' ' +
  Object.entries(b)
    .filter(([, v]) => v && v !== 'road')
    .map(p => p.join(':'))
    .join(' ')
function* triangles(f) {
  const at = i => [f.p[i * 3], f.p[i * 3 + 1], f.p[i * 3 + 2]]
  for (const part of f.parts)
    for (let k = part.start; k < part.end; k += 3)
      yield [part, at(f.i[k]), at(f.i[k + 1]), at(f.i[k + 2])]
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]
/** Does the line from a to b go through the triangle? */
function crosses(a, b, [p, q, r]) {
  const d = sub(b, a)
  const [e, f] = [sub(q, p), sub(r, p)]
  const h = cross(d, f)
  const k = dot(e, h)
  if (Math.abs(k) < 1e-12) return false
  const s = sub(a, p)
  const u = dot(s, h) / k
  if (u < 0 || u > 1) return false
  const g = cross(s, e)
  const v = dot(d, g) / k
  if (v < 0 || u + v > 1) return false
  const t = dot(f, g) / k
  return t > 1e-4 && t < 1
}
/** How much of a rectangle one cannot see from the chase camera. */
function hidden(m, spots, eye) {
  const over = new Map()
  for (const spot of spots)
    for (const f of [m.body, m.lid])
      for (const [part, ...t] of triangles(f)) if (crosses(spot, eye, t)) over.set(spot, part.name)
  return over
}

test('every level of every line has sound models on every kind of rover', () => {
  for (const mounts of bodies)
    for (const b of builds())
      for (const detail of [0, 2]) {
        const m = models(b, detail, mounts)
        const names = [...m.body.parts, ...m.lid.parts].map(p => p.name)
        assert.equal(new Set(names).size, names.length, `${name(b, mounts)}: names twice`)
        for (const f of [m.body, m.lid]) {
          assert.ok(f.p.every(Number.isFinite) && f.n.every(Number.isFinite), name(b, mounts))
          assert.equal(f.p.length / 3, f.f.length / 4)
          assert.equal(f.uv.length / 2, f.p.length / 3)
          assert.ok(f.i.every(i => i < f.count))
          for (const p of f.parts) {
            assert.ok(p.title && p.line && p.mass > 0 && p.breaks > 0, p.name)
            const { min, max } = bounds({ position: f.p }, p)
            assert.ok(
              max.every((v, k) => v > min[k]),
              p.name,
            )
          }
        }
      }
})

test('fire needs a turbine, gas needs an engine with cylinders', () => {
  const holes = [0, 1, 2, 2, 4, 6].map(
    (_, turbine) => models({ ...bare, turbine }, 1).nozzles.length,
  )
  assert.deepEqual(holes, [0, 1, 2, 2, 4, 6])
  for (const engine of ENGINES)
    for (let stage = 0; stage < 4; stage++) {
      const m = models({ ...bare, engine, stage }, 1)
      assert.equal(m.pipes.length > 0, engine !== 'electric')
      assert.equal(m.nozzles.length, 0)
      for (const p of m.pipes) assert.ok(p.part, 'a pipe goes with its part')
    }
})

test('parts keep clear of the wheels, the road and the sensors', () => {
  for (const mounts of bodies)
    for (const b of builds()) {
      const m = models(b, 1, mounts)
      const { wheel, axles, mast } = mounts
      const bad = new Set()
      for (const f of [m.body, m.lid])
        for (const p of f.parts)
          for (let k = p.first; k < p.last; k++) {
            const [x, y, z] = f.p.slice(k * 3, k * 3 + 3)
            if (y < 0.045) bad.add(p.name + ' is too low')
            const inside = Math.abs(Math.abs(x) - wheel.x) < wheel.w + 0.004
            if (inside && axles.some(a => Math.hypot(y - wheel.y, z - a) < wheel.r + 0.005))
              bad.add(p.name + ' is in a wheel')
            // A lidar from the garage stands around the sensor of the body.
            if (
              p.line !== 'lidar' &&
              mast.r &&
              y > mast.y + 0.02 &&
              Math.hypot(x, z - mast.z) < mast.r
            )
              bad.add(p.name + ' is in the mast')
          }
      assert.deepEqual([...bad], [], name(b, mounts))
    }
})

test('the brake light and the plate can be seen from behind', () => {
  for (const mounts of bodies) {
    const { brake, rear } = mounts
    const p = places(mounts)
    const view = mounts.view ?? { back: 1, up: 0 }
    const eye = [0, 1.12 + view.up, 2.35 * view.back]
    const strip = [-0.8, -0.4, 0, 0.4, 0.8].map(k => [
      k * brake.w,
      (brake.y0 + brake.y1) / 2,
      Math.max(rear.z, p.tail((brake.y0 + brake.y1) / 2)) + 0.004,
    ])
    for (const b of builds()) {
      const m = models(b, 1, mounts)
      const over = hidden(m, strip, eye)
      assert.ok(over.size <= 1, `${name(b, mounts)}: ${[...over.values()]} over the brake light`)
      if (mounts.id !== 'courier') continue
      const at = p.onLid(plan(b, p).plate ?? 0.031)
      const plate = [-0.04, 0, 0.04].flatMap(x =>
        [0.02, 0.045].map(y => [x, at.y + y, at.z + 0.012]),
      )
      const gone = hidden(m, plate, eye)
      assert.ok(gone.size <= 1, `${name(b, mounts)}: ${[...gone.values()]} over the number`)
    }
  }
})

// Every level of a line together with every level of the others.
function* pairs() {
  const list = [
    ...ENGINES.flatMap(engine => [0, 1, 2, 3].map(stage => ({ engine, stage }))),
    ...Object.entries(LEVELS)
      .filter(([line]) => line !== 'shell') // only another look of the same walls
      .flatMap(([line, top]) => Array.from({ length: top }, (_, k) => ({ [line]: k + 1 }))),
  ]
  for (const [k, a] of list.entries())
    for (const b of list.slice(k)) {
      if (Object.keys(a)[0] === Object.keys(b)[0] && a !== b) continue
      const both = { ...bare, ...a, ...b }
      if ((both.tank || both.intake) && !both.turbine) both.turbine = 1
      yield both
    }
}
// What is bolted to what, or lies on it, and how many cubes of 5 mm they may share.
// Anything else may only touch.
const TOUCH = 75
const ON = [
  [/ × ribs$/, Infinity], // everything stands on it
  [/ × rails$/, 260],
  [/^coils × lips$/, 130], // side by side on a narrow lid
  [/^cradle × |^(rails|ribs) × lips$/, 700], // it carries them all, through the lips
  [/ × corner$/, 130],
  [/ × truss$/, 900],
  [/ × blower$/, 1700], // it sits on the engine
  [/^(engine|motor|motor-front|motor-back) × scoop$/, 170],
  [/^saddle × skirt$/, 999],
  [/^duct × armour-nose$/, 240],
  [/^canard × armour-nose$/, 90],
  [/^pod × armour-tail$/, 130],
  [/^saddle × armour-tail$/, 80],
  // The nose is a frame around the cooler, and the bars of light sit on the bull bar.
  [/^cooler × (nose|led)$/, 700],
  [/^bumper-front × (nose|led|chin|snout)$/, 450],
  [/^(nose|chin|snout) × led$/, 400],
  [/^splitter × nose$/, 200],
  [/^rails × scope$/, 110],
]
test('no two upgrades stand in each other, whatever they are combined with', () => {
  for (const mounts of bodies) {
    const shared = space()
    const bad = new Map()
    const see = b => {
      for (const [pair, n] of shared(models(b, 1, types.mounts({ kind: mounts.id, build: b })))) {
        const most = ON.find(([about]) => about.test(pair))?.[1] ?? TOUCH
        if (n > most && !(bad.get(pair)?.n > n)) bad.set(pair, { n, build: name(b, mounts) })
      }
    }
    // All pairs on the rover of every new player and on the shortest lids.
    if (['courier', 'rookie', 'goose'].includes(mounts.id)) for (const b of pairs()) see(b)
    for (const engine of ENGINES)
      for (let stage = 0; stage < 4; stage++) see({ ...full(engine), stage })
    assert.deepEqual([...bad], [], mounts.id)
  }
})

test('nothing hangs in front of a turbine or of an exhaust pipe', () => {
  for (const mounts of bodies)
    for (const engine of ENGINES)
      for (let stage = 0; stage < 4; stage++)
        for (const more of [{}, { wing: 4 }, { tank: 4, wing: 3 }, { intake: 3 }, full(engine)]) {
          const b = { ...bare, turbine: 5, ...more, engine, stage }
          assert.deepEqual(burnt(models(b, 1, mounts)), [], name(b, mounts))
        }
})

// ---- what stands on the frame of the rover, and the lid around it ----
/** Every engine with every wing and every scoop, with bottles and a cage too. */
function* tops() {
  for (const engine of ENGINES)
    for (let stage = 0; stage < 4; stage++)
      for (let wing = 0; wing <= 4; wing++)
        for (let intake = 0; intake <= 4; intake++)
          yield { ...bare, engine, stage, wing, intake, turbine: intake ? 1 : 0 }
  for (const engine of ENGINES)
    for (let tank = 1; tank <= 4; tank++) yield { ...full(engine), tank }
}
// A lidar stands on the lid of the two kinds without a mast.
const LIGHT = /^(scoop|lip|lips|coils|rails|ribs|cover|scope)(-|$)/
test('nothing heavy hangs on the lid, and fire comes from what stays', () => {
  for (const mounts of bodies)
    for (const b of tops()) {
      const m = models(b, 0, mounts)
      const what = name(b, mounts)
      for (const p of m.lid.parts) assert.match(p.name, LIGHT, what)
      if (m.body.plan.perched)
        assert.ok(!m.lid.parts.some(p => p.name === 'scoop'), what + ': a scoop on an engine')
      for (const h of [...m.nozzles, ...m.pipes]) assert.equal(h.lid, false, what)
      const heavy = b.wing > 1 || b.engine !== 'electric' || b.stage > 1 || b.intake === 4
      assert.equal(!!m.holes.length, !!(heavy || b.tank || b.frame === 4), what)
      if (!m.holes.length) {
        assert.equal(m.play, null, what)
        continue
      }
      // The frame reaches from the walls of the box to the floor and up to the lid.
      const frame = bounds(
        { position: m.body.p },
        m.body.parts.find(p => p.name === 'cradle'),
      )
      const box = room(places(mounts))
      assert.ok(frame.min[1] < box.floor + 0.012, what + ': legs')
      assert.ok(frame.min[0] < -box.w && frame.max[0] > box.w, what + ': bolted to the walls')
      assert.ok(frame.max[1] > skin(places(mounts), 0, m.holes[0].z) - 0.03, what + ': posts')
    }
})

test('a loose lid rattles around the engine, never through it', () => {
  for (const mounts of bodies) {
    const p = places(mounts)
    const [hy, hz] = mounts.id === 'courier' ? [0.58, -0.155] : mounts.hinge
    for (const b of tops()) {
      const m = models(b, 0, mounts)
      if (m.play === null) continue
      const what = name(b, mounts)
      assert.ok(m.play >= 0.012 && m.play <= 0.13, `${what}: ${m.play}`)
      const [c, s] = [Math.cos(m.play), Math.sin(m.play)]
      const free = (x, z) =>
        m.holes.some(h => Math.abs(x - h.x) < h.w + 0.003 && Math.abs(z - h.z) < h.l + 0.006)
      for (const part of m.body.parts) {
        if (!/^(engine|motor|exhaust|wing|bottle|rack|blower|scoop|cage)/.test(part.name)) continue
        for (let k = part.first; k < part.last; k++) {
          const [x, y, z] = m.body.p.slice(k * 3, k * 3 + 3)
          if (Math.abs(x) > p.lid.w || z < hz + 0.05 || z > p.lid.z1 - 0.01) continue
          if (y < skin(p, x, z) + 0.001 || free(x, z)) continue
          // The same place seen from the open lid.
          const [u, v] = [z - hz, y - hy]
          const [low, back] = [hy + v * c - u * s, hz + u * c + v * s]
          assert.ok(low > skin(p, x, back) - 0.003, `${what}: ${part.name} in the lid`)
        }
      }
    }
  }
})

test('openings in the lid are really open, and the number plate stays whole', () => {
  // A flat lid of 40 x 60 cm in strips, and a plate at the end.
  const [position, index] = [[], []]
  for (let k = 0; k < 6; k++) {
    const [a, b] = [-0.3 + k * 0.1, -0.2 + k * 0.1]
    const n = position.length / 3
    position.push(-0.2, 0, a, 0.2, 0, a, 0.2, 0, b, -0.2, 0, b)
    index.push(n, n + 2, n + 1, n, n + 3, n + 2)
  }
  const area = (p, i) => {
    let sum = 0
    for (let k = 0; k < i.length; k += 3) {
      const [a, b, c] = [0, 1, 2].map(q => p.slice(i[k + q] * 3, i[k + q] * 3 + 3))
      sum += Math.hypot(...cross(sub(b, a), sub(c, a))) / 2
    }
    return sum
  }
  const holes = [
    { x: 0, z: 0.05, w: 0.12, l: 0.14, r: 0.02 },
    { x: 0.16, z: -0.2, w: 0.01, l: 0.01, r: 0.006 },
  ]
  const size = holes.reduce((n, h) => n + 4 * h.w * h.l - 2 * h.r * h.r, 0)
  const made = cut({ position: [position, 3] }, index, 0, index.length, holes)
  assert.ok(Math.abs(area(made.lists.position, made.index) - (0.24 - size)) < 1e-9)
  for (const h of holes) assert.equal(outline(h).length, 8)
  const same = cut({ position: [position, 3] }, index, 0, index.length, [])
  assert.deepEqual(same.index.length, index.length)
  // On a rover: openings come with an engine and go with it.
  const mesh = new T.Mesh(new T.Geometry(), new Paint())
  mesh.geometry.setAttribute('position', new T.Attribute(new Float32Array(position), 3))
  mesh.geometry.setIndex(new T.Attribute(new Uint16Array(index), 1))
  mesh.geometry.userData.badgeStart = 30
  const kit = kit3d(T, { build: bare, body: new T.Group(), lid: mesh, material: new Paint() })
  const all = () => area([...mesh.geometry.attributes.position.array], mesh.geometry.index.array)
  assert.ok(Math.abs(all() - 0.24) < 1e-6)
  assert.equal(kit.play, null)
  kit.wear({ ...bare, engine: 'v8', stage: 2 })
  assert.ok(all() < 0.2 && kit.play > 0)
  const { badgeStart } = mesh.geometry.userData
  assert.equal(mesh.geometry.index.array.length - badgeStart, 6)
  kit.wear(bare)
  assert.ok(Math.abs(all() - 0.24) < 1e-6)
})

test('bigger wheels and longer springs turn free under every body kit', () => {
  for (const { id } of bodies)
    for (const [wheels, springs] of [
      [4, 0],
      [0, 4],
      [4, 4],
    ])
      for (const kit of [1, 2, 3, 4]) {
        const b = { ...full('diesel'), kit, wheels, springs }
        const { wheel, axles } = types.mounts({ kind: id, build: b })
        const m = models(b, 1, types.mounts({ kind: id, build: b }))
        for (const p of m.body.parts)
          for (let k = p.first; k < p.last; k++) {
            const [x, y, z] = m.body.p.slice(k * 3, k * 3 + 3)
            const inside = Math.abs(Math.abs(x) - wheel.x) < wheel.w + 0.002
            const off = Math.min(...axles.map(a => Math.hypot(y - wheel.y, z - a)))
            assert.ok(!inside || off > wheel.r + 0.001, `${p.name} in a wheel: ${name(b, { id })}`)
          }
      }
})

test('a full rover stays within its budget', () => {
  for (const engine of ENGINES) {
    const size = d => {
      const m = models(full(engine), d)
      return (m.body.i.length + m.lid.i.length) / 3
    }
    assert.ok(size(2) < 39000, `${engine}: ${size(2)} near`)
    assert.ok(size(1) < 20800, `${engine}: ${size(1)} on a phone`)
    assert.ok(size(0) < 9600, `${engine}: ${size(0)} far away`)
  }
})

// Rubber may not reach farther than the wheel of the simulation, 0.105 m; steel
// pins and needles stand out of it.
const REACH = { winter: 0.1125, studs: 0.1125, spikes: 0.116 }
const widest = (p, from = 0) => {
  let r = 0
  for (let k = from; k < p.length; k += 3) r = Math.max(r, Math.hypot(p[k], p[k + 2]))
  return r
}
/** How wide a wheel is at the height of its tread, without hub and rim. */
function broad(p) {
  let [a, b] = [9, -9]
  for (let k = 0; k < p.length; k += 3)
    if (Math.hypot(p[k], p[k + 2]) > 0.08) {
      a = Math.min(a, p[k + 1])
      b = Math.max(b, p[k + 1])
    }
  return b - a
}
test('twelve tires on five rims, none larger than the wheel of the simulation', () => {
  const accent = { c: [1, 0, 0], f: [0.4, 0, 0], region: 8 }
  const seen = new Set()
  for (const tire of TIRES)
    for (let wheels = 0; wheels < 5; wheels++)
      for (const detail of [0, 1, 2]) {
        const what = `${tire} ${wheels} ${detail}`
        const f = wheel(detail, { tire, wheels }, { accent })
        assert.ok(f.p.every(Number.isFinite) && f.n.every(Number.isFinite), what)
        const r = widest(f.p)
        const least = tire === 'tracks' ? 0.0925 : 0.0985
        assert.ok(r > least && r < (REACH[tire] ?? 0.1078), `${what}: ${r}`)
        for (let k = 0; k < f.p.length; k += 3)
          assert.ok(f.p[k + 1] > -0.0435 && f.p[k + 1] < 0.072, `${what}: ${f.p[k + 1]}`)
        for (let k = 3; k < f.f.length; k += 4) assert.equal(f.f[k], 4)
        assert.ok(f.i.length / 3 < [1150, 3100, 7000][detail], `${what}: ${f.i.length / 3}`)
        if (detail === 2) seen.add(f.p.length + ':' + f.i.length)
      }
  assert.ok(seen.size > 55, 'every pair is a model of its own')
})

test('one knows a tire by its width', () => {
  const wide = id => broad(wheel(2, { tire: id }, { rim: false }).p)
  assert.ok(wide('spikes') < 0.8 * wide('road'))
  for (const id of ['slick', 'balloon']) assert.ok(wide(id) > 1.2 * wide('road'), id)
})

test('the hub of the gears sits in every rim, and only one hub does', () => {
  for (let wheels = 0; wheels < 5; wheels++)
    for (let gears = 0; gears < 5; gears++) {
      const f = wheel(2, { tire: 'road', wheels, gears })
      let top = -9
      for (let k = 0; k < f.p.length; k += 3) top = Math.max(top, f.p[k + 1])
      assert.ok(top < 0.062, `${wheels} ${gears}: ${top}`)
    }
})

test('a leg reaches the hub and stays inside of the wheel', () => {
  for (const mounts of bodies)
    for (let springs = 1; springs < 5; springs++) {
      const l = running('leg', 1, { ...bare, springs, gears: springs }, mounts)
      let x = 0
      for (let k = 0; k < l.position.length; k += 3) x = Math.max(x, l.position[k])
      assert.ok(
        x > mounts.wheel.x - 0.06 && x < mounts.wheel.x - 0.02,
        `${mounts.id} ${springs}: ${x}`,
      )
    }
})

/** A rover in a scene without a screen, and what one can hear of it. */
function stand(build, { kind, hero = true, quality = 1, looks } = {}) {
  const scene = new T.Group()
  const camera = new T.Group()
  camera.position.set(0, 1, 2.6)
  const pack = { types: { mounts: types.mounts }, profile: { looks } }
  parts({ T, parts3d: { Data }, race: () => null, stage: () => ({ camera }) }, pack)
  const heard = []
  pack.parts.on(e => heard.push(e.kind))
  const loadout = { build, kind, skin: 0 }
  const [root, lid] = [new T.Group(), new T.Group()]
  root.userData ??= {} // as every group of the game has
  const wheels = {
    wheels: new T.Mesh(pack.tire(1, loadout)),
    struts: new T.Mesh(pack.leg(1, loadout) ?? new T.Geometry()),
  }
  root.add(lid, wheels.wheels, wheels.struts)
  scene.add(root)
  const material = new Paint()
  material.userData.rig = pack.rig()
  const kit = pack.fit({ root, lid, wheels, loadout, hero, quality, material, belts: null })
  const car = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, speed: 0, vx: 0, vy: 0, vz: 0, boost: 0 }
  car.wheels = Array.from({ length: 6 }, () => ({ load: 1, surface: 0 }))
  let time = 1
  const run = (seconds, change = {}) => {
    Object.assign(car, change)
    for (let k = 0; k < seconds * 60; k++) {
      time += 1 / 60
      car.yaw += 0.01
      car.vz = -car.speed
      kit.update(car, time)
    }
    const shown = {}
    scene.traverse(o => (shown[o.name] = o))
    return { fire: shown.Fire, rig: material.userData.rig, heard: heard.splice(0) }
  }
  return { kit, run, pack, scene }
}

test('every turbine lights, burns and goes out, frame by frame', () => {
  for (let turbine = 1; turbine < 6; turbine++)
    for (const kind of ['courier', 'barrow'])
      for (const how of [{}, { hero: false, quality: 0 }]) {
        const { run, kit } = stand({ ...bare, turbine }, { kind, ...how })
        assert.equal(run(0.5, { speed: 4 }).fire.visible, false)
        const lit = run(1, { boost: 1 })
        assert.deepEqual(lit.heard, ['ignite'])
        assert.ok(lit.fire.visible && lit.fire.count === kit.nozzles.length)
        assert.ok(lit.rig.flare.value.w > 0.5, 'the flame lights the back of the rover')
        const out = run(1.2, { boost: 0 })
        assert.equal(out.heard[0], 'burnout')
        assert.equal(out.fire.visible, false)
        assert.ok(run(3).rig.flare.value.w < 0.01)
      }
})

test('a torn nozzle can spit briefly without boost and goes quiet after repair', () => {
  const { kit, run } = stand({ ...bare, turbine: 3, engine: 'diesel', stage: 2 })
  const hit = marksOf({ hits: [[22, 37, 39, 180, 90, 0]] })
  kit.faults.inspect(hit, [])
  let bright = 0
  for (let i = 0; i < 100; i++) {
    const { fire } = run(1 / 60, { drive: 0.92, speed: 6 })
    if (!fire.visible) continue
    bright++
    const { x: port, y: power, z: single } = fire.material.uniforms.rupture.value
    assert.equal(single, 1)
    assert.ok(kit.nozzles[port - 1].x > 0)
    assert.ok(power > 0 && power <= 1)
  }
  assert.ok(bright > 1 && bright < 40)
  kit.faults.inspect(null)
  assert.equal(run(1, { drive: 1, speed: 6 }).fire.visible, false)
  kit.dispose()
})

test('no turbine, or a lost one: the turbo makes no fire', () => {
  const none = stand({ ...full('v8'), turbine: 0 })
  assert.deepEqual(
    none.run(1, { boost: 1 }).heard.filter(k => k !== 'pop'),
    [],
  )
  const { kit, run } = stand({ ...bare, turbine: 1 })
  assert.ok(run(0.5, { boost: 1 }).fire.visible)
  kit.hide('turbine-1')
  assert.equal(run(0.5).fire.visible, false)
  kit.mend()
  assert.ok(run(0.5).fire.visible)
})

test('engines run through a race, and parts change while it stands in the garage', () => {
  for (const engine of ENGINES)
    for (let stage = 0; stage < 4; stage++) {
      const { run, kit } = stand({ ...bare, engine, stage })
      run(1, { drive: 0 })
      run(2, { drive: 1, speed: 7 })
      const { rig } = run(1, { drive: 0, speed: 1 })
      assert.equal(rig.rig.value.z > 0, engine !== 'electric', 'a crank turns')
      kit.wear(full(engine), { show: 'turbine' })
      assert.ok(kit.live)
      kit.rev(1)
      kit.burn(true)
      assert.ok(run(1).fire.visible)
      kit.burn(false)
      kit.rev(0)
      run(2)
      kit.wear(bare)
      run(0.5)
      kit.dispose()
    }
})
