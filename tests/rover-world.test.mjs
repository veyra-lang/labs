import assert from 'node:assert/strict'
import { existsSync, statSync } from 'node:fs'
import test from 'node:test'
import { braking, jumps } from '../web/rover-pack/course/bends.mjs'
import { circuit } from '../web/rover-pack/course/index.mjs'
import { prepare } from '../web/rover-pack/course/pilot.mjs'
import { birdShape, crowd, parkedShape, places } from '../web/rover-pack/crowd.mjs'
import { bagShape, kefirShape } from '../web/rover-pack/goods.mjs'
import { ferry } from '../web/rover-pack/motion.mjs'
import { WEAR, dogShape, dressed, personShape } from '../web/rover-pack/people.mjs'
import { dress } from '../web/rover-pack/walls.mjs'
import { KINDS, arrows } from '../web/rover-pack/props.mjs'
import { layout } from '../web/rover-pack/race.mjs'
import { bends } from '../web/rover-pack/signs.mjs'
import { ICE, SNOW, STONE, WINTER, WOOD, winter } from '../web/rover-pack/winter.mjs'

const track = winter()
const gap = (a, b) => {
  const d = Math.abs(a - b) % track.length
  return Math.min(d, track.length - d)
}

/** Enough of the engine to build a shape without a browser. */
const engine = {
  Color: class {
    set(hex) {
      this.r = (hex >> 16) / 255
      this.g = ((hex >> 8) & 255) / 255
      this.b = (hex & 255) / 255
      return this
    }
  },
  Attribute: class {
    constructor(array, size) {
      this.array = array
      this.size = size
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

test('circuit 51 is a closed smooth road that a race server can import', () => {
  assert.equal(winter(), track)
  assert.equal(track.id, 50)
  assert.equal(track.name, WINTER.name)
  assert.ok(track.nodes.length <= 1536)
  assert.ok(track.length > 280 && track.length < 360, `length ${track.length}`)
  const { nodes, step } = track
  nodes.forEach((a, k) => {
    const b = nodes[(k + 1) % nodes.length]
    assert.ok(Math.abs(Math.hypot(b.x - a.x, b.z - a.z) - step) < 0.03, `step at ${k}`)
    // The inside of a bend never folds over.
    assert.ok(a.width * Math.abs(a.curve) < 0.85, `fold at ${a.s}`)
    assert.ok(a.width >= 2.2 && a.width <= 5.1, `width ${a.width} at ${a.s}`)
    assert.ok(Math.abs(a.floor - b.floor) / step < 0.24, `slope at ${a.s}`)
    for (const key of ['x', 'y', 'z', 'yaw', 'curve', 'bank', 'grade'])
      assert.ok(Number.isFinite(a[key]), key)
  })
})

test('parts of the road that are far apart along the lap do not touch', () => {
  const { nodes } = track
  for (let a = 0; a < nodes.length; a += 6)
    for (let b = a + 6; b < nodes.length; b += 6) {
      if (gap(nodes[a].s, nodes[b].s) < 30) continue
      const far = Math.hypot(nodes[a].x - nodes[b].x, nodes[a].z - nodes[b].z)
      assert.ok(far > nodes[a].width + nodes[b].width + 4, `${nodes[a].s} and ${nodes[b].s}`)
    }
})

test('the lake is ice with planks beside it, the town is stone, the rest is snow', () => {
  const { marks, planks } = track
  const at = (s, d = 0) => track.sample(s, d).surface
  assert.equal(at(marks.lake + 20), ICE)
  const s = (planks.from + planks.to) / 2
  const lane = (planks.inner + planks.outer) / 2 - track.sample(s).width
  assert.equal(at(s, lane), WOOD)
  assert.equal(at(s, 0), ICE)
  assert.equal(at(marks.climb + 6), SNOW)
  const town = Array.from({ length: 80 }, (_, k) => at(marks.town + k * 0.5))
  assert.ok(town.filter(x => x === STONE).length > 40)
})

test('goods stand on the road, apart from each other and in fixed places', () => {
  const items = layout(track)
  assert.deepEqual(items, layout(track))
  assert.equal(items.filter(i => i.kind === 'nut').length, 3)
  assert.ok(items.filter(i => i.kind === 'cell').length % 4 === 0)
  for (const [k, item] of items.entries()) {
    const { width } = track.sample(item.s)
    assert.ok(Math.abs(item.d) <= width - 0.3, `item ${k} leaves the road`)
    for (const other of items.slice(k + 1))
      assert.ok(gap(item.s, other.s) > 0.9 || Math.abs(item.d - other.d) > 0.9)
  }
  assert.equal(layout(track, { nuts: false }).filter(i => i.kind === 'nut').length, 0)
  assert.equal(layout(track, { cells: false }).filter(i => i.kind === 'cell').length, 0)
})

test('things that break leave the middle of the road free', () => {
  assert.equal(track.autoProps, false)
  assert.ok(track.props.length > 25 && track.props.length <= 150)
  for (const prop of track.props) {
    const { width } = track.sample(prop.s)
    assert.ok(Math.abs(prop.d) > width - 0.8, `${prop.kind} at ${prop.s} is in the way`)
    assert.ok(prop.scale >= 0.6 && prop.scale <= 1.6)
  }
})

test('a bag and a bottle are closed shapes of the right size with a print', () => {
  for (const [shape, tall, wide, most] of [
    [bagShape, 0.66, 0.6, 2600],
    [kefirShape, 0.56, 0.2, 1200],
  ])
    for (const fine of [true, false]) {
      const { attributes, index } = shape(engine, fine)
      const at = attributes.position.array
      const size = q => {
        const list = at.filter((_, k) => k % 3 === q)
        return [Math.min(...list), Math.max(...list)]
      }
      const [low, high] = size(1)
      assert.ok(low > -0.01 && Math.abs(high - tall) < 0.06, `height ${high}`)
      const [left, right] = size(0)
      assert.ok(right - left < wide, `width ${right - left}`)
      assert.ok(index.array.length / 3 < (fine ? most : most / 2))
      for (const { array } of Object.values(attributes)) assert.ok(array.every(Number.isFinite))
      const { array: normal } = attributes.normal
      for (let k = 0; k < normal.length; k += 3)
        assert.ok(Math.abs(Math.hypot(normal[k], normal[k + 1], normal[k + 2]) - 1) < 1e-3)
      assert.ok(attributes.uv.array.every(v => v >= 0 && v <= 1))
      assert.ok(Math.max(...index.array) < at.length / 3)
    }
})

test('the scout picture of circuit 51 exists and is small', t => {
  const file = new URL('../web/rover-pack/files/scout-50.jpg', import.meta.url)
  if (!existsSync(file)) return t.skip('not rendered yet')
  assert.ok(statSync(file).size < 240e3)
})

/** What must be true of the boards and the people of any circuit. */
function checkBoards(t) {
  const boards = bends(t)
  assert.ok(boards.length <= 4, `${t.name}: ${boards.length} boards`)
  boards.forEach((b, k) => {
    assert.ok(b.arrows >= 1 && b.arrows <= 3)
    assert.ok(b.s > 0 && b.s < t.length)
    if (k) assert.ok(b.s > boards[k - 1].s, 'in the order of the lap')
    // It stands outside: a rover that goes straight on meets it.
    assert.equal(b.side, -b.way)
  })
  const spots = places(t)
  assert.equal(spots.length, 3, `${t.name}: people at three places`)
  for (const a of spots)
    for (const b of spots) {
      const d = Math.abs(a.s - b.s) % t.length
      if (a !== b) assert.ok(Math.min(d, t.length - d) > 15, `${t.name}: places are apart`)
    }
}

test('circuit 51 has few boards, only at hard bends, and people at three places', () =>
  checkBoards(track))

test('every circuit has boards at the bends that ask for the hardest brake', () => {
  for (let id = 0; id < 50; id++) {
    const t = circuit(id)
    checkBoards(t)
    const need = braking(t)
    const boards = bends(t)
    assert.ok(need.length && boards.length, `${t.name} has no board`)
    // The hardest one always, and as many as fit.
    assert.ok(
      boards.some(b => b.from === need[0].from),
      `${t.name}: no board at the hardest bend`,
    )
    assert.ok(boards.length >= Math.min(need.length, 4) - 2, `${t.name}: ${boards.length} boards`)
    for (const b of need) assert.ok(b.allow < b.arrive * 0.86 && b.arrive < 10.1)
  }
})

test('small arrows stand at the edge, away from the lines, the elements and the shopping', () => {
  let many = 0
  for (let id = 0; id < 50; id++) {
    const t = circuit(id)
    const list = arrows(t, t.props)
    assert.deepEqual(list, arrows(t, t.props), 'the same for all')
    many += list.length
    assert.ok(list.length <= 8)
    for (const p of list) {
      const at = t.sample(p.s)
      const reach = KINDS[p.kind].foot[0] * Math.cos(p.turn)
      assert.ok(Math.abs(p.d) + reach < at.width + 0.05, `${t.name}: ${p.d} of ${at.width}`)
      for (const w of prepare(t))
        assert.ok(Math.abs(w.d[Math.floor(p.s / w.step) % w.count] - p.d) > 1, `${t.name} @${p.s}`)
      const bend = braking(t).find(b => p.s > b.from - 4 && p.s < b.to + 4 && b.way * p.d < 0)
      assert.ok(bend, 'on the outside of a bend')
      assert.equal(p.kind, bend.way > 0 ? 'sign' : 'signLeft')
    }
  }
  assert.ok(many > 120, `${many} arrows on 50 circuits`)
  assert.deepEqual(arrows({ ...circuit(3), id: 1000 }), [], 'none on the circuit of a player')
})

test('people watch the best jump from the side of the run, never from where one lands', () => {
  let seen = 0
  for (let id = 0; id < 50; id++) {
    const t = circuit(id)
    const list = jumps(t)
    const spots = places(t)
    const at = list.filter(j => spots.some(p => Math.abs(j.s - p.s - 4) < 1e-6))
    if (list.some(j => j.s > 30 && j.s < t.length - 30)) assert.ok(at.length, `${t.name}: nobody`)
    seen += at.length
    // From the middle of the group nobody stands further than this along the road.
    for (const j of at) assert.ok(spots.find(p => p.s === j.s - 4).reach + 1 < 4)
    // Without ground to stand on the next jump is taken, or none.
    assert.ok(places(t, () => false).every(p => !list.some(j => j.s - 4 === p.s)))
  }
  assert.ok(seen >= 40, `people at ${seen} jumps`)
})

test('a cable car goes there and back, rests at both ends and never jumps', () => {
  let last = ferry(0, 34, 0.12)
  let low = 1
  let high = -1
  for (let t = 0; t < 70; t += 1 / 30) {
    const v = ferry(t, 34, 0.12)
    assert.ok(Math.abs(v - last) < 0.01)
    last = v
    low = Math.min(low, v)
    high = Math.max(high, v)
  }
  assert.ok(low < -0.999 && high > 0.999)
  assert.equal(ferry(17, 34, 0.12), ferry(17.5, 34, 0.12))
})

test('people wear one kind of hair, one hat at most, and hold what their pose needs', () => {
  let state = 9
  const roll = () => (state = (state * 16807) % 2147483647) / 2147483647
  const seen = new Set()
  for (let k = 0; k < 600; k++) {
    const { look, style, dyeA, dyeB } = dressed(roll, k % 6, { child: k % 7 === 0 })
    const on = part => Math.floor(style[0] / 2 ** (part - 8)) % 2
    assert.equal(on(WEAR.short) + on(WEAR.long), 1)
    assert.ok(on(WEAR.beanie) + on(WEAR.cap) < 2)
    assert.equal(on(WEAR.phone), style[1] === 2 ? 1 : 0)
    assert.equal(on(WEAR.cup), style[1] === 3 ? 1 : 0)
    assert.ok(look[2] > 0.55 && look[2] < 1.15)
    for (const c of [...dyeA, ...dyeB]) assert.ok(Number.isInteger(c) && c >= 0 && c < 2 ** 24)
    seen.add([...style.slice(0, 3), ...dyeA, ...dyeB].join())
  }
  assert.ok(seen.size > 560, 'people are different')
})

test('a wall without a front has windows inside its edges, and no two are the same', () => {
  let state = 5
  const roll = () => (state = (state * 16807) % 2147483647) / 2147483647
  const wall = () => {
    const points = []
    const batch = { quad: (a, b, c, d) => points.push(a, b, c, d) }
    dress(batch, (a, y, out) => [a, y, out], { wide: 7, high: 6.4, roll, warm: 1, door: true })
    return points
  }
  const [one, two] = [wall(), wall()]
  for (const p of one) assert.ok(Math.abs(p[0]) <= 3.56 && p[1] > -0.5 && p[1] < 6.5 && p[2] < 0.8)
  assert.ok(one.length / 2 < 620, `${one.length / 2} triangles`)
  assert.notDeepEqual(one, two)
})

test('a person and a bird are small shapes', () => {
  const count = shape => shape.index.array.length / 3
  for (const [level, most] of [
    [0, 1550],
    [1, 1950],
    [2, 2500],
  ]) {
    assert.ok(count(personShape(engine, level)) < most, `level ${level}`)
    assert.ok(count(dogShape(engine, level)) < 500)
  }
  const y = personShape(engine, 2).attributes.position.array.filter((_, k) => k % 3 === 1)
  assert.ok(Math.min(...y) >= 0 && Math.max(...y) < 1.9)
  assert.ok(birdShape(engine).index.array.length / 3 < 110)
  assert.ok(parkedShape(engine).index.array.length / 3 < 900)
})

/** A little more of the engine: things that stand many times in the scene. */
class Matrix {
  elements = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
  compose() {
    return this
  }
}
class Point {
  constructor(x = 0, y = 0, z = 0) {
    Object.assign(this, { x, y, z })
  }
  add() {
    return this
  }
  multiplyScalar() {
    return this
  }
  distanceTo() {
    return 1
  }
}
const stage = {
  ...engine,
  Color: class extends engine.Color {
    constructor(hex = 0) {
      super()
      this.set(hex)
    }
  },
  Geometry: class extends engine.Geometry {
    computeBoundingSphere() {
      this.boundingSphere = { clone: () => ({ center: { copy() {} } }) }
    }
  },
  Group: class {
    children = []
    add(...list) {
      this.children.push(...list)
    }
    traverse() {}
  },
  Instanced: class {
    places = []
    constructor(geometry, material, count) {
      Object.assign(this, { geometry, material, count })
    }
    setMatrixAt(k, matrix) {
      this.places[k] = [...matrix.elements]
    }
    setColorAt() {}
  },
  InstancedAttribute: engine.Attribute,
  Matrix,
  Plane: class {},
  Quat: class {
    setFromAxisAngle() {}
  },
  Shader: class {},
  V3: Point,
}

test('people and dogs are drawn where they stand', () => {
  const track = circuit(1)
  let seed = 7
  const dice = () => () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const root = new stage.Group()
  const lawn = {
    track,
    quality: 2,
    root,
    clock: { value: 0 },
    seaLevel: -9,
    covered: () => false,
    verge: () => 'lawn',
    clear: () => true,
    height: () => 0,
    edge(s, side, out) {
      const p = track.sample(s, side * (track.sample(s).width + out))
      return { x: p.x, y: 0, z: p.z, yaw: p.yaw }
    },
  }
  crowd(stage, { dice, Lambert: class {} }, lawn)
  const drawn = root.children[0].children
  const own = drawn.filter(m => m.name === 'People' || m.name === 'Dogs')
  assert.ok(own.some(m => m.name === 'Dogs'))
  // The shader adds the place itself, so the matrix must not move or scale anything.
  for (const m of own) {
    assert.equal(m.places.length, m.count)
    for (const place of m.places) assert.deepEqual(place, new Matrix().elements, m.name)
  }
  // Every foot has its shade.
  const shades = drawn.find(m => m.name === 'Shade of people').places
  for (const m of own) {
    const at = m.geometry.attributes.place.array
    for (let k = 0; k < m.count; k++) {
      const [x, z] = [at[k * 4], at[k * 4 + 2]]
      assert.ok(
        shades.some(e => Math.hypot(e[12] - x, e[14] - z) < 0.01),
        `${m.name} ${k}`,
      )
    }
  }
})

// The simulation is not in this repository. RALLY_SIM names a module that
// exports `sim` with Ns(wasm, track, options) and `wasm`.
const kit = process.env.RALLY_SIM

test('bots of all skills finish circuit 51 without getting stuck', { skip: !kit }, async () => {
  const { sim, wasm } = await import(kit)
  for (const skill of [0, 1, 2])
    for (const tires of [0, 2]) {
      const players = Array.from({ length: 6 }, () => ({ tires, motor: 0, battery: 0 }))
      const race = sim.Ns(wasm, track, { players, laps: 2, skill, seed: 5 })
      let stuck = 0
      while (race.tick < 120 * 200 && !race.cars.every(c => c.finished)) {
        race.step(Array(6).fill(null))
        if (race.tick % 12 === 0) for (const c of race.cars) stuck = Math.max(stuck, c.stuck)
      }
      assert.ok(stuck < 1.5, `stuck for ${stuck} s`)
      for (const c of race.cars) {
        assert.ok(c.finished, `skill ${skill}`)
        assert.ok(c.bestLap > 35 && c.bestLap < 60, `lap ${c.bestLap}`)
      }
    }
})

test(
  'all circuits have at most four boards and people at three places',
  { skip: !kit },
  async () => {
    const { sim } = await import(kit)
    for (let id = 0; id < 50; id++) checkBoards(sim.So(id))
  },
)
