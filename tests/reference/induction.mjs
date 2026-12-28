// A guarded step can be skipped by an early continue. Its interval still
// holds at the next test. No bound depends on mutable global storage.
function writes(body, sym) {
  for (const s of body) {
    if (
      (s.kind === 'set' && s.a.sym === sym) ||
      (s.kind === 'pair' && (s.a.sym === sym || s.b.sym === sym))
    )
      return true
    if (s.body && writes(s.body, sym)) return true
    if (s.yes && (writes(s.yes, sym) || writes(s.no, sym))) return true
  }
  return false
}
// Sum all forward updates, including both sides of branches. Some
// increments are optional. Discard the result if any path can wrap.
function steps(body, sym) {
  let sum = 0
  for (const s of body) {
    if (s.kind === 'pair' && (s.a.sym === sym || s.b.sym === sym)) return Infinity
    if (s.body && writes(s.body, sym)) return Infinity
    if (s.yes) sum += steps(s.yes, sym) + steps(s.no, sym)
    if (s.kind !== 'set' || s.a.sym !== sym) continue
    const { x } = s
    if (s.transfer || x.kind !== 'binary' || x.op !== '+' || x.a.kind !== 'read' || x.a.sym !== sym)
      return Infinity
    if (x.b.kind === 'num' && x.b.value >= 0) sum += x.b.value
    else if (x.b.kind === 'convert' && x.b.x.ty === 'bool') sum += 1
    else return Infinity
  }
  return sum
}
export function induction(s, env, changed) {
  const part = s.test.kind === 'binary' && s.test.op === '&&' ? s.test.a : s.test
  if (
    part.kind !== 'binary' ||
    part.a.kind !== 'read' ||
    part.a.ty !== 'int' ||
    part.a.sym.kind !== 'local'
  )
    return
  const sym = part.a.sym,
    initial = env.get(sym)
  if (!initial) return
  const edge = part.b
  const end =
    edge.kind === 'num'
      ? [edge.value, edge.value]
      : edge.kind === 'read' && edge.sym.kind === 'local' && !changed.has(edge.sym)
        ? env.get(edge.sym)
        : null
  if (!end) return
  const inc = part.op === '<' || part.op === '<=',
    dec = part.op === '>' || part.op === '>='
  if (!inc && !dec) return
  const lo = inc ? initial[0] : end[0] + (part.op === '>' ? 1 : 0)
  const hi = dec ? initial[1] : end[1] - (part.op === '<' ? 1 : 0)
  if (lo > hi) return
  const at = s.body.findIndex(k => k.kind === 'set' && k.a.sym === sym)
  if (
    at < 0 ||
    writes(
      s.body.filter((_, i) => i !== at),
      sym,
    )
  ) {
    if (inc) {
      const size = steps(s.body, sym)
      if (size > 0 && hi + size <= 2147483647)
        return {
          sym,
          span: [lo, hi],
          after: [lo, Math.max(initial[1], hi + size)],
          part,
          unit: false,
        }
    }
    return
  }
  const x = s.body[at].x
  // The head may first compute a candidate and copy it only after
  // checking whether traversal should stop. No path to that copy can
  // skip the dominating definition, or assign a different candidate.
  if (dec && initial[0] >= 0 && lo >= 0 && edge.kind === 'num') {
    const first = s.body[0]
    const candidate =
      at > 0 &&
      x.kind === 'read' &&
      x.sym.kind === 'local' &&
      ((first.kind === 'init' && first.sym === x.sym) ||
        (first.kind === 'set' && first.a.sym === x.sym)) &&
      !first.transfer &&
      !writes(s.body.slice(1, at), x.sym)
        ? first.x
        : x
    if (
      candidate.kind === 'binary' &&
      candidate.b.kind === 'num' &&
      ((candidate.op === '/' && candidate.b.value > 0) ||
        candidate.op === '>>>' ||
        candidate.op === '>>')
    ) {
      let a = candidate.a
      if (
        a.kind === 'binary' &&
        a.op === '-' &&
        a.b.kind === 'num' &&
        a.b.value >= 0 &&
        a.b.value <= lo
      )
        a = a.a
      if (a.kind === 'read' && a.sym === sym)
        return { sym, span: [lo, hi], after: [0, hi], part, unit: false }
    }
  }
  if (x.kind !== 'binary' || x.a.kind !== 'read' || x.a.sym !== sym) return
  if (at !== s.body.length - 1 || x.op !== (inc ? '+' : '-')) return
  const step =
    x.b.kind === 'num'
      ? [x.b.value, x.b.value]
      : x.b.kind === 'read' && x.b.sym.kind === 'local' && !changed.has(x.b.sym)
        ? env.get(x.b.sym)
        : null
  // For a nonnegative i, every mask i & m lies in [0,i].
  // Only the final instruction writes i, so doubling its bound suffices.
  if (
    !step &&
    lo >= 0 &&
    x.b.kind === 'binary' &&
    x.b.op === '&' &&
    x.b.a.kind === 'read' &&
    x.b.a.sym === sym
  ) {
    const high = inc ? 2 * hi : hi
    if (high <= 2147483647)
      return {
        sym,
        span: [lo, hi],
        after: [Math.min(0, initial[0]), Math.max(initial[1], high)],
        part,
        unit: false,
      }
  }
  if (!step || step[0] <= 0) return
  const same = x.b.kind === 'read' && x.b.sym === edge.sym
  const floor = inc ? lo : same ? Number(part.op === '>') : lo - step[1]
  const ceiling = dec ? hi : hi + step[1]
  if (floor < -2147483648 || ceiling > 2147483647) return
  const after = [Math.min(initial[0], floor), Math.max(initial[1], ceiling)]
  const greater = dec ? sym : edge.sym,
    lesser = inc ? sym : edge.sym
  const unit = x.b.kind === 'num' && step[0] === 1
  return { sym, span: [lo, hi], greater, lesser, part, after, unit }
}

// Unit-stride i32 maps and searches. A same-array read behind the traversal
// front would see a value written by an earlier lane, so decline those loops.
export function sweepPlan(s, guard, env, compact = false, backend) {
  if (!guard.unit) return
  const { part, sym, span } = guard
  const forward = part.op[0] === '<'
  const bound = part.b.kind === 'num' ? [part.b.value, part.b.value] : env.get(part.b.sym)
  if (!bound || bound[0] < 0 || bound[1] > 2147483640 || span[0] < 0 || span[1] - span[0] < 3)
    return
  const isIndex = q => q.kind === 'read' && q.sym === sym
  const wide = q =>
    q.kind === 'load' && q.ty === 'int' && q.proved && !q.arr.flex && q.arr.storage !== 'byte'
  const spec = {
    sym,
    forward,
    // More lanes require room for the enlarged signed stop test.
    blocks: !compact && span[1] - span[0] >= 63 && bound[1] <= 2147483615 ? 4 : 1,
    test: part,
    margin: (forward ? -1 : 1) * (part.op.length === 2 ? 3 : 4),
  }
  const fixed = q => q.kind === 'num' || (q.kind === 'read' && q.sym !== sym)
  if (part !== s.test) {
    const test = s.test.b
    // Find the first failing lane of an integer comparison. Load only
    // full groups covered by the original short-circuit range guard.
    if (
      !compact &&
      backend !== 'native' &&
      forward &&
      s.body.length === 1 &&
      test.kind === 'binary' &&
      ['>', '>=', '<', '<=', '==', '!='].includes(test.op) &&
      fixed(test.b) &&
      test.b.ty === 'int'
    ) {
      let input = test.a,
        adjust,
        op
      if (
        input.kind === 'binary' &&
        ['+', '-', '&', '|', '^'].includes(input.op) &&
        fixed(input.b) &&
        input.b.ty === 'int'
      ) {
        adjust = input.b
        op = input.op
        input = input.a
      }
      if (
        wide(input) &&
        input.arr.kind === 'buffer' &&
        isIndex(input.index) &&
        (adjust || test.op !== '!=')
      ) {
        return {
          ...spec,
          search: true,
          arr: input.arr,
          needle: test.b,
          adjust,
          op,
          comparison: test.op,
        }
      }
    }
    if (
      !forward ||
      s.body.length !== 1 ||
      test.kind !== 'binary' ||
      test.op !== '!=' ||
      !wide(test.a) ||
      !isIndex(test.a.index)
    )
      return
    const rhs = test.b
    if (!fixed(rhs) && !(wide(rhs) && fixed(rhs.index))) return
    return { ...spec, search: true, arr: test.a.arr, needle: rhs }
  }
  if (s.body.length !== 2) return
  const [store] = s.body
  if (store.kind !== 'set' || !wide(store.a) || !isIndex(store.a.index)) return
  const target = store.a.arr
  function map(x) {
    if (!x.pure || x.ty !== 'int') return
    if (fixed(x)) return { scalar: x }
    if (wide(x)) {
      const idx = x.index
      if (isIndex(idx)) return { vector: x }
      if (fixed(idx) && x.arr !== target) return { scalar: x }
      if (idx.kind !== 'binary' || !isIndex(idx.a) || !fixed(idx.b)) return
      if (idx.op !== '+' && idx.op !== '-') return
      if (x.arr === target) {
        const range = idx.b.kind === 'num' ? [idx.b.value, idx.b.value] : env.get(idx.b.sym)
        if (!range || range[0] < 0 || idx.op !== (forward ? '+' : '-')) return
      }
      return { vector: x }
    }
    let op, l, r
    if (x.kind === 'binary' && ['+', '-', '*', '&', '|', '^'].includes(x.op)) {
      op = x.op
      l = map(x.a)
      r = map(x.b)
    } else if (x.kind === 'builtin' && ['min', 'max'].includes(x.name)) {
      op = x.name
      l = map(x.args[0])
      r = map(x.args[1])
    }
    if (l && r) return { op, l, r }
  }
  const value = map(store.x)
  if (value) return { ...spec, value, arr: target }
}
