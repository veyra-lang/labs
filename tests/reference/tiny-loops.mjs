// Small, static loop expansion and scalar replacement. This runs on typed
// statements, so replacing an induction variable cannot capture a shadowed name.
import { histPlan } from './histogram.mjs'
import { lagPlan } from './lag.mjs'
import { packedColumns } from './columns.mjs'

const num = (t, v) => ({ kind: 'num', ty: 'int', value: v, t })
const ref = (sym, t) => ({ kind: 'read', sym, t, ty: sym.ty })
const assign = (a, x) => ({ kind: 'set', a, x })
const count = body =>
  body.reduce(
    (n, s) => n + 1 + (s.yes ? count(s.yes) + count(s.no) : 0) + (s.body ? count(s.body) : 0),
    0,
  )
const allowed = body =>
  body.every(
    s =>
      s.kind === 'set' ||
      (s.kind === 'branch' && allowed(s.yes) && allowed(s.no)) ||
      (s.kind === 'range' && !s.pointwise && allowed(s.body)),
  )
function clone(o, idx, val, refs = new Map()) {
  if (!o || typeof o !== 'object') return o
  if (o.kind === 'buffer' || o.kind === 'mask') return o
  if (o.kind === 'read' && o.sym === idx)
    return typeof val === 'number' ? num(o.t, val) : { ...val, t: o.t }
  if (refs.has(o)) return refs.get(o)
  if (Array.isArray(o)) return o.map(x => clone(x, idx, val, refs))
  const n = {}
  refs.set(o, n)
  for (const key of Object.keys(o)) {
    if (key === 'sym') {
      n.sym = refs.get(o.sym) ?? o.sym
      continue
    }
    n[key] = ['t', 'arr', 'idx', 'mask', 'dest'].includes(key)
      ? o[key]
      : clone(o[key], idx, val, refs)
  }
  if (n.kind === 'binary' && n.ty === 'int' && n.a.kind === 'num' && n.b.kind === 'num') {
    const a = n.a.value,
      b = n.b.value
    if (n.op === '+') return num(n.t, (a + b) | 0)
    if (n.op === '-') return num(n.t, (a - b) | 0)
    if (n.op === '*') return num(n.t, Math.imul(a, b))
  }
  return n
}
function walk(o, fn, seen = new Set()) {
  if (!o || typeof o !== 'object' || seen.has(o)) return
  seen.add(o)
  if (Array.isArray(o)) {
    for (const s of o) walk(s, fn, seen)
    return
  }
  fn(o)
  for (const key of Object.keys(o))
    if (!['t', 'sym', 'arr', 'idx', 'mask', 'dest', 'cached'].includes(key)) walk(o[key], fn, seen)
}

// Indirect loads and stores cannot assume that adjacent iterations touch
// different cells. Keep them scalar and in order, but run four iterations
// per loop test. In particular every array check stays next to its access.
function straight(body) {
  return body.every(
    s =>
      s.kind === 'init' ||
      (s.kind === 'set' && !s.transfer) ||
      (s.kind === 'branch' && straight(s.yes) && straight(s.no)),
  )
}

function indexedPlan(loop, budget, native) {
  if (
    loop.kind !== 'range' ||
    loop.inclusive ||
    loop.pointwise ||
    loop.start.kind !== 'num' ||
    loop.end.kind !== 'num' ||
    loop.start.value < 0 ||
    loop.body.length > 7
  )
    return
  const count = loop.end.value - loop.start.value
  // Avoid a separate scalar tail and limit expansion of short loops.
  if (count < 24 || count % 4 || !straight(loop.body)) return
  function offset(x) {
    if (x.kind === 'read') return x.sym === loop.idx
    return x.kind === 'binary' && (x.op === '+' || x.op === '-') && (offset(x.a) || offset(x.b))
  }
  const locals = []
  let cost = 0,
    indirect = false,
    blocked = false
  walk(loop.body, x => {
    ++cost
    // LLVM can vectorise a complete square-root loop, but often groups
    // only the two middle iterations of an explicitly unrolled body.
    if (native && x.kind === 'builtin' && x.name === 'sqrt') blocked = true
    if (x.kind === 'init') locals.push(x.sym)
    if (['call', 'count', 'dot', 'match', 'matrix'].includes(x.kind)) blocked = true
    if (x.kind !== 'load') return
    if (x.arr.flex) blocked = true
    if (x.arr.kind !== 'buffer') return
    const i = x.index
    if (
      i.kind === 'load' ||
      (i.kind === 'read' && i.sym !== loop.idx) ||
      (!x.proved && i.kind === 'binary' && !offset(i))
    )
      indirect = true
  })
  if (!blocked && indirect && cost <= Math.min(count, 64) && cost * 3 <= budget)
    return { count, cost, locals }
}

// Run after vectorization and bulk copies have picked their loops. Never
// replicate a jump, a call or a budget tick. Fresh symbols keep even
// shadowed declarations local to one copy in the generated C block.
export function unrollIndexed(mod, f) {
  let budget = 240
  function visit(body) {
    for (const loop of body) {
      if (budget <= 0) return
      if (
        loop.runs ||
        loop.columns ||
        loop.tile ||
        loop.vector ||
        loop.reduction ||
        loop.bestRow ||
        loop.floatRows ||
        loop.blit
      )
        continue
      if (loop.yes) {
        visit(loop.yes)
        visit(loop.no)
      }
      if (!loop.body) continue
      const plan = indexedPlan(loop, budget, mod.options.target === 'native')
      if (!plan) {
        visit(loop.body)
        continue
      }
      if (mod.options.simd) loop.histogram = histPlan(loop, mod.options.target === 'native')
      if (loop.histogram)
        mod.optimizations.push({ kind: 'frequency-runs', fn: f.name, size: loop.histogram.size })
      const { count, cost, locals } = plan
      const { start, idx } = loop
      const output = []
      const op = (op, a, b) => ({ kind: 'binary', op, a, b, t: start.t, ty: 'int', pure: true })
      const base = op('*', ref(idx, start.t), num(start.t, 4))
      for (let lane = 0; lane < 4; lane++) {
        const refs = new Map()
        if (lane)
          for (const original of locals) {
            const copy = { ...original, index: f.locals.length }
            f.locals.push(copy)
            refs.set(original, copy)
          }
        const shift = start.value + lane
        const index = shift ? op('+', base, num(start.t, shift)) : base
        output.push(...clone(loop.body, idx, index, refs))
      }
      // The C emitter can still use the original checked row to prove a
      // displaced prefix, with this unrolled body as its scalar fallback.
      if (mod.options.target === 'native' && mod.options.simd && !loop.histogram)
        loop.beforeUnroll = { ...loop }
      loop.start = num(start.t, 0)
      loop.end = num(loop.end.t, count / 4)
      loop.body = output
      budget -= cost * 3
      mod.optimizations.push({ kind: 'unroll-indexed', fn: f.name, size: count })
    }
  }
  visit(f.checked)
}

export function specialize(mod, f) {
  if (mod.fuel || f.kernel) return
  const compact = mod.options.optimize === 'size'
  let budget = 180
  function unroll(body) {
    const out = []
    for (const s of body) {
      // A vector of independent sums can replace the whole nest. Expanding
      // either level independently would serialize those sums again.
      if (!compact && mod.options.simd && s.kind === 'range' && !s.pointwise && lagPlan(s)) {
        out.push(s)
        continue
      }
      if (!compact && mod.options.simd && mod.options.target !== 'native' && s.kind === 'range') {
        const packed = packedColumns(s)
        if (packed) {
          s.columns = packed
          mod.optimizations.push({
            kind: packed.type === 'double' ? 'f64x2-accumulate' : 'f32x4-accumulate',
            fn: f.name,
            size: s.body[0].end.value,
          })
          out.push(s)
          continue
        }
      }
      if (
        s.kind === 'range' &&
        !s.pointwise &&
        s.start.kind === 'num' &&
        s.end.kind === 'num' &&
        allowed(s.body)
      ) {
        const n = s.end.value - s.start.value + (s.inclusive ? 1 : 0),
          amount = n * count(s.body)
        // Unroll small floating-point accumulations in source order. The
        // reduction order is observable and must not be reassociated.
        const smallReduction =
          s.body.length <= 2 &&
          s.body.every(
            a =>
              a.kind === 'set' &&
              a.a.kind === 'read' &&
              a.a.sym.kind === 'local' &&
              (a.a.ty === 'double' || a.a.ty === 'real') &&
              a.x.kind === 'binary' &&
              a.x.a.sym === a.a.sym &&
              a.x.pure,
          )
        const smallColumns =
          s.body.length <= 2 &&
          s.body.every(
            a =>
              a.kind === 'set' &&
              a.a.kind === 'load' &&
              a.a.ty === 'double' &&
              a.a.index.kind === 'read' &&
              a.a.index.sym === s.idx &&
              a.a.proved &&
              a.x.pure,
          )
        let expand = n <= (smallReduction ? 32 : smallColumns ? 16 : 8)
        if (compact) {
          // A single trip needs no loop. For two or three trips, duplicate
          // only very small bodies whose cost is close to the back edge.
          expand = n === 1
          if (n > 1 && n <= 3 && amount <= 4) {
            let nodes = 0
            walk(s.body, () => nodes++)
            expand = (n - 1) * nodes <= 8
          }
        }
        if (n > 0 && expand && amount <= budget) {
          budget -= amount
          for (let i = 0; i < n; i++) out.push(...unroll(clone(s.body, s.idx, s.start.value + i)))
          continue
        }
      }
      if (s.body) s.body = unroll(s.body)
      if (s.yes) {
        s.yes = unroll(s.yes)
        s.no = unroll(s.no)
      }
      out.push(s)
    }
    return out
  }
  f.checked = unroll(f.checked)
  if (budget !== 180) mod.optimizations.push({ kind: 'unroll', fn: f.name, size: 180 - budget })
  if (compact || f.checked.at(-1)?.kind !== 'return') return
  const stores = new Map(),
    skip = new Set(),
    mutated = new Set()
  let blockers = 0,
    returns = 0
  walk(f.checked, o => {
    if (o.kind === 'set' && o.a.kind === 'load' && o.a.index.kind === 'num')
      mutated.add(o.a.arr.name + ' ' + o.a.index.value)
    if (o.kind === 'return') returns++
    if (
      o.kind === 'call' ||
      o.kind === 'dot' ||
      o.kind === 'bits' ||
      o.kind === 'maskset' ||
      o.kind === 'while' ||
      (o.kind === 'binary' && o.ty === 'int' && ['/', '%'].includes(o.op))
    )
      blockers++
    if (
      o.kind === 'load' &&
      ['int', 'double'].includes(o.arr.ty) &&
      o.arr.storage !== 'byte' &&
      !o.arr.flex
    ) {
      if (o.index.kind !== 'num') {
        skip.add(o.arr)
        return
      }
      if (!stores.has(o.arr)) stores.set(o.arr, new Map())
      const table = stores.get(o.arr)
      table.set(o.index.value, o)
      if (table.size > 16) skip.add(o.arr)
    }
  })
  if (blockers || returns !== 1 || !stores.size) return
  // Only delay stores when *every* access in the function is proven non-trapping.
  if (f.canTrap) return
  const pre = [],
    post = [],
    replacements = new Map()
  for (const [a, table] of stores) {
    if (skip.has(a)) continue
    for (const [i, t] of table) {
      const sym = { kind: 'local', index: f.locals.length, mutable: true, ty: a.ty }
      f.locals.push(sym)
      replacements.set(a.name + ' ' + i, sym)
      const place = {
        kind: 'load',
        ty: a.ty,
        arr: a,
        proved: true,
        pure: true,
        index: num(t.t, i),
        t: t.t,
      }
      pre.push({ kind: 'init', sym, x: place })
      if (mutated.has(a.name + ' ' + i)) post.push(assign(place, ref(sym, t.t)))
    }
  }
  if (!pre.length) return
  walk(f.checked, o => {
    if (o.kind !== 'load' || o.index.kind !== 'num') return
    const sym = replacements.get(o.arr.name + ' ' + o.index.value)
    if (sym) {
      o.kind = 'read'
      o.sym = sym
      delete o.cached
      delete o.index
      delete o.arr
    }
  })
  const ret = f.checked.pop()
  f.checked = [...pre, ...f.checked, ...post, ret]
  mod.optimizations.push({ kind: 'scalar-slots', fn: f.name, size: pre.length })
}

// If the temporary is private to compare-and-swap statements, use two
// branchless min/max operations. The two original values remain available.
export function compareExchange(f) {
  // Every exchange references its temporary twice, as a target and as a
  // source. Count both. In a compound update the same node is reused on the
  // two sides, so subtracting all writes would hide an observable read.
  const refs = new Map(),
    uses = new Map()
  walk(f.checked, o => {
    if (o.kind === 'read') refs.set(o.sym, (refs.get(o.sym) || 0) + 1)
  })
  const found = []
  function visit(body) {
    for (const s of body) {
      if (s.body) visit(s.body)
      if (s.kind !== 'branch') continue
      visit(s.yes)
      visit(s.no)
      if (
        s.negate ||
        s.no.length ||
        s.yes.length !== 3 ||
        s.test.kind !== 'binary' ||
        !['>', '<'].includes(s.test.op)
      )
        continue
      const { a, b, t } = s.test,
        [m, p, q] = s.yes
      if (
        a.kind !== 'read' ||
        b.kind !== 'read' ||
        a.ty !== 'int' ||
        a.sym === b.sym ||
        !s.yes.every(
          k =>
            k.kind === 'set' &&
            k.a.kind === 'read' &&
            k.x.kind === 'read' &&
            k.a.sym.kind === 'local',
        )
      )
        continue
      const temp = m.a.sym
      if (
        a.sym === temp ||
        b.sym === temp ||
        m.x.sym !== a.sym ||
        p.a.sym !== a.sym ||
        p.x.sym !== b.sym ||
        q.a.sym !== b.sym ||
        q.x.sym !== temp
      )
        continue
      uses.set(temp, (uses.get(temp) || 0) + 1)
      found.push({ body, s, temp, t, a, b })
    }
  }
  visit(f.checked)
  for (const { body, s, temp, t, a, b } of found) {
    if (2 * uses.get(temp) !== refs.get(temp)) continue
    const at = body.indexOf(s),
      tmp = ref(temp, t)
    const endpoint = low => ({
      kind: 'builtin',
      name: low ? 'min' : 'max',
      ty: 'int',
      args: [a, b],
      t,
    })
    body.splice(
      at,
      1,
      assign(tmp, endpoint(s.test.op === '>')),
      assign(b, endpoint(s.test.op === '<')),
      assign(a, tmp),
    )
  }
}
