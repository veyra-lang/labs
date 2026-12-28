import variants from './gen/join.mjs'
import { engine, integer } from './runtime.mjs'

// Low nonnegative integers can be copied straight into a table slot. Allocate
// sparse IDs only for right-hand keys. A left-only string cannot produce a pair.
function encode(values, length, out, capacity, sparse, build) {
  for (let i = 0; i < length; i++) {
    const key = values[i]
    if (typeof key === 'number' && key >>> 0 === key && key < capacity) {
      out[i] = key
    } else if (key == null || Number.isNaN(key)) {
      out[i] = -1
    } else {
      if (typeof key !== 'string' && !Number.isFinite(key))
        throw TypeError('Keys must be numbers, strings or missing')
      let id = sparse.get(key)
      if (id === undefined && build) {
        id = capacity + sparse.size
        sparse.set(key, id)
      }
      out[i] = id ?? -1
    }
  }
}

/** Count an inner join, retaining at most limit pairs in stable left order. */
export function auditJoin(left, right, { limit = 0 } = {}) {
  const n = integer(left.length, 0, 1048576)
  const m = integer(right.length, 0, 1048576)
  integer(limit, 0, 1048576, 'Limit')
  limit = Math.min(limit, n * m)
  const { a, e, bytes, capacity } = engine(variants, Math.max(limit, n, m))
  const sparse = new Map()
  encode(right, m, a.right, capacity, sparse, true)
  encode(left, n, a.left, capacity, sparse, false)
  e.join(n, m, capacity + sparse.size, limit)
  const k = e.emitted.value
  return {
    bytes,
    rows: e.rows.value,
    unmatchedLeft: e.unmatched.value,
    unmatchedRight: e.orphan.value,
    manyToMany: e.many.value,
    left: a['pairs.l'].slice(0, k),
    right: a['pairs.r'].slice(0, k),
  }
}
