// A stream of short runs fits if even its longest possible expansion
// stays in the destination. Derive a bound without assuming that any
// input values stay constant, or trusting the caller to validate them.
function mask(x) {
  if (x.kind === 'binary' && x.op === '&' && x.b.kind === 'num' && x.b.value >= 0) return x.b.value
  if (x.kind === 'binary' && x.op === '>>>' && x.b.kind === 'num' && x.b.value & 31)
    return -1 >>> x.b.value
  if (x.kind === 'load' && x.arr.storage === 'byte') return 255
}
function count(x) {
  if (x.kind === 'num') return [x.value, x.value]
  const base = mask(x)
  if (base != null) return [0, base]
  if (x.kind !== 'binary' || x.op !== '+') return
  const [n, a] = x.a.kind === 'num' ? [x.a, x.b] : [x.b, x.a]
  if (n.kind !== 'num' || n.value < 0) return
  const top = mask(a)
  if (top != null && top + n.value <= 2147483647) return [n.value, n.value + top]
}
export function fitsRuns(outer, env) {
  if (
    outer.kind !== 'range' ||
    outer.start.kind !== 'num' ||
    outer.end.kind !== 'num' ||
    outer.inclusive ||
    outer.body.length !== 1 ||
    outer.pointwise
  )
    return
  const trips = outer.end.value - outer.start.value
  const [inner] = outer.body
  if (
    trips <= 0 ||
    inner.kind !== 'range' ||
    inner.pointwise ||
    inner.inclusive ||
    inner.start.kind !== 'num' ||
    inner.start.value !== 0 ||
    inner.body.length !== 2
  )
    return
  const [put, inc] = inner.body
  if (
    put.kind !== 'set' ||
    put.transfer ||
    put.compound ||
    put.a.kind !== 'load' ||
    put.a.arr.kind !== 'buffer' ||
    put.a.arr.flex ||
    put.a.index.kind !== 'read'
  )
    return
  const cursor = put.a.index.sym
  if (
    cursor.kind !== 'local' ||
    inc.kind !== 'set' ||
    inc.transfer ||
    inc.a.kind !== 'read' ||
    inc.a.sym !== cursor ||
    inc.x.kind !== 'binary' ||
    inc.x.op !== '+' ||
    inc.x.a.kind !== 'read' ||
    inc.x.a.sym !== cursor ||
    inc.x.b.kind !== 'num' ||
    inc.x.b.value !== 1
  )
    return
  const room = env.get(cursor),
    bounds = count(inner.end)
  if (!room || room[0] < 0 || !bounds || bounds[0] < 0 || bounds[1] < 1) return
  const high = room[1] + bounds[1] * trips
  if (high > put.a.arr.size) return
  put.a.proved = true
  inner.runLimit = bounds
  return [cursor, [room[0], high]]
}

export function runPlan(s) {
  if (
    !s.runLimit ||
    s.runLimit[0] < 1 ||
    s.runLimit[1] > 8 ||
    s.body.length !== 2 ||
    s.end.kind === 'num'
  )
    return
  const [put] = s.body,
    dest = put.a,
    value = put.x
  if (!dest.proved || dest.ty !== 'int' || dest.arr.storage === 'byte' || !value.pure) return
  const cursor = dest.index.sym
  const fixed = x => x.kind === 'num' || (x.kind === 'read' && x.sym !== cursor && x.sym !== s.idx)
  if (
    !fixed(value) &&
    !(
      value.kind === 'load' &&
      value.proved &&
      !value.cached &&
      !value.arr.flex &&
      value.arr !== dest.arr &&
      fixed(value.index)
    )
  )
    return
  return { cursor, value, offset: dest.arr.offset }
}

// For four to eight repeats, the first four and last four cover all
// positions. For shorter runs, first/middle/last do. Duplicated writes
// always carry the same value. Neither path touches a neighbouring cell.
export function emitRun(s, { tmp, op, get, set, tee, expr, i32, simd, u }) {
  const { cursor, value, offset } = s.fillRun
  const start = tmp('int'),
    end = tmp('int'),
    v = tmp('int'),
    packed = tmp('v128'),
    n = tmp('int')
  expr(s.end)
  set(n)
  expr(value)
  set(v)
  get(cursor)
  i32(2)
  op(0x74)
  set(start)
  get(cursor)
  get(n)
  op(0x6a)
  tee(cursor)
  i32(2)
  op(0x74)
  set(end)
  const [least, most] = s.runLimit
  if (least < 4 && most >= 4) {
    get(n)
    i32(4)
    op(0x48, 0x04, 0x40)
  }
  if (least < 4) {
    const store = () => {
      get(v)
      op(0x36, 2, ...u(offset))
    }
    get(start)
    store()
    if (most >= 3) {
      get(start)
      get(n)
      i32(1)
      op(0x76)
      i32(2)
      op(0x74, 0x6a)
      store()
    }
    if (most >= 2) {
      get(end)
      i32(4)
      op(0x6b)
      store()
    }
  }
  if (least < 4 && most >= 4) op(0x05)
  if (most >= 4) {
    get(v)
    simd(17)
    set(packed)
    get(start)
    get(packed)
    simd(11, 2, ...u(offset))
    if (most >= 5) {
      get(end)
      i32(16)
      op(0x6b)
      get(packed)
      simd(11, 2, ...u(offset))
    }
  }
  if (least < 4 && most >= 4) op(0x0b)
}
