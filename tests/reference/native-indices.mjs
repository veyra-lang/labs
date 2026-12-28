// Historical compiler reference for differential tests only.
// Keep the original program's first failing access and every prior write.
// These transforms are used only for fixed, non-growing integer storage.
const cell = x =>
  x.kind === 'load' &&
  x.ty === 'int' &&
  x.arr.kind === 'buffer' &&
  !x.arr.flex &&
  x.arr.storage !== 'byte'
const read = (x, sym) => x.kind === 'read' && x.sym === sym

// A dynamic prefix fill may exceed the buffer. Complete its valid prefix
// first. A failed operation must leave exactly those cells initialized.
export function emitPrefixFill(loop, end, { ln, open, close, field, array, lit }) {
  if (
    loop.body.length !== 1 ||
    loop.start.kind !== 'num' ||
    loop.start.value !== 0 ||
    loop.end.kind === 'num'
  )
    return false
  const q = loop.body[0]
  if (
    q.kind !== 'set' ||
    q.transfer ||
    q.compound ||
    !cell(q.a) ||
    q.a.proved ||
    !read(q.a.index, loop.idx) ||
    q.x.kind !== 'num'
  )
    return false
  const n = q.a.arr.size,
    i = field(loop.idx)
  open(`for(int32_t ${i}=0;${i}<vy_min_i(${end},${n});++${i})`)
  ln(`${array(q.a.arr)}[${i}]=${lit(q.a.ty, q.x.value)};`)
  close()
  ln(`if(${end}>${n})vy_fail(s,1);`)
  return true
}

// Selecting an extremum by index alone is equivalent to keeping a running
// value too. Strict comparison leaves the incoming index in place on ties.
export function indexBest(loop) {
  if (loop.body.length !== 1) return
  const b = loop.body[0]
  if (b.kind !== 'branch' || b.negate || b.no.length || b.yes.length !== 1) return
  const q = b.yes[0]
  if (
    q.kind !== 'set' ||
    q.a.kind !== 'read' ||
    q.a.sym.kind !== 'local' ||
    q.a.ty !== 'int' ||
    q.compound ||
    q.transfer ||
    !read(q.x, loop.idx)
  )
    return
  const x = b.test,
    at = q.a.sym
  if (
    x.kind !== 'binary' ||
    !['<', '>'].includes(x.op) ||
    !cell(x.a) ||
    !cell(x.b) ||
    !x.a.proved ||
    !x.b.proved ||
    x.a.arr !== x.b.arr
  )
    return
  const reverse = read(x.a.index, at)
  if (
    !read(reverse ? x.b.index : x.a.index, loop.idx) ||
    !read(reverse ? x.a.index : x.b.index, at)
  )
    return
  return {
    at,
    values: x.a.arr,
    min: (x.op === '<') !== reverse,
    limit: loop.end.value - ((loop.end.value - loop.start.value) % 4),
  }
}

// A group of indirect updates can share one range check. The indices
// themselves must be non-trapping and independent of the written buffer.
// Updates stay ordered, so coincident indices keep their scalar behavior.
export function emitGroupedChecks(
  loop,
  start,
  end,
  { open, close, ln, lit, expr, array, field, report },
) {
  const { body } = loop
  if (body.length < 2 || body.length > 8) return false
  const arr = body[0].a?.arr
  if (!arr || (arr.size & (arr.size - 1)) !== 0) return false
  let budget = 144
  function input(x) {
    if (--budget < 0 || x.ty !== 'int') return false
    if (x.kind === 'num' || (x.kind === 'read' && x.sym.kind === 'local')) return true
    if (x.kind === 'binary' && ['+', '-', '*', '&', '|', '^', '>>', '<<', '>>>'].includes(x.op))
      return input(x.a) && input(x.b)
    return (
      x.kind === 'load' &&
      x.proved &&
      !x.cached &&
      x.arr !== arr &&
      !x.arr.flex &&
      x.arr.kind === 'buffer' &&
      input(x.index)
    )
  }
  for (const q of body) {
    if (
      q.kind !== 'set' ||
      q.transfer ||
      !q.compound ||
      !cell(q.a) ||
      q.a.arr !== arr ||
      q.a.proved ||
      !input(q.a.index) ||
      q.x.kind !== 'binary' ||
      !['+', '-', '|', '^', '&', '*'].includes(q.x.op) ||
      q.x.a.cached !== q.a ||
      q.x.b.kind !== 'num'
    )
      return false
  }
  // Two streams of opposite additive updates may revisit the same
  // position, especially for intervals with a common endpoint. Their
  // checked addresses depend only on read-only sources. Modular addition
  // commutes, even when both streams alias the same destination cell.
  const paired =
    body.length === 8 &&
    loop.beforeUnroll?.body.length === 2 &&
    body[0].x.op !== body[1].x.op &&
    body.every(
      (q, i) =>
        ['+', '-'].includes(q.x.op) &&
        q.x.op === body[i % 2].x.op &&
        q.x.b.value === body[i % 2].x.b.value,
    )
  if ((paired || body.length <= 4) && loop.end.value - loop.start.value >= 128) {
    ln('#if defined(__clang__)')
    ln('#pragma clang loop unroll_count(2)')
    ln('#endif')
  }
  open(`for(;${start}<${end};++${start})`)
  ln('int32_t ' + field(loop.idx) + '=' + start + ';')
  const indices = body.map(q => expr(q.a.index))
  // For a power-of-two size all high bits must vanish. If any index
  // fails, resume with the original checked loop at the start of this
  // group, before any of its writes. The scalar path reports the fault.
  ln('if((uint32_t)(' + indices.join('|') + ')>=' + arr.size + 'u)break;')
  function update(j, repeats = 1) {
    const q = body[j]
    const target = array(arr) + '[' + indices[j] + ']'
    ln(
      target +
        '=(int32_t)((uint32_t)' +
        target +
        q.x.op +
        '(uint32_t)' +
        lit('int', repeats === 1 ? q.x.b.value : Math.imul(q.x.b.value, repeats)) +
        ');',
    )
  }
  if (paired) {
    report('paired-indices', body.length)
    for (const lane of [0, 1]) {
      const group = indices.filter((_, k) => k % 2 === lane)
      open(
        'if(' +
          group
            .slice(1)
            .map(q => q + '==' + group[0])
            .join('&&') +
          ')',
      )
      update(lane, group.length)
      close()
      open('else')
      for (let j = lane; j < body.length; j += 2) update(j)
      close()
    }
  } else for (let j = 0; j < body.length; j++) update(j)
  close()
  return true
}
