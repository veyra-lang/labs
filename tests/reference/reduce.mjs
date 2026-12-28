// Plan a four-lane i32 reduction. Only loops without visible writes, traps or
// loop-carried values other than the named reductions are eligible.
const operators = new Set([
  '+',
  '-',
  '*',
  '&',
  '|',
  '^',
  '<<',
  '>>',
  '>>>',
  '==',
  '!=',
  '<',
  '>',
  '<=',
  '<=u',
  '>=',
])
const builtins = new Set(['min', 'max', 'abs', 'sqr', 'popcnt'])
const shifts = new Set(['<<', '>>', '>>>'])
// A mask-select is useful when it unlocks SIMD. Keep the original branch
// in the scalar tail and in loops with dependencies or possible traps.
// A ladder of integer bins may add a different amount for every range.
// Select the amounts, never the loop-carried accumulator. A read of the
// accumulator in a predicate or amount still disqualifies vectorization.
function additive(s) {
  if (s.kind !== 'branch' || s.yes.length !== 1) return null
  const dest = s.yes[0].a
  if (!dest || dest.kind !== 'read' || dest.ty !== 'int' || dest.sym.kind !== 'local') return null
  const zero = { kind: 'num', value: 0, ty: 'int', pure: true, t: s.test.t }
  function amount(node, depth) {
    if (depth > 8) return null
    if (node.kind === 'set') {
      if (
        node.a.kind !== 'read' ||
        node.a.sym !== dest.sym ||
        !node.x.pure ||
        node.x.kind !== 'binary' ||
        node.x.op !== '+' ||
        node.x.a.kind !== 'read' ||
        node.x.a.sym !== dest.sym
      )
        return null
      return node.x.b
    }
    if (node.kind !== 'branch' || !node.test.pure || node.yes.length !== 1 || node.no.length > 1)
      return null
    const a = amount(node.yes[0], depth + 1),
      b = node.no.length ? amount(node.no[0], depth + 1) : zero
    if (!a || !b) return null
    return {
      kind: 'choose',
      test: node.test,
      yes: node.negate ? b : a,
      no: node.negate ? a : b,
      ty: 'int',
      pure: true,
      t: node.test.t,
    }
  }
  const value = amount(s, 0)
  return value
    ? {
        kind: 'set',
        a: dest,
        x: { kind: 'binary', a: dest, op: '+', b: value, ty: 'int', pure: true, t: s.test.t },
      }
    : null
}
function conditional(s) {
  const sums = additive(s)
  if (sums) return sums
  if (s.kind !== 'branch' || !s.test.pure || s.yes.length !== 1 || s.no.length > 1) return s
  const a = s.yes[0],
    b = s.no[0]
  if (
    a.kind !== 'set' ||
    a.a.kind !== 'read' ||
    a.a.sym.kind !== 'local' ||
    a.a.ty !== 'int' ||
    !a.x.pure
  )
    return s
  if (b && (b.kind !== 'set' || b.a.kind !== 'read' || b.a.sym !== a.a.sym || !b.x.pure)) return s
  if (
    !b &&
    a.x.kind === 'builtin' &&
    ['min', 'max'].includes(a.x.name) &&
    a.x.args[0].kind === 'read' &&
    a.x.args[0].sym === a.a.sym
  ) {
    const [dest, amount] = a.x.args
    const skip = {
      kind: 'num',
      ty: 'int',
      value: a.x.name === 'min' ? 2147483647 : -2147483648,
      pure: true,
      t: s.test.t,
    }
    const term = {
      kind: 'choose',
      test: s.test,
      yes: s.negate ? skip : amount,
      no: s.negate ? amount : skip,
      ty: 'int',
      t: s.test.t,
      pure: true,
    }
    return { ...a, x: { ...a.x, args: [dest, term] } }
  }
  const alt = b?.x ?? { ...a.a, pure: true }
  const yes = s.negate ? alt : a.x,
    no = s.negate ? a.x : alt
  return {
    kind: 'set',
    a: a.a,
    x: { kind: 'choose', test: s.test, yes, no, ty: 'int', t: s.test.t, pure: true },
  }
}
export function integerReduction(loop, native = false) {
  const { start, end, idx } = loop
  const bound = x => x.kind === 'num' || (x.kind === 'read' && x.sym.kind === 'local')
  const variable = start.kind !== 'num' || end.kind !== 'num'
  const body = loop.body.map(conditional)
  if (
    loop.pointwise ||
    !bound(start) ||
    !bound(end) ||
    loop.inclusive ||
    (!variable && end.value - start.value < 12) ||
    body.length > 64 ||
    (!variable && start.value < 0)
  )
    return null
  const targets = new Set(),
    env = new Map(),
    reduced = new Set(),
    plan = []
  // A single, final, consecutive store is legal if every read from the
  // same buffer addresses precisely the same row. This excludes stencils.
  const final = body.at(-1),
    write = final?.kind === 'set' && final.a.kind === 'load' ? final.a : null
  if (
    write &&
    (!write.proved ||
      write.ty !== 'int' ||
      write.arr.flex ||
      write.arr.kind !== 'buffer' ||
      write.arr.storage === 'byte' ||
      write.index.kind !== 'read' ||
      write.index.sym !== idx ||
      final.transfer)
  )
    return null
  for (const s of body) {
    if (write && s === final) continue
    if (s.kind === 'init' && s.sym.ty === 'int') targets.add(s.sym)
    else if (
      s.kind === 'set' &&
      s.a.kind === 'read' &&
      s.a.ty === 'int' &&
      s.a.sym.kind === 'local'
    )
      targets.add(s.a.sym)
    else return null
  }
  let reads = 0,
    limit = 300
  // Return a loop-invariant offset expression with a coefficient for the lane ID.
  function affine(x) {
    if (--limit < 0) return null
    if (x.kind === 'num') return { coefficient: 0, expr: x }
    if (x.kind === 'read') {
      if (x.sym === idx) return { coefficient: 1, expr: x }
      if (!targets.has(x.sym)) return { coefficient: 0, expr: x }
      return env.get(x.sym)?.affine ?? null
    }
    if (x.kind !== 'binary' || !['+', '-', '*'].includes(x.op)) return null
    const l = affine(x.a),
      r = affine(x.b)
    if (!l || !r) return null
    // The address is affine in the induction variable only if multiplying
    // its varying part by a constant. Keep the same wrapping i32 arithmetic.
    if (x.op === '*' && (l.coefficient || r.coefficient)) {
      if (x.a.kind === 'num')
        return { expr: { ...x, b: r.expr }, coefficient: Math.imul(x.a.value, r.coefficient) }
      if (x.b.kind === 'num')
        return { expr: { ...x, a: l.expr }, coefficient: Math.imul(x.b.value, l.coefficient) }
      return null
    }
    return {
      expr: { ...x, a: l.expr, b: r.expr },
      coefficient: (l.coefficient + (x.op === '-' ? -1 : 1) * r.coefficient) | 0,
    }
  }
  function widen(x) {
    if (--limit < 0 || !x.pure || (x.ty !== 'int' && x.ty !== 'bool')) return null
    switch (x.kind) {
      case 'num':
        return x
      case 'read': {
        if (x.sym === idx) return { kind: 'induction' }
        if (!targets.has(x.sym)) return x
        const local = env.get(x.sym)
        return local ? { kind: 'slot', slot: local.slot } : null
      }
      case 'load': {
        if (!x.proved || x.arr.ty !== 'int' || x.arr.flex) return null
        if (write && x.arr === write.arr && (x.index.kind !== 'read' || x.index.sym !== idx))
          return null
        const offset = affine(x.index)
        if (!offset) return null
        if (offset.coefficient === 0) return { ...x, index: offset.expr, kind: 'broadcast' }
        // Gather only proven, read-only int cells. Consecutive groups never
        // read a padding lane. Leave fixed interleaved loops to the native
        // compiler, which can use its own deinterleaving instructions.
        if (
          !write &&
          (!native || variable) &&
          x.arr.storage !== 'byte' &&
          x.arr.kind === 'buffer' &&
          offset.coefficient > 1 &&
          offset.coefficient <= 65536
        ) {
          reads++
          return { ...x, index: offset.expr, kind: 'gather', step: offset.coefficient }
        }
        if (offset.coefficient !== 1) return null
        reads++
        return { ...x, index: offset.expr }
      }
      case 'unary':
      case 'convert': {
        if (x.kind === 'convert' && x.x.ty !== 'bool') return null
        const val = widen(x.x)
        return val ? { ...x, x: val } : null
      }
      case 'binary': {
        if ((x.op === '/' || x.op === '%') && x.b.kind === 'num' && x.b.value > 0) {
          const value = widen(x.a)
          if (!value) return null
          const d = x.b.value
          if (d === 1) return x.op === '/' ? value : { kind: 'num', ty: 'int', value: 0 }
          const bits = 32 - Math.clz32(d - 1)
          if ((d & (d - 1)) === 0)
            return { kind: 'quotient', value, shift: bits, remainder: x.op === '%', d }
          // For a non-power-of-two d below 2^bits, rounding the reciprocal
          // upward adds less than 1/d error for every signed 32-bit input.
          // The high product and shift give floor for positive operands.
          // A negative input needs +1 even at exact multiples of d.
          const div = BigInt(d)
          const factor = Number(BigInt.asIntN(32, ((1n << BigInt(31 + bits)) + div - 1n) / div))
          return { kind: 'quotient', value, shift: bits - 1, factor, remainder: x.op === '%', d }
        }
        if (!operators.has(x.op)) return null
        if (shifts.has(x.op) && x.b.kind !== 'num') return null
        const a = widen(x.a),
          b = widen(x.b)
        return a && b ? { ...x, a, b } : null
      }
      case 'builtin': {
        if (!builtins.has(x.name)) return null
        const args = x.args.map(widen)
        return args.every(Boolean) ? { ...x, args } : null
      }
      case 'choose': {
        const test = widen(x.test),
          yes = widen(x.yes),
          no = widen(x.no)
        return test && yes && no ? { ...x, test, yes, no } : null
      }
      default:
        return null
    }
  }
  for (const s of body) {
    if (write && s === final) {
      const value = widen(s.x)
      if (!value) return null
      plan.push({ write, value, slot: plan.length })
      continue
    }
    const dest = s.sym ?? s.a.sym
    const x = s.x
    if (reduced.has(dest)) return null
    const first = !env.has(dest)
    let op = null,
      term = x
    if (
      first &&
      x.kind === 'binary' &&
      ['+', '^', '|', '&'].includes(x.op) &&
      x.a.kind === 'read' &&
      x.a.sym === dest
    ) {
      op = x.op
      term = x.b
    } else if (
      first &&
      x.kind === 'builtin' &&
      ['min', 'max'].includes(x.name) &&
      x.args[0].kind === 'read' &&
      x.args[0].sym === dest
    ) {
      op = x.name
      term = x.args[1]
    }
    let value
    if (s.edge) {
      // A previous-flag dependency is legal only when initialized outside the
      // loop and assigned once from the flag at the very end of each row.
      const { flag, previous } = s.edge
      const next = body.at(-1)
      if (
        !env.has(flag) ||
        env.has(previous) ||
        reduced.has(previous) ||
        next.a?.sym !== previous ||
        next.x?.sym !== flag ||
        next.x.kind !== 'read' ||
        body.filter(v => v.a?.sym === previous || v.sym === previous).length !== 1
      )
        return null
      value = { kind: 'edge', previous, flag: env.get(flag).slot }
    } else value = widen(term)
    if (!value) return null
    const slot = plan.length
    if (op) reduced.add(dest)
    else env.set(dest, { slot, affine: affine(term) })
    plan.push({ op, dest, value, slot })
  }
  if ((!write && !reduced.size) || !reads) return null
  return {
    plan,
    write,
    variable,
    shifted: variable && start.value !== 0,
    final: [...env].map(([dest, v]) => ({ dest, slot: v.slot })),
  }
}

// For a short read-only gather plan, calculate invariant integer factors and
// the starting addresses once. The existing row plan has already classified
// every read of a changing local as a slot, induction variable or recurrence.
// Keep the ordinary plan if any input lacks a complete proof.
export function wasmReductionInputs({ plan, shifted, write }) {
  if (!shifted || write || plan.length > 8) return
  const inputs = new Map()
  let budget = 160,
    gathered = false,
    valid = true
  const cell = x =>
    x.proved && !x.arr.flex && !x.cached && x.arr.kind === 'buffer' && x.arr.storage !== 'byte'
  function invariant(x) {
    if (--budget < 0 || x.ty !== 'int' || !x.pure) return
    if (x.kind === 'num' || x.kind === 'read') return x
    if (x.kind === 'broadcast' && cell(x)) return { ...x, kind: 'load' }
    if (x.kind !== 'binary' || !['+', '-', '*'].includes(x.op)) return
    const a = invariant(x.a),
      b = invariant(x.b)
    if (a && b) return { ...x, a, b }
  }
  function prepare(x) {
    if (x.kind === 'slot') return x
    if (--budget < 0 || x.ty !== 'int' || !x.pure) {
      valid = false
      return x
    }
    if (x.kind === 'num' || x.kind === 'read') return x
    if ((x.kind === 'load' || x.kind === 'gather') && cell(x)) {
      if (x.kind === 'gather') gathered = true
      inputs.set(x, { step: x.step ?? 1 })
      return x
    }
    const scalar = invariant(x)
    if (scalar) {
      inputs.set(x, { scalar })
      return x
    }
    if (x.kind !== 'binary' || !['+', '-', '*'].includes(x.op)) {
      valid = false
      return x
    }
    // Multiplication is associative modulo 2^32. Combine the two fixed
    // operands in (fixed * varying) * fixed. Never regroup floating point.
    if (
      x.op === '*' &&
      x.a.kind === 'binary' &&
      x.a.op === '*' &&
      invariant(x.a.a) &&
      invariant(x.b)
    ) {
      x = { ...x, a: { ...x.a, b: x.b }, b: x.a.b }
    }
    return { ...x, a: prepare(x.a), b: prepare(x.b) }
  }
  const steps = plan.map(p => ({ ...p, value: prepare(p.value) }))
  if (valid && gathered && budget >= 0 && inputs.size <= 8) return { plan: steps, inputs }
}

// Fixed read-only reductions can handle a one-to-three-element remainder
// with an overlapping last vector. Do not copy a recurrence, an edge or a
// write. The final pass materializes every lane, including all live locals.
export function maskedTail(s, plan) {
  if (
    plan.length > 0 &&
    !s.reduction.write &&
    (s.end.value - s.start.value) % 4 !== 0 &&
    plan.every(row => row.value.kind !== 'edge') &&
    s.body.every(q => q.kind === 'init' || q.kind === 'set')
  ) {
    // A final vector below overwrites every scratch assignment.
    // Widening already rejected any use before the first assignment.
    // Keep exactly the roots needed for the loop's reductions.
    const roots = new Set()
    let safe = true
    function follow(x) {
      if (!x) return
      if (x.kind === 'slot') roots.add(x.slot)
      else if (x.kind === 'binary') {
        follow(x.a)
        follow(x.b)
      } else if (x.kind === 'builtin') x.args.forEach(follow)
      else if (x.kind === 'choose') {
        follow(x.test)
        follow(x.yes)
        follow(x.no)
      } else if (x.kind === 'unary' || x.kind === 'convert') follow(x.x)
      else if (x.kind === 'quotient') follow(x.value)
      else if (!['num', 'read', 'broadcast', 'load', 'gather', 'induction'].includes(x.kind))
        safe = false
    }
    for (let pos = plan.length - 1; pos >= 0; pos--) {
      const q = plan[pos]
      if (q.op || roots.has(q.slot)) {
        roots.add(q.slot)
        follow(q.value)
      }
    }
    if (safe) return roots
  }
}

// Several stencil taps often share a row expression. Lift the address of
// the first tap and express the others as small static displacements.
// Use the exact same base expression and identities for locals. A result
// of zero is a valid offset. Any unsupported tree stays on the normal path.
export function neighbourhood(s, plan) {
  if (s.reduction.write || s.reduction.variable || s.end.value - s.start.value < 16) return
  let budget = 640
  const offsets = new Map()
  let array,
    first,
    min = Infinity,
    key
  function strip(x) {
    if (--budget < 0) return
    if (x.kind === 'read') {
      if (x.sym.kind !== 'local') return
      return { id: 'r' + x.sym.index, c: 0 }
    }
    if (x.kind === 'num') return { id: '', c: x.value }
    if (x.kind !== 'binary' || !['+', '-', '*'].includes(x.op)) return
    const a = strip(x.a),
      b = strip(x.b)
    if (!a || !b || a.id.length + b.id.length > 200) return
    if (x.op === '*') {
      if (!a.id && !b.id) return { id: '', c: Math.imul(a.c, b.c) }
      return { id: '(' + a.id + '@' + a.c + '*' + b.id + '@' + b.c + ')', c: 0 }
    }
    const sign = x.op === '+' ? 1 : -1
    return {
      id: !b.id ? a.id : !a.id && sign === 1 ? b.id : '(' + a.id + x.op + b.id + ')',
      c: (a.c + sign * b.c) | 0,
    }
  }
  function visit(x) {
    if (--budget < 0) return false
    switch (x.kind) {
      case 'slot':
      case 'induction':
      case 'read':
      case 'num':
        return true
      case 'unary':
      case 'convert':
        return visit(x.x)
      case 'quotient':
        return visit(x.value)
      case 'binary':
        return visit(x.a) && visit(x.b)
      case 'choose':
        return visit(x.test) && visit(x.yes) && visit(x.no)
      case 'builtin':
        return x.args.every(visit)
      case 'load': {
        if (
          !x.proved ||
          x.arr.kind !== 'buffer' ||
          x.arr.storage === 'byte' ||
          x.arr.flex ||
          x.cached
        )
          return false
        const base = strip(x.index)
        if (!base || !base.id || (array && (array !== x.arr || key !== base.id))) return false
        array = x.arr
        key = base.id
        if (base.c < min) {
          first = x.index
          min = base.c
        }
        offsets.set(x, base.c)
        return true
      }
      default:
        return false
    }
  }
  if (!plan.every(q => visit(q.value)) || offsets.size < 3 || offsets.size > 40) return
  for (const [x, c] of offsets) {
    if (c - min >= array.size) return
    offsets.set(x, 4 * (c - min))
  }
  return { first, array, offsets }
}

// Independent short searches can share a vector across outer iterations.
// Expand only the value of the cursor, leaving the original loop for the
// scalar tail. Every possible test in the guarded interval must be pure.
// The ordinary reduction planner still rejects dependent or unsafe lanes.
export function searchReduction(loop) {
  const { start, end, body } = loop
  if (
    start.kind !== 'num' ||
    end.kind !== 'num' ||
    loop.inclusive ||
    end.value - start.value < 24 ||
    body.length > 10
  )
    return
  const i = body.findIndex(s => s.kind === 'while')
  if (i < 1) return
  const first = body[i - 1],
    scan = body[i]
  const dest =
    first.kind === 'init'
      ? first.sym
      : first.kind === 'set' && first.a.kind === 'read' && !first.transfer
        ? first.a.sym
        : null
  const read = x => x.kind === 'read' && x.sym === dest
  if (
    dest?.kind !== 'local' ||
    dest.ty !== 'int' ||
    first.x.kind !== 'num' ||
    scan.body.length !== 1 ||
    scan.sweep ||
    scan.test.kind !== 'binary' ||
    scan.test.op !== '&&'
  )
    return
  const step = scan.body[0],
    guard = scan.test.a
  if (
    step.kind !== 'set' ||
    step.transfer ||
    !read(step.a) ||
    step.x.kind !== 'binary' ||
    !read(step.x.a) ||
    step.x.b.kind !== 'num' ||
    step.x.b.value !== 1 ||
    guard.kind !== 'binary' ||
    !read(guard.a) ||
    guard.b.kind !== 'num'
  )
    return
  const forward = step.x.op === '+' && ['<', '<='].includes(guard.op)
  const backward = step.x.op === '-' && ['>', '>='].includes(guard.op)
  if (!forward && !backward) return
  const stride = forward ? 1 : -1
  const stop = guard.b.value + (guard.op.length === 2 ? stride : 0)
  const count = (stop - first.x.value) * stride
  // The final update is observable too. Decline a wrapping stop, even
  // when a typical input would have ended the search much earlier.
  if (count < 2 || count > 16 || stop < -2147483648 || stop > 2147483647) return
  const literal = value => ({ ...first.x, value })
  let budget = 160,
    loads = 0,
    usesCursor = false
  function at(x, value) {
    if (--budget < 0 || !x.pure || (x.ty !== 'int' && x.ty !== 'bool')) return
    if (read(x)) {
      usesCursor = true
      return literal(value)
    }
    if (x.kind === 'num' || x.kind === 'read') return x
    if (x.kind === 'load' && x.proved && !x.cached && !x.arr.flex) {
      const index = at(x.index, value)
      if (index) {
        loads++
        return { ...x, index }
      }
    }
    if (x.kind !== 'binary') return
    const a = at(x.a, value),
      b = at(x.b, value)
    if (!a || !b) return
    if (x.op === '*' && a.kind === 'num' && b.kind === 'num')
      return literal(Math.imul(a.value, b.value))
    return { ...x, a, b }
  }
  // Start with the all-true exit. Each failed test selects its own cursor
  // over every later match, so the first failure wins in either direction.
  let x = literal(stop)
  for (let k = count - 1; k >= 0; k--) {
    const value = first.x.value + k * stride
    const test = at(scan.test.b, value)
    if (!test || !loads || !usesCursor) return
    x = { kind: 'choose', test, yes: x, no: literal(value), ty: 'int', pure: true, t: scan.test.t }
  }
  const expanded = body.slice()
  expanded.splice(i - 1, 2, { ...first, x })
  const reduction = integerReduction({ ...loop, body: expanded })
  if (reduction && !reduction.write) return { ...reduction, search: true }
}
