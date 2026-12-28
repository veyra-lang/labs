// Forward conditional values only when their next consumer is a number,
// not a control edge. All reads and writes keep the original iteration order.
const local = s =>
  s?.kind === 'set' && s.a.kind === 'read' && s.a.sym.kind === 'local' && s.a.ty === 'int'
const number = (s, v) => local(s) && s.x.kind === 'num' && s.x.value === v

// Pick the independent step before consuming the previous counter. Moving
// a clamp from just the downward arm onto all three arms requires a proof:
// the incoming value is above the floor, even all upward steps cannot
// overflow and one step from the floor cannot underflow. The upper-bound
// version reverses those inequalities. No test may perform an extra load,
// call, division or other potentially trapping operation.
export function clippedCounter(loop, env) {
  const { start, end, body } = loop
  if (
    loop.pointwise ||
    loop.tile ||
    loop.columns ||
    start.kind !== 'num' ||
    end.kind !== 'num' ||
    body.length > 16
  )
    return
  const trips = end.value - start.value + (loop.inclusive ? 1 : 0)
  if (trips < 4) return
  const operand = x => x.kind === 'num' || (x.kind === 'read' && x.sym.kind === 'local')
  const simple = x =>
    x.pure &&
    x.kind === 'binary' &&
    ['<', '<=', '>', '>=', '==', '!='].includes(x.op) &&
    x.a.ty === 'int' &&
    operand(x.a) &&
    operand(x.b)
  const branch = body.find(s => s.kind === 'branch')
  if (
    !branch ||
    branch.negate ||
    branch.yes.length !== 1 ||
    branch.no.length !== 1 ||
    !simple(branch.test)
  )
    return
  const first = branch.yes[0],
    tail = branch.no[0]
  if (
    !local(first) ||
    first.transfer ||
    tail.kind !== 'branch' ||
    tail.negate ||
    tail.yes.length !== 1 ||
    tail.no.length ||
    !simple(tail.test)
  )
    return
  const second = tail.yes[0],
    sym = first.a.sym
  if (
    !local(second) ||
    second.transfer ||
    second.a.sym !== sym ||
    second.x.kind !== 'builtin' ||
    !['min', 'max'].includes(second.x.name)
  )
    return
  const interval = env.get(sym)
  if (!interval) return
  for (const s of body) {
    if (s === branch) continue
    if (s.kind !== 'init' && !local(s)) return
    if ((s.sym ?? s.a.sym) === sym || s.transfer || !s.x.pure) return
  }
  const limit = second.x.args.find(x => x.kind === 'num')
  const inner = second.x.args.find(x => x.kind === 'binary')
  if (!limit || !inner) return
  function step(x) {
    if (x.kind !== 'binary' || x.a.kind !== 'read' || x.a.sym !== sym || x.b.kind !== 'num') return
    if (x.op === '+') return x.b.value
    if (x.op === '-') return -x.b.value
  }
  const a = step(first.x),
    b = step(inner)
  if (!a || !b || Math.abs(a) > 2147483647 || Math.abs(b) > 2147483647) return
  const lo = -2147483648,
    hi = 2147483647
  if (second.x.name === 'max') {
    if (
      a < 0 ||
      b > 0 ||
      interval[0] < limit.value ||
      interval[1] + trips * a > hi ||
      limit.value + b < lo
    )
      return
  } else if (
    a > 0 ||
    b < 0 ||
    interval[1] > limit.value ||
    interval[0] + trips * a < lo ||
    limit.value + b > hi
  )
    return

  const literal = value => ({ kind: 'num', value, ty: 'int', t: first.x.t, pure: true })
  const choose = (test, yes, no) => ({
    kind: 'choose',
    test,
    yes,
    no,
    select: true,
    ty: 'int',
    t: test.t,
    pure: true,
  })
  const delta = choose(branch.test, literal(a), choose(tail.test, literal(b), literal(0)))
  const update = { ...first.x, op: '+', b: delta }
  body[body.indexOf(branch)] = { ...first, x: { ...second.x, args: [limit, update] } }
  return true
}
const truth = (test, invert = false) => ({
  kind: 'convert',
  ty: 'int',
  t: test.t,
  pure: true,
  x: invert ? { kind: 'unary', ty: 'bool', op: '!', x: test, t: test.t } : test,
})
// Both arms of a choice can write the same cell. The index is a local,
// so computing its already-checked address before the test cannot change
// the effect of a call in the test. Only cheap, non-trapping operands may
// run unconditionally. Keep calls, long reductions and divisions lazy.
function conditionalStore({ test, yes, no, negate }) {
  if (yes.length !== 1 || no.length !== 1) return
  let remaining = 12
  function cheap(x) {
    if (!x.pure || --remaining < 0) return false
    switch (x.kind) {
      case 'num':
      case 'read':
        return true
      case 'load':
        return cheap(x.index)
      case 'unary':
      case 'convert':
        return cheap(x.x)
      case 'binary':
        return x.op !== '/' && x.op !== '%' && cheap(x.a) && cheap(x.b)
      case 'builtin':
        return ['min', 'max', 'abs', 'sqr'].includes(x.name) && x.args.every(cheap)
      default:
        return false
    }
  }
  const eligible = s =>
    s.kind === 'set' &&
    !s.compound &&
    !s.transfer &&
    s.a.kind === 'load' &&
    s.a.proved &&
    s.a.arr.kind === 'buffer' &&
    !s.a.arr.flex &&
    s.a.index.kind === 'read' &&
    s.a.index.sym.kind === 'local' &&
    cheap(s.x)
  const a = yes[0],
    b = no[0]
  if (!eligible(a) || !eligible(b) || a.a.arr !== b.a.arr || a.a.index.sym !== b.a.index.sym) return
  return {
    ...a,
    x: {
      kind: 'choose',
      test,
      yes: negate ? b.x : a.x,
      no: negate ? a.x : b.x,
      ty: a.a.ty,
      t: test.t,
      pure: test.pure,
      select: true,
    },
  }
}

export function predicate(f) {
  let changed = 0
  function visit(body, loop = false) {
    for (let i = body.length - 1; i >= 0; i--) {
      const branch = body[i]
      if (branch.body) visit(branch.body, true)
      if (branch.kind !== 'branch') continue
      const { test, yes, no } = branch
      visit(yes, loop)
      visit(no, loop)
      if (!loop) continue
      const store = conditionalStore(branch)
      if (store) {
        body[i] = store
        changed++
        continue
      }
      if (!test.pure) continue
      // A run starts on a false-to-true edge. First calculate the current
      // flag, then count the transition before assigning the previous flag.
      const hit = yes[0],
        update = yes[1],
        reset = no[0]
      if (
        yes.length === 2 &&
        no.length === 1 &&
        local(hit) &&
        number(update, 1) &&
        number(reset, 0) &&
        update.a.sym === reset.a.sym &&
        hit.a.sym !== update.a.sym &&
        hit.x.kind === 'binary' &&
        hit.x.op === '+' &&
        hit.x.a.kind === 'read' &&
        hit.x.a.sym === hit.a.sym &&
        hit.x.b.kind === 'convert'
      ) {
        const edge = hit.x.b.x
        if (
          edge.kind === 'binary' &&
          edge.op === '==' &&
          edge.a.kind === 'read' &&
          edge.a.sym === update.a.sym &&
          edge.b.kind === 'num' &&
          edge.b.value === 0
        ) {
          const sym = { kind: 'local', index: f.locals.length, mutable: false, ty: 'int' }
          f.locals.push(sym)
          const now = { kind: 'read', t: test.t, ty: 'int', sym }
          const pulse = { kind: 'binary', t: test.t, ty: 'int', op: '&', a: now, b: hit.x.b }
          body.splice(
            i,
            1,
            { kind: 'init', sym, x: truth(test, branch.negate), t: test.t },
            { ...hit, x: { ...hit.x, b: pulse }, edge: { flag: sym, previous: update.a.sym } },
            { ...update, x: now },
          )
          changed++
          continue
        }
      }
      // Replace "r=0; if cond { r=1 }" with a comparison. Retain the
      // initial assignment in case the predicate itself reads r.
      const prev = body[i - 1]
      if (
        !no.length &&
        yes.length === 1 &&
        number(yes[0], 1) &&
        number(prev, 0) &&
        prev.a.sym === yes[0].a.sym
      ) {
        body[i] = { ...yes[0], x: truth(test, branch.negate) }
        changed++
      }
    }
  }
  visit(f.checked)
  return changed
}

// Turn a guarded correction of a row and an optional counter into a map
// and a reduction. The materialized value and flag are evaluated once.
export function guardRows(f) {
  let changed = 0
  function visit(body) {
    for (const s of body) {
      if (s.body) visit(s.body)
      if (s.yes) {
        visit(s.yes)
        visit(s.no)
      }
      if (s.kind !== 'range' || s.pointwise || s.tile || s.body.length !== 2) continue
      const [write, branch] = s.body,
        place = write.a
      if (
        write.kind !== 'set' ||
        write.transfer ||
        place.kind !== 'load' ||
        place.ty !== 'int' ||
        place.arr.storage === 'byte' ||
        place.arr.flex ||
        place.arr.kind !== 'buffer' ||
        !place.proved ||
        !write.x.pure ||
        place.index.kind !== 'read' ||
        place.index.sym !== s.idx
      )
        continue
      if (
        branch.kind !== 'branch' ||
        branch.no.length ||
        branch.yes.length < 1 ||
        branch.yes.length > 2
      )
        continue
      const [correct, increment] = branch.yes,
        test = branch.test
      const cell = x =>
        x.kind === 'load' && x.arr === place.arr && x.index.kind === 'read' && x.index.sym === s.idx
      const fixed = x => x.kind === 'num' || x.kind === 'read'
      function safe(x) {
        if (!x.pure || x.ty !== 'int') return false
        if (fixed(x)) return true
        if (x.kind === 'load')
          return x.proved && !x.arr.flex && x.arr !== place.arr && fixed(x.index)
        return (
          x.kind === 'binary' &&
          ['+', '-', '*', '&', '|', '^'].includes(x.op) &&
          safe(x.a) &&
          safe(x.b)
        )
      }
      if (test.kind !== 'binary' || !test.pure || !cell(test.a) || !fixed(test.b)) continue
      if (
        correct.kind !== 'set' ||
        correct.transfer ||
        !cell(correct.a) ||
        correct.x.kind !== 'binary' ||
        correct.x.op !== '+' ||
        !cell(correct.x.a) ||
        !safe(correct.x.b)
      )
        continue
      if (
        increment &&
        (!local(increment) ||
          increment.x.kind !== 'binary' ||
          increment.x.op !== '+' ||
          increment.x.a.kind !== 'read' ||
          increment.x.a.sym !== increment.a.sym ||
          increment.x.b.kind !== 'num' ||
          increment.x.b.value !== 1)
      )
        continue
      // Compound stores cache their lvalue for evaluation of the RHS.
      // Keep that form only if its cached load is the top-level operand.
      if (write.compound && (write.x.kind !== 'binary' || !cell(write.x.a) || !safe(write.x.b)))
        continue
      const steps = []
      const t = write.t ?? test.t
      function remember(x) {
        const sym = { kind: 'local', index: f.locals.length, mutable: false, ty: 'int' }
        f.locals.push(sym)
        steps.push({ kind: 'init', sym, x, t })
        return { kind: 'read', sym, ty: 'int', t }
      }
      const result = remember(
        write.compound ? { ...write.x, a: { ...write.x.a, cached: undefined } } : write.x,
      )
      const flag = remember(truth({ ...test, a: result }, branch.negate))
      const change = {
        kind: 'binary',
        op: '&',
        ty: 'int',
        t,
        a: { kind: 'unary', ty: 'int', t, op: '-', x: flag },
        b: correct.x.b,
      }
      const updated = remember({ ...correct.x, a: result, b: change })
      if (increment) steps.push({ ...increment, x: { ...increment.x, b: flag } })
      s.body = [...steps, { ...write, compound: false, x: updated }]
      changed++
    }
  }
  visit(f.checked)
  return changed
}

// Membership in a closed signed interval is one unsigned comparison after
// translation by its lower bound. If a disjoint second interval differs
// only by one constant bit, erase that bit before translating.
export function combineBounds(q) {
  if (q.kind !== 'binary' || q.ty !== 'bool' || !q.pure) return
  const lit = value => ({ kind: 'num', value, ty: 'int', pure: true, t: q.t })
  const op = (a, operator, b) => ({
    kind: 'binary',
    op: operator,
    a,
    b,
    ty: 'int',
    pure: true,
    t: q.t,
  })
  const store = (read, lo, hi, flag = 0) => {
    const value = flag ? op(read, '&', lit(~flag)) : read
    q.a = lo === 0 ? value : op(value, '-', lit(lo))
    q.b = lit(hi - lo)
    q.op = '<=u'
    if (!flag) q.spanTest = { read, lo, hi }
    return true
  }
  if (q.op === '&') {
    const left = q.a,
      right = q.b
    if (
      left.kind !== 'binary' ||
      right.kind !== 'binary' ||
      left.a.kind !== 'read' ||
      left.a.ty !== 'int' ||
      left.b.kind !== 'num' ||
      right.a.kind !== 'read' ||
      right.a.sym !== left.a.sym ||
      right.b.kind !== 'num'
    )
      return
    const [a, b] = left.op.startsWith('>') ? [left, right] : [right, left]
    if (!['>', '>='].includes(a.op) || !['<', '<='].includes(b.op)) return
    const lo = a.b.value + Number(a.op === '>'),
      hi = b.b.value - Number(b.op === '<')
    if (lo <= hi && hi - lo <= 2147483647) return store(a.a, lo, hi)
  } else if (q.op === '|' && q.a.spanTest && q.b.spanTest) {
    const l = q.a.spanTest,
      r = q.b.spanTest
    const [a, b] = l.lo < r.lo ? [l, r] : [r, l]
    const bit = b.lo - a.lo
    if (
      a.read.sym !== b.read.sym ||
      a.lo < 0 ||
      bit <= 0 ||
      bit > 1073741824 ||
      (bit & (bit - 1)) !== 0 ||
      b.hi - a.hi !== bit ||
      Math.floor(a.lo / bit) !== Math.floor(a.hi / bit) ||
      (a.lo & bit) !== 0
    )
      return
    return store(a.read, a.lo, a.hi, bit)
  }
}
