// Historical compiler reference for differential tests only.
// A public call starts with a known positive fuel balance. An internal
// call shares its caller's balance, so it always retains the entry charge
// and its failure path. Only skip the *public* recovery point when we can
// prove that the body has no second charge and no other way to trap.
const operations = new Set([
  'floatBits',
  'fromBits',
  'min',
  'max',
  'abs',
  'sqr',
  'clamp',
  'sat',
  'smooth',
  'mix',
  'fract',
  'round',
  'clz',
  'ctz',
  'popcnt',
])
function scalar(q) {
  switch (q.kind) {
    case 'num':
    case 'read':
      return true
    case 'convert':
    case 'unary':
      return scalar(q.x)
    case 'binary':
      return q.op !== '/' && q.op !== '%' && scalar(q.a) && scalar(q.b)
    case 'choose':
      return scalar(q.test) && scalar(q.yes) && scalar(q.no)
    case 'match':
      return scalar(q.key) && q.arms.every(a => (!a.pat || scalar(a.pat)) && scalar(a.value))
    case 'builtin':
      return operations.has(q.name) && q.args.every(scalar)
    default:
      return false
  }
}
function plain(s) {
  switch (s.kind) {
    case 'init':
    case 'discard':
      return scalar(s.x)
    case 'set':
      return !s.transfer && s.a.kind === 'read' && scalar(s.x)
    case 'pair':
      return s.a.kind === 'read' && s.b.kind === 'read' && scalar(s.x) && scalar(s.y)
    case 'return':
      return !s.x || scalar(s.x)
    case 'branch':
      return scalar(s.test) && s.yes.every(plain) && s.no.every(plain)
    default:
      return false
  }
}
function returns(block) {
  return block.some(
    s => (s.kind === 'return' && s.x) || (s.kind === 'branch' && returns(s.yes) && returns(s.no)),
  )
}
export function singleCharge(f, body) {
  return (
    !f.grow &&
    body.calls.size === 0 &&
    f.checked.every(plain) &&
    (f.ty === 'void' || returns(f.checked))
  )
}

// Strongly connected components of the calls actually emitted to C.
// Use explicit worklists so a long chain of ordinary functions does not
// consume the compiler's JavaScript call stack.
export function recursiveFunctions(bodies) {
  const reversed = new Map()
  for (const f of bodies.keys()) reversed.set(f, [])
  const order = [],
    seen = new Set()
  for (const start of bodies.keys()) {
    if (seen.has(start)) continue
    const pending = [[start, false]]
    while (pending.length) {
      const [f, exit] = pending.pop()
      if (exit) {
        order.push(f)
        continue
      }
      if (seen.has(f)) continue
      seen.add(f)
      pending.push([f, true])
      for (const g of bodies.get(f).calls) {
        reversed.get(g).push(f)
        if (!seen.has(g)) pending.push([g, false])
      }
    }
  }
  const recursive = new Set()
  seen.clear()
  while (order.length) {
    const start = order.pop()
    if (seen.has(start)) continue
    const group = [],
      pending = [start]
    while (pending.length) {
      const f = pending.pop()
      if (seen.has(f)) continue
      seen.add(f)
      group.push(f)
      for (const g of reversed.get(f)) if (!seen.has(g)) pending.push(g)
    }
    if (group.length > 1 || bodies.get(start).calls.has(start))
      for (const f of group) recursive.add(f)
  }
  return recursive
}

// These are accounting units, not an estimate of actual machine stack
// bytes. C compilers, platform ABIs and host thread stacks differ. Large
// recursive bodies spend more units per activation. Count parameters
// twice for the checked entry and its private implementation.
export const recursionLimit = 65536
export function frameCharge(f, temporaries, literals) {
  const slots = f.locals.length + f.params.length + temporaries
  return Math.min(recursionLimit, Math.max(256, 96 + 16 * slots + literals))
}
