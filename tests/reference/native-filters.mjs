// Historical compiler reference for differential tests only.
// Read-only reductions over integer streams. Preserve the scalar loop
// for tails, uncertain inputs, and C compilers without vector extensions.
const vectorGuard = '#if defined(__clang__) || defined(__GNUC__)'
const read = (x, sym) => x.kind === 'read' && x.sym === sym
const number = (x, n) => x.kind === 'num' && x.ty === 'int' && x.value === n
const local = q =>
  q.kind === 'set' &&
  !q.transfer &&
  q.a.kind === 'read' &&
  q.a.sym.kind === 'local' &&
  q.a.ty === 'int'
const accumulate = (q, sym) =>
  local(q) && q.a.sym === sym && q.x.kind === 'binary' && q.x.op === '+' && read(q.x.a, sym)
const step = (x, idx) => x.kind === 'binary' && x.op === '+' && read(x.a, idx) && number(x.b, 1)
const fixed = x =>
  x.kind === 'load' && x.arr.kind === 'buffer' && !x.arr.flex && !x.cached && x.ty === 'int'
const scan = (arr, pos, array) =>
  (arr.storage === 'byte' ? 'vy_read_bytes' : 'vy_load4') + '(' + array(arr) + '+(' + pos + '))'
const fold = (sum, vec) =>
  sum +
  '=(int32_t)((uint32_t)' +
  sum +
  '+' +
  [0, 1, 2, 3].map(i => vec + '[' + i + ']').join('+') +
  ');'
const splat = value => 'vy_broadcast(' + value + ')'
const cmp = (op, a, b) => '(vy_vec)((vy_signed)(' + a + ')' + op + '(vy_signed)(' + b + '))'
const test = x =>
  x.kind === 'binary' &&
  x.b.kind === 'num' &&
  x.b.ty === 'int' &&
  ['<', '<=', '>', '>=', '==', '!='].includes(x.op)

// A non-overlapping pair A,C contributes B instead of both ordinates.
// C cannot itself be a head, so erasing it cannot change the next pair.
// Keep at least two unprocessed elements before the cross-block test.
// That leaves at least one full scalar iteration to publish the final
// sample local whether it is declared inside the loop or outside.
export function emitPairSum(s, { ln, open, close, field, array, lit }) {
  if (
    s.body.length !== 4 ||
    !test(s.test) ||
    s.test.op !== '<' ||
    s.test.a.kind !== 'read' ||
    s.test.a.sym.kind !== 'local'
  )
    return
  const idx = s.test.a.sym,
    n = s.test.b.value
  const [sample, branch, sum, inc] = s.body
  const tmp = sample.kind === 'init' ? sample.sym : local(sample) ? sample.a.sym : null
  if (!tmp || tmp.ty !== 'int' || tmp === idx || n < 32 || !local(sum)) return
  const acc = sum.a.sym
  if (
    acc === idx ||
    acc === tmp ||
    !accumulate(sum, acc) ||
    !read(sum.x.b, tmp) ||
    !accumulate(inc, idx) ||
    !number(inc.x.b, 1)
  )
    return
  if (
    branch.kind !== 'branch' ||
    branch.negate ||
    branch.no.length ||
    branch.yes.length !== 2 ||
    !test(branch.test) ||
    branch.test.op !== '==' ||
    !read(branch.test.a, tmp)
  )
    return
  const [replace, skip] = branch.yes
  if (
    !local(replace) ||
    replace.a.sym !== tmp ||
    replace.x.kind !== 'num' ||
    !accumulate(skip, idx) ||
    skip.x.b.kind !== 'convert' ||
    skip.x.b.x.ty !== 'bool'
  )
    return
  const both = skip.x.b.x
  if (
    both.kind !== 'binary' ||
    !['&&', '&'].includes(both.op) ||
    !test(both.a) ||
    both.a.op !== '<' ||
    !step(both.a.a, idx) ||
    !number(both.a.b, n) ||
    !test(both.b) ||
    both.b.op !== '=='
  )
    return
  const first = branch.test.b.value,
    second = both.b.b.value
  if (first === second) return
  let a = sample.x,
    b = both.b.a,
    mask
  if (a.kind === 'binary') {
    if (
      a.op !== '&' ||
      a.b.kind !== 'num' ||
      b.kind !== 'binary' ||
      b.op !== '&' ||
      !number(b.b, a.b.value)
    )
      return
    mask = lit('int', a.b.value)
    a = a.a
    b = b.a
  }
  if (
    !fixed(a) ||
    !fixed(b) ||
    a.arr !== b.arr ||
    !read(a.index, idx) ||
    !step(b.index, idx) ||
    n > a.arr.size
  )
    return
  const i = field(idx),
    dest = field(acc)
  const value = scan(a.arr, i, array) + (mask ? '&' + splat(mask) : '')
  const next = array(a.arr) + '[' + i + ']' + (mask ? '&' + mask : '')
  ln(vectorGuard)
  open(`if(${i}>=0 && ${i}<=${n - 6})`)
  ln('vy_vec carry=vy_broadcast(0), total=vy_broadcast(0);')
  ln('#if defined(__clang__)')
  ln('#pragma clang loop unroll_count(4)')
  ln('#endif')
  open(`for(;${i}<=${n - 6};${i}+=4)`)
  ln(`vy_vec v=${value};`)
  ln(`vy_vec head=(vy_vec)(v==${splat(lit('int', first))});`)
  ln(`vy_vec tail=(vy_vec)(v==${splat(lit('int', second))});`)
  ln('vy_vec previous=(vy_vec){carry[3],head[0],head[1],head[2]};')
  ln(`vy_vec mapped=vy_choose(head,${splat(lit('int', replace.x.value))},v);`)
  ln('total+=mapped&~(previous&tail);')
  ln('carry=head;')
  close()
  ln(fold(dest, 'total'))
  ln(`if(carry[3] && (${next})==${lit('int', second)})++${i};`)
  close()
  ln('#endif')
  return n
}

// A group of conditional counts can be represented as full-width masks.
// All operands are fixed-buffer reads or simple index comparisons. Only
// use vectors where every possible neighbour fits, even on a skipped path.
export function emitGuardCounts(s, start, { ln, open, close, field, array, lit, statements }) {
  if (s.body.length !== 1) return
  const [cond] = s.body,
    idx = s.idx
  if (
    cond.kind !== 'branch' ||
    cond.negate ||
    cond.no.length ||
    cond.yes.length < 2 ||
    cond.yes.length > 12 ||
    !test(cond.test) ||
    !fixed(cond.test.a) ||
    !read(cond.test.a.index, idx)
  )
    return
  const acc = cond.yes[0].a?.sym
  if (!acc || acc === idx) return
  let lo = s.start.value,
    hi = s.end.value
  const terms = []
  const column = x => {
    if (!test(x) || !fixed(x.a)) return
    const { index, arr } = x.a
    let d = 0
    if (!read(index, idx)) {
      if (
        index.kind !== 'binary' ||
        !['+', '-'].includes(index.op) ||
        !read(index.a, idx) ||
        index.b.kind !== 'num'
      )
        return
      d = index.b.value * (index.op === '+' ? 1 : -1)
    }
    lo = Math.max(lo, -d)
    hi = Math.min(hi, arr.size - d)
    return cmp(x.op, scan(arr, start + '+(' + d + ')', array), splat(lit('int', x.b.value)))
  }
  const main = column(cond.test)
  let indices = false
  for (const q of cond.yes) {
    if (!accumulate(q, acc) || q.x.b.kind !== 'convert' || q.x.b.x.ty !== 'bool') return
    let term = q.x.b.x,
      guard = ''
    if (term.kind === 'binary' && ['||', '|', '&&', '&'].includes(term.op)) {
      const testIndex = term.a
      if (!test(testIndex)) return
      const x = testIndex.a
      let code = 'pos'
      if (!read(x, idx)) {
        if (x.kind !== 'binary' || x.op !== '&' || !read(x.a, idx) || x.b.kind !== 'num') return
        code += '&' + splat(lit('int', x.b.value))
      }
      indices = true
      guard = cmp(testIndex.op, code, splat(lit('int', testIndex.b.value))) + term.op[0]
      term = term.b
    }
    const value = column(term)
    if (!value) return
    terms.push('(' + guard + value + ')')
  }
  if (hi - lo < 32 || (hi - lo) * 2 < s.end.value - s.start.value) return
  const id = field(idx),
    dest = field(acc)
  ln(vectorGuard)
  open('')
  if (lo > s.start.value) {
    open(`for(;${start}<${lo};++${start})`)
    ln(`int32_t ${id}=${start};`)
    statements(s.body)
    close()
  }
  ln('vy_vec total=vy_broadcast(0);')
  open(`for(;${start}<=${hi - 4};${start}+=4)`)
  ln(`vy_vec active=${main};`)
  ln('if(!(active[0]|active[1]|active[2]|active[3]))continue;')
  if (indices) ln(`vy_vec pos=vy_broadcast(${start})+(vy_vec){0,1,2,3};`)
  ln(`total-=active&(${terms.join('+')});`)
  close()
  ln(fold(dest, 'total'))
  close()
  ln('#endif')
  return hi - lo
}
