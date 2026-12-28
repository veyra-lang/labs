// Plan byte pointers for scalar loops that touch several cells per step.
// Each address is a sum of the induction variable times a stride, unchanged
// locals times constants and a displacement. Integer arithmetic wraps as i32.
// A pointer may advance even when a branch skips its access. The actual
// loads and stores remain at their original positions unless a cell stays
// fixed throughout the loop and the entire buffer is read-only.
export function addressStreams(loop) {
  const { start, end, body, idx } = loop
  if (
    loop.inclusive ||
    loop.pointwise ||
    loop.vector ||
    loop.reduction ||
    loop.bestRow ||
    loop.floatRows ||
    loop.tile ||
    loop.blit ||
    loop.columns ||
    body.length > 48 ||
    (start.kind === 'num' && end.kind === 'num' && end.value - start.value < 6)
  )
    return
  const stores = new Set()
  const changed = new Set()
  let budget = 640
  function eligible(statements) {
    return statements.every(s => {
      if (--budget < 0) return false
      if (s.kind === 'branch') return s.test.pure && eligible(s.yes) && eligible(s.no)
      if ((s.kind !== 'init' && s.kind !== 'set') || s.transfer || !s.x.pure) return false
      if (s.a?.kind === 'load') stores.add(s.a.arr)
      else changed.add(s.sym ?? s.a.sym)
      return true
    })
  }
  if (!eligible(body)) return

  const zero = { terms: new Map(), delta: 0 }
  function combine(a, b, scale) {
    if (!a || !b) return
    const terms = new Map(a.terms)
    for (const [sym, c] of b.terms)
      terms.set(sym, ((terms.get(sym) ?? 0) + Math.imul(c, scale)) | 0)
    if (terms.size > 6) return
    return { terms, delta: (a.delta + Math.imul(b.delta, scale)) | 0 }
  }
  function affine(x, locals) {
    if (--budget < 0 || x.ty !== 'int') return
    if (x.kind === 'num') return { terms: zero.terms, delta: x.value }
    if (x.kind === 'read') {
      // An assignment must dominate its use in this iteration. Never
      // substitute an old loop-carried value or a shadow with the same name.
      if (changed.has(x.sym)) return locals.get(x.sym)
      if (x.sym.kind !== 'local') return
      return { terms: new Map([[x.sym, 1]]), delta: 0 }
    }
    if (x.kind !== 'binary') return
    if (x.op === '+' || x.op === '-')
      return combine(affine(x.a, locals), affine(x.b, locals), x.op === '+' ? 1 : -1)
    if (x.op === '*') {
      if (x.a.kind === 'num') return combine(zero, affine(x.b, locals), x.a.value)
      if (x.b.kind === 'num') return combine(zero, affine(x.a, locals), x.b.value)
    }
  }

  let indirect = false
  const cells = new Map(),
    groups = new Map()
  function access(x, locals) {
    const { arr } = x
    if (!x.proved || arr.flex || arr.kind !== 'buffer' || arr.storage === 'byte') return false
    const base = affine(x.index, locals)
    if (!base) {
      if (x.index.kind !== 'read' || x.index.sym.kind !== 'local' || x.cached || cells.has(x))
        return false
      indirect = true
      return true
    }
    const bytes = x.ty === 'double' ? 8 : 4
    const stride = Math.imul(base.terms.get(idx) ?? 0, bytes)
    const terms = [...base.terms]
      .filter(([sym, c]) => sym !== idx && c !== 0)
      .map(([sym, c]) => [sym, Math.imul(bytes, c)])
      .sort(([a], [b]) => a.index - b.index)
    const address = (Math.imul(base.delta, bytes) + arr.offset) | 0
    const key = arr.offset + '/' + stride + '/' + terms.map(([s, c]) => s.index + '=' + c).join(',')
    const seen = cells.get(x)
    if (seen) return seen.group.key === key && seen.address === address
    if (!groups.has(key)) groups.set(key, { key, stride, terms, base: address })
    const group = groups.get(key)
    group.base = Math.min(group.base, address)
    cells.set(x, { group, address, fixed: !stride && !stores.has(arr) })
    return true
  }
  function expression(x, locals) {
    if (--budget < 0) return false
    const visit = v => expression(v, locals)
    switch (x.kind) {
      case 'num':
      case 'read':
        return true
      case 'binary':
        return visit(x.a) && visit(x.b)
      case 'unary':
      case 'convert':
        return visit(x.x)
      case 'builtin':
        return x.args.every(visit)
      case 'choose':
        return visit(x.test) && visit(x.yes) && visit(x.no)
      case 'load':
        return access(x, locals)
      default:
        return false
    }
  }
  function scan(statements, locals) {
    for (const s of statements) {
      if (s.kind === 'branch') {
        if (
          !expression(s.test, locals) ||
          !scan(s.yes, new Map(locals)) ||
          !scan(s.no, new Map(locals))
        )
          return false
        // Neither arm necessarily ran. Only later assignments can be used.
        locals.clear()
        continue
      }
      if (!expression(s.x, locals)) return false
      if (s.a?.kind === 'load') {
        if (!s.a.pure || !access(s.a, locals)) return false
      } else locals.set(s.sym ?? s.a.sym, affine(s.x, locals))
    }
    return true
  }
  if (!scan(body, new Map()) || budget < 0 || groups.size > 8) return
  const length = start.kind === 'num' && end.kind === 'num' ? end.value - start.value : 0
  // Scalar consumers such as IIR filters need their previous floating-point
  // result. Retain the order and amortize the loop test over several samples.
  if (
    !stores.size &&
    !indirect &&
    length >= 128 &&
    length % 4 === 0 &&
    cells.size &&
    cells.size <= 6 &&
    budget >= 545 &&
    body.every(q => q.kind !== 'branch') &&
    [...cells].every(([x, c]) => x.ty === 'double' && c.group.stride === 8)
  ) {
    const steps = length % 8 === 0 && budget >= 580 ? 8 : 4
    return { cells, groups: [...groups.values()], steps, lane: 0, ordered: true }
  }
  if (cells.size < (indirect ? 3 : 4)) return
  // Pointer setup costs more than a single access. Bound both the number
  // of live pointers and the code duplicated for a two-step loop.
  const pairs =
    length >= 12 && length % 2 === 0 && cells.size <= 12 && body.length <= 8 && budget >= 440
  return { cells, groups: [...groups.values()], steps: pairs ? 2 : 1, lane: 0 }
}
