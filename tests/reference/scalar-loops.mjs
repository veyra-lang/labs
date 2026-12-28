// Final pass after range proofs and vector plans. Both targets can use
// independent rows. Leave scalar C expressions to the host compiler.
import { runPlan } from './expand.mjs'
import { lagPlan } from './lag.mjs'
import { partitionRow } from './pivot.mjs'
import { whileLoads, guardStore, pairedGuard } from './while-loads.mjs'
const scalar = s =>
  !s.vector &&
  !s.blit &&
  !s.sweep &&
  !s.tile &&
  !s.reduction &&
  !s.bestRow &&
  !s.floatRows &&
  !s.pointwise
const localTarget = s =>
  s.kind === 'init' ? s.sym : s.kind === 'set' && s.a.kind === 'read' ? s.a.sym : null
function local(f, ty, t) {
  const sym = { kind: 'local', index: f.locals.length, mutable: true, ty }
  f.locals.push(sym)
  return { kind: 'read', sym, t, ty, pure: true }
}

// Sum the arithmetic progression modulo 2^32. Only a pair of local integer
// updates qualifies. The multiplier and step cannot depend on the counter,
// the running value or the sum. Either statement can come first.
function sequence(loop, func) {
  if (
    loop.inclusive ||
    loop.start.kind !== 'num' ||
    loop.start.value !== 0 ||
    loop.body.length !== 2 ||
    !loop.end.pure
  )
    return
  const assign = q =>
    q.kind === 'set' &&
    localTarget(q)?.kind === 'local' &&
    q.a.sym !== loop.idx &&
    q.a.ty === 'int' &&
    q.x.kind === 'binary' &&
    (q.x.op === '+' || q.x.op === '-') &&
    q.x.a.kind === 'read' &&
    q.x.a.sym === q.a.sym &&
    !q.transfer
  const [a, b] = loop.body
  if (!assign(a) || !assign(b) || a.a.sym === b.a.sym) return
  const fixed = x =>
    x.kind === 'num' ||
    (x.kind === 'read' && x.sym !== loop.idx && x.sym !== a.a.sym && x.sym !== b.a.sym)
  const [value, total, advanced] = fixed(a.x.b) ? [a, b, true] : [b, a, false]
  if (!fixed(value.x.b)) return
  const reads = x => x.kind === 'read' && x.sym === value.a.sym
  let scale = null
  const term = total.x.b
  if (!reads(term)) {
    if (term.kind !== 'binary' || term.op !== '*') return
    if (reads(term.a) && fixed(term.b)) scale = term.b
    else if (reads(term.b) && fixed(term.a)) scale = term.a
    else return
  }
  const t = loop.t ?? loop.start.t,
    ty = 'int',
    pure = true
  const lit = value => ({ kind: 'num', value, ty, pure, t })
  const op = (a, op, b) => ({ kind: 'binary', a, op, b, t, ty, pure })
  const mul = (a, b) =>
    a.kind === 'num' && a.value === 1 ? b : b.kind === 'num' && b.value === 1 ? a : op(a, '*', b)
  const n = local(func, ty, t)
  // n*(n-1)/2. Halve the even factor before multiplication. For odd n
  // floor(n/2) is already (n-1)/2, so the other factor becomes n.
  const odd = op(n, '&', lit(1))
  const triangle = mul(op(n, '>>>', lit(1)), op(op(n, '-', lit(1)), '+', odd))
  const first = advanced ? op(triangle, '+', n) : triangle
  const series = op(mul(n, value.a), value.x.op, mul(first, value.x.b))
  return [
    { kind: 'init', sym: n.sym, x: loop.end, t },
    {
      kind: 'branch',
      test: { ...op(n, '>', lit(0)), ty: 'bool' },
      t,
      no: [],
      yes: [
        { ...total, x: op(total.a, total.x.op, scale ? mul(scale, series) : series) },
        { ...value, x: op(value.a, value.x.op, mul(n, value.x.b)) },
      ],
    },
  ]
}

function symmetric(x, a, b) {
  if (x.op !== '&' || x.ty !== 'bool' || a.kind !== 'binary' || b.kind !== 'binary') return
  if (
    a.a.kind !== 'read' ||
    b.a.kind !== 'read' ||
    a.a.sym !== b.a.sym ||
    !['real', 'double'].includes(a.a.ty)
  )
    return
  const [hi, lo] = a.op[0] === '<' ? [a, b] : [b, a]
  if (hi.b.kind !== 'num' || lo.b.kind !== 'num' || hi.b.value < 0 || hi.b.value !== -lo.b.value)
    return
  if (!((hi.op === '<' && lo.op === '>') || (hi.op === '<=' && lo.op === '>='))) return
  return {
    ...hi,
    a: { kind: 'builtin', name: 'abs', args: [hi.a], ty: hi.a.ty, pure: true, t: hi.t },
  }
}

// In a scan of (a[i], a[i+1]), the second element is the first element in
// the next iteration. Cache it only across straight-line, read-only steps.
// Proved bounds are necessary even when a load is reached conditionally.
function adjacent(s, f) {
  const { idx, start, end } = s
  if (
    s.inclusive ||
    start.kind !== 'num' ||
    end.kind !== 'num' ||
    end.value - start.value < 8 ||
    s.body.length > 16 ||
    start.value < 0
  )
    return
  const pairs = new Map()
  function position(x) {
    if (x.kind === 'read' && x.sym === idx) return 0
    if (
      x.kind === 'binary' &&
      x.op === '+' &&
      x.a.kind === 'read' &&
      x.a.sym === idx &&
      x.b.kind === 'num' &&
      x.b.value === 1
    )
      return 1
    return -1
  }
  function scan(x, always) {
    if (!x.pure) return false
    if (x.kind === 'load') {
      if (!x.proved || x.arr.flex || x.arr.kind !== 'buffer' || x.cached) return false
      const index = position(x.index)
      if (index >= 0) {
        if (x.arr.size < end.value + index) return false
        if (!pairs.has(x.arr)) pairs.set(x.arr, [[], []])
        pairs.get(x.arr)[index].push({ x, always })
      }
      return true
    }
    if (x.kind === 'unary' || x.kind === 'convert') return scan(x.x, always)
    if (x.kind === 'binary')
      return scan(x.a, always) && scan(x.b, always && x.op !== '&&' && x.op !== '||')
    if (x.kind === 'builtin') return x.args.every(a => scan(a, always))
    return x.kind === 'num' || x.kind === 'read'
  }
  function check(body, always = true) {
    return body.every(q => {
      if (q.kind === 'branch')
        return scan(q.test, always) && check(q.yes, false) && check(q.no, false)
      const sym = localTarget(q)
      return sym?.kind === 'local' && sym !== idx && !q.transfer && scan(q.x, always)
    })
  }
  if (!check(s.body)) return
  const prologue = [],
    top = [],
    bottom = []
  const refs = new Map()
  for (const [left, right] of pairs.values()) {
    if (!left.some(item => item.always) || !right.some(item => item.always)) continue
    const base = left[0].x,
      after = right[0].x
    const cached = local(f, base.ty, base.t),
      next = local(f, after.ty, after.t)
    prologue.push({ kind: 'init', sym: cached.sym, x: { ...base, index: start }, t: base.t })
    top.push({ kind: 'init', sym: next.sym, x: after, t: after.t })
    for (const h of left) refs.set(h.x, cached)
    for (const h of right) refs.set(h.x, next)
    bottom.push({ kind: 'set', a: cached, x: next, t: after.t })
  }
  let folded = 0
  function rewrite(x) {
    if (refs.has(x)) return refs.get(x)
    if (x.kind === 'binary') {
      const a = rewrite(x.a),
        b = rewrite(x.b)
      const reduced = symmetric(x, a, b)
      if (reduced) {
        folded++
        return reduced
      }
      return { ...x, a, b }
    }
    if (x.kind === 'builtin') return { ...x, args: x.args.map(rewrite) }
    if (x.kind === 'unary' || x.kind === 'convert') return { ...x, x: rewrite(x.x) }
    return x
  }
  function tree(q) {
    if (q.kind !== 'branch') return { ...q, x: rewrite(q.x) }
    return { ...q, test: rewrite(q.test), yes: q.yes.map(tree), no: q.no.map(tree) }
  }
  const core = s.body.map(tree)
  if (prologue.length || folded) {
    s.body = [...top, ...core, ...bottom]
    return { prologue, folded }
  }
}

// A successful test advances a counter and records its peak. A reset
// can also feed the maximum when it cannot increase it. Check the initial
// bound and keep both recurrence values visible after the loop.
export function peak(s, env, simd) {
  if (
    s.body.length !== 1 ||
    s.inclusive ||
    s.pointwise ||
    s.tile ||
    s.columns ||
    s.start.kind !== 'num' ||
    s.end.kind !== 'num' ||
    s.end.value - s.start.value < 8
  )
    return
  const branch = s.body[0]
  if (
    branch.kind !== 'branch' ||
    branch.negate ||
    branch.yes.length !== 2 ||
    branch.no.length !== 1
  )
    return
  const [inc, record] = branch.yes,
    [reset] = branch.no
  const write = q =>
    q.kind === 'set' &&
    q.a.kind === 'read' &&
    q.a.ty === 'int' &&
    q.a.sym.kind === 'local' &&
    !q.transfer
  if (
    ![inc, record, reset].every(write) ||
    inc.a.sym !== reset.a.sym ||
    inc.a.sym === record.a.sym ||
    reset.x.kind !== 'num' ||
    inc.x.kind !== 'binary' ||
    inc.x.a.kind !== 'read' ||
    inc.x.a.sym !== inc.a.sym ||
    !['+', '-'].includes(inc.x.op) ||
    inc.x.b.kind !== 'num' ||
    record.x.kind !== 'builtin' ||
    !['max', 'min'].includes(record.x.name)
  )
    return
  const args = record.x.args
  if (
    args.length !== 2 ||
    !args.every(a => a.kind === 'read') ||
    !args.some(a => a.sym === inc.a.sym) ||
    !args.some(a => a.sym === record.a.sym)
  )
    return
  const known = env.get(record.a.sym)
  if (!known || (record.x.name === 'max' ? known[0] < reset.x.value : known[1] > reset.x.value))
    return
  if (
    simd &&
    reset.x.value === 0 &&
    record.x.name === 'max' &&
    inc.x.op === '+' &&
    inc.x.b.value === 1
  ) {
    const t = branch.test,
      prior = env.get(inc.a.sym),
      length = s.end.value - s.start.value
    if (
      t.kind === 'binary' &&
      ['!=', '=='].includes(t.op) &&
      t.b.kind === 'num' &&
      t.b.value === 0 &&
      t.a.kind === 'binary' &&
      t.a.op === '&' &&
      t.a.ty === 'int' &&
      t.a.b.kind === 'num' &&
      (t.a.b.value & (t.a.b.value - 1)) === 0 &&
      t.a.b.value !== 0 &&
      prior &&
      prior[0] >= 0 &&
      // A word with no leading set bit must not promote the incoming run.
      prior[1] <= known[0] &&
      prior[1] + length <= 2147483647 &&
      length >= 128 &&
      length % 32 === 0 &&
      s.start.value >= 0
    ) {
      const load = t.a.a
      if (
        load.kind === 'load' &&
        load.arr.kind === 'buffer' &&
        load.arr.storage !== 'byte' &&
        !load.arr.flex &&
        load.ty === 'int' &&
        load.index.kind === 'read' &&
        load.index.sym === s.idx &&
        load.arr.size >= s.end.value
      ) {
        s.runs = {
          run: inc.a.sym,
          best: record.a.sym,
          arr: load.arr,
          shift: Math.clz32(t.a.b.value),
          invert: t.op === '==',
        }
      }
    }
  }
  s.body = [
    {
      ...inc,
      x: {
        kind: 'choose',
        t: branch.test.t,
        test: branch.test,
        yes: inc.x,
        no: reset.x,
        select: true,
        ty: 'int',
      },
    },
    record,
  ]
  return true
}

export function scalarLoops(mod) {
  if (mod.options.debug || mod.fuel || mod.options.optimize === 'size') return
  const native = mod.options.target === 'native'
  for (const f of mod.funcs) {
    if (f.kernel || f.tiled) continue
    const record = (kind, size) => {
      if (size) mod.optimizations.push({ kind, fn: f.name, size })
    }
    function visit(body) {
      for (let i = body.length - 1; i >= 0; i--) {
        const s = body[i]
        if (s.columns || s.runs || !scalar(s)) continue
        if (!native && s.kind === 'while') {
          if (pairedGuard(s)) {
            s.pairedGuard = true
            record('paired-guard', 1)
          } else record('reuse-guard', whileLoads(s, f))
        }
        if (s.kind === 'range') {
          if (mod.options.simd) {
            if ((s.fillRun = runPlan(s))) {
              record('short-runs', s.runLimit[1])
              continue
            }
            const lags = lagPlan(s)
            if (lags) {
              record(lags.kind, lags.width)
              s.lags = lags
              continue
            }
          }
          const split = partitionRow(s, f, mod.options.simd, local, native)
          if (split) {
            record('split-pivot', s.end.value - s.start.value)
            body.splice(i, 1, ...split)
            continue
          }
          if (native) {
            visit(s.body)
            continue
          }
          if (guardStore(s)) {
            record('guarded-store', 1)
            continue
          }
          const closed = sequence(s, f)
          if (closed) {
            record('integer-series', 1)
            body.splice(i, 1, ...closed)
            continue
          }
          const reuse = adjacent(s, f)
          if (reuse) {
            record('adjacent-loads', reuse.prologue.length)
            record('symmetric-bounds', reuse.folded)
            body.splice(i, 0, ...reuse.prologue)
            continue
          }
        }
        if (s.body) visit(s.body)
        if (s.kind === 'branch') {
          visit(s.yes)
          visit(s.no)
        }
      }
    }
    visit(f.checked)
  }
}
