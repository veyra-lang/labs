// An iteration that reaches its body must have passed every part of
// the loop guard. Reuse an already fetched value on just those paths.
// No load, store or trapping check moves ahead of its original location.
export function whileLoads(loop, f) {
  if (
    loop.body.length > 10 ||
    f.locals.length > 20000 ||
    loop.body.some(s => (s.kind !== 'set' && s.kind !== 'init') || s.transfer)
  )
    return
  const cells = new Map(),
    save = new Set(),
    take = [],
    checked = []
  const ids = new Map()
  let budget = 180
  function key(x) {
    if (x.kind === 'read' && x.sym.kind === 'local' && x.ty === 'int') return 'v' + x.sym.index
    if (x.kind === 'num' && x.ty === 'int') return '#' + x.value
    if (x.kind === 'binary' && ['+', '-', '*', '&'].includes(x.op)) {
      const a = key(x.a),
        b = key(x.b)
      if (a && b) return '(' + a + x.op + b + ')'
    }
  }
  function address(x) {
    const index = key(x.index)
    if (!index) return
    if (!ids.has(x.arr)) ids.set(x.arr, ids.size)
    return ids.get(x.arr) + ':' + index
  }
  const eligible = x =>
    x.arr.kind === 'buffer' &&
    !x.arr.flex &&
    x.arr.storage !== 'byte' &&
    x.ty === 'int' &&
    !x.cached
  function see(parent, k, conjunct = false) {
    if (--budget < 0) return false
    if (parent[k].kind === 'num' || parent[k].kind === 'read') return true
    // Checked expressions may be shared. Isolate each occurrence so a
    // new temporary is never read along a path where it wasn't assigned.
    const x = (parent[k] = { ...parent[k] })
    if (x.kind === 'binary') {
      if (x.op === '||' || (x.op === '&&' && !conjunct)) return false
      const and = x.op === '&&'
      return see(x, 'a', and) && see(x, 'b', and)
    }
    if (x.kind === 'unary' || x.kind === 'convert') return see(x, 'x')
    if (x.kind !== 'load' || !eligible(x) || !see(x, 'index')) return false
    const id = address(x)
    if (id) {
      const def = cells.get(id)
      if (def) {
        save.add(def)
        take.push({ parent, k, def })
      } else cells.set(id, { parent, k })
    }
    return true
  }
  const copy = { test: loop.test, body: loop.body.map(s => ({ ...s })) }
  if (!see(copy, 'test', true) || !cells.size) return
  for (const s of copy.body) {
    if (s.a?.kind === 'load') {
      s.a = { ...s.a }
      if (s.compound || !eligible(s.a) || !see(s.a, 'index')) return
      const id = address(s.a)
      if (id && cells.has(id)) checked.push(s)
      if (!see(s, 'x')) return
      // An unknown write can alias any previous cell. The full i32 value
      // of this particular assignment can still serve the next exact read.
      cells.clear()
      if (id) cells.set(id, { parent: s, k: 'x' })
    } else {
      if (!see(s, 'x')) return
      // Drop all address facts even when only one local changed.
      cells.clear()
    }
  }
  if (!take.length || (take.length === 1 && !checked.length)) return
  for (const def of save) {
    def.sym = { kind: 'local', index: f.locals.length, mutable: true, ty: 'int' }
    f.locals.push(def.sym)
  }
  for (const { parent, k, def } of take) {
    parent[k] = { kind: 'read', sym: def.sym, ty: 'int', pure: true, t: parent[k].t }
  }
  for (const { parent, k, sym } of save) {
    const x = parent[k]
    parent[k] = { kind: 'hold', sym, x, ty: 'int', t: x.t }
  }
  for (const s of checked) s.a = { ...s.a, proved: true }
  Object.assign(loop, copy)
  return take.length
}

// Two pure comparisons of the same indexed integer often reject an item
// immediately. Keep both tests out of the loop header and branch directly
// back from the second condition. No jump in the body can skip that test.
export function pairedGuard({ test, body }) {
  if (
    test.kind !== 'binary' ||
    test.op !== '&' ||
    test.ty !== 'bool' ||
    !test.pure ||
    !body.length ||
    body.length > 4 ||
    !body.every(s => s.kind === 'set' && s.a.kind === 'read' && !s.transfer)
  )
    return false
  const compare = x =>
    x.kind === 'binary' &&
    ['<', '<=', '>', '>=', '==', '!='].includes(x.op) &&
    x.a.kind === 'load' &&
    x.a.ty === 'int' &&
    x.a.index.kind === 'read' &&
    (x.b.kind === 'num' || x.b.kind === 'read')
  return (
    compare(test.a) &&
    compare(test.b) &&
    test.a.a.arr === test.b.a.arr &&
    test.a.a.index.sym === test.b.a.index.sym
  )
}

// A range starts at its lower bound and never goes below it. A private
// cursor copied from its index therefore passes that test on first entry.
// If the remaining test fails, storing the saved integer at the unchanged
// cursor would write back exactly the bits already there. Preserve the
// initial load and every store on paths that enter the loop.
export function guardStore(loop) {
  const { start, idx, body } = loop
  if (
    body.length !== 4 ||
    (start.kind !== 'num' && (start.kind !== 'read' || start.sym.kind !== 'local'))
  )
    return
  const [save, copy, inner, store] = body
  const target = s =>
    s.kind === 'init'
      ? s.sym
      : s.kind === 'set' && !s.transfer && s.a.kind === 'read'
        ? s.a.sym
        : null
  const value = target(save),
    cursor = target(copy)
  const reads = (x, sym) => x.kind === 'read' && x.sym === sym
  if (
    value?.kind !== 'local' ||
    cursor?.kind !== 'local' ||
    value === cursor ||
    value === start.sym ||
    cursor === start.sym ||
    save.x.kind !== 'load' ||
    save.x.ty !== 'int' ||
    save.x.arr.kind !== 'buffer' ||
    save.x.arr.flex ||
    save.x.cached ||
    !save.x.proved ||
    !reads(save.x.index, idx) ||
    !reads(copy.x, idx) ||
    store.kind !== 'set' ||
    store.transfer ||
    store.compound ||
    store.a.kind !== 'load' ||
    store.a.cached ||
    store.a.arr !== save.x.arr ||
    !reads(store.a.index, cursor) ||
    !reads(store.x, value) ||
    inner.kind !== 'while' ||
    inner.sweep ||
    inner.test.kind !== 'binary' ||
    inner.test.op !== '&&'
  )
    return
  const { a, b } = inner.test
  if (
    a.kind !== 'binary' ||
    !reads(a.a, cursor) ||
    !(start.kind === 'num'
      ? a.b.kind === 'num' &&
        ((a.op === '>=' && start.value >= a.b.value) || (a.op === '>' && start.value > a.b.value))
      : a.op === '>=' && reads(a.b, start.sym))
  )
    return

  // Bound the cost of duplicating one iteration. Only straight-line
  // assignments can execute outside their original break/continue scope.
  let budget = 36
  function small(x) {
    if (!x.pure || --budget < 0) return false
    if (x.kind === 'num' || x.kind === 'read') return true
    if (x.kind === 'load') return !x.cached && small(x.index)
    return x.kind === 'binary' && small(x.a) && small(x.b)
  }
  if (
    !small(b) ||
    !inner.body.length ||
    !inner.body.every(
      s =>
        s.kind === 'set' &&
        !s.transfer &&
        (!start.sym || s.a.sym !== start.sym) &&
        (s.a.kind === 'read' || small(s.a)) &&
        small(s.x),
    )
  )
    return
  loop.body = [
    save,
    copy,
    {
      kind: 'branch',
      test: b,
      yes: [...inner.body, inner, store],
      no: [],
    },
  ]
  return true
}
