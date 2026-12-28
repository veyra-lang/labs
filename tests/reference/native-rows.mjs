// Historical compiler reference for differential tests only.
// Use the checked integer reduction plan for a native loop. GCC and Clang
// expose 16-byte vector types. Other C11 compilers keep the scalar loop.
// All arithmetic that can wrap uses unsigned lanes, just as in scalar C.
export const helpers = `
static inline vy_vec vy_read_bytes(const uint8_t *p){return (vy_vec){p[0],p[1],p[2],p[3]};}
static inline vy_vec vy_choose(vy_vec mask,vy_vec a,vy_vec b){return (mask&a)|(~mask&b);}
static inline vy_vec vy_square(vy_vec x){return x*x;}
static inline vy_vec vy_abs4(vy_vec x){return vy_vmax(x,-x);}
static inline vy_vec vy_bits4(vy_vec x){
#if __has_builtin(__builtin_elementwise_popcount)
  return __builtin_elementwise_popcount(x);
#else
  return (vy_vec){__builtin_popcount(x[0]),__builtin_popcount(x[1]),__builtin_popcount(x[2]),__builtin_popcount(x[3])};
#endif
}
static inline vy_vec vy_transition(vy_vec before,vy_vec now){
    vy_vec prior={before[3],now[0],now[1],now[2]};
    return now&~prior;
}
`

// Reuse a vector of row numbers across independent stripes. Addresses
// still use the original scalar index. Shifted plans may revisit a row
// and therefore construct their lane indices from the current cursor.
function usesIndex(x) {
  switch (x.kind) {
    case 'induction':
      return true
    case 'binary':
      return usesIndex(x.a) || usesIndex(x.b)
    case 'choose':
      return usesIndex(x.test) || usesIndex(x.yes) || usesIndex(x.no)
    case 'builtin':
      return x.args.some(usesIndex)
    case 'quotient':
      return usesIndex(x.value)
    case 'convert':
    case 'unary':
      return usesIndex(x.x)
    default:
      return false
  }
}

// A balanced spatial difference can share a scale between the two
// sides of a filter. c*A - c*B = c*(A-B) in wrapping i32 arithmetic.
// Only regroup slot-free loads already proved safe by the vector plan.
function differences(value) {
  if (value.kind !== 'binary' || !['+', '-'].includes(value.op)) return value
  const groups = new Map()
  let budget = 36
  function visit(v, minus) {
    if (--budget < 0) return false
    if (v.kind === 'binary' && (v.op === '+' || v.op === '-'))
      return visit(v.a, minus) && visit(v.b, v.op === '+' ? minus : !minus)
    let weight = 1
    if (v.kind === 'binary' && v.op === '*') {
      const [n, q] = v.a.kind === 'num' ? [v.a, v.b] : [v.b, v.a]
      if (n.kind !== 'num' || n.ty !== 'int' || n.value < 1) return false
      weight = n.value
      v = q
    }
    if (v.kind !== 'load' || v.ty !== 'int') return false
    if (!groups.has(weight)) groups.set(weight, [[], []])
    groups.get(weight)[Number(minus)].push(v)
    return true
  }
  if (!visit(value, false) || ![...groups.keys()].some(n => n > 1)) return value
  const binary = (a, b, op) => ({ kind: 'binary', op, a, b, ty: 'int' })
  const sum = (a, b) => binary(a, b, '+')
  const rows = []
  for (const [n, [left, right]] of groups) {
    if (left.length !== right.length) return value
    // Pair terms in mirrored order so related filters can reuse a
    // repeated difference even when it appears with the opposite sign.
    const delta = left.map((q, i) => binary(q, right.at(-1 - i), '-')).reduce(sum)
    rows.push(n === 1 ? delta : binary(delta, { kind: 'num', ty: 'int', value: n }, '*'))
  }
  return rows.reduce(sum)
}

export function emitRows(
  loop,
  start,
  end,
  { ln, open, close, field, array, expr, load, lit, compact, report },
) {
  const { final, variable, shifted } = loop.reduction
  let plan = loop.reduction.plan
  if (!compact && !loop.reduction.write) {
    let changed = 0
    plan = plan.map(q => {
      const value = differences(q.value)
      if (value === q.value) return q
      changed++
      return { ...q, value }
    })
    if (changed) report('i32x4-differences', changed)
  }
  const temporary = new Set(loop.body.filter(s => s.kind === 'init').map(s => s.sym))
  const indices = !compact && !variable && plan.some(p => usesIndex(p.value))
  const key = slot => 'v' + slot
  const update = (op, a, b) =>
    ['min', 'max'].includes(op)
      ? 'vy_v' + op + '(' + a + ',' + b + ')'
      : '(' + a + ' ' + op + ' ' + b + ')'
  const scalar = (op, a, b) =>
    ['min', 'max'].includes(op)
      ? 'vy_' + op + '_i(' + a + ', (int32_t)' + b + ')'
      : '(int32_t)((uint32_t)' + a + ' ' + op + ' ' + b + ')'
  const splat = x => 'vy_broadcast(' + x + ')'
  const signed = x => '((vy_signed)' + x + ')'
  const bits = x => '((vy_vec)(' + x + '))'
  function lane(x, slot) {
    switch (x.kind) {
      case 'num':
        return splat(lit('int', x.ty === 'bool' ? -x.value : x.value))
      case 'read':
        return splat((x.ty === 'bool' ? '-!!' : '') + field(x.sym))
      case 'slot':
        return key(x.slot)
      case 'edge':
        return 'vy_transition(prev' + slot + ', ' + key(x.flag) + ')'
      case 'gather': {
        const base = expr(x.index)
        const cells = [0, 1, 2, 3].map(
          lane => '(uint32_t)' + array(x.arr) + '[' + base + '+' + lane * x.step + ']',
        )
        return '((vy_vec){' + cells.join(',') + '})'
      }
      case 'broadcast':
        return splat(load(x))
      case 'load':
        return (
          (x.arr.storage === 'byte' ? 'vy_read_bytes' : 'vy_load4') +
          '(' +
          array(x.arr) +
          '+(' +
          expr(x.index) +
          '))'
        )
      case 'induction':
        if (indices) return 'rowIndices'
        return '(' + splat(field(loop.idx)) + '+(vy_vec){0,1,2,3})'
      case 'unary':
        return '(' + (x.op === '-' ? '-' : '~') + lane(x.x) + ')'
      case 'convert':
        return '(-' + lane(x.x) + ')'
      case 'quotient':
        return bits(signed(lane(x.value)) + (x.remainder ? '%' : '/') + signed(splat(x.d)))
      case 'binary': {
        const a = lane(x.a),
          op = x.op
        if (op === '>>' || op === '>>>' || op === '<<') {
          const by = x.b.value & 31
          return op === '>>'
            ? bits(signed(a) + ' >> ' + by)
            : '(' + a + (op === '<<' ? ' << ' : ' >> ') + by + ')'
        }
        const b = lane(x.b)
        if (op === '<=u') return bits(a + ' <= ' + b)
        if (['==', '!=', '<', '>', '<=', '>='].includes(op))
          return bits(signed(a) + ' ' + op + ' ' + signed(b))
        return update(op, a, b)
      }
      case 'builtin': {
        const call = {
          min: 'vy_vmin',
          max: 'vy_vmax',
          abs: 'vy_abs4',
          sqr: 'vy_square',
          popcnt: 'vy_bits4',
        }[x.name]
        return call + '(' + x.args.map(a => lane(a)).join(',') + ')'
      }
      case 'choose':
        return 'vy_choose(' + [x.test, x.yes, x.no].map(v => lane(v)).join(',') + ')'
      default:
        throw Error('Missing native row operation ' + x.kind)
    }
  }
  ln('#if defined(__clang__) || defined(__GNUC__)')
  open('')
  const span = loop.end.value - loop.start.value
  const stripes = !compact && !variable && span >= 256 && plan.length <= 12 ? 4 : 1
  const width = 4 * stripes
  // A read-only reduction with independent rows may safely revisit the
  // final four elements. Mask the overlap before adding the last lanes.
  const overlap =
    !compact &&
    !variable &&
    !loop.reduction.write &&
    span <= 128 &&
    span % 4 !== 0 &&
    plan.length <= 12 &&
    !plan.some(p => p.value.kind === 'edge')
  // An idempotent reduction may visit overlapping lanes without masking
  // them. Finish with the last four actual rows, even for a short tail.
  // Any write, transition or sum requires an exact iteration count.
  const reuse =
    shifted &&
    !compact &&
    !loop.reduction.write &&
    plan.every(p => (!p.op || ['min', 'max', '&', '|'].includes(p.op)) && p.value.kind !== 'edge')
  const limit = shifted
    ? 'vectorEnd'
    : variable
      ? '(' + end + '&~3)'
      : String(loop.end.value - (span % width))
  const accumulator = (slot, group) => (group === 0 ? key(slot) : key(slot) + '_' + group)
  if (shifted) {
    // Test the distance in int64_t before subtracting near INT_MIN.
    open('if((int64_t)' + end + '-(int64_t)' + start + '>=4)')
    const tail = reuse ? '4' : '(((uint32_t)' + end + '-(uint32_t)' + start + ')&3u)'
    ln('int32_t vectorEnd=(int32_t)((int64_t)' + end + '-' + tail + ');')
  } else if (variable) open('if(' + limit + '>0)')
  for (const { slot, dest, op, value } of plan) {
    const initial = !op
      ? ''
      : ['|', '+', '^'].includes(op)
        ? '=vy_broadcast(0)'
        : '=vy_broadcast(' + field(dest) + ')'
    for (let j = 0; j < (op ? stripes : 1); j++)
      ln('vy_vec ' + accumulator(slot, j) + initial + ';')
    if (value.kind === 'edge')
      ln('vy_vec prev' + slot + '=vy_broadcast(!!' + field(value.previous) + ');')
  }
  if (indices) ln('vy_vec rowIndices=vy_broadcast(' + start + ')+(vy_vec){0,1,2,3};')
  if (reuse) open('for(;;)')
  else open('for(;' + start + '<' + limit + ';' + start + '+=' + width + ')')
  ln('int32_t ' + field(loop.idx) + '=' + start + ';')
  for (let group = 0; group < stripes; group++) {
    if (group) ln(field(loop.idx) + '+=4;')
    for (const { value, op, write, slot } of plan) {
      const x = lane(value, slot),
        v = accumulator(slot, op ? group : 0)
      ln(v + '=' + (op ? update(op, v, x) : x) + ';')
      if (value.kind === 'edge') ln('prev' + slot + '=' + key(value.flag) + ';')
      if (write) ln('memcpy(' + array(write.arr) + '+' + field(loop.idx) + ',&' + v + ',16);')
    }
    if (indices) ln('rowIndices+=vy_broadcast(4);')
  }
  if (reuse) {
    ln('if(' + start + '==vectorEnd)break;')
    ln(start + '=vy_min_i(' + start + '+4,vectorEnd);')
  }
  close()
  if (reuse) ln(start + '=' + end + ';')
  if (overlap) {
    open('')
    ln('int32_t ' + field(loop.idx) + '=' + String(loop.end.value - 4) + ';')
    if (indices) ln('rowIndices=vy_broadcast(' + field(loop.idx) + ')+(vy_vec){0,1,2,3};')
    const mask = [0, 1, 2, 3].map(i => (i < 4 - (span % 4) ? '0' : 'UINT32_MAX'))
    ln('vy_vec tail={' + mask.join(',') + '};')
    for (const { value, op, slot } of plan) {
      const x = lane(value, slot),
        v = key(slot)
      ln(v + '=' + (op ? 'vy_choose(tail,' + update(op, v, x) + ',' + v + ')' : x) + ';')
    }
    ln(start + '=' + loop.end.value + ';')
    close()
  }
  for (const { op, dest, slot } of plan)
    if (op) {
      for (let n = stripes >> 1; n; n >>= 1) {
        for (let j = 0; j < n; j++) {
          const a = accumulator(slot, j)
          ln(a + '=' + update(op, a, accumulator(slot, j + n)) + ';')
        }
      }
      const target = field(dest)
      for (let i = 0; i < 4; i++)
        ln(target + '=' + scalar(op, target, key(slot) + '[' + i + ']') + ';')
    }
  for (const { dest, slot } of final)
    if (!temporary.has(dest)) ln(field(dest) + '=(int32_t)' + key(slot) + '[3];')
  if (variable) close()
  close()
  ln('#endif')
}
