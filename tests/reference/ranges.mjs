// An ascending copy into an earlier address is equivalent to memmove.
// Overlap in the other direction can be intentional (a running recurrence).
// Preserve the original loop there. No code with a dynamic bound or a
// possible failure can get here, so all original writes are visible on traps.
export function blit(s) {
  if (
    s.pointwise ||
    s.tile ||
    s.body.length !== 1 ||
    s.start.kind !== 'num' ||
    s.end.kind !== 'num'
  )
    return
  const n = s.end.value - s.start.value + Number(!!s.inclusive)
  if (n < 12) return
  const store = s.body[0]
  if (store.kind !== 'set' || store.compound || store.transfer) return
  function address(x) {
    if (x.kind !== 'load' || !x.proved || x.arr.flex || x.arr.kind !== 'buffer' || x.ty === 'bool')
      return
    const { index, arr } = x
    const base = k => k.kind === 'read' && k.sym === s.idx
    let pos = s.start.value
    if (!base(index)) {
      if (
        index.kind !== 'binary' ||
        !base(index.a) ||
        index.b.kind !== 'num' ||
        !['+', '-'].includes(index.op)
      )
        return
      pos += index.b.value * (index.op === '+' ? 1 : -1)
    }
    if (pos < 0 || pos + n > arr.size) return
    const step = arr.bytes / arr.size
    return { arr, at: pos * step, bytes: n * step }
  }
  const to = address(store.a)
  if (!to) return
  const { arr: dest, at, bytes } = to
  const x = store.x
  if (x.kind === 'num') {
    // Repeated bytes only. In particular -0.0 is a non-uniform pattern.
    if (dest.storage === 'byte') return { dest, at, bytes, byte: x.value & 255 }
    if (Object.is(x.value, 0)) return { dest, at, bytes, byte: 0 }
    const byte = x.value & 255
    if (x.ty === 'int' && Math.imul(byte, 0x01010101) === x.value) return { dest, at, bytes, byte }
    return
  }
  const input = address(x)
  if (!input || input.arr.ty !== dest.ty || input.bytes !== bytes) return
  const { arr: src, at: from } = input
  if (src === dest && at > from && at < from + bytes) return
  return { dest, at, bytes, src, from }
}

// Move a single fixed result cell into a local while reducing a prefix.
// Reads from that buffer are allowed only below the cell being updated.
// Failures, callbacks, dynamic storage and other writes would make delayed
// materialisation observable, so retain scalar code in those cases.
export function prefixAccumulator(f) {
  let count = 0
  function visit(body) {
    for (let i = body.length - 1; i >= 0; i--) {
      const s = body[i]
      if (s.body) visit(s.body)
      if (s.yes) {
        visit(s.yes)
        visit(s.no)
      }
      if (
        s.kind !== 'range' ||
        s.pointwise ||
        s.inclusive ||
        s.tile ||
        s.start.kind !== 'num' ||
        s.start.value !== 0 ||
        s.end.kind !== 'read' ||
        s.end.sym.kind !== 'local' ||
        s.body.length !== 1
      )
        continue
      const stmt = s.body[0],
        condition = stmt.kind === 'branch'
      if (condition && (stmt.yes.length !== 1 || stmt.no.length)) continue
      const item = condition ? stmt.yes[0] : stmt
      if (
        item.kind !== 'set' ||
        item.compound ||
        item.transfer ||
        item.a.ty !== 'int' ||
        item.a.kind !== 'load' ||
        !item.a.proved ||
        item.a.arr.flex ||
        item.a.arr.storage === 'byte' ||
        item.a.arr.kind !== 'buffer' ||
        item.x.kind !== 'builtin' ||
        !['min', 'max'].includes(item.x.name)
      )
        continue
      const array = item.a.arr
      const dest = x =>
        x.kind === 'load' && x.arr === array && x.index.kind === 'read' && x.index.sym === s.end.sym
      function safe(x) {
        if (!x.pure) return false
        switch (x.kind) {
          case 'num':
          case 'read':
            return true
          case 'convert':
          case 'unary':
            return safe(x.x)
          case 'load':
            return (
              !x.arr.flex &&
              (x.arr === array ? x.index.kind === 'read' && x.index.sym === s.idx : safe(x.index))
            )
          case 'builtin':
            return x.args.every(safe)
          case 'binary':
            return safe(x.a) && safe(x.b)
          default:
            return false
        }
      }
      const [old, term] = item.x.args
      if (!dest(item.a) || !dest(old) || !safe(term) || (condition && !safe(stmt.test))) continue
      const t = item.t ?? item.a.t
      const sym = { kind: 'local', index: f.locals.length, mutable: true, ty: 'int' }
      f.locals.push(sym)
      const temp = { kind: 'read', sym, t, ty: 'int' }
      const update = { ...item, a: temp, x: { ...item.x, args: [temp, term] } }
      s.body = [condition ? { ...stmt, yes: [update] } : update]
      body.splice(i, 1, { kind: 'init', x: old, sym, t }, s, { kind: 'set', a: item.a, x: temp, t })
      count++
    }
  }
  visit(f.checked)
  return count
}
