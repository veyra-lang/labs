import variants from './gen/profile.mjs'
import { engine, integer } from './runtime.mjs'
// Chrome DevTools CPU profile, with integer microseconds for every sample.
export function cpuProfile({ nodes, samples, timeDeltas }) {
  if (
    !Array.isArray(nodes) ||
    !Array.isArray(samples) ||
    !Array.isArray(timeDeltas) ||
    timeDeltas.length !== samples.length
  )
    throw TypeError('Expected nodes, samples and matching timeDeltas')
  const n = integer(nodes.length, 1, 131072, 'Nodes')
  const { a, e, bytes } = engine(variants, n)
  // Consecutive IDs can be validated with a range comparison. A gap
  // or a permutation switches to a map without changing the order.
  const base = integer(nodes[0].id, 0, Number.MAX_SAFE_INTEGER, 'Node ID')
  let ids
  for (let i = 1; i < n; i++) {
    const id = integer(nodes[i].id, 0, Number.MAX_SAFE_INTEGER, 'Node ID')
    if (!ids && id - base === i) continue
    if (!ids) {
      ids = new Map()
      for (let j = 0; j < i; j++) ids.set(base + j, j)
    }
    if (ids.has(id)) throw Error('Duplicate node ID')
    ids.set(id, i)
  }
  function lookup(id) {
    if (!ids) {
      if (Number.isSafeInteger(id) && id >= base && id - base < n) return id - base
    } else {
      const value = ids.get(id)
      if (value !== undefined) return value
    }
    throw RangeError('Unknown node ID')
  }
  const parents = a['node.parent']
  parents.fill(-1)
  for (let j = 0; j < n; j++) {
    const obj = nodes[j]
    if (obj.children != null && !Array.isArray(obj.children)) throw Error('Expected child IDs')
    for (const child of obj.children || []) {
      const k = lookup(child)
      if (parents[k] !== -1) throw Error('A node has multiple parents')
      parents[k] = j
    }
  }
  const frames = a['sample.frame']
  const values = a['sample.micros']
  for (let i = 0; i < samples.length; i += 4096) {
    const len = Math.min(4096, samples.length - i)
    for (let j = 0; j < len; j++) {
      frames[j] = lookup(samples[i + j])
      values[j] = integer(timeDeltas[i + j], 0, Number.MAX_SAFE_INTEGER, 'Time delta')
    }
    e.ingest(len)
  }
  if (!e.rollup(n)) throw Error('Cycle in CPU profile')
  let roots = 0
  for (let i = 0; i < n; i++) if (parents[i] === -1) roots++
  if (roots !== 1) throw Error('Expected exactly one CPU profile root')
  if (!Number.isSafeInteger(e.micros.value))
    throw RangeError('Accumulated time exceeds the safe integer range')
  const self = a['node.self']
  const total = a['node.total']
  return {
    bytes,
    micros: e.micros.value,
    frames: nodes.map(({ callFrame: f = {} }, index) => ({
      name: String(f.functionName || '(anonymous)'),
      url: String(f.url || ''),
      line: f.lineNumber ?? -1,
      column: f.columnNumber ?? -1,
      parent: parents[index],
      self: self[index],
      total: total[index],
    })),
  }
}
// Only self time is additive across frames. Summing inclusive time would
// double count a recursive function or adjacent levels of the same stack.
export function compareProfiles(before, after) {
  const result = new Map()
  for (const [profile, side] of [
    [before, 'before'],
    [after, 'after'],
  ]) {
    for (const { name, url, line, column, self } of profile.frames) {
      const key = JSON.stringify([name, url, line, column])
      if (!result.has(key)) result.set(key, { name, url, line, column, before: 0, after: 0 })
      result.get(key)[side] += self
    }
  }
  return [...result.values()]
    .map(item => ({ ...item, delta: item.after - item.before }))
    .sort((a, b) => b.delta - a.delta)
}
