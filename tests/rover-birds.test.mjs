import assert from 'node:assert/strict'
import test from 'node:test'
import { gather, watch } from '../web/rover-pack/birds/flock.mjs'
import { LANDING, body, course } from '../web/rover-pack/birds/shader.mjs'
import { farShape, joints, pecking, plumage } from '../web/rover-pack/birds/shape.mjs'
import { SPECIES, above, species } from '../web/rover-pack/birds/species.mjs'
import { circuit } from '../web/rover-pack/course/index.mjs'
import { KINDS } from '../web/rover-pack/props.mjs'
import { things } from '../web/rover-pack/rules.mjs'

/** Enough of the engine to build a shape without a browser. */
const engine = {
  Color: class {
    set(hex) {
      assert.ok(Number.isInteger(hex) && hex >= 0 && hex <= 0xffffff, 'a colour')
      Object.assign(this, {
        r: (hex >> 16) / 255,
        g: ((hex >> 8) & 255) / 255,
        b: (hex & 255) / 255,
      })
      return this
    }
  },
  Attribute: class {
    constructor(array, size) {
      Object.assign(this, { array, size })
    }
  },
  Geometry: class {
    attributes = {}
    setAttribute(name, value) {
      this.attributes[name] = value
    }
    setIndex(index) {
      this.index = index
    }
  },
}
const dice = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647
const island = (track, verge = () => 'planter') => ({
  track,
  quality: 2,
  covered: () => false,
  verge,
  edge(s, side, out, up) {
    const p = track.sample(s, side * (track.sample(s).width + out))
    return { x: p.x, y: p.y + up, z: p.z }
  },
})
const span = (list, axis) => {
  let [a, b] = [1e9, -1e9]
  for (let k = axis; k < list.length; k += 3) [a, b] = [Math.min(a, list[k]), Math.max(b, list[k])]
  return [a, b]
}

test('every kind of bird has a body of its own size, open and closed', () => {
  for (const kind of Object.values(SPECIES))
    for (const fine of [1, 0]) {
      const g = plumage(engine, kind, fine)
      const triangles = g.index.array.length / 3
      assert.ok(triangles < (fine ? 1450 : 320), `${kind.name}: ${triangles}`)
      for (const [name, a] of Object.entries(g.attributes)) {
        assert.ok(a.array.every(Number.isFinite), `${kind.name}: ${name}`)
        assert.equal(a.array.length / a.size, g.attributes.position.array.length / 3)
      }
      for (const v of ['normal', 'foldNormal'].flatMap(n => [...lengths(g.attributes[n].array)]))
        assert.ok(Math.abs(v - 1) < 1e-3)
      const { position, fold } = g.attributes
      const [tail, beak] = span(fold.array, 2)
      const long = beak - tail
      assert.ok(long > kind.long * 0.85 && long < kind.long * 1.4, `${kind.name} is ${long} m long`)
      // The open wings are much wider than the closed ones, and both sides are the same.
      const [left, right] = span(position.array, 0)
      assert.ok(Math.abs(left + right) < 1e-4 && right - left > kind.long * 1.5, kind.name)
      const shut = span(fold.array, 0)
      assert.ok(shut[1] - shut[0] < kind.long * 0.55, kind.name)
    }
  assert.ok(SPECIES.sparrow.long < 0.2 && SPECIES.pigeon.long < 0.4)
  for (const name of ['swift', 'gull', 'buzzard'])
    assert.ok(farShape(engine, name).index.array.length / 3 < 110)
})

function* lengths(list) {
  for (let k = 0; k < list.length; k += 3) yield Math.hypot(list[k], list[k + 1], list[k + 2])
}

test('a bird that picks something up touches the ground with its beak', () => {
  for (const kind of Object.values(SPECIES)) {
    const turns = pecking(kind)
    assert.ok(turns.every(Number.isFinite))
    assert.ok(turns[1] > -1.9 && turns[1] < 0.5, `${kind.name}: the neck turns by ${turns[1]}`)
  }
})

test('the shader has a place for every joint and no number that is not one', () => {
  for (const kind of Object.values(SPECIES)) {
    const code = course(kind, 4) + body(kind, joints(kind))
    assert.doesNotMatch(code, /NaN|undefined|Infinity|\[object/)
    let deep = 0
    for (const c of code) deep += (c === '{') - (c === '}')
    assert.equal(deep, 0)
  }
})

test('the kind of bird fits the place', () => {
  const at = (region, theme) => species({ region, theme }).name
  assert.equal(at(0, 'park'), 'pigeon')
  assert.equal(at(0, 'pier'), 'gull')
  assert.equal(at(1, 'beach'), 'gull')
  assert.equal(at(1, 'pit'), 'dove')
  assert.equal(at(2, 'forest'), 'crow')
  assert.equal(at(3, 'lights'), 'bullfinch')
  assert.equal(at(3, 'slush'), 'sparrow')
  assert.equal(at(4, 'market'), 'pigeon')
  assert.equal(at(5, 'fair'), 'bullfinch')
  assert.equal(species({}).name, 'pigeon')
  assert.equal(above({ region: 0, theme: 'park' })[0], 'swift')
  assert.equal(above({ region: 1, theme: 'beach' })[0], 'gull')
  assert.equal(above({ region: 4, theme: 'tunnel' }), null)
})

test('birds stand on free ground, apart from each other, and some sit on the wall', () => {
  let walls = 0
  for (const id of [0, 1, 3, 11, 20, 30, 34, 41, 45]) {
    const track = circuit(id)
    const kind = species(track)
    const { flocks, sitting } = gather(island(track), kind, dice(id * 977 + 31))
    assert.deepEqual(
      gather(island(track), kind, dice(id * 977 + 31)).sitting.map(b => b.p.x),
      sitting.map(b => b.p.x),
    )
    assert.ok(flocks.length <= 4 && sitting.length >= flocks.length * 4, track.name)
    // Behind the line there is room for the grid of 30 rovers.
    for (const f of flocks) assert.ok(f.s >= 9 && f.s <= track.length - 26, track.name)
    for (const [k, b] of sitting.entries()) {
      walls += b.seat
      assert.ok([b.p.x, b.p.y, b.p.z, ...b.lay].every(Number.isFinite))
      for (const o of sitting.slice(k + 1))
        assert.ok(Math.hypot(o.p.x - b.p.x, o.p.z - b.p.z) >= kind.apart, `${track.name}: ${k}`)
      if (b.seat) continue
      for (const p of things(track)) {
        const at = track.sample(p.s, p.d)
        const far = Math.hypot(at.x - b.p.x, at.z - b.p.z)
        assert.ok(far > Math.max(...KINDS[p.kind].foot) * p.scale, `${track.name}: ${p.kind}`)
      }
      for (const o of track.solids ?? []) {
        const [x, z] = [b.p.x - o.x, b.p.z - o.z]
        const [c, e] = [Math.cos(o.yaw), Math.sin(o.yaw)]
        assert.ok(Math.abs(x * c + z * e) > o.hx || Math.abs(z * c - x * e) > o.hz, track.name)
      }
    }
  }
  assert.ok(walls > 10)
  assert.equal(
    gather(island({ ...circuit(27), theme: 'tunnel' }), SPECIES.crow, dice(1)).sitting.length,
    0,
  )
})

const rover = (x, speed = 6) => ({ x, z: 0, yaw: 0, speed })
const one = () => ({ x: 0, y: 0, z: 0, gone: 0, land: 0, stop: 0 })

test('a flock leaves before a rover, comes back when nobody is near, and a film may run backwards', () => {
  const flock = one()
  const [flight, heed] = [new Array(16).fill(0), new Array(16).fill(0)]
  const update = watch([flock], flight, heed)
  update([rover(20)], 1)
  assert.deepEqual(flight.slice(0, 4), [0, 0, 0, 0])
  assert.deepEqual(heed.slice(0, 4), [20, 0, 1, 0])
  update([rover(4, 0)], 1.5)
  assert.equal(flight[0], 0, 'a rover that stands frightens nobody')
  update([rover(5)], 2)
  assert.deepEqual(flight.slice(0, 4), [2, 5, 0, 0])
  // The same moment again and again: nothing changes.
  const seen = [...flight]
  for (let k = 0; k < 5; k++) update([rover(5)], 2)
  assert.deepEqual(flight, seen)
  update([rover(60)], 10)
  assert.equal(flight[3], 0, 'they circle first')
  update([rover(20)], 16)
  assert.equal(flight[3], 0, 'somebody is near')
  update([rover(60)], 17)
  assert.equal(flight[3], 17)
  // A rover comes while they land: they stay in the air.
  update([rover(10)], 20)
  assert.equal(heed[3], 20)
  // Backwards.
  update([rover(60)], 19)
  assert.deepEqual([flight[0], flight[3], heed[3]], [2, 17, 0])
  update([rover(20)], 16.5)
  assert.deepEqual([flight[0], flight[3]], [2, 0])
  update([rover(60)], 1)
  assert.deepEqual([flight[0], flight[3]], [0, 0])
  // Down again, and the next rover frightens them once more.
  update([rover(5)], 2)
  update([rover(60)], 17)
  update([rover(5)], 17 + LANDING + 0.1)
  assert.deepEqual([flight[0], flight[3]], [17 + LANDING + 0.1, 0])
})

test('no bird is hit: each one is in the air or beside the way when a rover arrives', () => {
  for (const kind of Object.values(SPECIES))
    for (const speed of [2, 4, 6, 8, 10, 12, 14, 16]) {
      const flock = one()
      const flight = new Array(16).fill(0)
      const update = watch([flock], flight, new Array(16).fill(0))
      let x = -30
      let t = 0
      while (!flock.gone) update([rover((x += speed / 120), speed)], (t += 1 / 120))
      // Birds ahead of the middle of the flock are the first in the way.
      for (const at of [-1.8, -1, 0, 1, 1.8]) {
        const wait =
          0.12 + Math.max(0, Math.min(0.6, (Math.abs(at - x) - Math.abs(x) + 1.7) * 0.1)) + 0.16
        const { climb, speed: fly } = kind.fly
        for (let a = 0; a < 3; a += 1 / 60) {
          const air = Math.max(0, a - wait)
          const run = fly * 0.92 * (air - 0.42 * (1 - Math.exp(-air / 0.42)))
          // The bird that turns the least from the way of the rover.
          const ahead = at + run * Math.cos(1.15) - (x + speed * a)
          const beside = run * Math.sin(0.3)
          const up = climb * (air - 0.1 * (1 - Math.exp(-air / 0.1)))
          if (Math.abs(ahead) < 0.45 && beside < 0.35)
            assert.ok(up > 0.62, `${kind.name} at ${speed} m/s: ${up.toFixed(2)} m high`)
        }
      }
    }
})
