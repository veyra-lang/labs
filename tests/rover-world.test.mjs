import assert from 'node:assert/strict'
import { existsSync, statSync } from 'node:fs'
import test from 'node:test'
import { braking } from '../web/rover-pack/course/bends.mjs'
import { circuit } from '../web/rover-pack/course/index.mjs'
import { prepare } from '../web/rover-pack/course/pilot.mjs'
import { birdShape, birds, parkedShape } from '../web/rover-pack/birds.mjs'
import { SIZE, coinShape } from '../web/rover-pack/coins.mjs'
import { ferry } from '../web/rover-pack/motion.mjs'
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

test('short gold rows share the same safe positions as historical rows and the three big coins', () => {
  for (const road of [track, ...[0, 7, 13, 28, 41, 45].map(id => circuit(id))]) {
    const items = layout(road)
    assert.deepEqual(items, layout(road))
    const between = (a, b) => {
      const d = Math.abs(a - b) % road.length
      return Math.min(d, road.length - d)
    }
    const coins = items.filter(i => i.kind === 'cell')
    const big = items.filter(i => i.kind === 'nut')
    assert.deepEqual(
      big.map(i => i.index),
      [0, 1, 2],
    )
    const rows = Map.groupBy(coins, i => i.row)
    const old = layout(road, { legacy: true })
    assert.deepEqual(
      big,
      old.filter(i => i.kind === 'nut'),
    )
    const dense = Map.groupBy(
      old.filter(i => i.kind === 'cell'),
      i => i.row,
    )
    assert.ok(dense.size >= 3 && dense.size >= road.length / 38 - 2, road.name)
    for (const row of dense.values()) assert.ok(row.length >= 6 && row.length <= 8, road.name)
    assert.ok(rows.size >= 1 && rows.size < dense.size, road.name)
    for (const row of rows.values()) {
      assert.ok(row.length >= 2 && row.length <= 4, road.name)
      assert.deepEqual(
        row.map(i => i.step),
        row.map((_, k) => k),
      )
      for (const [k, i] of row.entries()) {
        assert.equal(i.size, row.length)
        const next = row[k + 1]
        if (next) assert.ok(between(i.s, next.s) > 0.9 && between(i.s, next.s) < 3.1, road.name)
      }
    }
    for (const [k, i] of items.entries()) {
      const { width } = road.sample(i.s)
      assert.ok(Math.abs(i.d) <= width - 0.3, `${road.name}: item ${k} leaves the road`)
      assert.ok(i.up >= 0 && i.up < 4, `${road.name}: item ${k} hangs ${i.up} m high`)
      for (const other of items.slice(k + 1))
        assert.ok(
          between(i.s, other.s) > 0.6 || Math.abs(i.d - other.d) > 0.6,
          `${road.name}: ${k} touches another`,
        )
    }
    assert.equal(layout(road, { nuts: false }).filter(i => i.kind === 'nut').length, 0)
    assert.equal(layout(road, { cells: false }).filter(i => i.kind === 'cell').length, 0)
  }
  // Over a jump they hang in an arc.
  const over = layout(track).filter(i => i.up > 0.2)
  assert.ok(over.length >= 3 && over.some(i => i.kind === 'nut'))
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

test('a coin is thick and closed, with a picture on each side', () => {
  assert.ok(SIZE.cell > 0.2 && SIZE.nut > SIZE.cell * 1.5)
  for (const fine of [true, false]) {
    const { attributes, index } = coinShape(engine, fine)
    const at = attributes.position.array
    const size = q => Math.max(...at.filter((_, k) => k % 3 === q))
    assert.ok(Math.abs(size(0) - 1) < 1e-6 && Math.abs(size(1) - 1) < 1e-6)
    assert.ok(size(2) > 0.12 && size(2) < 0.2)
    assert.ok(index.array.length / 3 < (fine ? 700 : 350))
    // Every edge has a neighbour that runs the other way: nothing is open or inside out.
    const place = k => [0, 1, 2].map(q => Math.round(at[k * 3 + q] * 1e4)).join()
    const edges = new Map()
    for (let k = 0; k < index.array.length; k += 3) {
      const three = [0, 1, 2].map(q => place(index.array[k + q]))
      for (let q = 0; q < 3; q++) {
        const key = [three[q], three[(q + 1) % 3]].join(' ')
        edges.set(key, (edges.get(key) ?? 0) + 1)
      }
    }
    for (const key of edges.keys())
      assert.ok(edges.has(key.split(' ').reverse().join(' ')), 'an open edge')
    // Normals agree with the way the triangles run, and the middle of a face looks outwards.
    const { array: normal } = attributes.normal
    const three = (list, k) => [list[k * 3], list[k * 3 + 1], list[k * 3 + 2]]
    for (let k = 0; k < index.array.length; k += 3) {
      const [a, b, c] = [0, 1, 2].map(q => three(at, index.array[k + q]))
      const u = b.map((v, q) => v - a[q])
      const v = c.map((v, q) => v - a[q])
      const n = three(normal, index.array[k])
      const cross = [
        u[1] * v[2] - u[2] * v[1],
        u[2] * v[0] - u[0] * v[2],
        u[0] * v[1] - u[1] * v[0],
      ]
      assert.ok(cross[0] * n[0] + cross[1] * n[1] + cross[2] * n[2] > 0, 'inside out')
      assert.ok(Math.abs(Math.hypot(...n) - 1) < 1e-3)
    }
    assert.ok(three(normal, 0)[2] > 0.99)
  }
})

test('the scout picture of circuit 51 exists and is small', t => {
  const file = new URL('../web/rover-pack/files/scout-50.jpg', import.meta.url)
  if (!existsSync(file)) return t.skip('not rendered yet')
  assert.ok(statSync(file).size < 240e3)
})

/** What must be true of the boards of any circuit. */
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
}

test('circuit 51 has few boards, only at hard bends', () => checkBoards(track))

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

test('a bird and a waiting rover are small shapes', () => {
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

test('birds sit on the road, and nobody else lives on the island', () => {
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
  birds(stage, { dice, Lambert: class {} }, lawn)
  const drawn = root.children[0].children
  const names = [...new Set(drawn.map(m => m.name))].sort()
  assert.deepEqual(names, ['Birds', 'Birds afar', 'Waiting rovers'])
  // The shader adds the place itself, so the matrix must not move or scale anything.
  const flocks = drawn.filter(m => m.name !== 'Waiting rovers')
  assert.equal(flocks.length % 2, 0, 'each flock has a fine and a simple shape')
  const road = Array.from({ length: Math.ceil(track.length * 4) }, (_, k) => track.sample(k / 4))
  for (const flock of flocks) {
    assert.equal(flock.places.length, flock.count)
    for (const place of flock.places) assert.deepEqual(place, new Matrix().elements)
    const at = flock.geometry.attributes.place.array
    for (let k = 0; k < flock.count; k++) {
      const far = p => Math.hypot(p.x - at[k * 4], p.z - at[k * 4 + 2]) - p.width
      assert.ok(Math.min(...road.map(far)) < 0.1, `bird ${k} is on the road`)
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

test('all circuits have at most four boards', { skip: !kit }, async () => {
  const { sim } = await import(kit)
  for (let id = 0; id < 50; id++) checkBoards(sim.So(id))
})
