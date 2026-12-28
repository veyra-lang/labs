// Accumulate independent floating-point columns in consecutive SIMD lanes.
// The outer loop still visits rows in source order. Each multiply and add has
// its own rounding. Results stay in registers only if no input aliases a
// destination, no call or trap is possible and both loops execute in full.
export function packedColumns(outer) {
  const inner = outer.body[0]
  if (
    outer.body.length !== 1 ||
    inner.kind !== 'range' ||
    [outer, inner].some(
      s => s.inclusive || s.pointwise || s.start.kind !== 'num' || s.end.kind !== 'num',
    ) ||
    inner.start.value !== 0 ||
    outer.end.value - outer.start.value < 8 ||
    !inner.body.length ||
    inner.body.length > 4
  )
    return
  const type = inner.body[0].a?.ty
  if (type !== 'double' && type !== 'real') return
  const lanes = type === 'double' ? 2 : 4
  const blocks = inner.end.value / lanes
  if (!Number.isInteger(blocks) || blocks < 1 || blocks * inner.body.length > 16) return
  const outputs = new Set()
  const column = q =>
    q.kind === 'load' &&
    q.proved &&
    q.arr.kind === 'buffer' &&
    !q.arr.flex &&
    q.ty === type &&
    q.index.kind === 'read' &&
    q.index.sym === inner.idx
  for (const s of inner.body) {
    const { a, x } = s
    if (
      s.kind !== 'set' ||
      s.transfer ||
      !column(a) ||
      outputs.has(a.arr) ||
      x.kind !== 'binary' ||
      !['+', '-', '*'].includes(x.op) ||
      !x.pure ||
      !column(x.a) ||
      x.a.arr !== a.arr
    )
      return
    outputs.add(a.arr)
  }

  let budget = 128
  // Only consecutive cells may be loaded together. A row parameter, a
  // scalar or a fixed element broadcasts unchanged to every lane.
  function stride(x) {
    if (--budget < 0) return NaN
    if (x.kind === 'num') return 0
    if (x.kind === 'read') return x.sym === inner.idx ? 1 : 0
    if (x.kind !== 'binary') return NaN
    const a = stride(x.a),
      b = stride(x.b)
    if (x.op === '*' && a === 0 && b === 0) return 0
    if (x.op === '+') return a + b
    if (x.op === '-') return a - b
    return NaN
  }
  const adjacent = new Set()
  function input(x) {
    if (--budget < 0 || !x.pure || x.ty !== type) return false
    if (x.kind === 'read' || x.kind === 'num') return true
    if (x.kind === 'load') {
      if (x.arr.kind !== 'buffer' || x.arr.flex || outputs.has(x.arr) || !x.proved) return false
      const step = stride(x.index)
      if (step === 1) adjacent.add(x)
      return step === 0 || step === 1
    }
    return x.kind === 'binary' && ['+', '-', '*'].includes(x.op) && input(x.a) && input(x.b)
  }
  if (!inner.body.every(s => input(s.x.b)) || !adjacent.size) return
  return { adjacent, type, blocks }
}
