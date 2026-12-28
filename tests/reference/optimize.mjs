import { fitsRuns } from './expand.mjs'
import { peak } from './scalar-loops.mjs'
import { predicate, guardRows, combineBounds, clippedCounter } from './predicate.mjs'
import { indexSet } from './index-set.mjs'
import { forwardStores } from './forward-stores.mjs'
import { floatRows } from './float-rows.mjs'
import { bestRow } from './extremum.mjs'
import { loopFacts } from './loop-facts.mjs'
import { blit, prefixAccumulator } from './ranges.mjs'
import { induction, sweepPlan } from './induction.mjs'
import { specialize, compareExchange, unrollIndexed } from './tiny-loops.mjs'
import { integerReduction, searchReduction } from './reduce.mjs'
import { matrixTile } from './tile.mjs'
// Range propagation and lossless local reductions. Facts never cross a loop
// back-edge unless the loop cannot write the underlying local.
const whole = [-2147483648, 2147483647]
const interval = (lo, hi) =>
  Number.isInteger(lo) && Number.isInteger(hi) && lo <= hi && lo >= whole[0] && hi <= whole[1]
    ? [lo, hi]
    : whole
const join = (a, b) => [Math.min(a[0], b[0]), Math.max(a[1], b[1])]
const literal = (n, t) => ({ kind: 'num', ty: 'int', value: n, t })
function written(body, set = new Set()) {
  for (const s of body) {
    if (s.kind === 'set' || s.kind === 'pair') {
      if (s.a.kind === 'read') set.add(s.a.sym)
      if (s.kind === 'pair') set.add(s.b.sym)
    }
    if (s.body) written(s.body, set)
    if (s.yes) {
      written(s.yes, set)
      written(s.no, set)
    }
  }
  return set
}
function popcountLoop(s) {
  if (
    s.kind !== 'while' ||
    s.test.kind !== 'binary' ||
    s.test.op !== '!=' ||
    s.test.b.kind !== 'num' ||
    s.test.b.value !== 0 ||
    s.test.a.kind !== 'read' ||
    s.test.a.ty !== 'int' ||
    s.body.length !== 2
  )
    return
  const bits = s.test.a.sym
  const clear = s.body.find(k => k.kind === 'set' && k.a.sym === bits),
    acc = s.body.find(k => k !== clear)
  if (
    !clear ||
    acc.kind !== 'set' ||
    acc.a.kind !== 'read' ||
    acc.a.sym === bits ||
    acc.x.kind !== 'binary' ||
    acc.x.op !== '+' ||
    acc.x.a.kind !== 'read' ||
    acc.x.a.sym !== acc.a.sym ||
    acc.x.b.kind !== 'num' ||
    acc.x.b.value !== 1 ||
    acc.a.ty !== 'int'
  )
    return
  const x = clear.x
  if (
    x.kind !== 'binary' ||
    x.op !== '&' ||
    x.a.kind !== 'read' ||
    x.a.sym !== bits ||
    x.b.kind !== 'binary' ||
    x.b.op !== '-' ||
    x.b.a.kind !== 'read' ||
    x.b.a.sym !== bits ||
    x.b.b.kind !== 'num' ||
    x.b.b.value !== 1
  )
    return
  return [
    {
      ...acc,
      x: {
        ...acc.x,
        b: { kind: 'builtin', name: 'popcnt', ty: 'int', args: [s.test.a], t: s.test.t },
      },
    },
    { ...clear, x: literal(0, s.test.t) },
  ]
}

export function optimize(mod, { indexed = true } = {}) {
  const compact = mod.options.optimize === 'size'
  for (const f of mod.funcs) {
    let indexBuffer
    let planning = false,
      checked = 0,
      foldedBounds = 0,
      localTraps = !!mod.fuel
    const deps = new Set()
    const guards = []
    function inspect(q, env) {
      const probe = x => inspect(x, env)
      let span = whole
      q.pure = true
      switch (q.kind) {
        case 'num':
          if (q.ty === 'int') span = [q.value, q.value]
          break
        case 'read':
          span = env.get(q.sym) || whole
          break
        case 'load': {
          const index = probe(q.index)
          if (q.arr === indexBuffer) span = [0, q.arr.size - 1]
          if (!q.arr.flex && !q.proved && index[0] >= 0 && index[1] < q.arr.size) {
            q.proved = true
            checked++
          }
          if (!q.proved || q.arr.flex) localTraps = true
          q.pure = !q.arr.flex && q.index.pure && q.proved
          if (q.arr.storage === 'byte') span = [0, 255]
          break
        }
        case 'matrix': {
          for (const p of q.parts) {
            const r = probe(p.index)
            if (r[0] >= 0 && r[1] < p.arr.size) p.proved = true
            if (!p.proved) localTraps = true
            q.pure &&= p.proved && p.index.pure
          }
          break
        }
        case 'unary': {
          const a = probe(q.x)
          q.pure = q.x.pure
          if (q.op === '-') span = interval(-a[1], -a[0])
          break
        }
        case 'convert':
          probe(q.x)
          q.pure = q.x.pure
          if (q.x.ty === 'bool' && q.ty === 'int') span = [0, 1]
          break
        case 'binary': {
          const a = probe(q.a),
            b = probe(q.b)
          q.pure = q.a.pure && q.b.pure
          if (q.op === '&&' && q.pure) q.op = '&'
          if (q.op === '||' && q.pure) q.op = '|'
          if (planning && combineBounds(q)) foldedBounds++
          if (q.ty === 'int') {
            switch (q.op) {
              case '+':
                span = interval(a[0] + b[0], a[1] + b[1])
                break
              case '-': {
                span = interval(a[0] - b[1], a[1] - b[0])
                if (
                  q.a.kind === 'read' &&
                  q.b.kind === 'read' &&
                  a[1] - b[0] <= 2147483647 &&
                  guards.some(g => g.greater === q.a.sym && g.lesser === q.b.sym)
                )
                  span = [0, a[1] - b[0]]
                break
              }
              case '*': {
                const values = [a[0] * b[0], a[0] * b[1], a[1] * b[0], a[1] * b[1]]
                span = interval(Math.min(...values), Math.max(...values))
                break
              }
              case '&':
                if (b[0] >= 0) span = [0, b[1]]
                break
              case '>>':
                if (b[0] === b[1]) span = [a[0] >> b[0], a[1] >> b[0]]
                break
              case '>>>':
                if (b[0] === b[1] && (b[0] & 31) !== 0) span = [0, -1 >>> b[0]]
                break
              case '/':
              case '%': {
                if (
                  (b[0] <= 0 && b[1] >= 0) ||
                  (q.op === '/' && b[0] <= -1 && b[1] >= -1 && a[0] === whole[0])
                ) {
                  localTraps = true
                  q.pure = false
                }
                if (a[0] >= 0 && b[0] > 0) {
                  span =
                    q.op === '%'
                      ? [0, b[1] - 1]
                      : [Math.floor(a[0] / b[1]), Math.floor(a[1] / b[0])]
                  if (b[0] === b[1] && (b[0] & (b[0] - 1)) === 0 && q.b.kind === 'num') {
                    q.b = literal(q.op === '%' ? b[0] - 1 : Math.log2(b[0]), q.b.t)
                    q.b.pure = true
                    q.op = q.op === '%' ? '&' : '>>>'
                  }
                }
                break
              }
            }
          }
          break
        }
        case 'call': {
          q.args.forEach(probe)
          q.pure = false
          if (!mod.imports.includes(q.sym)) deps.add(q.sym)
          break
        }
        case 'builtin': {
          const spans = q.args.map(probe),
            [a, b, c] = spans
          q.pure = q.args.every(a => a.pure)
          if (q.ty === 'int') {
            if (['min', 'max'].includes(q.name))
              span = [Math[q.name](a[0], b[0]), Math[q.name](a[1], b[1])]
            if (q.name === 'clamp' && b[1] <= c[0]) span = [b[0], c[1]]
            if (['popcnt', 'clz', 'ctz'].includes(q.name)) span = [0, 32]
          }
          break
        }
        case 'count':
          span = [0, q.mask.size]
          q.pure = !mod.fuel
          break
        case 'choose': {
          probe(q.test)
          span = join(probe(q.yes), probe(q.no))
          q.pure = q.test.pure && q.yes.pure && q.no.pure
          break
        }
        case 'match':
          probe(q.key)
          span = q.arms.map(a => probe(a.value)).reduce(join)
          q.pure = q.key.pure && q.arms.every(a => a.value.pure)
          break
        case 'dot': {
          const left = probe(q.left),
            right = probe(q.right)
          q.pure =
            !mod.fuel &&
            q.left.pure &&
            q.right.pure &&
            left[0] >= 0 &&
            left[1] <= q.a.size - q.len &&
            right[0] >= 0 &&
            right[1] <= q.b.size - q.len
          if (!q.pure) localTraps = true
          break
        }
        default:
          throw Error('Missing effect analysis for ' + q.kind)
      }
      return q.ty === 'bool' ? [0, 1] : q.ty === 'int' ? span : whole
    }
    function visit(body, env) {
      if (!mod.fuel) {
        for (let i = 0; i < body.length; i++) {
          const s = body[i],
            pop = popcountLoop(s)
          if (pop) {
            mod.optimizations.push({ fn: f.name, kind: 'popcnt', line: s.test.t.line })
            body.splice(i, 1, ...pop)
          } else if (s.kind === 'branch' && !s.negate && s.yes.length === 1 && !s.no.length) {
            const inc = s.yes[0]
            if (
              inc.kind === 'set' &&
              inc.a.kind === 'read' &&
              inc.a.sym.kind === 'local' &&
              inc.a.ty === 'int' &&
              inc.x.kind === 'binary' &&
              inc.x.op === '+' &&
              inc.x.a.kind === 'read' &&
              inc.x.a.sym === inc.a.sym &&
              inc.x.b.kind === 'num' &&
              inc.x.b.value === 1
            ) {
              body[i] = {
                ...inc,
                x: { ...inc.x, b: { kind: 'convert', t: s.test.t, ty: 'int', x: s.test } },
              }
            }
          }
        }
      }
      for (const s of body) {
        const save = (sym, value) => {
          if (sym?.kind === 'local' && sym.ty === 'int') env.set(sym, value)
        }
        switch (s.kind) {
          case 'init':
            save(s.sym, inspect(s.x, env))
            break
          case 'set': {
            if (s.transfer) localTraps = true
            if (s.a.kind === 'load') inspect(s.a, env)
            const x = inspect(s.x, env)
            if (s.a.kind === 'read') save(s.a.sym, x)
            break
          }
          case 'pair': {
            const x = inspect(s.x, env),
              y = inspect(s.y, env)
            save(s.a.sym, x)
            save(s.b.sym, y)
            break
          }
          case 'branch': {
            inspect(s.test, env)
            const a = new Map(env),
              b = new Map(env)
            visit(s.yes, a)
            visit(s.no, b)
            for (const [k, v] of a) if (b.has(k)) env.set(k, join(v, b.get(k)))
            for (const k of env.keys()) if (!a.has(k) || !b.has(k)) env.delete(k)
            break
          }
          case 'while':
          case 'range':
          case 'bits': {
            if (
              planning &&
              !compact &&
              mod.options.target === 'native' &&
              s.kind === 'range' &&
              clippedCounter(s, env)
            )
              mod.optimizations.push({ kind: 'clipped-counter', fn: f.name, line: s.start.t.line })
            if (
              planning &&
              !compact &&
              mod.options.target !== 'native' &&
              s.kind === 'range' &&
              peak(s, env, mod.options.simd)
            )
              mod.optimizations.push({
                kind: 'select-peak',
                fn: f.name,
                size: s.end.value - s.start.value,
              })
            const changed = written(s.body)
            let bound
            if (s.kind === 'range') {
              const start = inspect(s.start, env),
                end = inspect(s.end, env)
              bound = interval(start[0], end[1] - (s.inclusive ? 0 : 1))
            } else if (s.kind === 'bits') bound = [0, s.mask.size - 1]
            const guard = s.kind === 'while' ? induction(s, env, changed) : null
            const fits = planning && fitsRuns(s, env)
            const facts = loopFacts(s, env, changed, bound)
            for (const sym of changed) env.delete(sym)
            for (const [sym, span] of facts) env.set(sym, span)
            const inputs = new Map(env)
            if (guard) {
              guards.push(guard)
              inputs.set(guard.sym, guard.span)
              if (planning)
                mod.optimizations.push({
                  kind: 'while-bounds',
                  fn: f.name,
                  line: guard.part.t.line,
                })
              // Never evaluate the RHS on a failed guard. Its safety proof
              // only applies to iterations for which the LHS holds.
              if (guard.part !== s.test) {
                inspect(guard.part, env)
                inspect(s.test.b, inputs)
                s.test.pure = false
              } else inspect(s.test, env)
            } else if (s.test) inspect(s.test, inputs)
            if (s.idx) inputs.set(s.idx, bound)
            // A for loop evaluates its start exactly once. Keep the relation
            // only while that same local is immutable throughout the body.
            const guardedStart =
              s.kind === 'range' &&
              s.start.kind === 'read' &&
              s.start.sym.kind === 'local' &&
              !changed.has(s.start.sym) &&
              !changed.has(s.idx)
            if (guardedStart) guards.push({ greater: s.idx, lesser: s.start.sym })
            visit(s.body, inputs)
            if (guardedStart) guards.pop()
            if (fits) env.set(...fits)
            if (guard) {
              guards.pop()
              if (guard.after) env.set(guard.sym, guard.after)
              if (planning && mod.options.simd && !mod.fuel) {
                s.sweep = sweepPlan(s, guard, env, compact, mod.options.target)
                if (s.sweep)
                  mod.optimizations.push({
                    kind: s.sweep.search ? 'i32x4-search' : 'i32x4-map',
                    fn: f.name,
                    line: guard.part.t.line,
                  })
              }
            }
            if (s.kind === 'range' && mod.options.simd && !mod.fuel && !planning && !f.kernel) {
              const tile = matrixTile(s, compact)
              if (tile) {
                s.tile = tile
                f.tiled = true
                mod.optimizations.push({
                  kind: tile.lanes === 4 ? 'f32x4-columns' : 'f64x2-columns',
                  fn: f.name,
                  size: tile.width,
                })
              }
            }
            if (s.kind === 'range' && planning && !mod.fuel) {
              s.blit = blit(s)
              if (s.blit)
                mod.optimizations.push({
                  kind: s.blit.src ? 'bulk-copy' : 'bulk-fill',
                  fn: f.name,
                  size: s.blit.bytes,
                })
            }
            if (s.kind === 'range' && mod.options.simd && !mod.fuel && planning && !s.blit) {
              s.bestRow = bestRow(s)
              if (s.bestRow)
                mod.optimizations.push({
                  kind: s.bestRow.min ? 'argmin' : 'argmax',
                  fn: f.name,
                  size: s.bestRow.limit - s.start.value,
                })
              else s.reduction = integerReduction(s, mod.options.target === 'native')
              if (!compact && !s.reduction && !s.bestRow && mod.options.target !== 'native')
                s.reduction = searchReduction(s)
              if (!s.reduction && !s.bestRow && mod.options.target !== 'native') {
                s.floatRows = floatRows(s, compact)
                if (s.floatRows)
                  mod.optimizations.push({
                    kind: s.floatRows.lanes === 4 ? 'f32x4-rows' : 'f64x2-rows',
                    fn: f.name,
                    size: s.end.value - s.start.value,
                  })
              }
              if (s.reduction)
                mod.optimizations.push({
                  kind: s.reduction.search
                    ? 'i32x4-search-rows'
                    : s.reduction.write
                      ? 'i32x4-rows'
                      : 'i32x4-reduction',
                  fn: f.name,
                  ...(s.reduction.variable
                    ? { line: s.end.t.line }
                    : { size: s.end.value - s.start.value }),
                })
            }
            break
          }
          case 'assert':
            inspect(s.test, env)
            localTraps = true
            break
          case 'return':
          case 'discard':
            if (s.x) inspect(s.x, env)
            break
          case 'maskset':
          case 'break':
          case 'continue':
            break
          default:
            throw Error('Missing effect analysis for statement ' + s.kind)
        }
      }
    }
    visit(f.checked, new Map())
    if (!mod.fuel && !f.kernel) {
      f.canTrap = localTraps
      if (!f.tiled) specialize(mod, f)
      compareExchange(f)
      const lowered = predicate(f)
      const prefixes = prefixAccumulator(f)
      if (prefixes)
        mod.optimizations.push({ kind: 'prefix-accumulator', fn: f.name, size: prefixes })
      const mapped = guardRows(f)
      if (mapped) mod.optimizations.push({ kind: 'guarded-rows', fn: f.name, size: mapped })
      const { stores, sums } = forwardStores(f, !compact && mod.options.target !== 'native')
      if (stores) mod.optimizations.push({ kind: 'forward-stores', fn: f.name, size: stores })
      if (sums) mod.optimizations.push({ kind: 'masked-sum', fn: f.name, size: sums })
      if (lowered) mod.optimizations.push({ kind: 'conditional-select', fn: f.name, size: lowered })
      localTraps = false
      planning = true
      if (!compact) {
        indexBuffer = indexSet(f)
        if (indexBuffer)
          mod.optimizations.push({ kind: 'index-set', fn: f.name, size: indexBuffer.size })
      }
      visit(f.checked, new Map())
      if (indexed && !compact) unrollIndexed(mod, f)
    }
    if (foldedBounds)
      mod.optimizations.push({ kind: 'interval-test', fn: f.name, size: foldedBounds })
    if (checked) mod.optimizations.push({ kind: 'proved-bounds', fn: f.name, size: checked })
    f.canTrap = localTraps
    f.deps = deps
  }
  let changed = true
  while (changed) {
    changed = false
    for (const f of mod.funcs)
      if (!f.canTrap && [...f.deps].some(g => g.canTrap)) {
        f.canTrap = true
        changed = true
      }
  }
}
