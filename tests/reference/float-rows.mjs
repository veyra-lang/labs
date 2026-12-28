// Widen the independent work within each row. A sum is folded one lane at
// a time in source order. No reassociation or fused multiply-add is allowed.
const floats = new Set(['real', 'double'])
const arithmetic = new Set(['+', '-', '*', '/'])
const supported = new Set(['min', 'max', 'abs', 'sqrt', 'sqr'])
export function floatRows(loop, compact = false) {
  const { start, end, idx, body } = loop
  if (
    loop.pointwise ||
    loop.tile ||
    loop.inclusive ||
    start.kind !== 'num' ||
    end.kind !== 'num' ||
    start.value < 0 ||
    end.value - start.value < 16 ||
    body.length > 20
  )
    return
  const targets = new Set()
  let type, store
  for (const s of body) {
    if (!['set', 'init'].includes(s.kind) || s.transfer || !s.x.pure) return
    if (s.a?.kind === 'load') {
      if (store || !s.a.proved || s.a.arr.flex || s.a.arr.kind !== 'buffer' || !floats.has(s.a.ty))
        return
      store = s
    } else {
      const sym = s.sym ?? s.a.sym
      if (sym.kind !== 'local' || (sym.ty !== 'int' && !floats.has(sym.ty))) return
      targets.add(sym)
    }
    if (floats.has(s.x.ty)) {
      if (type && type !== s.x.ty) return
      type = s.x.ty
    }
  }
  if (!type) return
  const steps = [],
    addresses = new Map(),
    locals = new Map(),
    sums = new Set()
  let operations = 0,
    loads = 0,
    remaining = 300,
    output
  function address(x) {
    if (--remaining < 0 || x.ty !== 'int' || !x.pure) return
    if (x.kind === 'num') return { stride: 0, expr: x, key: String(x.value) }
    if (x.kind === 'read') {
      if (targets.has(x.sym)) return addresses.get(x.sym)
      return { stride: x.sym === idx ? 1 : 0, expr: x, key: x.sym.kind + x.sym.index }
    }
    if (x.kind !== 'binary' || !['+', '-', '*'].includes(x.op)) return
    const a = address(x.a),
      b = address(x.b)
    if (!a || !b || (x.op === '*' && (a.stride || b.stride))) return
    const stride = a.stride + (x.op === '-' ? -b.stride : b.stride)
    const key = '(' + a.key + x.op + b.key + ')'
    if (key.length > 600) return
    return { stride, expr: { ...x, a: a.expr, b: b.expr }, key }
  }
  // An expression with a different spelling may still alias the output.
  // Decline the entire loop unless the same-array addresses match exactly.
  let expected
  function cell(x) {
    if (x.arr.flex || !x.proved || x.arr.kind !== 'buffer' || x.ty !== type) return
    const addr = address(x.index)
    if (!addr || (addr.stride !== 0 && addr.stride !== 1)) return
    if (store && x.arr === store.a.arr) {
      if (!addr.stride || (expected && addr.key !== expected)) return
      expected = addr.key
    }
    return { arr: x.arr, at: addr.expr, broadcast: !addr.stride }
  }
  function widen(x) {
    if (--remaining < 0 || x.ty !== type || !x.pure) return
    switch (x.kind) {
      case 'num':
        return { scalar: x }
      case 'read':
        return targets.has(x.sym) ? locals.get(x.sym) : { scalar: x }
      case 'load': {
        const slot = cell(x)
        if (!slot) return
        if (!slot.broadcast) loads++
        if (output && x.arr === store.a.arr) return output
        return { load: slot }
      }
      case 'unary':
      case 'binary':
      case 'builtin': {
        const op = x.kind === 'unary' && x.op === '-' ? 'neg' : x.kind === 'builtin' ? x.name : x.op
        if (op !== 'neg' && !arithmetic.has(op) && !supported.has(op)) return
        const args = (x.kind === 'unary' ? [x.x] : x.kind === 'binary' ? [x.a, x.b] : x.args).map(
          widen,
        )
        if (args.some(v => !v)) return
        operations += op === 'sqrt' || op === '/' ? 3 : 1
        return { op, args }
      }
    }
  }
  for (const s of body) {
    if (s === store) {
      const target = cell(s.a),
        value = widen(s.x)
      if (!target || target.broadcast || !value) return
      output = { slot: steps.length }
      steps.push({ value, target })
      continue
    }
    const sym = s.sym ?? s.a.sym
    if (sym.ty === 'int') {
      if (addresses.has(sym)) return
      const result = address(s.x)
      if (!result) return
      addresses.set(sym, result)
      continue
    }
    if (sums.has(sym)) return
    const x = s.x
    if (
      !locals.has(sym) &&
      x.kind === 'binary' &&
      ['+', '-'].includes(x.op) &&
      x.a.kind === 'read' &&
      x.a.sym === sym
    ) {
      const value = widen(x.b)
      if (!value) return
      steps.push({ value, sum: sym, combine: x.op })
      sums.add(sym)
    } else {
      const value = widen(x)
      if (!value) return
      locals.set(sym, { slot: steps.length })
      steps.push({ value })
    }
  }
  if ((!store && !sums.size) || !loads || !operations) return
  const lanes = type === 'real' ? 4 : 2
  const span = end.value - start.value
  // A serial accumulation can already saturate the scalar floating-point
  // unit. Lane extraction is only worthwhile if each row does enough other
  // work, or if a short inner loop benefits from lower iteration overhead.
  if (sums.size && span >= 256 && operations < 9 && (!store || operations < 5)) return
  if (sums.size > 1 && operations <= 3) return
  const blocks = compact
    ? 1
    : span >= lanes * 16 && operations <= 24 && steps.length <= 12
      ? 4
      : span >= lanes * 4 && operations <= 20
        ? 2
        : 1
  const count = lanes * blocks
  return {
    type,
    lanes,
    blocks,
    steps,
    locals,
    addresses,
    limit: end.value - ((end.value - start.value) % count),
  }
}
