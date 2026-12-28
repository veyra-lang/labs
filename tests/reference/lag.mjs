// Neighbouring offsets in a correlation share a long common suffix.
// Accumulate several offsets in parallel, one complete sum per lane.
// The short, uneven prefix of each sum still uses scalar instructions.
// Both parts preserve multiplication order, every addition and rounding.
export function lagPlan(row) {
  const { start, end, idx, body } = row
  if (
    row.inclusive ||
    start.kind !== 'num' ||
    end.kind !== 'num' ||
    start.value < 0 ||
    end.value - start.value < 2 ||
    body.length < 3 ||
    body.length > 5
  )
    return
  const [reset, inner, ...commit] = body
  if (
    inner.kind !== 'range' ||
    inner.pointwise ||
    inner.inclusive ||
    inner.body.length !== 1 ||
    inner.end.kind !== 'num'
  )
    return
  const triangle = inner.start.kind === 'read' && inner.start.sym === idx
  if (
    triangle
      ? inner.end.value - end.value < 48
      : inner.start.kind !== 'num' || inner.start.value !== 0 || inner.end.value < 16
  )
    return
  const local = s =>
    s.kind === 'init' ? s.sym : s.kind === 'set' && s.a.kind === 'read' ? s.a.sym : null
  const acc = local(reset)
  if (
    acc?.kind !== 'local' ||
    reset.x.kind !== 'num' ||
    reset.transfer ||
    !['real', 'double'].includes(acc.ty)
  )
    return
  const read = (x, sym) => x.kind === 'read' && x.sym === sym
  const add = inner.body[0],
    x = add.x
  if (
    add.kind !== 'set' ||
    add.transfer ||
    local(add) !== acc ||
    x.kind !== 'binary' ||
    x.op !== '+' ||
    !read(x.a, acc) ||
    x.b.kind !== 'binary' ||
    x.b.op !== '*' ||
    !x.b.pure
  )
    return
  const { a, b } = x.b
  for (const item of [a, b]) {
    if (
      item.kind !== 'load' ||
      item.arr.flex ||
      item.arr.kind !== 'buffer' ||
      item.ty !== acc.ty ||
      !item.proved ||
      item.cached
    )
      return
  }
  const direct = read(a.index, inner.idx)
  const basis = direct ? a : b,
    sample = direct ? b : a
  const coord = sample.index
  if (!read(basis.index, inner.idx) || coord.kind !== 'binary') return
  let stride = 1
  if (triangle) {
    if (coord.op !== '-' || !read(coord.a, inner.idx) || !read(coord.b, idx)) return
  } else {
    if (coord.op !== '+') return
    const [column, row] = read(coord.b, inner.idx) ? [coord.b, coord.a] : [coord.a, coord.b]
    if (!read(column, inner.idx)) return
    if (!read(row, idx)) {
      if (
        row.kind !== 'binary' ||
        row.op !== '*' ||
        !read(row.a, idx) ||
        row.b.kind !== 'num' ||
        row.b.value < 2 ||
        (end.value - 1) * row.b.value + inner.end.value > sample.arr.size
      )
        return
      stride = row.b.value
    }
  }
  const swap = !direct
  // Bound the epilogue duplicated per lane. It cannot change either input.
  let budget = 48
  function short(q) {
    if (--budget < 0 || !q.pure) return false
    if (q.kind === 'num' || q.kind === 'read') return true
    if (q.kind === 'load') return short(q.index)
    if (q.kind === 'unary' || q.kind === 'convert') return short(q.x)
    if (q.kind === 'binary') return short(q.a) && short(q.b)
    return q.kind === 'builtin' && q.args.every(short)
  }
  for (const s of commit) {
    if (s.kind !== 'set' || s.transfer || !short(s.x)) return
    if (s.a.kind === 'read') {
      if (s.a.sym.kind !== 'local' || s.a.sym === acc || s.a.sym === idx) return
    } else if (
      s.a.kind !== 'load' ||
      !s.a.proved ||
      !short(s.a) ||
      s.a.arr.kind !== 'buffer' ||
      s.a.arr.flex ||
      s.a.arr === basis.arr ||
      s.a.arr === sample.arr
    )
      return
  }
  const lanes = acc.ty === 'real' ? 4 : 2
  const span = end.value - start.value
  const width =
    span >= 8 && (!triangle || inner.end.value - end.value >= 128) ? 8 : span >= 4 ? 4 : lanes
  if (span < width) return
  const kind = stride !== 1 ? 'parallel-rows' : lanes === 4 ? 'f32x4-offsets' : 'f64x2-offsets'
  return {
    fixed: basis.arr,
    offset: sample.arr,
    initial: reset.x,
    acc,
    swap,
    commit,
    triangle,
    stride,
    kind,
    cutoff: inner.end.value,
    limit: end.value - (span % width),
    width,
    lanes,
  }
}
export function emitLags(s, ctx) {
  const { tmp, op, get, set, tee, expr, i32, simd, statements, u, arithmetic, increment } = ctx
  const {
    idx,
    lags: {
      fixed,
      offset,
      initial,
      acc,
      commit,
      swap,
      lanes,
      width,
      cutoff,
      limit,
      triangle,
      stride,
    },
  } = s
  const real = lanes === 4,
    shift = real ? 2 : 3,
    bytes = 1 << shift,
    ld = real ? 0x2a : 0x2b
  const packed = stride === 1
  const blocks = Array.from({ length: packed ? width / lanes : width }, () =>
    tmp(packed ? 'v128' : acc.ty),
  )
  const p = tmp('int'),
    q = tmp('int'),
    broadcast = tmp(packed ? 'v128' : acc.ty)
  op(0x03, 0x40)
  get(idx)
  i32(stride * bytes)
  op(0x6c)
  set(triangle ? p : q)
  // Hold the sums in reverse lane order, so the offset input is
  // contiguous. For lag k the first common row begins at width-1-k.
  for (const [j, out] of blocks.entries()) {
    expr(initial)
    if (packed) simd(real ? 19 : 20)
    if (triangle)
      for (let lane = 0; lane < lanes; lane++) {
        const skip = j * lanes + lane
        if (!skip) continue
        expr(initial)
        for (let m = 0; m < skip; m++) {
          const a = () => {
            get(p)
            op(ld, shift, ...u(fixed.offset + (width - 1 - skip + m) * bytes))
          }
          const b = () => {
            i32(0)
            op(ld, shift, ...u(offset.offset + m * bytes))
          }
          if (swap) {
            b()
            a()
          } else {
            a()
            b()
          }
          arithmetic(acc.ty, '*')
          arithmetic(acc.ty, '+')
        }
        simd(real ? 32 : 34, lane)
      }
    set(out)
  }
  if (triangle) increment(p, (width - 1) * bytes)
  i32(0)
  set(triangle ? q : p)
  op(0x03, 0x40)
  get(p)
  if (packed) simd(real ? 9 : 10, shift, ...u(fixed.offset))
  else op(ld, shift, ...u(fixed.offset))
  set(broadcast)
  for (const [j, out] of blocks.entries()) {
    get(out)
    if (!swap) get(broadcast)
    get(q)
    if (packed) simd(0, shift, ...u(offset.offset + 16 * j))
    else op(ld, shift, ...u(offset.offset + stride * bytes * j))
    if (swap) get(broadcast)
    if (packed) {
      simd(real ? 0xe6 : 0xf2)
      simd(real ? 0xe4 : 0xf0)
    } else {
      arithmetic(acc.ty, '*')
      arithmetic(acc.ty, '+')
    }
    set(out)
  }
  increment(q, bytes)
  get(p)
  i32(bytes)
  op(0x6a)
  tee(p)
  i32(cutoff * bytes)
  op(0x48, 0x0d, 0, 0x0b)
  // Regenerate the scalar epilogue in exactly its original order.
  for (let row = 0; row < width; row++) {
    const k = triangle ? width - 1 - row : row
    get(blocks[packed ? Math.floor(k / lanes) : k])
    if (packed) simd(real ? 31 : 33, k % lanes)
    set(acc)
    statements(commit)
    increment(idx, 1)
  }
  get(idx)
  i32(limit)
  op(0x48, 0x0d, 0, 0x0b)
  return limit === s.end.value
}
