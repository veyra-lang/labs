// Plan a scan in which a later statement consumes the running total.
// All arithmetic here is integer addition modulo 2^32. No load or store
// may cross its array, even on an iteration where its guard is false.
const binary = {
  '+': 174,
  '-': 177,
  '*': 181,
  '&': 78,
  '|': 80,
  '^': 81,
  '==': 55,
  '!=': 56,
  '<': 57,
  '>': 59,
  '<=': 61,
  '>=': 63,
}
const shifts = { '<<': 171, '>>': 172, '>>>': 173 }
// Share the plan with the C emitter without exposing Wasm opcodes to it.
const operation = Object.fromEntries(
  Object.entries({ ...binary, '~': 77, select: 82, abs: 160, neg: 161, min: 182, max: 184 }).map(
    ([symbol, code]) => [code, symbol],
  ),
)
const targetOf = q => (q.kind === 'init' ? q.sym : q.a?.kind === 'read' ? q.a.sym : null)

function section(loop, body, start, stop) {
  const n = stop - start
  if (n < 12 || n % 4 !== 0) return
  const idx = loop.idx
  const changed = new Set(),
    written = new Set()
  let budget = 220
  const valid = items =>
    items.every(q => {
      if (--budget < 0) return false
      if (q.kind === 'branch') return valid(q.yes) && valid(q.no)
      if ((q.kind !== 'init' && q.kind !== 'set') || q.transfer || q.x.ty !== 'int') return false
      const sym = targetOf(q)
      if (sym) {
        if (sym === idx || sym.kind !== 'local' || sym.ty !== 'int') return false
        changed.add(sym)
      } else {
        if (q.a.kind !== 'load' || q.a.index.kind !== 'read' || q.a.index.sym !== idx) return false
        written.add(q.a.arr)
      }
      return true
    })
  if (!valid(body)) return
  const values = [],
    locals = new Map(),
    fixed = new Map(),
    loads = new Map(),
    outputs = new Map(),
    totals = new Map()
  const push = (kind, parts) => {
    const node = { kind, ...parts }
    values.push(node)
    return node
  }
  const number = value => push('number', { value })
  const op = (code, ...args) => push('op', { code, op: operation[code], args })
  const select = (a, b, test) => op(82, a, b, test)
  function address(x) {
    if (x.arr.kind !== 'buffer' || x.ty !== 'int' || x.arr.flex || x.arr.storage === 'byte') return
    const i = x.index
    let shift = 0
    if (i.kind === 'binary') {
      if (
        written.has(x.arr) ||
        i.a.kind !== 'read' ||
        i.a.sym !== idx ||
        i.b.kind !== 'num' ||
        !['+', '-'].includes(i.op)
      )
        return
      shift = i.op === '+' ? i.b.value : -i.b.value
    } else if (i.kind !== 'read' || i.sym !== idx) return
    if (start + shift < 0 || stop + shift > x.arr.size) return
    return x.arr.offset + 4 * (start + shift)
  }
  function load(x) {
    const offset = address(x)
    if (offset == null) return
    if (outputs.has(x.arr)) return outputs.get(x.arr).value
    if (!loads.has(offset)) loads.set(offset, push('load', { offset, arr: x.arr }))
    return loads.get(offset)
  }
  function reference(sym, path) {
    const variable = locals.get(sym)
    if (variable) {
      if (variable.guard && !path.includes(variable.guard)) return
      return variable.value
    }
    const total = totals.get(sym)
    if (total) {
      total.scan ??= push('prefix', { total })
      return total.scan
    }
    if (changed.has(sym) || sym === idx || sym.ty !== 'int') return
    if (!fixed.has(sym)) fixed.set(sym, push('fixed', { sym }))
    return fixed.get(sym)
  }
  function expr(x, path) {
    if (--budget < 0 || (x.ty !== 'int' && x.ty !== 'bool')) return
    const get = y => expr(y, path)
    switch (x.kind) {
      case 'num':
        return number(x.ty === 'bool' ? -x.value : x.value)
      case 'read':
        return reference(x.sym, path)
      case 'load':
        return load(x)
      case 'binary': {
        const a = get(x.a)
        if (!a) return
        if (Object.hasOwn(shifts, x.op) && x.b.kind === 'num')
          return push('shift', { code: shifts[x.op], op: x.op, a, bits: x.b.value })
        if (!Object.hasOwn(binary, x.op)) return
        const b = get(x.b)
        if (b) return op(binary[x.op], a, b)
        return
      }
      case 'unary': {
        const a = get(x.x)
        if (a && ['-', '~', '!'].includes(x.op)) return op(x.op === '-' ? 161 : 77, a)
        return
      }
      case 'convert': {
        if (x.x.ty !== 'bool' || x.ty !== 'int') return
        const a = get(x.x)
        if (a) return op(161, a)
        return
      }
      case 'builtin': {
        if (!['min', 'max', 'abs'].includes(x.name)) return
        const args = x.args.map(get)
        if (args.every(Boolean)) return op({ min: 182, max: 184, abs: 160 }[x.name], ...args)
        return
      }
      case 'choose': {
        const test = get(x.test),
          yes = get(x.yes),
          no = get(x.no)
        if (test && yes && no) return select(yes, no, test)
      }
    }
  }
  function consume(items, path) {
    const guard = path.at(-1)
    for (const q of items) {
      if (q.kind === 'branch') {
        if (q.test.ty !== 'bool') return false
        const test = expr(q.test, path)
        if (!test) return false
        for (const [arm, invert] of [
          [q.yes, q.negate],
          [q.no, !q.negate],
        ]) {
          if (!arm.length) continue
          const condition = invert ? op(77, test) : test
          const mask = guard ? op(78, guard, condition) : condition
          if (!consume(arm, [...path, mask])) return false
        }
        continue
      }
      const sym = targetOf(q)
      const x = q.x
      if (
        sym &&
        x.kind === 'binary' &&
        ['+', '-'].includes(x.op) &&
        x.a.kind === 'read' &&
        x.a.sym === sym &&
        !locals.has(sym)
      ) {
        const value = expr(x.b, path)
        if (!value) return false
        const total = totals.get(sym) ?? { sym }
        // Never move another increment across a consumer of this prefix.
        if (total.scan) return false
        const delta = guard ? op(78, value, guard) : value
        if (total.delta) total.delta = op(binary[x.op], total.delta, delta)
        else total.delta = x.op === '-' ? op(161, delta) : delta
        totals.set(sym, total)
        continue
      }
      let value = expr(x, path)
      if (!value) return false
      if (sym) {
        if (totals.has(sym) || locals.has(sym)) return false
        locals.set(sym, { sym, guard, value })
      } else {
        const offset = address(q.a)
        if (offset == null) return false
        if (guard) value = select(value, load(q.a), guard)
        outputs.set(q.a.arr, { offset, value })
      }
    }
    return true
  }
  if (!consume(body, []) || !loads.size || ![...totals.values()].some(t => t.scan)) return
  if (values.length > 80 || locals.size > 10 || totals.size > 4) return
  return { values, locals, outputs, totals, n }
}

export function scanPlan(loop) {
  const { start, end, idx, body } = loop
  if (
    loop.inclusive ||
    loop.pointwise ||
    start.kind !== 'num' ||
    end.kind !== 'num' ||
    start.value < 0 ||
    end.value - start.value < 16 ||
    (end.value - start.value) % 4 ||
    body.length > 20
  )
    return
  // A fixed threshold is common in moving windows. Prove the shortened
  // ranges separately so no negative offset is read on the leading edge.
  for (const q of body) {
    if (q.kind !== 'branch' || q.negate) continue
    const t = q.test
    if (
      t.kind !== 'binary' ||
      !['>=', '<'].includes(t.op) ||
      t.a.kind !== 'read' ||
      t.a.sym !== idx ||
      t.b.kind !== 'num'
    )
      continue
    const cut = t.b.value
    if (cut <= start.value || cut >= end.value) continue
    const part = lower => body.flatMap(s => (s !== q ? s : lower === (t.op === '<') ? s.yes : s.no))
    const head = section(loop, part(true), start.value, cut)
    const rest = section(loop, part(false), cut, end.value)
    if (head && rest) return [head, rest]
  }
  const all = section(loop, body, start.value, end.value)
  if (all) return [all]
}

// Generate each interval separately. The last active assignment wins even
// if it was in an earlier four-lane block. A carry used by another expression
// is an inclusive scan. A terminal sum only needs a horizontal fold.
export function emitScan(plans, { tmp, i32, op, simd, get, set, tee, u }) {
  const vector = () => tmp('v128')
  const stripe = (a, first) => {
    i32(0)
    simd(17)
    get(a)
    simd(13, ...Array.from({ length: 16 }, (_, i) => first + i))
  }
  const pointer = tmp('int')
  for (const plan of plans) {
    const { values, locals, outputs, totals, n } = plan
    for (const entry of totals.values()) {
      entry.state = vector()
      if (entry.scan) get(entry.sym)
      else i32(0)
      simd(17)
      set(entry.state)
    }
    for (const v of locals.values()) {
      if (!v.guard) continue
      v.mask = tmp('int')
      v.last = vector()
      i32(0)
      set(v.mask)
    }
    i32(0)
    set(pointer)
    op(0x03, 0x40)
    for (const value of values) {
      const { kind, code, offset, total } = value
      switch (kind) {
        case 'op':
          for (const a of value.args) get(a.reg)
          simd(code)
          break
        case 'number':
          i32(value.value)
          simd(17)
          break
        case 'fixed':
          get(value.sym)
          simd(17)
          break
        case 'shift':
          get(value.a.reg)
          i32(value.bits)
          simd(code)
          break
        case 'load':
          get(pointer)
          simd(0, 2, ...u(offset))
          break
        case 'prefix': {
          const deltas = total.delta.reg,
            pairs = vector()
          get(deltas)
          stripe(deltas, 12)
          simd(174)
          tee(pairs)
          stripe(pairs, 8)
          simd(174)
          get(total.state)
          simd(174)
          break
        }
        default:
          throw Error('Missing integer scan instruction')
      }
      value.reg = vector()
      set(value.reg)
    }
    for (const entry of outputs.values()) {
      get(pointer)
      get(entry.value.reg)
      simd(11, 2, ...u(entry.offset))
    }
    for (const total of totals.values()) {
      if (total.scan) {
        get(total.scan.reg)
        get(total.scan.reg)
        simd(13, ...Array.from({ length: 16 }, (_, i) => 12 + (i % 4)))
      } else {
        get(total.state)
        get(total.delta.reg)
        simd(174)
      }
      set(total.state)
    }
    for (const v of locals.values()) {
      if (!v.guard) continue
      const bits = tmp('int')
      get(v.value.reg)
      get(v.last)
      get(v.guard.reg)
      simd(164)
      tee(bits)
      op(0x1b)
      set(v.last)
      get(bits)
      get(v.mask)
      get(bits)
      op(0x1b)
      set(v.mask)
    }
    get(pointer)
    i32(16)
    op(0x6a)
    tee(pointer)
    i32(4 * n)
    op(0x49, 0x0d, 0, 0x0b)
    for (const total of totals.values()) {
      if (total.scan) {
        get(total.state)
        simd(27, 0)
      } else {
        get(total.sym)
        for (let i = 0; i < 4; i++) {
          get(total.state)
          simd(27, i)
          op(0x6a)
        }
      }
      set(total.sym)
    }
    for (const v of locals.values()) {
      if (!v.guard) {
        get(v.value.reg)
        simd(27, 3)
        set(v.sym)
        continue
      }
      get(v.sym)
      for (let lane = 0; lane < 4; lane++) {
        const old = tmp('int')
        set(old)
        get(v.last)
        simd(27, lane)
        get(old)
        get(v.mask)
        i32(1 << lane)
        op(0x71, 0x1b)
      }
      set(v.sym)
    }
  }
}
