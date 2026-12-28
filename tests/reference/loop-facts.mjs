// A range survives a back edge if it includes the entry value and every
// assigned value. Compute each assignment without assuming anything about
// the variables written in the loop. This also covers zero iterations,
// multiple exits and writes in a nested conditional.
export function loopFacts(loop, env, changed, bound) {
  const facts = new Map()
  for (const sym of changed) {
    if (sym.kind !== 'local' || sym.ty !== 'int') continue
    const before = env.get(sym)
    if (before && (before[0] > -2147483648 || before[1] < 2147483647)) facts.set(sym, before)
  }
  if (!facts.size) return facts
  function range(x) {
    if (x.kind === 'num') return [x.value, x.value]
    if (x.kind === 'read') {
      if (x.sym === loop.idx) return bound
      if (!changed.has(x.sym)) return env.get(x.sym)
    }
    if (x.kind === 'binary' && x.b.kind === 'num') {
      if (x.op === '&' && x.b.value >= 0) return [0, x.b.value]
      if (x.op === '>>>' && x.b.value & 31) return [0, -1 >>> x.b.value]
    }
    if (x.kind === 'convert' && x.x.ty === 'bool') return [0, 1]
    if (x.kind === 'load' && x.arr.storage === 'byte') return [0, 255]
    if (x.kind === 'builtin' && x.name === 'clamp') {
      const [, lo, hi] = x.args
      if (lo.kind === 'num' && hi.kind === 'num' && lo.value <= hi.value)
        return [lo.value, hi.value]
    }
  }
  function save(sym, x) {
    const old = facts.get(sym)
    if (!old) return
    const v = range(x)
    if (!v) facts.delete(sym)
    else facts.set(sym, [Math.min(old[0], v[0]), Math.max(old[1], v[1])])
  }
  function visit(body) {
    for (const s of body) {
      if (!facts.size) break
      if (s.kind === 'pair') {
        save(s.a.sym, s.x)
        save(s.b.sym, s.y)
      } else if (s.kind === 'set' && s.a.kind === 'read') save(s.a.sym, s.x)
      if (s.body) visit(s.body)
      if (s.yes) {
        visit(s.yes)
        visit(s.no)
      }
    }
  }
  visit(loop.body)
  // Every assignment to a counted local is a constant step. Across one
  // outer iteration, a conditional step can run at most once. Overestimate
  // both directions independently, including the initial value.
  if (loop.kind === 'range' && loop.start.kind === 'num' && loop.end.kind === 'num') {
    const trips = loop.end.value - loop.start.value + Number(!!loop.inclusive)
    if (trips >= 1 && trips <= 2147483647) {
      const increments = new Map()
      for (const sym of changed) {
        if (sym.kind === 'local' && sym.ty === 'int' && !facts.has(sym) && env.has(sym))
          increments.set(sym, [0, 0])
      }
      function scan(body, inside = false) {
        for (const q of body) {
          if (!increments.size) return
          if (q.kind === 'set' && q.a.kind === 'read' && increments.has(q.a.sym)) {
            const x = q.x,
              key = q.a.sym
            if (
              inside ||
              q.transfer ||
              x.kind !== 'binary' ||
              x.a.kind !== 'read' ||
              x.a.sym !== key ||
              x.b.kind !== 'num' ||
              !['+', '-'].includes(x.op)
            ) {
              increments.delete(key)
            } else {
              const step = x.op === '+' ? x.b.value : -x.b.value
              increments.get(key)[Number(step > 0)] += step
            }
          }
          if (q.kind === 'init') increments.delete(q.sym)
          if (q.kind === 'pair') {
            increments.delete(q.a.sym)
            increments.delete(q.b.sym)
          }
          if (q.body) scan(q.body, true)
          if (q.yes) {
            scan(q.yes, inside)
            scan(q.no, inside)
          }
        }
      }
      scan(loop.body)
      for (const [key, [a, b]] of increments) {
        const initial = env.get(key),
          lo = initial[0] + a * trips,
          hi = initial[1] + b * trips
        if (lo >= -2147483648 && hi <= 2147483647) facts.set(key, [lo, hi])
      }
    }
  }
  return facts
}
