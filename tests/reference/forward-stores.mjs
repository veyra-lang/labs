// Short, straight-line loops let us forward two kinds of values without
// moving a visible store. Only a fixed non-empty range can hoist a load.
const assigned = s => (s.kind === 'init' ? s.sym : s.a.kind === 'read' ? s.a.sym : null)
function temporary(f, type, t) {
  const sym = { kind: 'local', index: f.locals.length, mutable: true, ty: type }
  f.locals.push(sym)
  return { kind: 'read', sym, t, ty: type, pure: true }
}

// For p = base + i, the preceding cell for iteration i is the output of
// iteration i-1. The assignment to p must dominate the store. A base that
// reads a changing local, another buffer, or the loop index is ineligible.
function previousIndex(loop, store, changes) {
  const index = store.a.index.sym
  const prior = { ...loop.start, value: loop.start.value - 1 }
  if (index === loop.idx) return prior
  if (index.kind !== 'local' || changes.get(index) !== 1) return
  const position = loop.body.findIndex(s => assigned(s) === index)
  if (position < 0 || position >= loop.body.indexOf(store)) return
  const x = loop.body[position].x
  if (x.kind !== 'binary' || x.op !== '+') return
  const induction = v => v.kind === 'read' && v.sym === loop.idx
  const base = induction(x.a) ? x.b : induction(x.b) ? x.a : null
  function fixed(v) {
    if (v.kind === 'num') return true
    if (v.kind === 'read') return v.sym !== loop.idx && !changes.has(v.sym)
    return v.kind === 'binary' && ['+', '-', '*'].includes(v.op) && fixed(v.a) && fixed(v.b)
  }
  if (base && fixed(base)) return { ...x, a: base, b: prior }
}

function precedingCell(f, loop, store, changes) {
  const { start, end, body } = loop
  const place = store.a
  if (
    start.kind !== 'num' ||
    start.value < 1 ||
    end.kind !== 'num' ||
    end.value <= start.value ||
    store.compound ||
    place.arr.kind !== 'buffer' ||
    place.arr.storage === 'byte' ||
    place.arr.flex ||
    !place.proved ||
    place.index.kind !== 'read' ||
    !body.every(s => s.x.pure)
  )
    return
  const first = previousIndex(loop, store, changes)
  if (!first) return
  let saved
  function rewrite(x) {
    if (
      x.kind === 'load' &&
      x.arr === place.arr &&
      x.proved &&
      x.index.kind === 'binary' &&
      x.index.op === '-' &&
      x.index.a.kind === 'read' &&
      x.index.a.sym === place.index.sym &&
      x.index.b.kind === 'num' &&
      x.index.b.value === 1
    ) {
      saved ??= temporary(f, place.ty, place.t)
      return { ...saved }
    }
    switch (x.kind) {
      case 'unary':
      case 'convert':
        return { ...x, x: rewrite(x.x) }
      case 'builtin':
        return { ...x, args: x.args.map(rewrite) }
      case 'binary':
        return { ...x, a: rewrite(x.a), b: rewrite(x.b) }
      case 'choose':
        return { ...x, test: rewrite(x.test), yes: rewrite(x.yes), no: rewrite(x.no) }
      default:
        return x
    }
  }
  const value = rewrite(store.x)
  if (!saved) return
  body.splice(body.indexOf(store), 1, { ...store, a: saved, x: value }, { ...store, x: saved })
  return { kind: 'init', sym: saved.sym, x: { ...place, index: first }, t: store.t }
}

// In x = (x + step) & (2^k - 1), discarded high bits cannot affect a
// future low bit through addition or subtraction. Keep a wrapping i32 sum
// on the dependency chain. Every consumer of x still sees its masked value,
// even when step reads x or the next iteration starts with a read of x.
function maskedSum(f, statement, changes) {
  const { a, x } = statement
  if (
    statement.kind !== 'set' ||
    a.kind !== 'read' ||
    a.sym.kind !== 'local' ||
    a.ty !== 'int' ||
    changes.get(a.sym) !== 1 ||
    !x.pure ||
    x.kind !== 'binary' ||
    x.op !== '&' ||
    x.b.kind !== 'num'
  )
    return
  const mask = x.b.value,
    update = x.a
  if (
    mask <= 0 ||
    (mask & (mask + 1)) !== 0 ||
    update.kind !== 'binary' ||
    !['+', '-'].includes(update.op) ||
    update.a.kind !== 'read' ||
    update.a.sym !== a.sym
  )
    return
  const saved = temporary(f, 'int', a.t)
  return {
    initial: { kind: 'init', sym: saved.sym, x: a, t: a.t },
    update: { kind: 'set', a: saved, x: { ...update, a: saved }, t: a.t },
    visible: { ...statement, x: { ...x, a: saved } },
  }
}

export function forwardStores(f, multiple = false) {
  let stores = 0,
    sums = 0
  function visit(body) {
    for (let i = body.length - 1; i >= 0; i--) {
      const loop = body[i]
      if (loop.body) visit(loop.body)
      if (loop.yes) {
        visit(loop.yes)
        visit(loop.no)
      }
      if (
        loop.kind !== 'range' ||
        loop.pointwise ||
        loop.tile ||
        loop.body.length > 48 ||
        !loop.body.every(s => (s.kind === 'set' || s.kind === 'init') && !s.transfer)
      )
        continue
      const changes = new Map()
      const cells = []
      for (const s of loop.body) {
        const sym = assigned(s)
        if (sym) changes.set(sym, (changes.get(sym) ?? 0) + 1)
        else cells.push(s)
      }
      // Two independent streams can carry different previous cells.
      // One write per buffer rules out an intervening alias. Preserve the
      // checked loop when another write could trap before the first read.
      const independent =
        cells.length === 1 ||
        (multiple &&
          cells.length <= 6 &&
          cells.every(q => q.a.proved && q.a.pure && !q.a.arr.flex && q.a.arr.kind === 'buffer') &&
          new Set(cells.map(q => q.a.arr)).size === cells.length)
      if (independent)
        for (const slot of cells) {
          const initial = precedingCell(f, loop, slot, changes)
          if (initial) {
            body.splice(i, 0, initial)
            stores++
          }
        }
      for (let j = loop.body.length - 1; j >= 0; j--) {
        const plan = maskedSum(f, loop.body[j], changes)
        if (!plan) continue
        body.splice(i, 0, plan.initial)
        loop.body.splice(j, 1, plan.update, plan.visible)
        sums++
      }
    }
  }
  visit(f.checked)
  return { stores, sums }
}
