// After filling a buffer with 0..size, copying its members can never
// introduce an index outside that interval. Only use this fact when the
// initialization dominates every load, including the first trip through
// nested loops. No effects, callbacks, transfers or calculated writes.
export function indexSet(f) {
  const head = f.checked.find(
    s =>
      !(s.kind === 'init' && s.x.kind === 'num') &&
      !(
        s.kind === 'set' &&
        s.a.kind === 'read' &&
        s.a.sym.kind === 'local' &&
        s.x.kind === 'num' &&
        !s.transfer
      ),
  )
  if (
    !head ||
    head.kind !== 'range' ||
    head.start.kind !== 'num' ||
    head.start.value !== 0 ||
    head.end.kind !== 'num' ||
    head.inclusive ||
    head.pointwise ||
    head.body.length !== 1
  )
    return
  const init = head.body[0]
  if (
    init.kind !== 'set' ||
    init.transfer ||
    init.a.kind !== 'load' ||
    init.a.index.kind !== 'read' ||
    init.a.index.sym !== head.idx ||
    init.x.kind !== 'read' ||
    init.x.sym !== head.idx
  )
    return
  const arr = init.a.arr
  if (
    arr.kind !== 'buffer' ||
    arr.flex ||
    arr.storage === 'byte' ||
    arr.ty !== 'int' ||
    arr.size !== head.end.value
  )
    return
  const used = new Set(),
    source = new Set(),
    bad = new Set()
  let budget = 640
  const local = s => s?.kind === 'local' && s.ty === 'int' && s.index >= f.params.length
  const bounded = x =>
    (x.kind === 'num' && x.ty === 'int' && x.value >= 0 && x.value < arr.size) ||
    (x.kind === 'load' && x.arr === arr)
  function expr(x) {
    if (--budget < 0) return false
    if (x.kind === 'num' || x.kind === 'read') return true
    if (x.kind === 'load') return expr(x.index)
    if (x.kind === 'binary') return expr(x.a) && expr(x.b)
    if (x.kind === 'choose') return expr(x.test) && expr(x.yes) && expr(x.no)
    return false
  }
  function valid(x) {
    if (x.kind === 'choose') return valid(x.yes) && valid(x.no)
    if (bounded(x)) return true
    if (x.kind !== 'read' || !local(x.sym)) return false
    used.add(x.sym)
    return true
  }
  function onlyCopies(body) {
    for (const s of body) {
      if (--budget < 0) return false
      if (s === head) continue
      if (s.kind === 'range') {
        bad.add(s.idx)
        if (
          s.pointwise ||
          s.tile ||
          s.columns ||
          !expr(s.start) ||
          !expr(s.end) ||
          !onlyCopies(s.body)
        )
          return false
      } else if (s.kind === 'while') {
        if (!expr(s.test) || !onlyCopies(s.body)) return false
      } else if (s.kind === 'return') {
        if (s.x && !expr(s.x)) return false
      } else if (s.kind === 'set' || s.kind === 'init') {
        if (s.transfer || !expr(s.x)) return false
        if (s.a?.kind === 'load') {
          if (!expr(s.a.index) || (s.a.arr === arr && !valid(s.x))) return false
        } else {
          const sym = s.sym ?? s.a.sym
          if (!local(sym)) return false
          if (!bounded(s.x)) bad.add(sym)
          else source.add(sym)
        }
      } else return false
    }
    return true
  }
  if (onlyCopies(f.checked) && [...used].every(sym => source.has(sym) && !bad.has(sym))) return arr
}
