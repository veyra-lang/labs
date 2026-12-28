// Historical compiler reference for differential tests only.
// Resolve integer scans on checked IR. The scalar driver after this pass
// consumes the unfinished suffix. It also handles compilers without vector
// extensions and states that do not satisfy a run-time precondition.
const vectorGuard = '#if defined(__clang__) || defined(__GNUC__)'
const read = (x, sym) => x.kind === 'read' && x.sym === sym
const assignment = q =>
  q.kind === 'set' &&
  !q.transfer &&
  q.a.kind === 'read' &&
  q.a.sym.kind === 'local' &&
  q.a.ty === 'int'
const temporary = q => assignment(q) || (q.kind === 'init' && q.sym.ty === 'int')
const splat = name => 'vy_broadcast(' + name + ')'
const update = (name, a, b) =>
  name === 'min' || name === 'max'
    ? 'vy_v' + name + '(' + a + ',' + b + ')'
    : '(' + a + name + b + ')'

// One input per row, possibly displaced by a constant. For a conditional
// load use the exact half-open subrange on which the source reads it.
// Parenthesize the index before pointer arithmetic, even for a negative lag.
function column(x, start, end, ctx) {
  if (x.kind !== 'load' || x.ty !== 'int' || x.arr.kind !== 'buffer' || x.arr.flex || x.cached)
    return
  const i = x.index
  let offset = 0
  if (!read(i, ctx.loop.idx)) {
    if (
      i.kind !== 'binary' ||
      !read(i.a, ctx.loop.idx) ||
      i.b.kind !== 'num' ||
      !['+', '-'].includes(i.op)
    )
      return
    offset = (i.op === '+' ? 1 : -1) * i.b.value
  }
  if (start + offset < 0 || end + offset > x.arr.size) return
  const op = x.arr.storage === 'byte' ? 'vy_read_bytes' : 'vy_load4'
  return op + '(' + ctx.array(x.arr) + '+(' + ctx.cursor + '+(' + offset + ')))'
}

// Retain unsigned wrapping for integer expressions. Only an arithmetic
// right shift interprets the lanes as signed.
function projection(x, input, lit) {
  if (!input) return
  if (x.kind !== 'binary') return input
  if (x.b.kind !== 'num') return
  const shift = x.b.value & 31
  if (x.op === '>>') return '((vy_vec)((vy_signed)' + input + '>>' + shift + '))'
  if (x.op === '>>>' || x.op === '<<') return '(' + input + x.op.slice(0, 2) + shift + ')'
  if (['&', '|', '^', '+', '-', '*'].includes(x.op))
    return update(x.op, input, splat(lit('int', x.b.value)))
}

function samples(expr, ctx) {
  const { loop, lit } = ctx
  const input = column(
    expr.kind === 'binary' ? expr.a : expr,
    loop.start.value,
    loop.end.value,
    ctx,
  )
  return projection(expr, input, lit)
}

function reducer(q, counter) {
  if (!assignment(q) || q.a.sym === counter) return
  const { x } = q
  if (x.kind === 'binary' && read(x.a, q.a.sym) && ['+', '&', '^', '|'].includes(x.op))
    return { op: x.op, term: x.b }
  if (x.kind === 'builtin' && ['min', 'max'].includes(x.name)) {
    const [a, b] = x.args
    if (read(a, q.a.sym)) return { op: x.name, term: b }
    if (read(b, q.a.sym)) return { op: x.name, term: a }
  }
}

// A, B, C, D become A, A+B, A+B+C, A+B+C+D in two vector steps.
// total combines the observations. carry holds the previous last sample.
function beginScan(ctx, counter, dest, op, end, delta, input) {
  const { ln, open, cursor, field } = ctx
  ln('vy_vec carry=' + splat(field(counter)) + ';')
  ln('vy_vec total=' + splat(op === '+' || op === '^' ? 0 : field(dest)) + ';')
  if (!input && end - ctx.loop.start.value >= 64) {
    ln('#if defined(__clang__)')
    ln('#pragma clang loop unroll_count(4)')
    ln('#endif')
  }
  open(`for(;${cursor}<=${end - 4};${cursor}+=4)`)
  if (input) ln('vy_vec sample=' + input + ';')
  ln('vy_vec delta=' + delta + ';')
  ln('vy_vec partial=delta+(vy_vec){0,delta[0],delta[1],delta[2]};')
  ln('vy_vec prefix=partial+(vy_vec){0,0,partial[0],partial[1]};')
}

function finishScan(ctx, counter, dest, op, term) {
  const { ln, close, field } = ctx
  ln('carry=(vy_vec){row[3],row[3],row[3],row[3]};')
  ln('total=' + update(op, 'total', term) + ';')
  close()
  ln(field(counter) + '=(int32_t)carry[0];')
  // An idempotent reduction may start in every lane with the incoming
  // value. Add or xor the incoming value once, after folding those lanes.
  const sides = update(op, 'total', '((vy_vec){total[1],total[0],total[3],total[2]})')
  ln('vy_vec sides=' + sides + ';')
  const folded = update(op, 'sides', '((vy_vec){sides[2],sides[3],sides[0],sides[1]})')
  ln('vy_vec folded=' + folded + ';')
  const target = field(dest)
  if (op === '+' || op === '^') ln(target + '=(int32_t)((uint32_t)' + target + op + 'folded[0]);')
  else ln(target + '=(int32_t)folded[0];')
}

// Prefix sums and differences. The second input can turn on or off at a
// constant threshold, as happens when a sliding window first fills up.
function rolling(ctx) {
  const { loop, field, ln, open, close, lit, statements, cursor } = ctx
  const { body } = loop,
    first = body[0],
    last = body.at(-1),
    start = loop.start.value,
    end = loop.end.value
  if (!assignment(first)) return
  const counter = first.a.sym
  const agg = reducer(last, counter)
  if (!agg) return
  const { op, term } = agg
  if (!read(term.kind === 'binary' ? term.a : term, counter)) return
  const result = projection(term, 'row', lit)
  if (!result) return
  function delta(q, lo, hi) {
    if (!assignment(q) || q.a.sym !== counter) return
    const x = q.x
    if (x.kind !== 'binary' || !read(x.a, counter) || !['+', '-'].includes(x.op)) return
    const rhs = column(x.b, lo, hi, ctx)
    if (rhs) return x.op + rhs
  }
  const main = delta(first, start, end)
  if (!main) return
  const spans = []
  if (body.length === 3 && body[1].kind === 'branch') {
    const branch = body[1],
      x = branch.test
    if (
      branch.no.length ||
      branch.yes.length !== 1 ||
      x.kind !== 'binary' ||
      !read(x.a, loop.idx) ||
      x.b.kind !== 'num' ||
      !['<', '<=', '>', '>='].includes(x.op)
    )
      return
    const leading = (x.op[0] === '<') !== !!branch.negate
    const pivot = x.b.value + Number(x.op === '>' || x.op === '<=')
    if (pivot <= start || pivot >= end) return
    const second = delta(branch.yes[0], leading ? start : pivot, leading ? pivot : end)
    if (!second) return
    spans.push(
      [start, pivot, leading ? main + second : main],
      [pivot, end, leading ? main : main + second],
    )
  } else if (body.length === 3) {
    const second = delta(body[1], start, end)
    if (!second) return
    spans.push([start, end, main + second])
  } else spans.push([start, end, main])
  ln(vectorGuard)
  for (const [lo, hi, change] of spans) {
    if (hi - lo >= 4) {
      open('')
      beginScan(ctx, counter, last.a.sym, op, hi, change.replace(/^\+/, ''))
      ln('vy_vec row=carry+prefix;')
      finishScan(ctx, counter, last.a.sym, op, result)
      close()
    }
    // Never mix the two sides of the threshold within a vector.
    if (hi !== end && (hi - lo) % 4) {
      open('for(;' + cursor + '<' + hi + ';++' + cursor + ')')
      ln('int32_t ' + field(loop.idx) + '=' + cursor + ';')
      statements(body)
      close()
    }
  }
  ln('#endif')
  return 'i32x4-prefix'
}

// A small table of constant increments selected by comparisons with the
// current sample. Reject every other dependency, including a changing peak.
function increments(x, sym, lit, steps, depth = 0) {
  if (x.kind === 'num') {
    steps.push(x.value)
    return splat(lit('int', x.value))
  }
  if (x.kind !== 'choose' || depth >= 3) return
  const t = x.test
  if (
    t.kind !== 'binary' ||
    !read(t.a, sym) ||
    t.b.kind !== 'num' ||
    !['<', '<=', '>', '>=', '==', '!='].includes(t.op)
  )
    return
  const yes = increments(x.yes, sym, lit, steps, depth + 1),
    no = increments(x.no, sym, lit, steps, depth + 1)
  if (!yes || !no) return
  const test =
    '(vy_vec)((vy_signed)sample' + t.op + '(vy_signed)' + splat(lit('int', t.b.value)) + ')'
  return 'vy_choose(' + test + ',' + yes + ',' + no + ')'
}

// For x = max(L, x+d), let P denote prefix sums of d in a group.
// Each result is P[i] + max(incoming, L - min(P[0..i])). The min form
// reverses both comparisons. Guard the entire recurrence against overflow
// and separately bound the intermediate prefix sums and subtractions.
function clipped(ctx) {
  const { loop, field, ln, open, close, lit } = ctx
  const [sample, step, record] = loop.body
  if (!temporary(sample) || !assignment(step)) return
  const key = sample.sym ?? sample.a.sym,
    counter = step.a.sym
  const agg = reducer(record, counter)
  if (
    !agg ||
    !['min', 'max'].includes(agg.op) ||
    !read(agg.term, counter) ||
    key === counter ||
    key === record.a.sym
  )
    return
  const op = agg.op,
    floor = op === 'max',
    other = floor ? 'min' : 'max'
  const input = samples(sample.x, ctx)
  if (!input || step.x.kind !== 'builtin' || step.x.name !== op) return
  const limit = step.x.args.find(x => x.kind === 'num'),
    sum = step.x.args.find(x => x.kind === 'binary')
  if (!limit || !sum || sum.op !== '+' || !read(sum.a, counter)) return
  const steps = []
  const code = increments(sum.b, key, lit, steps)
  if (!code || steps.length < 2) return
  const lower = Math.min(...steps, 0),
    upper = Math.max(...steps, 0),
    bound = limit.value
  const n = loop.end.value - loop.start.value
  const min = -2147483648,
    max = 2147483647
  if (
    Math.max(-lower, upper) * n > max ||
    bound - 4 * upper < min ||
    bound - 4 * lower > max ||
    bound + lower < min ||
    bound + upper > max
  )
    return
  const initial = field(counter)
  const check = floor
    ? `${initial}>=${bound} && (int64_t)${initial}+${n * upper}LL<=INT32_MAX`
    : `${initial}<=${bound} && (int64_t)${initial}+${n * lower}LL>=INT32_MIN`
  ln(vectorGuard)
  open('if(' + check + ')')
  beginScan(ctx, counter, record.a.sym, op, loop.end.value, code, input)
  ln('vy_vec p1=vy_v' + other + '(prefix,(vy_vec){0,prefix[0],prefix[1],prefix[2]});')
  ln('vy_vec extreme=vy_v' + other + '(p1,(vy_vec){0,0,p1[0],p1[1]});')
  ln('vy_vec row=prefix+vy_v' + op + '(carry,' + splat(lit('int', bound)) + '-extreme);')
  if (assignment(sample)) ln(field(key) + '=(int32_t)sample[3];')
  finishScan(ctx, counter, record.a.sym, op, 'row')
  close()
  ln('#endif')
  return 'i32x4-clipped-prefix'
}

// Bit j describes sample j, independent of host byte order. Give every
// candidate a different bit so an OR cannot count the same sample twice.
function packEvents(ctx, sample, width, predicate) {
  const { ln, cursor } = ctx
  const flags = []
  for (let j = 0; j < width; j += 4) {
    const value = samples(sample, { ...ctx, cursor: j ? cursor + '+' + j : cursor })
    ln(`vy_vec v${j}=${value};`)
    const weights = [0, 1, 2, 3].map(k => 2 ** (j + k) + 'u').join(',')
    ln(`vy_vec d${j}=${predicate(j)}&(vy_vec){${weights}};`)
    flags.push('d' + j)
  }
  ln('vy_vec bits=' + flags.join('|') + ';')
  ln('uint32_t changes=bits[0]|bits[1]|bits[2]|bits[3];')
}

// Count a new group when the sample changes or its repeat count reaches
// the declared cap. A set bit marks a change, including the boundary with
// the previous group. Only the leading unchanged portion can continue an
// earlier run. A block no longer than the cap can add at most one split.
function runs(ctx) {
  const { loop, field, ln, open, close, lit, cursor } = ctx
  const [sample, branch, inc, save] = loop.body
  const add = q =>
    assignment(q) &&
    q.x.kind === 'binary' &&
    q.x.op === '+' &&
    read(q.x.a, q.a.sym) &&
    q.x.b.kind === 'num'
  if (
    !temporary(sample) ||
    branch.kind !== 'branch' ||
    branch.negate ||
    branch.yes.length !== 2 ||
    branch.no.length ||
    !add(inc) ||
    inc.x.b.value !== 1 ||
    !assignment(save)
  )
    return
  const current = sample.sym ?? sample.a.sym,
    span = inc.a.sym,
    previous = save.a.sym
  const [score, reset] = branch.yes
  if (
    !read(save.x, current) ||
    !add(score) ||
    !assignment(reset) ||
    reset.a.sym !== span ||
    reset.x.kind !== 'num' ||
    reset.x.value !== 0
  )
    return
  const sum = score.a.sym
  if (new Set([current, previous, span, sum]).size !== 4) return
  const x = branch.test
  if (x.kind !== 'binary' || x.op !== '|' || !x.pure) return
  const [different, full] = x.a.op === '!=' ? [x.a, x.b] : [x.b, x.a]
  if (
    different.kind !== 'binary' ||
    different.op !== '!=' ||
    !(
      (read(different.a, previous) && read(different.b, current)) ||
      (read(different.a, current) && read(different.b, previous))
    )
  )
    return
  if (full.kind !== 'binary' || full.op !== '==' || !read(full.a, span) || full.b.kind !== 'num')
    return
  const cap = full.b.value
  if (cap < 8) return
  const width = cap >= 32 ? 32 : cap >= 16 ? 16 : 8
  const source = field(previous),
    length = field(span),
    total = field(sum)
  const amount = lit('int', score.x.b.value)
  if (!samples(sample.x, ctx)) return
  ln(vectorGuard)
  open(`if((uint32_t)${length}<=${cap}u)`)
  open(`for(;${cursor}<=${loop.end.value - width};${cursor}+=${width})`)
  packEvents(ctx, sample.x, width, j => {
    const prior = j === 0 ? `(uint32_t)${source}` : `v${j - 4}[3]`
    ln(`vy_vec p${j}={${prior},v${j}[0],v${j}[1],v${j}[2]};`)
    return `(vy_vec)(v${j}!=p${j})`
  })
  ln(`uint32_t leading=changes?(uint32_t)vy_ctz(changes):${width}u;`)
  ln(`uint32_t split=((uint32_t)${length}+leading>${cap}u);`)
  ln(
    `${total}=(int32_t)((uint32_t)${total}+(uint32_t)${amount}*((uint32_t)vy_popcnt(changes)+split));`,
  )
  ln(
    `${length}=changes?vy_clz(changes)-${32 - width}+1:(int32_t)((uint32_t)${length}+${width}u-split*${cap}u);`,
  )
  ln(`${source}=(int32_t)v${width - 4}[3];`)
  if (assignment(sample)) ln(`${field(current)}=${source};`)
  close()
  close()
  ln('#endif')
  return 'i32x4-capped-runs'
}

// Count a streak and retain the longest observed length. A delimiter
// records the run that precedes it. Some loops instead record a peak on
// every increment, in which case the open suffix also contributes.
function segments(ctx) {
  const { loop, field, ln, open, close, lit, cursor } = ctx
  const b = loop.body[0]
  if (loop.end.value - loop.start.value < 96) return
  if (b.kind !== 'branch' || b.yes.length !== 2 || b.no.length !== 1) return
  const [a, c] = b.yes,
    other = b.no[0]
  if (![a, c, other].every(assignment)) return
  const before = a.x.kind === 'builtin'
  const [record, reset, inc] = before ? [a, c, other] : [c, other, a]
  const k = inc.a.sym,
    peak = record.a.sym
  if (
    peak === k ||
    reset.a.sym !== k ||
    reset.x.kind !== 'num' ||
    reset.x.value !== 0 ||
    inc.x.kind !== 'binary' ||
    inc.x.op !== '+' ||
    !read(inc.x.a, k) ||
    inc.x.b.kind !== 'num' ||
    inc.x.b.value !== 1 ||
    record.x.kind !== 'builtin' ||
    record.x.name !== 'max' ||
    !record.x.args.some(x => read(x, k)) ||
    !record.x.args.some(x => read(x, peak))
  )
    return
  const t = b.test
  if (
    t.kind !== 'binary' ||
    t.b.kind !== 'num' ||
    !['==', '!=', '<', '>', '<=', '>='].includes(t.op) ||
    !samples(t.a, ctx)
  )
    return
  const run = field(k),
    best = field(peak),
    value = splat(lit('int', t.b.value))
  const invert = before === !!b.negate
  const n = loop.end.value - loop.start.value
  // When recording on increments, a reset at the first element must
  // never count the incoming streak as an observation.
  const extra = before ? '' : '&&' + run + '<=' + best
  ln(vectorGuard)
  open(`if((uint32_t)${run}<=${2147483647 - n}u${extra})`)
  open(`for(;${cursor}<=${loop.end.value - 32};${cursor}+=32)`)
  packEvents(ctx, t.a, 32, j => `(vy_vec)((vy_signed)v${j}${t.op}(vy_signed)${value})`)
  ln('uint32_t stops=' + (invert ? '~' : '') + 'changes;')
  if (before) open('if(stops)')
  ln(`${best}=vy_max_i(${best},${run}+vy_ctz(stops));`)
  ln(`uint32_t streaks=~stops;`)
  if (before) {
    ln(`${run}=vy_clz(stops);`)
    ln(`streaks&=UINT32_MAX>>${run};`)
  } else ln(`${run}=stops?vy_clz(stops):${run}+32;`)
  // runK marks the ends of runs at least K elements long. If any
  // endpoint can extend the current length by K, keep all those ends.
  // Greedy powers of two find the longest streak in five fixed steps.
  ln('uint32_t run1=streaks;')
  for (const k of [1, 2, 4, 8]) ln(`uint32_t run${2 * k}=run${k}&(run${k}<<${k});`)
  ln('int32_t inside=streaks!=0;')
  for (const k of [16, 8, 4, 2, 1]) {
    ln(`uint32_t grow${k}=run${k}&(streaks<<${k});`)
    ln(`inside+=(grow${k}!=0)*${k};`)
    if (k > 1) ln(`streaks=grow${k}?grow${k}:streaks;`)
  }
  ln(`${best}=vy_max_i(${best},inside);`)
  if (before) {
    close()
    ln(`else ${run}+=32;`)
  }
  close()
  close()
  ln('#endif')
  return 'i32x4-streak'
}

export function emitScan(loop, cursor, tools) {
  // prepareRange has already established a fixed, nonempty interval.
  if (loop.body.length < 1 || loop.body.length > 4) return
  const ctx = { ...tools, loop, cursor }
  if (loop.body.length === 1) return segments(ctx)
  if (loop.body.length === 4) return runs(ctx)
  return rolling(ctx) || (loop.body.length === 3 && clipped(ctx))
}
