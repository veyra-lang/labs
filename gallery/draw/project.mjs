import { instantiate, loadWeights, saveWeights } from '../../src/index.mjs'

const format = 'veyra.diagram.1'
export const limit = 1024 * 1024
const valid = condition => {
  if (!condition) throw new TypeError('Invalid diagram project.')
}
const int = (n, a, b) => Number.isInteger(n) && n >= a && n <= b
function exact(record, keys) {
  valid(record && typeof record === 'object' && !Array.isArray(record))
  valid(
    Object.keys(record).length === keys.length && keys.every(name => Object.hasOwn(record, name)),
  )
}
function modelBytes(value, size) {
  valid(Array.isArray(value) && value.length === size && value.every(n => int(n, 0, 255)))
  return Uint8Array.from(value)
}
export function encodeProject(snapshot) {
  const { items, links, focus, show, model } = snapshot
  const { data, momentum, corrections } = model
  const velocity = new Uint8Array(momentum.buffer, momentum.byteOffset, momentum.byteLength)
  const file = {
    format,
    focus,
    show,
    items: items.map(({ x, y, w, h, k, label, data }) => ({ x, y, w, h, k, label, data })),
    links: links.map(({ src, dst }) => [src, dst]),
    model: { weights: Array.from(data), velocity: Array.from(velocity), corrections },
  }
  const bytes = new TextEncoder().encode(JSON.stringify(file) + '\n')
  valid(bytes.byteLength <= limit)
  return bytes
}

// The live sheet only changes after all geometry and network data have
// been checked in a scratch instance. A project never contains markup,
// a generated route or executable code.
export function readProject(vm, bytes) {
  valid(bytes instanceof Uint8Array && bytes.byteLength > 0 && bytes.byteLength <= limit)
  const file = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
  exact(file, ['format', 'focus', 'show', 'items', 'links', 'model'])
  valid(file.format === format && typeof file.show === 'boolean')
  valid(Array.isArray(file.items) && file.items.length <= 96)
  valid(int(file.focus, -1, file.items.length - 1))
  valid(Array.isArray(file.links) && file.links.length <= 192)
  exact(file.model, ['weights', 'velocity', 'corrections'])
  const check = instantiate(vm.module)
  const a = check.arrays,
    e = check.exports
  const data = modelBytes(file.model.weights, saveWeights(check, 'Sketch').length)
  valid(loadWeights(check, 'Sketch', data) === 'f32')
  const corrections = file.model.corrections
  valid(int(corrections, 0, 2147483646))
  const momentum = new Float32Array(
    modelBytes(file.model.velocity, a.Sketch_velocity.byteLength).buffer,
  )
  valid(momentum.every(Number.isFinite))
  const items = file.items.map((item, i) => {
    exact(item, ['x', 'y', 'w', 'h', 'k', 'label', 'data'])
    const { x, y, w, h, k, label, data } = item
    valid([x, y, w, h].every(n => int(n, 0, 1200)) && int(k, 0, 3))
    valid(typeof label === 'string' && label.length <= 28 && !/[\x00-\x1f\ufffe\uffff]/.test(label))
    valid(Array.isArray(data) && data.length >= 5 && data.length <= 128)
    for (const [j, pair] of data.entries()) {
      valid(
        Array.isArray(pair) &&
          pair.length === 2 &&
          pair.every(n => Number.isFinite(n) && n >= -0.25 && n <= 1.25),
      )
      a['pen.x'][j] = pair[0]
      a['pen.y'][j] = pair[1]
    }
    valid(e.place(i, k, x, y, w, h))
    e.classify(data.length)
    valid(a.guess.every(Number.isFinite))
    return { x, y, w, h, k, label, data }
  })
  const seen = new Set()
  const links = file.links.map(pair => {
    valid(Array.isArray(pair) && pair.length === 2)
    const [src, dst] = pair
    valid(int(src, 0, items.length - 1) && int(dst, 0, items.length - 1) && src !== dst)
    const id = src * 96 + dst
    valid(!seen.has(id))
    seen.add(id)
    const length = e.route(src, dst)
    valid(length >= 2)
    const path = Array.from({ length }, (_, i) => [a.viaX[i], a.viaY[i]])
    return { src, dst, path }
  })
  return {
    items,
    links,
    focus: file.focus,
    show: file.show,
    model: { data, momentum, corrections },
  }
}

export function inspectFlow(vm, links, origin = 0, goal = -1) {
  const e = vm.exports,
    a = vm.arrays
  valid(links.length <= 192)
  for (const [i, { src, dst }] of links.entries()) {
    a['flowLink.src'][i] = src
    a['flowLink.dst'][i] = dst
  }
  const length = e.inspectFlow(links.length, origin, goal)
  valid(length >= 0)
  return {
    origin,
    goal,
    effectiveEnd: e.chosenEnd.value,
    reached: e.reached.value,
    cycles: e.cycles.value,
    stranded: e.stranded.value,
    exits: e.exits.value,
    path: Array.from(a.journey.subarray(0, length)),
    nodes: Array.from({ length: e.blocks.value }, (_, i) => ({
      hops: a['flowNode.hops'][i],
      chosen: !!a['flowNode.chosen'][i],
      cycle: !!a['flowNode.cycle'][i],
      finishes: !!a['flowNode.finishes'][i],
      incoming: a['flowNode.indegree'][i],
      outgoing: a['flowNode.outdegree'][i],
    })),
    edges: links.map((_, i) => ({
      cycle: !!a['flowLink.cycle'][i],
      chosen: !!a['flowLink.chosen'][i],
    })),
  }
}
