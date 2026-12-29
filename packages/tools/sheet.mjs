import variants from './gen/sheet.mjs'
import { engine, integer, finite } from './runtime.mjs'
function operation(kind) {
  switch (kind) {
    case '+':
      return 1
    case '-':
      return 2
    case '*':
      return 3
    case '/':
      return 4
    case 'min':
      return 5
    case 'max':
      return 6
    default:
      return 0
  }
}
/** A cell is a number or [operator, leftIndex, rightIndex]. Forward edges are valid. */
export function createSheet(cells) {
  const n = integer(cells.length, 1, 1048576)
  const { a, e, bytes, capacity } = engine(variants, n)
  const values = a['cell.value'],
    op = a['cell.op'],
    left = a['cell.a'],
    right = a['cell.b'],
    listeners = new Set()
  const check = i => integer(i, 0, n - 1, 'Cell')
  for (let i = 0; i < n; i++) {
    const x = cells[i]
    if (typeof x === 'number') {
      values[i] = finite(x)
      continue
    }
    const kind = Array.isArray(x) && x.length === 3 ? operation(x[0]) : -1
    if (kind < 1) throw TypeError('Invalid formula at cell ' + i)
    op[i] = kind
    left[i] = check(x[1])
    right[i] = check(x[2])
  }
  if (!e.prepare(n)) throw RangeError('Cyclic formula dependency affecting cell ' + e.cycle.value)
  // Positive layouts use the per-cell slot map. A negative layout
  // occupies a contiguous interval and keeps snapshot() a single copy.
  const layout = e.packTree()
  const family = Math.abs(layout)
  const slots = layout > 0 ? a['edge.dest'].subarray(capacity, capacity + n) : null
  const offset = layout < 0 ? capacity - 1 - n : 0
  const fold = [
    null,
    e.foldAdd,
    e.foldSubtract,
    e.foldMultiply,
    e.foldDivide,
    e.foldMin,
    e.foldMax,
    e.foldMixed,
  ][family]
  let notifying = false,
    version = 0
  function notify(count = e.writes.value) {
    version++
    if (listeners.size === 0) return count
    notifying = true
    const dirty = a.changed.subarray(0, count)
    try {
      for (const listener of [...listeners]) listener(dirty)
    } finally {
      notifying = false
    }
    return dirty.length
  }
  function writable(index) {
    if (notifying) throw Error('Do not edit the sheet inside a subscriber.')
    if (op[check(index)]) throw TypeError('Cell ' + index + ' is a formula')
  }
  function set(index, value) {
    writable(index)
    if (Object.is(finite(value), values[index])) return 0
    return notify(e.change(index, value))
  }
  function setTree(index, value) {
    writable(index)
    const p = slots ? slots[index] : index + offset
    if (Object.is(finite(value), values[p])) return 0
    const count = fold(p, value)
    if (listeners.size) e.traceTree(p)
    return notify(count)
  }
  function batch(edits) {
    const map = new Map()
    for (const [index, value] of edits) {
      writable(index)
      map.set(index, finite(value))
    }
    let size = 0
    for (const [index, value] of map) {
      const address = slots ? slots[index] : index + offset
      if (Object.is(values[address], value)) continue
      a.queue[size++] = index
      values[address] = value
    }
    if (!size) return 0
    e.update(size)
    return notify()
  }
  return {
    bytes,
    length: n,
    get version() {
      return version
    },
    get: slots ? i => values[slots[check(i)]] : i => values[check(i) + offset],
    snapshot() {
      if (!slots) return values.slice(offset, offset + n)
      const out = new Float64Array(n)
      for (let i = 0; i < n; i++) out[i] = values[slots[i]]
      return out
    },
    set: layout ? setTree : set,
    batch,
    subscribe(fn) {
      if (typeof fn !== 'function') throw TypeError('Expected a listener')
      listeners.add(fn)
      return () => {
        listeners.delete(fn)
      }
    },
  }
}
