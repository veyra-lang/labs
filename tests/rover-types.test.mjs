import assert from 'node:assert/strict'
import test from 'node:test'
import * as api from '../web/rover-pack/kinds.mjs'
import { at as along, pieces } from '../web/rover-pack/kinds/belt.mjs'
import { FACES } from '../web/rover-pack/kinds/faces.mjs'
import { models } from '../web/rover-pack/kinds/models.mjs'
import { host, places } from '../web/rover-pack/places/types.mjs'

const { DEFAULT, KINDS, MOUNTS, SHELLS, chassis, kindOf, mounts, rivalKinds } = api
const ids = KINDS.map(k => k.id)

// A mesh builder with the calls of the one in the game. It keeps every corner in
// the frame of the rover, so that a test can ask where the parts of a body are.
class Matrix {
  constructor(m = [1, 0, 0, 0, 1, 0, 0, 0, 1], t = [0, 0, 0]) {
    this.m = m
    this.t = t
  }
  clone() {
    return new Matrix([...this.m], [...this.t])
  }
  turn([x, y, z]) {
    const { m } = this
    return [0, 3, 6].map(i => m[i] * x + m[i + 1] * y + m[i + 2] * z)
  }
  put(p) {
    return this.turn(p).map((v, i) => v + this.t[i])
  }
  times(o) {
    const m = [0, 1, 2].map(k => this.turn([o.m[k], o.m[k + 3], o.m[k + 6]]))
    return new Matrix(
      [0, 1, 2].flatMap(r => m.map(c => c[r])),
      this.put(o.t),
    )
  }
  invert() {
    const { m, t } = this
    const back = new Matrix([m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]])
    back.t = back.turn(t).map(v => -v)
    return back
  }
}
const euler = (x, y, z) => {
  const [a, b, c, d, e, f] = [x, y, z].flatMap(v => [Math.cos(v), Math.sin(v)])
  const rx = new Matrix([1, 0, 0, 0, a, -b, 0, b, a])
  const ry = new Matrix([c, 0, d, 0, 1, 0, -d, 0, c])
  return rx.times(ry).times(new Matrix([e, -f, 0, f, e, 0, 0, 0, 1]))
}
class Build {
  constructor(detail) {
    Object.assign(this, { detail, region: 0, ink: null, matrix: new Matrix() })
    Object.assign(this, { points: [], normals: [], colours: [], finishes: [], uv: [], indices: [] })
  }
  get count() {
    return this.points.length / 3
  }
  at(x, y, z, a, b, c, build) {
    const before = this.matrix
    const move = euler(a, b, c)
    move.t = [x, y, z]
    this.matrix = before.times(move)
    build()
    this.matrix = before
  }
  vertex(x, y, z, a, b, c, ink) {
    assert.ok(
      [x, y, z, a, b, c].every(Number.isFinite) && Array.isArray(ink),
      'numbers and a colour',
    )
    const p = this.matrix.put([x, y, z])
    this.points.push(...p)
    this.normals.push(...this.matrix.turn([a, b, c]))
    this.colours.push(...ink.slice(0, 3))
    this.finishes.push(...ink.slice(3, 6), this.region)
    if (this.ink) {
      const v = { x: p[0], y: p[1], z: p[2], clone: () => ({ ...v }) }
      v.clone = () => ({
        applyMatrix4: o => {
          const [i, j, k] = o.put(p)
          return { x: i, y: j, z: k }
        },
      })
      this.ink(this.uv, v)
    } else this.uv.push(-1, -1)
    return this.count - 1
  }
  quad(a, b, c, d) {
    this.indices.push(a, b, c, a, c, d)
  }
  band(a, b, n) {
    for (let i = 0; i < n; i++) this.quad(a + i, a + ((i + 1) % n), b + ((i + 1) % n), b + i)
  }
  cap(from, n) {
    for (let i = 1; i < n - 1; i++) this.indices.push(from, from + i, from + i + 1)
  }
  corners(list, ink) {
    const from = this.count
    for (const p of list) this.vertex(...p, 0, 1, 0, ink)
    for (let i = 0; i + 2 < list.length; i++)
      this.indices.push(from + i, from + i + 1, from + i + 2)
  }
  box(x, y, z, w, h, d, r, ink) {
    const s = [-0.5, 0.5]
    this.corners(
      s.flatMap(a => s.flatMap(b => s.map(c => [x + a * w, y + b * h, z + c * d]))),
      ink,
    )
  }
  block(x, y, z, w, h, d, ink) {
    this.box(x, y, z, w, h, d, 0, ink)
  }
  loft(rows, ink) {
    for (const [y, w, f, k] of rows)
      this.corners(
        [
          [-w / 2, y, f],
          [w / 2, y, f],
          [w / 2, y, k],
          [-w / 2, y, k],
        ],
        ink,
      )
  }
  lathe(rows, ink) {
    for (const [y, r] of rows)
      this.corners(
        [
          [r, y, 0],
          [0, y, r],
          [-r, y, 0],
          [0, y, -r],
        ],
        ink,
      )
  }
  disk(x, y, z, r, h, ink) {
    this.box(x, y, z, 2 * r, h, 2 * r, 0, ink)
  }
  rod(a, b, r, ink) {
    this.corners([a, b, [b[0], b[1] + r, b[2]]], ink)
  }
  geometry() {
    return this
  }
}
const spot = (b, x, y, z, r) => b.disk(x, y, z, r, r, [0, 0, 0, 0, 0, 0])
const tire = () => {
  const b = new Build(0)
  b.disk(0, 0, 0, 0.103, 0.074, [0, 0, 0, 0, 0, 0])
  const attributes = Object.fromEntries(
    Object.entries({
      position: b.points,
      normal: b.normals,
      color: b.colours,
      finish: b.finishes,
      uv: b.uv,
    }).map(([k, array]) => [k, { array }]),
  )
  return { mesh: { attributes, index: { array: b.indices }, scale() {}, dispose() {} } }
}
const ink = (hex, rough = 0.5, metal = 0, light = 0) => [
  ((hex >> 16) & 255) / 255,
  ((hex >> 8) & 255) / 255,
  (hex & 255) / 255,
  rough,
  metal,
  light,
]
const make = models({ Build, ink, lens: spot, bolt: spot, tire })
const box = (b, only = () => true) => {
  const out = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]
  for (let i = 0; i < b.count; i++) {
    if (!only(b.finishes[4 * i + 3], i)) continue
    for (let k = 0; k < 3; k++) {
      out[k] = Math.min(out[k], b.points[3 * i + k])
      out[k + 3] = Math.max(out[k + 3], b.points[3 * i + k])
    }
  }
  return out
}

test('nine kinds, the default first, each with a name of its own', () => {
  assert.equal(KINDS.length, 9)
  assert.equal(ids[0], DEFAULT)
  assert.equal(new Set(KINDS.map(k => k.name)).size, KINDS.length)
  const brands =
    /yandex|starship|kiwi|serve|coco|pinkbot|avride|amazon|foodora|uber|nvidia|postmates|robot\.com|dax/i
  for (const k of KINDS) {
    assert.match(k.name, /^[A-Z][a-z]+$/)
    assert.ok(k.text.length > 20 && k.text.length < 90, k.text)
    assert.doesNotMatch(k.id + k.name + k.text, brands)
  }
})

test('a loadout without a kind, or with an unknown one, is the default', () => {
  for (const loadout of [undefined, null, {}, { kind: 'x' }, { kind: 3 }, { kind: 'toString' }])
    assert.equal(kindOf(loadout), DEFAULT)
  assert.equal(kindOf({ kind: 'pebble' }), 'pebble')
  assert.equal(mounts({ kind: 'pip' }), MOUNTS.pip)
  assert.equal(mounts({}), MOUNTS[DEFAULT])
})

test('the places for the parts are complete and make sense on every kind', () => {
  for (const id of ids) {
    const m = MOUNTS[id]
    const near = (a, b, d, what) => assert.ok(Math.abs(a - b) <= d, `${id}: ${what} ${a} ${b}`)
    assert.ok(m.axles.length === 2 || m.axles.length === 3, id)
    assert.ok([...m.axles].every((z, i) => i === 0 || z > m.axles[i - 1]))
    near(m.axles[0] + m.axles.at(-1), 0, 1e-9, 'axles around the middle')
    near(m.wheel.y - m.wheel.r, 0.002, 1e-9, 'the wheels stand on the road')
    assert.ok(m.wheel.x + m.wheel.w <= 0.2741, id + ' is as wide as the others')
    assert.ok(m.wheel.r >= (m.track ? 0.07 : 0.09) && m.wheel.r <= 0.142, id)
    for (let i = 1; i < m.axles.length; i++)
      assert.ok(m.axles[i] - m.axles[i - 1] > 2 * m.wheel.r, id + ': the wheels do not touch')
    near(m.rear.z, m.hull.z1, 0.012, 'rear plate')
    assert.ok(m.rear.y1 <= m.brake.y0, id + ': the exhaust stays below the brake light')
    assert.ok(m.rear.w >= 0.07 && m.rear.y1 - m.rear.y0 > 0.1, id)
    assert.ok(m.lid.z1 - m.lid.z0 > 0.25 && m.lid.w >= 0.12, id + ': room on the lid')
    assert.ok(m.hinge[1] <= m.lid.z0 + 0.13 && m.hinge[0] >= m.hull.y1 - 0.01, id + ': hinge')
    assert.ok(m.cargo.y1 <= m.hull.y1 && m.cargo.w / 2 < m.hull.w, id + ': parcel')
    const [a, b] = [m.lid.bend(m.lid.y, m.lid.z0), m.lid.bend(m.lid.y, m.lid.z1)]
    assert.ok(a.length === 2 && b.every(Number.isFinite), id)
    assert.deepEqual(SHELLS[id], m.shell)
  }
})

test('the bodies are where the numbers say', () => {
  for (const id of ids.slice(1))
    for (const detail of [0, 2]) {
      const m = MOUNTS[id]
      const tub = make.tub(detail, id)
      const { b: lid, mark } = make.lid(detail, id)
      const walls = box(tub, r => r === 1)
      const say = `${id} ${detail} ${walls.map(v => v.toFixed(3))}`
      assert.ok(Math.abs(walls[3] - m.hull.w) < 0.012, say + ' width')
      assert.ok(Math.abs(walls[2] - m.hull.z0) < 0.02, say + ' nose')
      assert.ok(Math.abs(walls[5] - m.hull.z1) < 0.022, say + ' tail')
      assert.ok(walls[0] + walls[3] < 0.002, say + ' both sides alike')
      const top = box(lid, r => r === 2)
      assert.ok(top[1] > m.hull.y1 - 0.02 && top[2] < m.lid.z0 && top[5] >= m.lid.z1 - 0.01, id)
      // The lid is as high as the parts on it believe.
      for (const z of [m.lid.z0 + 0.03, m.lid.z1 - 0.03]) {
        const [y] = m.lid.bend(m.lid.y, z)
        let high = 0
        for (let i = 0; i < lid.count; i++)
          if (lid.finishes[4 * i + 3] === 2 && Math.abs(lid.points[3 * i + 2] - z) < 0.09)
            high = Math.max(high, lid.points[3 * i + 1])
        assert.ok(Math.abs(high - y) < 0.045, `${id}: lid ${high.toFixed(3)} at ${z}, not ${y}`)
      }
      assert.ok(mark > 0 && lid.indices.length > mark, id + ': the number plate is the last part')
      assert.ok(
        lid.finishes.some((r, i) => i % 4 === 3 && r === 3),
        id + ': plate',
      )
      assert.ok(
        tub.finishes.some((l, i) => i % 4 === 2 && l === -1),
        id + ': brake light',
      )
      assert.ok(
        tub.finishes.some((l, i) => i % 4 === 2 && l > 2),
        id + ': headlights',
      )
      const all = box(tub)
      assert.ok(
        all[1] > (m.track ? 0.02 : 0.06) && all[3] < 0.3 && all[5] < 0.45 && all[4] < 0.8,
        id + all,
      )
    }
})

test('a belt lies around its wheels and touches the road', () => {
  for (const id of ids) {
    const { track, wheel, axles } = MOUNTS[id]
    if (!track) continue
    const line = pieces(track)
    const long = line.at(-1).end
    const points = Array.from({ length: 400 }, (_, i) => along(line, (i / 400) * long))
    points.forEach(([z, y, nz, ny], i) => {
      assert.ok(Math.abs(Math.hypot(nz, ny) - 1) < 1e-9)
      for (const [cz, cy, r] of track)
        assert.ok((z - cz) * nz + (y - cy) * ny > r - 1e-6, 'no wheel sticks out')
      const next = points[(i + 1) % points.length]
      assert.ok(Math.hypot(next[0] - z, next[1] - y) < (long / 400) * 1.01, 'no jumps')
    })
    const low = Math.min(...points.map(p => p[1]))
    assert.ok(low > 0.004 && low < 0.012, 'the links are about a centimetre thick')
    assert.ok(points.some(p => p[0] < axles[0]) && wheel.r <= 0.08)
  }
})

test('the camera on the roof is above the lid and never inside a mast', () => {
  for (const id of ids) {
    const { seat, lid, mast } = MOUNTS[id]
    const [z, y] = seat
    const [top] = lid.bend(lid.y, Math.min(z, lid.z1))
    assert.ok(y > top + 0.09, id + ': above the lid')
    if (mast.r && mast.z > 0) assert.ok(z < mast.z - mast.r, id + ': in front of the mast')
  }
})

test('rovers far away cost much less', () => {
  for (const id of ids.slice(1)) {
    const size = detail => make.tub(detail, id).indices.length
    assert.ok(size(0) < size(2) * 0.6, id)
  }
})

test('wheels, legs and parcels of every kind can be built', () => {
  for (const id of ids.slice(1))
    for (const detail of [0, 1, 2, 3]) {
      const wheel = make.wheel(detail, id, {})
      assert.ok(wheel.indices.length > 36, id)
      assert.ok(make.leg(detail, id).count > 0)
      const m = MOUNTS[id]
      const parcel = box(make.parcel(detail, id))
      assert.ok(parcel[3] < m.hull.w && parcel[4] < m.hull.y1 + 0.02, id)
    }
  assert.equal(make.rim(1, DEFAULT), null)
})

test('faces are numbered as the shader knows them', () => {
  for (const [id, style] of [
    ['pip', 1],
    ['barrow', 2],
    ['cupid', 5],
    ['goose', 3],
  ]) {
    const b = make.tub(1, id)
    const seen = new Set()
    for (let i = 0; i < b.count; i++)
      if (b.finishes[4 * i + 3] === 19) {
        seen.add(b.finishes[4 * i + 2])
        assert.ok(Math.abs(b.uv[2 * i]) <= 1.001 && Math.abs(b.uv[2 * i + 1]) <= 1.001, id)
      }
    assert.deepEqual([...seen], [style], id)
  }
  assert.match(FACES, /style==1/)
  assert.match(FACES, /style==2/)
})

test('what the simulation gets fits its limits', () => {
  for (const id of ids) {
    const c = chassis({ kind: id })
    assert.equal(c.wheels.length, 2 * MOUNTS[id].axles.length)
    assert.ok(c.wheels.length >= 4 && c.wheels.length <= 8)
    assert.ok(c.radius >= 0.07 && c.radius < 0.16, id)
    assert.ok(c.mass > 20 && c.mass < 32 && c.agile > 0.9 && c.agile < 1.2, id)
    assert.ok(c.body.wide <= 0.2741 && c.body.low >= 0.045 && c.body.high > c.body.low, id)
  }
  assert.deepEqual(chassis({}).wheels.length, 6)
  assert.equal(chassis({}).radius, 0.105)
})

test('every step of wheels and springs lifts the body and fits the simulation', () => {
  for (const kind of ids) {
    let last = null
    for (let k = 0; k <= 4; k++) {
      const loadout = { kind, build: { wheels: k, springs: k } }
      const m = mounts(loadout)
      const c = chassis(loadout)
      const up = m.up ?? 0
      // A new rover is what it always was.
      if (!k) assert.deepEqual(c, chassis({ kind }))
      assert.ok(c.radius <= 0.16 && c.body.low <= 0.36 && c.body.high <= 1, `${kind} ${k}`)
      // The wheel stands on the road, wherever the body is.
      assert.ok(Math.abs(m.wheel.y + up - m.wheel.r - 0.002) < 1e-9, `${kind} ${k}`)
      // Wheels behind each other do not touch.
      const gaps = m.axles.slice(1).map((z, i) => z - m.axles[i])
      if (!m.track) assert.ok(Math.min(...gaps) > 2 * m.wheel.r + 0.008, `${kind} ${k}`)
      if (last) {
        assert.ok(up > last.up + 0.012, `${kind} ${k} stands higher`)
        if (!m.track) assert.ok(m.wheel.r > last.r, `${kind} ${k} has bigger wheels`)
      }
      last = { up, r: m.wheel.r }
    }
    assert.ok(last.up > 0.1, `${kind}: ${last.up}`)
  }
})

test('two in three bots are Couriers, with varied models, liveries and stable replays', () => {
  for (const mine of ids)
    for (let seed = 0; seed < 40; seed++) {
      const field = rivalKinds(5, seed, { kind: mine, skin: seed % 8 })
      assert.equal(field.filter(r => r.kind === 'courier').length, 3)
      assert.equal(new Set(field.map(r => r.kind)).size, 3)
      for (const n of [1, 2, 3, 4, 5, 7, 20, 29, 30, 100, 200]) {
        const field = rivalKinds(n, seed, { kind: mine })
        assert.equal(field.filter(r => r.kind === DEFAULT).length, Math.round((n * 2) / 3))
        if (n >= 30) assert.equal(new Set(field.map(r => r.kind)).size, ids.length)
      }
      assert.equal(new Set([seed % 8, ...field.map(r => r.skin)]).size, 6, 'and of other colours')
      assert.deepEqual(field, rivalKinds(5, seed, { kind: mine, skin: seed % 8 }))
    }
  const seen = new Set()
  for (let seed = 0; seed < 60; seed++)
    seen.add(
      rivalKinds(5, seed)
        .map(r => r.kind)
        .join(),
    )
  assert.ok(seen.size > 40, 'another race, other rivals')
  assert.equal(rivalKinds(11, 3).length, 11, 'more rivals than kinds')
})

test('the places have names and change something', () => {
  assert.equal(new Set(places.map(p => p[0])).size, places.length)
  for (const [name, before, after] of places) assert.ok(name && before && before !== after, name)
  assert.match(host, /^types3d:\{.*\},$/)
})

test('the number on the side has a flat field without the foot of the pennant', () => {
  for (const { id } of KINDS) {
    if (id === 'courier') continue
    const { hull, shell, pennant } = MOUNTS[id]
    const [from, to] = shell.free
    assert.ok(from > hull.z0 && to < hull.z1 - 0.02, id + ' stays off the round corners')
    // The largest number of the liveries at 80 %: 222 mm long, up to 463 mm high.
    const scale = (shell.z[1] - shell.z[0]) / 0.758
    const long = 0.222 * scale
    assert.ok(to - from > long, id + ' has room')
    const high = shell.y[0] + ((0.463 - 0.2) * (shell.y[1] - shell.y[0])) / 0.398
    const [x, y, z] = pennant
    const off =
      Math.abs(x) < hull.w * 0.5 || y - 0.02 > high || z + 0.01 < to - long || z - 0.01 > to
    assert.ok(off, `the pennant of ${id} at ${z} stands on the number`)
  }
})
