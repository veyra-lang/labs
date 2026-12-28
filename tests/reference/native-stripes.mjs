// Historical compiler reference for differential tests only.
// Consecutive integer prefixes may start at a local displacement.
// A conditional contribution from another row affects only the output,
// never the running sum. Prove all spans at run time, before the first
// vector load. On failure preserve the original scalar loop and traps.
const read = (x, sym) => x.kind === 'read' && x.sym === sym
const local = q =>
  q.kind === 'set' &&
  !q.transfer &&
  q.a.kind === 'read' &&
  q.a.sym.kind === 'local' &&
  q.a.ty === 'int'
const cell = x =>
  x.kind === 'load' &&
  x.ty === 'int' &&
  x.arr.kind === 'buffer' &&
  !x.arr.flex &&
  x.arr.storage !== 'byte'
export function emitStripe(loop, cursor, end, { expr, array, field, ln, open, close }) {
  const s = loop.beforeUnroll ?? loop
  if (
    s.start.kind !== 'num' ||
    s.end.kind !== 'num' ||
    s.inclusive ||
    s.start.value < 0 ||
    s.body.length < 3 ||
    s.body.length > 4
  )
    return
  const n = s.end.value - s.start.value
  if (n < 16 || n % 4) return
  const [position, step, store, branch] = s.body
  const index = position.kind === 'init' ? position.sym : local(position) ? position.a.sym : null
  if (!index || index.ty !== 'int' || index === s.idx || !local(step)) return
  const acc = step.a.sym
  if (
    acc === index ||
    acc === s.idx ||
    step.x.kind !== 'binary' ||
    step.x.op !== '+' ||
    !read(step.x.a, acc)
  )
    return
  const source = step.x.b
  if (!cell(source) || !read(source.index, index) || source.cached) return
  if (
    store.kind !== 'set' ||
    store.compound ||
    store.transfer ||
    !cell(store.a) ||
    !read(store.a.index, index) ||
    !read(store.x, acc)
  )
    return
  const dest = store.a.arr
  const max = Math.min(dest.size, source.arr.size) - n
  if (max < 0) return
  let available = 12
  const fixed = x => {
    if (--available < 0 || !x.pure) return false
    if (x.kind === 'num') return true
    if (x.kind === 'read')
      return x.sym.kind === 'local' && x.sym !== acc && x.sym !== s.idx && x.sym !== index
    return (
      x.kind === 'binary' &&
      ['+', '-', '*', '&', '|', '^', '==', '!=', '<', '>', '<=', '>='].includes(x.op) &&
      fixed(x.a) &&
      fixed(x.b)
    )
  }
  const formula = position.x
  if (formula.kind !== 'binary' || formula.op !== '+') return
  const base = read(formula.a, s.idx) ? formula.b : read(formula.b, s.idx) ? formula.a : null
  if (!base || !fixed(base)) return
  let previous, distance
  if (branch) {
    if (
      branch.kind !== 'branch' ||
      branch.no.length ||
      branch.negate ||
      branch.yes.length !== 1 ||
      !fixed(branch.test)
    )
      return
    const q = branch.yes[0]
    if (
      q.kind !== 'set' ||
      q.transfer ||
      !q.compound ||
      !cell(q.a) ||
      q.a.arr !== dest ||
      !read(q.a.index, index) ||
      q.x.kind !== 'binary' ||
      q.x.op !== '+' ||
      q.x.a.cached !== q.a ||
      !cell(q.x.b) ||
      q.x.b.cached
    )
      return
    const shift = q.x.b.index
    if (
      shift.kind !== 'binary' ||
      shift.op !== '-' ||
      !read(shift.a, index) ||
      shift.b.kind !== 'num' ||
      shift.b.value < 4
    )
      return
    previous = q.x.b.arr
    distance = shift.b.value
    if (previous.size < n) return
  }
  ln('#if defined(__clang__) || defined(__GNUC__)')
  open('')
  const first = expr(base)
  ln(`int32_t origin=(int32_t)((uint32_t)${first}+${s.start.value}u);`)
  if (previous) ln(`int use=${expr(branch.test)};`)
  const guard = previous
    ? '&&(!use||(uint32_t)origin-' + distance + 'u<=' + (previous.size - n) + 'u)'
    : ''
  open(`if((uint32_t)origin<=${max}u${guard})`)
  ln(`vy_vec carry=vy_broadcast(${field(acc)});`)
  ln('#if defined(__clang__)')
  ln('#pragma clang loop unroll_count(4)')
  ln('#endif')
  open(`for(int32_t col=0;col<${n};col+=4)`)
  ln('int32_t pos=origin+col;')
  ln(`vy_vec value=vy_load4(${array(source.arr)}+pos);`)
  ln('vy_vec pair=value+(vy_vec){0,value[0],value[1],value[2]};')
  ln('vy_vec prefix=carry+pair+(vy_vec){0,0,pair[0],pair[1]};')
  ln('carry=(vy_vec){prefix[3],prefix[3],prefix[3],prefix[3]};')
  if (previous) ln(`if(use)prefix+=vy_load4(${array(previous)}+(pos-${distance}));`)
  ln(`memcpy(${array(dest)}+pos,&prefix,16);`)
  close()
  ln(`${field(acc)}=(int32_t)carry[0];`)
  if (position.kind === 'set') ln(`${field(index)}=origin+${n - 1};`)
  ln(cursor + '=' + end + ';')
  close()
  close()
  ln('#endif')
  return n
}
