// Things that break and the damage of rovers: web/rover-pack/yard.mjs, wreck.mjs, props.mjs.
import assert from 'node:assert/strict'
import test from 'node:test'
import { KINDS, autoProps, prop, tidyProps, yardOf } from '../web/rover-pack/props.mjs'
import { ASLEEP, EVERY, GONE, yard } from '../web/rover-pack/yard.mjs'
import { PIECES, price, tidy, wreck } from '../web/rover-pack/wreck.mjs'
import { FLIERS, dents } from '../web/rover-pack/damage.mjs'
import { strike } from '../web/rover-pack/bangs.mjs'
import { winter } from '../web/rover-pack/winter.mjs'
import { tuned } from '../web/rover-pack/race.mjs'
import { withYard } from '../web/rover-pack/smash.mjs'
import { circuit } from '../web/rover-pack/course/index.mjs'
import { prepare } from '../web/rover-pack/course/pilot.mjs'

const LENGTH = 240
const ring = {
  id: 7,
  length: LENGTH,
  step: 1,
  theme: 'town',
  nodes: Array.from({ length: LENGTH }, (_, i) => ({ curve: i % 40 === 20 ? 0.12 : 0.03 })),
  boosts: [{ s: 60 }],
  features: [],
  sample(s, d = 0) {
    const a = (s / LENGTH) * Math.PI * 2
    const r = LENGTH / Math.PI / 2 - d
    return {
      x: -Math.cos(a) * r,
      y: 0,
      z: -Math.sin(a) * r,
      yaw: a,
      s,
      bank: 0,
      grade: 0,
      width: 2.4,
      surface: 0,
      curve: 0.03,
    }
  },
}

ring.nodes = ring.nodes.map((node, s) => ({ ...ring.sample(s), ...node }))

/** Rovers on rails: they keep a speed and lose it only through what they hit. */
function rails(speeds, track = ring, lanes = []) {
  const n = speeds.length
  const names =
    'x y z vx vy vz yaw yawRate speed slip s d progress boost stuck tipped finished place bump pitch roll'
      .split(' ')
      .map((name, k) => [name, k])
  const store = new Float32Array(names.length * n + n * 8 + 1)
  const body = Object.fromEntries(
    names.map(([name, k]) => [name, store.subarray(k * n, k * n + n)]),
  )
  let at = names.length * n
  const wheel = { load: store.subarray(at, (at += n * 6)) }
  const kit = { free: store.subarray(at, (at += n)), torque: store.subarray(at, (at += n)) }
  const clock = store.subarray(at)
  wheel.load.fill(1)
  const put = i => {
    const p = track.sample(((body.s[i] % track.length) + track.length) % track.length, body.d[i])
    body.x[i] = p.x
    body.y[i] = p.y
    body.z[i] = p.z
    body.yaw[i] = p.yaw
    body.vx[i] = Math.sin(p.yaw) * body.speed[i]
    body.vz[i] = -Math.cos(p.yaw) * body.speed[i]
  }
  for (let i = 0; i < n; i++) {
    body.speed[i] = speeds[i]
    body.d[i] = lanes[i] ?? 0
    body.s[i] = i * 3
    body.place[i] = i + 1
    put(i)
  }
  const cars = speeds.map((_, i) => {
    const car = { wheels: Array(6).fill({}) }
    for (const [name] of names) Object.defineProperty(car, name, { get: () => body[name][i] })
    return car
  })
  const race = {
    data: { body, wheel, kit },
    cars,
    inputs: speeds.map(() => ({ steer: 0, throttle: 1, brake: 0 })),
    get tick() {
      return clock[0]
    },
    step() {
      for (let i = 0; i < n; i++) {
        const v = Math.sqrt(body.vx[i] ** 2 + body.vz[i] ** 2)
        body.speed[i] = v + Math.min(0.02, speeds[i] - v)
        body.s[i] += body.speed[i] / 120
        body.progress[i] = body.s[i]
        put(i)
      }
      clock[0]++
    },
    save: () => new Uint8Array(store.slice().buffer),
    load(bytes) {
      store.set(new Float32Array(bytes.slice().buffer))
      return race
    },
  }
  return race
}

const start = (speeds, props, lanes, more = {}) =>
  withYard(
    tuned(rails(speeds, ring, lanes), ring, { turbo: false, wreck, props, damage: true, ...more }),
    yard(ring, props, { parts: FLIERS, rovers: speeds.length }),
  )
const go = (race, ticks) => {
  for (let k = 0; k < ticks; k++) race.step()
  return race
}
const line = [...Object.keys(KINDS)].map((kind, k) => prop(kind, 12 + k * 8, 0.2, 0.1 * k))

test('every kind of thing can be hit, comes to rest and stays there', () => {
  const props = tidyProps(line, ring)
  const race = start([8], props)
  go(race, 120 * 30)
  const { harm, yard: field } = race
  // A bush only shakes. All others are knocked over, broken or burst.
  for (const k of props.keys())
    assert.equal(harm.hitAt(k) > 0, props[k].kind !== 'bush', props[k].kind)
  assert.ok(field.count > 40, `${field.count} bodies`)
  const b = field.bodies
  let awake = 0
  for (let k = 0; k < field.count; k++) {
    const o = k * field.SIZE
    for (let c = 0; c < 13; c++) assert.ok(Number.isFinite(b[o + c]))
    if (b[o + 17] !== ASLEEP && b[o + 17] !== GONE) awake++
    if (b[o + 17] === ASLEEP) assert.ok(b[o + 1] > -0.05, 'nothing sinks into the road')
  }
  // The rover drives round again and may still push a few.
  assert.ok(awake < 6, `${awake} still move`)
  for (let k = 0; k < 240; k++) field.step([], race.tick + k * EVERY)
  const rest = Float32Array.from(b)
  for (let k = 0; k < 240; k++) field.step([], race.tick + (240 + k) * EVERY)
  assert.deepEqual(
    b.subarray(0, field.count * field.SIZE),
    rest.subarray(0, field.count * field.SIZE),
  )
})

test('a race repeats exactly, also from a snapshot in the middle', () => {
  const props = tidyProps(line, ring)
  const a = start([8, 7.4, 6], props, [0, 0.3, -0.2])
  const b = start([8, 7.4, 6], props, [0, 0.3, -0.2])
  go(a, 900)
  const half = a.save()
  go(a, 900)
  go(b, 1800)
  assert.deepEqual(a.save(), b.save())
  const c = start([8, 7.4, 6], props, [0, 0.3, -0.2])
  c.load(half)
  go(c, 900)
  assert.deepEqual(c.save(), a.save())
  assert.ok(half.length < 60000, `${half.length} bytes`)
})

test('light things cost next to nothing, a crate costs about eight percent', () => {
  const loss = kind => {
    const props = tidyProps([prop(kind, 6, 0)], ring)
    const race = start([8], props)
    let least = 8
    for (let k = 0; k < 200; k++) {
      race.step()
      least = Math.min(least, race.cars[0].speed)
    }
    return 1 - least / 8
  }
  for (const kind of ['cone', 'flag', 'bush', 'leaves']) assert.ok(loss(kind) < 0.02, kind)
  const crate = loss('crate')
  assert.ok(crate > 0.05 && crate < 0.11, `crate ${crate}`)
  for (const kind of Object.keys(KINDS)) assert.ok(loss(kind) < 0.16, kind)
})

test('automatic things stand at the edge, leave the middle free and are the same for all', () => {
  const list = autoProps(ring)
  assert.deepEqual(list, autoProps(ring))
  assert.ok(list.length > 24, `${list.length}`)
  for (const p of tidyProps(list, ring)) {
    const [w, l] = KINDS[p.kind].foot
    const across = (Math.abs(Math.cos(p.turn)) * w + Math.abs(Math.sin(p.turn)) * l) * p.scale
    assert.ok(Math.abs(p.d) - across > 1, `${p.kind} at ${p.d}`)
    assert.ok(Math.abs(p.d) + across < 2.45)
  }
  const track = winter()
  assert.ok(tidyProps(track.props, track).length > 10)
})

test('every circuit of the game has about thirty things or more, and all ways round stay free', () => {
  for (let id = 0; id < 50; id += 3) {
    const track = circuit(id)
    const list = yardOf(track)
    assert.ok(list.length >= 27 && list.length <= 60, `circuit ${id}: ${list.length} things`)
    assert.deepEqual(yardOf(track), list)
    // What the notes of the circuit name is still there.
    const same = p => q => q.s === p.s && q.d === p.d
    const own = tidyProps(track.props, track)
    for (const p of own) assert.ok(list.some(same(p)))
    const added = list.filter(p => !own.some(same(p)))
    for (const p of added)
      for (const way of prepare(track)) {
        const d = way.d[Math.floor(p.s / way.step) % way.count]
        assert.ok(Math.abs(p.d - d) > 0.4, `circuit ${id}: ${p.kind} at ${p.s.toFixed(1)}`)
      }
  }
  // A circuit that somebody made keeps exactly what was put there.
  const { fill, ...plan } = circuit(3).plan
  assert.ok(fill)
  const mine = { ...circuit(3), id: 1003, plan }
  assert.equal(yardOf(mine).length, tidyProps(mine.props, mine).length)
})

test('damage: a hard hit from the front dents the nose and takes off what is loose', () => {
  const race = start([0], [])
  const { harm } = race
  harm.test.blow(0, 100, 0.15, 0.3, -0.39, 0, 0, 1, 1.2)
  assert.deepEqual(harm.lost(0), [])
  assert.equal(harm.data(0).hits.length, 1)
  harm.test.blow(0, 300, 0.15, 0.3, -0.39, 0, 0, 1, 6.5)
  assert.ok(harm.lost(0).includes('pennant'))
  assert.ok(!harm.lost(0).includes('bumper'), 'the bumper is at the back')
  const feel = harm.feel(0)
  assert.ok(feel.pull > 0, 'hit on the right: pulls to the right')
  assert.ok(feel.top < 1 && feel.top >= 0.985)
  // The lost parts fly as bodies.
  go(race, 4)
  const flying = Array.from(
    { length: race.yard.count },
    (_, k) => race.yard.bodies[k * race.yard.SIZE + 16],
  )
  assert.ok(flying.some(owner => owner < 0))
})

test('damage: a landing on the roof costs the lidar, a scrape costs nothing', () => {
  const { harm } = start([0], [])
  harm.test.blow(0, 100, 0, 0.62, 0, 0, -1, 0, 5)
  assert.ok(harm.lost(0).includes('lidar'))
  const other = start([0], []).harm
  for (let k = 0; k < 40; k++) other.test.mark(0, 0, 0.27, 0.27, -0.3 + k * 0.01, -1, 0, 0, 8, 1)
  assert.deepEqual(other.lost(0), [])
  assert.equal(other.feel(0).pull, 0)
  assert.ok(other.data(0).hits.length < 6, 'one long scrape is a few marks')
})

test('damage: no part is lost without flying', () => {
  for (let speed = 1; speed < 30; speed += 0.5) {
    const { harm } = start([0], [], undefined, {
      parts: [[{ name: 'wing', breaks: 6, where: 'rear lid' }]],
    })
    harm.test.blow(0, 100, 0, 0.5, 0.38, 0, -0.3, -0.95, speed)
    const flew = harm.events().flatMap(e => (e.kind === 'part' ? [e.part] : []))
    assert.deepEqual(harm.lost(0).sort(), flew.sort(), `${speed} m/s`)
  }
})

test('saved damage comes back as it was, adds up and rubbish is thrown away', () => {
  const first = start([0], []).harm
  first.test.blow(0, 100, 0.2, 0.3, -0.39, -0.2, 0, 0.98, 5)
  const data = first.data(0)
  assert.deepEqual(tidy(JSON.parse(JSON.stringify(data))), data)
  const second = start([0], [], [], { worn: [data] }).harm
  assert.deepEqual(second.data(0), data)
  second.test.blow(0, 100, -0.27, 0.3, 0.1, 1, 0, 0, 3)
  assert.equal(second.data(0).hits.length, data.hits.length + 1)
  for (const bad of [null, 3, 'x', [], { hits: 'no' }, { hits: [[1]], lost: [4], bent: 'a' }])
    assert.equal(tidy(bad), null)
  assert.equal(tidy({ hits: Array(99).fill([900, NaN, 3, 700, 50, 7]) }).hits.length, 24)
  assert.equal(price(null).credits, 0)
  assert.ok(price(data).credits > 0 && price(data).lines.length > 0)
})

test('a hard hit shows from behind, and a loose part stays loose until Repair', () => {
  const first = start([0], []).harm
  first.test.blow(0, 100, 0.1, 0.3, -0.39, 0, 0, 1, 6.5)
  const saved = first.data(0)
  assert.ok(saved.loose[0] >= 10 && saved.loose[0] < 50, `lid ${saved.loose[0]}`)
  assert.ok(saved.loose[2] >= 10 && saved.loose[2] < 50, `lidar ${saved.loose[2]}`)
  assert.deepEqual(tidy(JSON.parse(JSON.stringify(saved))), saved)
  const next = start([0], [], [], { worn: [saved] }).harm
  assert.deepEqual(next.data(0), saved)
  assert.equal(next.stress(0, 0), Math.fround(saved.loose[0] / 100))
  // Against the clock a loose lid starts whole: it would cost air.
  const alone = start([0], [], [], { worn: [saved], sound: true }).harm
  assert.equal(alone.stress(0, 0), 0)
  assert.ok(alone.stress(0, 2) > 0)
  assert.equal(tidy({ hits: [], loose: [0, 'x', 0, -3, 0] }), null)
})

test('against the clock old dents only show', () => {
  const worn = [{ v: 1, hits: [[20, 30, -39, 0, 70, 0]], lost: ['lid'], bent: [0, 80, 0, 60] }]
  const { harm } = start([0], [], [], { worn, sound: true })
  const feel = harm.feel(0)
  assert.equal(feel.pull, 0)
  assert.equal(feel.top, 1)
  assert.equal(feel.drag, 1)
  assert.ok(harm.lost(0).includes('lid'))
  assert.equal(harm.data(0).hits.length, 1)
})

test('a race without things and damage is bit by bit the old one', () => {
  const plain = tuned(rails([8, 7]), ring, { turbo: true })
  const same = tuned(rails([8, 7]), ring, { turbo: true, wreck, props: [] })
  assert.equal(plain.harm, null)
  assert.equal(same.harm, null)
  assert.deepEqual(go(plain, 300).save(), go(same, 300).save())
})

test('the parts that fly are known to the rules, and every sound is clean', () => {
  for (const f of FLIERS) assert.ok(PIECES.includes(f.name) || f.take, f.name)
  for (const name of ['wood', 'snap', 'plastic', 'metal', 'card', 'ice', 'soft', 'leaf', 'hull']) {
    const a = strike(name, 1)
    let top = 0
    for (const v of a) top = Math.max(top, Math.abs(v))
    assert.ok(top > 0.5 && top <= 1, name)
    assert.ok(Math.abs(a[a.length - 1]) < 0.01, `${name} ends without a click`)
  }
})

/** Just enough of the drawing library for the hull of a rover: a closed box of twelve triangles. */
function hull(part = 'Chassis') {
  class Attribute {
    constructor(array, itemSize) {
      Object.assign(this, { array, itemSize, count: array.length / itemSize })
    }
    getComponent(i, c) {
      return this.array[i * this.itemSize + c]
    }
    updates = []
    clearUpdateRanges() {
      this.updates.length = 0
    }
    addUpdateRange(start, count) {
      assert.ok(
        start >= 0 && count >= 0 && start + count <= this.array.length,
        `upload ${start} + ${count} in an array of ${this.array.length}`,
      )
      this.updates.push([start, count])
    }
  }
  class Geometry {
    attributes = {}
    userData = {}
    drawRange = { start: 0, count: Infinity }
    setAttribute(name, a) {
      this.attributes[name] = a
    }
    setIndex(a) {
      this.index = a
    }
    setDrawRange(start, count) {
      this.drawRange = { start, count }
    }
    dispose() {}
  }
  class V3 {}
  const g = new Geometry()
  const at = []
  const out = []
  for (let k = 0; k < 8; k++) {
    const p = [k & 1 ? 0.25 : -0.25, k & 2 ? 0.55 : 0.18, k & 4 ? 0.4 : -0.4]
    at.push(...p)
    out.push(...[p[0], p[1] - 0.36, p[2]].map(v => Math.sign(v) / Math.sqrt(3)))
  }
  g.setAttribute('position', new Attribute(new Float32Array(at), 3))
  g.setAttribute('normal', new Attribute(new Float32Array(out), 3))
  const faces = ['0264', '1573', '0451', '2376', '0132', '4675']
  g.setIndex(
    new Attribute(
      new Uint16Array(
        faces
          .flatMap(f => [...f].map(Number))
          .flatMap((v, i, a) =>
            i % 4 ? [] : [a[i], a[i + 1], a[i + 2], a[i], a[i + 2], a[i + 3]],
          ),
      ),
      1,
    ),
  )
  const mesh = { geometry: g }
  const root = { getObjectByName: name => (name.startsWith(part) ? mesh : null) }
  const T = { Attribute, Geometry, V3, Quat: V3 }
  return { mesh, dents: more => dents({ T }, { root, update() {} }, { ready: true, ...more }) }
}

test('a hit on a low-detail lid uploads only its live vertices, including the last partial block', () => {
  const { mesh, dents } = hull('Hinged cover')
  const wear = dents({ quality: 0, hero: false })
  const { position, normal, hurt } = mesh.geometry.attributes
  assert.ok(position.count < 256)
  wear.wear({ v: 1, hits: [[25, 55, 40, 90, 80, 0]], lost: [], bent: [0, 0, 0, 0] })
  for (const attr of [position, normal, hurt]) {
    assert.ok(attr.updates.length > 0)
    assert.ok(attr.updates[0][1] > 0 && attr.updates[0][1] <= attr.array.length)
  }
})

test('a dent cuts the hull finer where it is, without gaps and within its room', () => {
  for (const [quality, hero, limit] of [
    [0, false, 900],
    [1, true, 8000],
  ]) {
    const { mesh, dents } = hull()
    const wear = dents({ quality, hero })
    const hits = []
    for (let k = 0; k < 14; k++) {
      hits.push([
        k % 2 ? 25 : -25,
        20 + k * 2,
        k * 6 - 40,
        k % 2 ? 90 : 270,
        20 + k * 5,
        k % 3 ? 0 : 1,
      ])
      wear.wear({ v: 1, hits, lost: [], bent: [0, 0, 0, 0] })
      const g = mesh.geometry
      const used = g.drawRange.count
      assert.ok(used / 3 <= 12 + limit)
      const edges = new Map()
      const index = g.index.array
      for (let i = 0; i < used; i += 3)
        for (let q = 0; q < 3; q++) {
          const key = index[i + q] + '-' + index[i + ((q + 1) % 3)]
          assert.ok(!edges.has(key), 'an edge used twice')
          edges.set(key, 1)
        }
      for (const key of edges.keys())
        assert.ok(edges.has(key.split('-').reverse().join('-')), 'a gap')
      const { position, hurt } = g.attributes
      assert.ok([...position.array].every(v => Math.abs(v) < 0.6))
      assert.ok([...hurt.array].every(v => v >= 0 && v <= 1))
    }
    assert.ok(mesh.geometry.drawRange.count > 3 * 100)
  }
})
