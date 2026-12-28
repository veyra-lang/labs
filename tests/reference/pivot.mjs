import { integerReduction } from './reduce.mjs'

// A symmetric table is often stored by its ordered coordinates. For
// i < pivot the smaller coordinate is always i, then always pivot.
// Partition at the clamped pivot, even if it is outside the loop.
// Never change traversal order. The existing dependence checks decide
// independently whether either half can use SIMD.
export function partitionRow(s, f, simd, local, native = false) {
  if (
    s.inclusive ||
    s.start.kind !== 'num' ||
    s.start.value < 0 ||
    s.end.kind !== 'num' ||
    s.end.value - s.start.value < 24 ||
    s.body.length !== 1 ||
    f.locals.length > 20000
  )
    return
  const st = s.body[0]
  if (
    st.kind !== 'set' ||
    st.transfer ||
    st.compound ||
    st.a.kind !== 'load' ||
    st.a.arr.kind !== 'buffer' ||
    st.a.arr.flex ||
    st.a.index.kind !== 'read' ||
    st.a.index.sym !== s.idx ||
    !st.a.proved ||
    !st.x.pure ||
    st.x.ty !== 'int'
  )
    return
  let pivot,
    ordered = 0,
    budget = 64
  function split(x, left) {
    if (--budget < 0 || x.ty !== 'int' || !x.pure) return
    if (x.kind === 'read' || x.kind === 'num') return x
    if (x.kind === 'load' && x.proved && x.arr.kind === 'buffer' && !x.arr.flex && !x.cached) {
      const index = split(x.index, left)
      if (index) return { ...x, index }
    }
    if (x.kind === 'binary' && ['+', '-', '*', '&', '|', '^'].includes(x.op)) {
      const a = split(x.a, left),
        b = split(x.b, left)
      if (a && b) return { ...x, a, b }
    }
    if (x.kind !== 'builtin' || !['min', 'max'].includes(x.name) || x.args.length !== 2) return
    const [a, b] = x.args
    const chooseLow = x.name === 'min'
    if (
      a.kind === 'read' &&
      b.kind === 'read' &&
      a.sym.kind === 'local' &&
      b.sym.kind === 'local' &&
      a.sym !== b.sym &&
      (a.sym === s.idx || b.sym === s.idx)
    ) {
      const [i, other] = a.sym === s.idx ? [a, b] : [b, a]
      if (pivot && other.sym !== pivot.sym) return
      pivot = other
      ordered |= chooseLow ? 1 : 2
      return left === chooseLow ? i : other
    }
    const args = x.args.map(a => split(a, left))
    if (args.every(Boolean)) return { ...x, args }
  }
  const lo = split(st.x, true)
  if (!lo || ordered !== 3) return
  const hi = split(st.x, false)
  if (!hi) return
  const t = s.start.t,
    cut = local(f, 'int', t)
  const call = (name, ...args) => ({ kind: 'builtin', name, args, ty: 'int', pure: true, t })
  const init = { kind: 'init', sym: cut.sym, t, x: call('min', s.end, call('max', s.start, pivot)) }
  const first = { ...s, end: cut, body: [{ ...st, x: lo }] }
  const last = { ...s, start: cut, body: [{ ...st, x: hi }] }
  if (simd) for (const half of [first, last]) half.reduction = integerReduction(half, native)
  return [init, first, last]
}
