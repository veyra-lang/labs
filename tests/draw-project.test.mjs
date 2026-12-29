import test from 'node:test'
import { strict as assert } from 'node:assert'
import { readFileSync as file } from 'node:fs'
import { compile, instantiate, saveWeights, loadWeights } from '../src/index.mjs'
import { inspectFlow, readProject, encodeProject, limit } from '../gallery/draw/project.mjs'
import { svg } from '../gallery/draw/sheet.mjs'

const source = file(new URL('../gallery/draw/sim.vey', import.meta.url), 'utf8')
const artifact = compile(source)
const fresh = () => instantiate(artifact)
const numbers = n => Array.from({ length: n }, (_, i) => i)
function boxes(vm, n) {
  vm.exports.clearSheet()
  for (let i = 0; i < n; i++)
    assert.equal(
      vm.exports.place(i, i % 4, 40 + (i % 12) * 94, 34 + Math.floor(i / 12) * 90, 56, 48),
      1,
    )
}

// The reference closes a boolean matrix by intermediate vertex. The game
// instead pushes each vertex into a bounded queue and records arrival edges.
function oracle(n, links, start) {
  const reach = numbers(n).map(() => new Uint8Array(n))
  const degrees = new Int32Array(n)
  for (const { src, dst } of links) {
    reach[src][dst] = 1
    degrees[src]++
  }
  for (let k = 0; k < n; k++)
    for (let i = 0; i < n; i++)
      if (reach[i][k]) for (let j = 0; j < n; j++) reach[i][j] |= reach[k][j]
  const distance = Array(n).fill(Infinity)
  distance[start] = 0
  for (let i = 1; i < n; i++)
    for (const { src, dst } of links) distance[dst] = Math.min(distance[dst], distance[src] + 1)
  const possible = numbers(n).map(i => !degrees[i] || reach[i].some((v, j) => v && !degrees[j]))
  const nearest = Math.min(...distance.filter((_, i) => !degrees[i]))
  return { reach, degrees, distance, possible, nearest }
}

test('Directed paths distinguish return loops from unreachable blocks and closed branches', () => {
  let seed = 217
  const next = () => (seed = Math.imul(seed, 69069) + 1) >>> 0
  const vm = fresh()
  assert.equal(vm.exports.inspectFlow(0, -1, -1), 0)
  for (const n of [1, 2, 3, 4, 12, 31, 64, 96]) {
    boxes(vm, n)
    for (const len of [0, Math.floor(n / 2), n, 2 * n, 192]) {
      const pairs = numbers(n * n).filter(k => Math.floor(k / n) !== k % n)
      const links = []
      while (links.length < len && pairs.length) {
        const id = pairs.splice(next() % pairs.length, 1)[0]
        links.push({ src: Math.floor(id / n), dst: id % n })
      }
      for (const start of new Set([0, n - 1, next() % n])) {
        const { reach, degrees, distance, possible, nearest } = oracle(n, links, start)
        for (const target of [-1, start, next() % n]) {
          const report = inspectFlow(vm, links, start, target)
          assert.deepEqual(
            report.nodes.map(node => node.hops),
            distance.map(x => (Number.isFinite(x) ? x : -1)),
          )
          assert.deepEqual(
            report.nodes.map(node => node.finishes),
            possible,
          )
          assert.equal(report.reached, distance.filter(Number.isFinite).length)
          assert.equal(report.stranded, possible.filter(v => !v).length)
          assert.equal(report.cycles, reach.filter((row, i) => row[i]).length)
          assert.equal(report.exits, degrees.filter(n => !n).length)
          assert.deepEqual(
            report.edges.map(edge => edge.cycle),
            links.map(({ src, dst }) => !!reach[dst][src]),
          )
          const d = target >= 0 ? distance[target] : nearest
          const route = report.path
          assert.equal(route.length, Number.isFinite(d) ? d + 1 : 0)
          if (route.length) {
            assert.equal(route[0], start)
            if (target >= 0) assert.equal(route.at(-1), target)
            else assert.equal(degrees[route.at(-1)], 0)
            for (let i = 1; i < route.length; i++) {
              const index = links.findIndex(
                ({ src, dst }) => src === route[i - 1] && dst === route[i],
              )
              assert.ok(index >= 0 && report.edges[index].chosen)
            }
          }
        }
      }
    }
  }
})

test('A visible end offers a route out of a cycle without deleting the cycle', () => {
  const vm = fresh(),
    e = vm.exports
  boxes(vm, 4)
  const edges = [
    { src: 0, dst: 1 },
    { src: 1, dst: 2 },
    { src: 2, dst: 3 },
    { src: 3, dst: 1 },
  ]
  const before = inspectFlow(vm, edges, 0)
  assert.equal(before.stranded, 4)
  assert.equal(before.cycles, 3)
  assert.deepEqual(before.path, [])
  assert.equal(e.suggestExit(2, 208, 96), 1)
  assert.equal(e.blocks.value, 4)
  assert.equal(e.place(4, 0, e.proposedX.value, e.proposedY.value, 208, 96), 1)
  edges.push({ src: 2, dst: 4 })
  const after = inspectFlow(vm, edges, 0)
  assert.equal(after.stranded, 0)
  assert.equal(after.cycles, 3)
  assert.deepEqual(after.path, [0, 1, 2, 4])
  assert.equal(inspectFlow(vm, edges, 4, 0).path.length, 0)
  boxes(vm, 96)
  assert.equal(e.suggestExit(0, 208, 96), 0)
  assert.equal(e.inspectFlow(193, 0, -1), -1)
  assert.equal(e.inspectFlow(0, -2, -1), -1)
  assert.equal(e.inspectFlow(0, 96, -1), -1)
  assert.throws(() => inspectFlow(vm, [{ src: 0, dst: 0 }], 0))
})

function diagram(vm) {
  const { arrays: a, exports: e } = vm
  e.train(2800)
  const items = numbers(4).map(i => {
    e.sample(i, 0.08)
    const data = numbers(72).map(j => [a['pen.x'][j], a['pen.y'][j]])
    return {
      x: 90 + 240 * i,
      y: 196,
      w: 164,
      h: 136,
      k: i,
      label: i ? 'Αβγδε ' + i : 'A < B & C',
      data,
    }
  })
  e.correct(3, 72)
  return {
    items,
    focus: 2,
    show: true,
    links: [
      { src: 0, dst: 2 },
      { src: 2, dst: 3 },
    ],
    model: {
      data: saveWeights(vm, 'Sketch'),
      momentum: a.Sketch_velocity.slice(),
      corrections: e.corrections.value,
    },
  }
}
function teach(vm, item) {
  const { arrays: a, exports: e } = vm
  for (const [j, [x, y]] of item.data.entries()) {
    a['pen.x'][j] = x
    a['pen.y'][j] = y
  }
  e.correct(2, item.data.length)
  return saveWeights(vm, 'Sketch')
}

test('Diagram round-trip preserves gestures, direction, labels, optimizer state and the next update', () => {
  const vm = fresh()
  const sample = diagram(vm)
  const bytes = encodeProject(sample),
    restored = readProject(vm, bytes)
  assert.deepEqual(restored.items, sample.items)
  assert.deepEqual(restored.model, sample.model)
  assert.deepEqual(encodeProject(restored), bytes)
  for (const link of restored.links) assert.ok(link.path.length >= 2)
  const drawing = svg(restored.items, restored.links)
  assert.match(drawing, /A &lt; B &amp; C/)
  assert.match(drawing, /data-from="shape0" data-to="shape2"/)
  const next = fresh()
  loadWeights(next, 'Sketch', restored.model.data)
  next.arrays.Sketch_velocity.set(restored.model.momentum)
  assert.deepEqual(teach(next, restored.items[0]), teach(vm, sample.items[0]))
  assert.deepEqual(next.arrays.Sketch_velocity, vm.arrays.Sketch_velocity)
})

test('Opening malformed documents leaves the current model, chart and diagram untouched', () => {
  const vm = fresh(),
    saved = diagram(vm)
  const valid = encodeProject(saved)
  const before = new Uint8Array(vm.exports.memory.buffer).slice()
  const baseline = JSON.parse(new TextDecoder().decode(valid))
  for (const change of [
    o => (o.items[0].x = -1),
    o => (o.items[0].w = 40000),
    o => (o.items[0].x = o.items[1].x),
    o => (o.items[3].data[0][0] = null),
    o => (o.items[3].data.length = 0),
    o => (o.items[0].label = 'a'.repeat(29)),
    o => (o.items[0].code = 'discard'),
    o => (o.links[0] = [0, 0]),
    o => (o.links[1] = [0, 2]),
    o => (o.links[1] = [4, 0]),
    o => (o.links[1] = [1, -1]),
    o => (o.model.velocity[0] = 256),
    o => o.model.velocity.fill(255),
    o => (o.model.weights[0] = 0),
    o => (o.model.weights[4] = 8),
    o => (o.model.corrections = -1),
  ]) {
    const data = structuredClone(baseline)
    change(data)
    assert.throws(
      () => readProject(vm, new TextEncoder().encode(JSON.stringify(data))),
      String(change),
    )
  }
  assert.throws(() => readProject(vm, new Uint8Array(limit + 1)))
  assert.throws(() => readProject(vm, Uint8Array.of(255)))
  assert.deepEqual(new Uint8Array(vm.exports.memory.buffer), before)
})
