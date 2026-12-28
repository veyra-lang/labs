// Historical compiler reference for differential tests only.
// Lower the same verified data-flow plan as WebAssembly. A plan may
// contain several running totals, pointwise stores and conditional
// assignments. Its memory offsets are absolute bytes. C buffers are
// independent arrays, so convert each offset back to an element index.
import { scanPlan } from './integer-scan.mjs'

const operators = new Set([
  '+',
  '-',
  '*',
  '&',
  '|',
  '^',
  '==',
  '!=',
  '<',
  '>',
  '<=',
  '>=',
  '~',
  'select',
  'abs',
  'neg',
  'min',
  'max',
])
const index = (arr, offset) => (offset - arr.offset) / 4
function supported(plan) {
  const valid = (arr, offset) => {
    if (!arr || arr.kind !== 'buffer' || arr.flex || arr.storage === 'byte' || arr.ty !== 'int')
      return false
    const base = index(arr, offset)
    return Number.isInteger(base) && base >= 0 && base + plan.n <= arr.size
  }
  for (const value of plan.values) {
    switch (value.kind) {
      case 'load':
        if (!valid(value.arr, value.offset)) return false
        break
      case 'shift':
        if (!['<<', '>>', '>>>'].includes(value.op)) return false
        break
      case 'op':
        if (!operators.has(value.op)) return false
        break
      case 'number':
      case 'fixed':
      case 'prefix':
        break
      default:
        return false
    }
  }
  for (const [arr, target] of plan.outputs) if (!valid(arr, target.offset)) return false
  return true
}

function operation(name, [a, b, c]) {
  if (name === 'select') return `vy_choose(${c},${a},${b})`
  if (name === 'min' || name === 'max') return `vy_v${name}(${a},${b})`
  if (name === 'abs') return 'vy_abs4(' + a + ')'
  if (name === 'neg') return '-' + a
  if (name === '~') return '~' + a
  if (['==', '!=', '<', '>', '<=', '>='].includes(name))
    return `(vy_vec)((vy_signed)${a}${name}(vy_signed)${b})`
  return a + name + b
}
function section(plan, temporary, { ln, open, close, array, field, lit, report }) {
  const { values, totals, outputs, locals, n } = plan
  const names = new Map(values.map((v, i) => [v, 'item' + i]))
  const item = v => names.get(v)
  const carry = t => 'carry' + t.sym.index
  const address = (arr, offset) => array(arr) + '+(' + index(arr, offset) + '+at)'
  open('')
  for (const total of totals.values()) {
    const initial = total.scan ? field(total.sym) : '0'
    ln(`vy_vec ${carry(total)}=vy_broadcast(${initial});`)
  }
  // A masked update can have a long dependency chain on the running
  // total. Give the compiler several independent masks to prepare while
  // each prefix is settling. Limit replication to small plans.
  if (n >= 128 && values.length <= 20 && [...locals.values()].some(local => local.guard)) {
    ln('#if defined(__clang__)')
    report('i32x4-prefix-unroll', 8)
    ln('#pragma clang loop unroll_count(8)')
    ln('#endif')
  }
  open(`for(int32_t at=0;at<${n};at+=4)`)
  for (const v of values) {
    const target = 'vy_vec ' + item(v) + '='
    switch (v.kind) {
      case 'number':
        ln(target + 'vy_broadcast(' + lit('int', v.value) + ');')
        break
      case 'fixed':
        ln(target + 'vy_broadcast(' + field(v.sym) + ');')
        break
      case 'load':
        ln(target + 'vy_load4(' + address(v.arr, v.offset) + ');')
        break
      case 'op':
        ln(target + operation(v.op, v.args.map(item)) + ';')
        break
      case 'shift': {
        const a = item(v.a),
          amount = v.bits & 31
        if (v.op === '>>') ln(target + `(vy_vec)((vy_signed)${a}>>${amount});`)
        else ln(target + a + v.op.slice(0, 2) + amount + ';')
        break
      }
      case 'prefix': {
        const d = item(v.total.delta),
          p = 'partial' + v.total.sym.index
        ln(`vy_vec ${p}=${d}+(vy_vec){0,${d}[0],${d}[1],${d}[2]};`)
        ln(target + `${carry(v.total)}+${p}+(vy_vec){0,0,${p}[0],${p}[1]};`)
        break
      }
    }
  }
  for (const [arr, { offset, value }] of outputs)
    ln('memcpy(' + address(arr, offset) + ',&' + item(value) + ',16);')
  for (const t of totals.values()) {
    if (t.scan) {
      const v = item(t.scan)
      ln(`${carry(t)}=(vy_vec){${v}[3],${v}[3],${v}[3],${v}[3]};`)
    } else ln(carry(t) + '+=' + item(t.delta) + ';')
  }
  // An untaken arm leaves its old local untouched. A later active lane
  // supersedes any earlier assignment, including one in a previous block.
  for (const [sym, { value, guard }] of locals) {
    if (temporary.has(sym)) continue
    const target = field(sym),
      v = item(value)
    if (!guard) ln(`${target}=(int32_t)${v}[3];`)
    else
      for (let j = 3; j >= 0; j--)
        ln(`${j === 3 ? '' : 'else '}if(${item(guard)}[${j}])${target}=(int32_t)${v}[${j}];`)
  }
  close()
  for (const t of totals.values()) {
    const target = field(t.sym),
      v = carry(t)
    if (t.scan) ln(`${target}=(int32_t)${v}[0];`)
    else ln(`${target}=(int32_t)((uint32_t)${target}+${v}[0]+${v}[1]+${v}[2]+${v}[3]);`)
  }
  close()
}

export function emitPrefix(loop, cursor, tools) {
  const plans = scanPlan(loop)
  // Read-only sums already have a compact native loop. Select this more
  // general data-flow emitter when the guest publishes one or more columns.
  if (!plans || !plans.some(plan => plan.outputs.size) || !plans.every(supported)) return
  const temporary = new Set()
  function collect(body) {
    for (const q of body) {
      if (q.kind === 'init') temporary.add(q.sym)
      if (q.kind === 'branch') {
        collect(q.yes)
        collect(q.no)
      }
    }
  }
  collect(loop.body)
  tools.ln('#if defined(__clang__) || defined(__GNUC__)')
  for (const plan of plans) section(plan, temporary, tools)
  tools.ln(cursor + '=' + loop.end.value + ';')
  tools.ln('#endif')
  return 'i32x4-prefix'
}
