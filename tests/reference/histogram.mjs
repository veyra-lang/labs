// An optional local sum observes each bin *before* the increment.
// It sees the sequence v, v+d, ... on repeated keys. A block can
// combine those visits only if they cannot alias the key stream.
// Called only for a static, exclusive range that can also use the
// checked four-way scalar fallback. The fallback indexes groups of four.
export function histPlan(loop, native) {
  if (loop.body.length > 2 || loop.body.length === 0 || loop.end.value - loop.start.value < 512)
    return
  const q = loop.body.at(-1)
  if (
    q.kind !== 'set' ||
    q.transfer ||
    !q.compound ||
    q.a.kind !== 'load' ||
    q.x.kind !== 'binary' ||
    !['+', '-'].includes(q.x.op) ||
    q.x.a.cached !== q.a ||
    q.x.b.kind !== 'num' ||
    q.x.b.ty !== 'int'
  )
    return
  const target = q.a.arr,
    lookup = q.a.index
  const cell = a => a.kind === 'buffer' && a.ty === 'int' && !a.flex && a.storage !== 'byte'
  if (
    !cell(target) ||
    (target.size & (target.size - 1)) !== 0 ||
    lookup.kind !== 'load' ||
    !lookup.proved ||
    lookup.cached ||
    !cell(lookup.arr) ||
    lookup.arr === target ||
    lookup.index.kind !== 'read' ||
    lookup.index.sym !== loop.idx ||
    loop.end.value > lookup.arr.size
  )
    return
  const keys = lookup.arr
  let sum
  if (loop.body.length === 2) {
    const s = loop.body[0]
    if (
      s.kind !== 'set' ||
      s.transfer ||
      s.a.kind !== 'read' ||
      s.a.ty !== 'int' ||
      s.a.sym.kind !== 'local' ||
      s.a.sym === loop.idx ||
      s.x.kind !== 'binary' ||
      s.x.op !== '+' ||
      s.x.a.kind !== 'read' ||
      s.x.a.sym !== s.a.sym
    )
      return
    const x = s.x.b
    if (
      x.kind !== 'load' ||
      x.cached ||
      x.arr !== target ||
      x.index.kind !== 'load' ||
      x.index.cached ||
      x.index.arr !== keys ||
      x.index.index.kind !== 'read' ||
      x.index.index.sym !== loop.idx
    )
      return
    sum = s.a.sym
  }
  return {
    target,
    keys,
    size: native ? 64 : 16,
    from: loop.start.value,
    sum,
    step: (q.x.op === '+' ? q.x.b.value : -q.x.b.value) | 0,
  }
}
export function wasmHistogram(s, { tmp, op, get, set, tee, i32, simd, u }) {
  const { target, keys, from, sum, step, size } = s.histogram
  const ptr = tmp('int'),
    code = tmp('int'),
    value = tmp('int'),
    out = tmp('int')
  const offset = keys.offset + from * 4
  const data = u(target.offset),
    mask = target.size,
    stop = s.end.value * 4 - size
  const index = j => {
    get(ptr)
    op(0x28, 2, ...u(offset + 4 * j))
  }
  const pack = j => {
    get(ptr)
    simd(0, 2, ...u(offset + 4 * j))
  }
  function change(n) {
    i32(2)
    op(0x74)
    tee(out)
    get(out)
    op(0x28, 2, ...data)
    if (sum) tee(value)
    i32(Math.imul(step, n))
    op(0x6a, 0x36, 2, ...data)
    if (sum) {
      get(sum)
      get(value)
      if (n > 1) {
        i32(n)
        op(0x6c)
        i32(Math.imul(step, (n * (n - 1)) / 2))
        op(0x6a)
      }
      op(0x6a)
      set(sum)
    }
  }
  // Check a block before writing. On a bad index fall through to the
  // ordinary checked path for that block and every remaining element.
  // The checked loop was unrolled four times. Its induction variable
  // counts four-key groups, so one step advances the input by 16 bytes.
  op(0x02, 0x40, 0x03, 0x40)
  get(s.idx)
  i32(4)
  op(0x74)
  set(ptr)
  for (let j = 0; j < size; j += 4) {
    pack(j)
    if (j) simd(80)
  }
  // A power-of-two extent leaves a mask of forbidden high bits. A bit
  // set in any lane includes the sign bit of a negative index.
  i32(-mask)
  simd(17)
  simd(78)
  simd(83)
  op(0x0d, 1)
  // A mismatch in the first two cells rules out a constant block.
  // Otherwise compare all lanes with the first code using XOR.
  index(0)
  tee(code)
  index(1)
  op(0x46, 0x04, 0x7f)
  for (let j = 0; j < size; j += 4) {
    pack(j)
    get(code)
    simd(17)
    simd(81)
    if (j) simd(80)
  }
  simd(83)
  op(0x05)
  i32(1)
  op(0x0b, 0x04, 0x40)
  for (let j = 0; j < size; j++) {
    index(j)
    change(1)
  }
  op(0x05)
  get(code)
  change(size)
  op(0x0b)
  get(s.idx)
  i32(size / 4)
  op(0x6a)
  tee(s.idx)
  i32((stop / 4) | 0)
  op(0x4c, 0x0d, 0, 0x0b, 0x0b)
}

export function nativeHistogram(s, start, end, { ln, open, close, field, array }) {
  const { target, keys, from, sum, step, size } = s.histogram
  const bin = array(target)
  const add = (n, key) => {
    ln(`uint32_t val=${bin}[${key}];`)
    if (sum) {
      const name = field(sum)
      ln(
        `${name}=(int32_t)((uint32_t)${name} + val*${n}u + ${Math.imul(step, (n * (n - 1)) / 2) >>> 0}u);`,
      )
    }
    ln(`${bin}[${key}]=(int32_t)(val+${Math.imul(n, step) >>> 0}u);`)
  }
  open(`for(;${start}<=${end}-${size / 4};)`)
  ln(`const int32_t *p=${array(keys)}+${from}+4*${start};`)
  open(`if(p[0]==p[1]&&(uint32_t)p[0]<${target.size}u&&!memcmp(p,p+1,${(size - 1) * 4}))`)
  add(size, 'p[0]')
  ln(`${start}+=${size / 4}; continue;`)
  close()
  // For plain increments, resume the existing grouped-index loop at
  // the first nonuniform block. An observed sum needs an ordered load
  // before each increment, which the ordinary grouped loop cannot do.
  if (!sum) {
    ln('break;')
    close()
    return
  }
  ln(`int32_t stop=${start}+${size / 4};`)
  ln('#if defined(__clang__)')
  ln('#pragma clang loop unroll_count(2)')
  ln('#endif')
  open(`for(;${start}<stop;++${start})`)
  ln(`const int32_t *code=${array(keys)}+${from}+4*${start};`)
  ln(`if((uint32_t)(code[0]|code[1]|code[2]|code[3])>=${target.size}u)break;`)
  for (let j = 0; j < 4; j++) {
    open('')
    add(1, `code[${j}]`)
    close()
  }
  close()
  ln(`if(${start}!=stop)break;`)
  close()
}
