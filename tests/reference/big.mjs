// Big integers stay inside the generated program on both targets.
// The compiler packs decimal literals without going through a JS Number.
import decimal from './gen/decimal.mjs'
import { constantScope } from '../../src/check.mjs'
import { fail, generated } from '../../src/parser.mjs'

const ops = ['=', '+', '-', '*', '/', '%']
const commands = ['set', 'add', 'sub', 'mul', 'div', 'rem', 'negate']
const tests = new Set(['==', '!=', '<', '>', '<=', '>='])
const prefix = '_wide_'
const number = (t, value) => ({ kind: 'num', t, type: 'int', value })
const call = (t, name, ...args) => ({
  kind: 'call',
  t: { ...t, text: name },
  name,
  args: args.map(x => ({ x })),
})
const runtime = (t, name, ...args) => call(t, prefix + name, ...args)

function literal(x) {
  if (x.kind === 'text' || x.kind === 'decimalInteger') return x.value
  if (x.kind === 'num' && x.type === 'integer' && /^[\d_]+$/.test(x.t.text))
    return x.t.text.replaceAll('_', '')
  if (x.kind === 'unary' && ['-', '+'].includes(x.op)) {
    const d = literal(x.x)
    if (d !== undefined && /^\d+$/.test(d)) return (x.op === '-' ? '-' : '') + d
  }
}
function decimalWords(text, t) {
  if (!/^-?\d+$/.test(text)) fail(t, 'Use a signed decimal integer, for example 123_456n.')
  const neg = text.startsWith('-')
  const digits = text.replace(/^-/, '').replace(/^0+(?=\d)/, '')
  if (digits.length > 65536) fail(t, 'Use at most 65,536 decimal digits per literal.')
  const words = []
  for (let i = digits.length; i > 0; i -= 4) words.push(Number(digits.slice(Math.max(0, i - 4), i)))
  return {
    digits: digits.length,
    words: digits === '0' ? [0] : [(neg ? -1 : 1) * words.length, ...words],
  }
}
const mapFn = (name, values) =>
  'fn ' +
  prefix +
  name +
  '(i:int)->int = ' +
  (values.length === 1
    ? String(values[0])
    : 'match i { ' +
      values.map((value, i) => (i === values.length - 1 ? '_' : i) + ' => ' + value).join(', ') +
      ' }')

export function lowerBig(defs, options) {
  const values = new Map(),
    literals = new Map(),
    texts = new Set()
  const helpers = [],
    images = [],
    faults = []
  let largest = 3,
    size = 0
  if (!defs.some(d => d.kind === 'big')) return { defs, values: [], images, faults }
  const scope = constantScope()
  for (const d of defs) {
    scope.record(d)
    if (d.kind === 'text') texts.add(d.id.text)
    if (d.kind !== 'big') continue
    const name = d.id.text
    const precision = scope.readInt(d.size)
    if (!Number.isInteger(precision) || precision < 1 || precision > 65536)
      fail(d.id, 'Specify a capacity of 1 through 65,536 decimal digits.')
    const span = 1 + Math.ceil(precision / 4)
    largest = Math.max(largest, span - 1)
    if (values.size >= 1024) fail(d.id, 'Use at most 1,024 big variables in one module.')
    values.set(name, { name, index: values.size, precision, offset: size, span })
    if (d.x) {
      const initial = literal(d.x)
      if (initial === undefined)
        fail(d.x.t, 'Initialise big storage with decimal digits or assign it inside a function.')
      const data = decimalWords(initial, d.x.t)
      if (data.digits > precision)
        fail(
          d.x.t,
          'This literal needs ' +
            data.digits +
            ' decimal digits, but ' +
            name +
            ' holds ' +
            precision +
            '.',
        )
      if (data.words[0]) images.push({ offset: size, words: data.words })
    }
    size += 2 * span
    if (size * 4 > options.maxBytes) fail(d.id, 'Big integer storage exceeds the byte limit.')
  }
  const specs = [...values.values()]
  const spec = x => (x?.kind === 'id' ? values.get(x.name) : undefined)
  const exact = x =>
    !!spec(x) ||
    x?.kind === 'decimalInteger' ||
    (x?.kind === 'unary' && x.x.kind === 'decimalInteger')
  function pointer(x) {
    const t = x.t
    if (spec(x)) return runtime(t, 'ptr', number(t, spec(x).index))
    const text = literal(x)
    if (text !== undefined) {
      if (!literals.has(text)) {
        const { words } = decimalWords(text, t)
        literals.set(text, size)
        images.push({ offset: size, words })
        size += words.length
        largest = Math.max(largest, words.length - 1)
        if (size * 4 > options.maxBytes) fail(t, 'Big literals exceed the storage limit.')
      }
      return number(t, literals.get(text))
    }
    return runtime(t, 'integer', visit(x))
  }
  function checked(t, op, target, left, right, optional) {
    const args = [number(t, target.index), left, number(t, op), right]
    if (optional) return runtime(t, 'apply', ...args)
    const name = prefix + 'update' + helpers.length
    const [fn] = generated(
      'fn ' + name + '(id:int,a:int,op:int,b:int) { assert _wide_apply(id,a,op,b)==true }',
      '<big ' + target.name + '>',
    )
    const detail = {
      name: target.name,
      operation: commands[op],
      precision: target.precision,
      file: (t.file.name || '<source>').split(/[\\/]/).at(-1),
      line: t.line,
      column: t.col,
    }
    fn.body[0].t = { ...t, big: { ...detail, site: faults.push(detail) } }
    helpers.push(fn)
    return call(t, name, ...args)
  }
  function writeText(t, item, argument, method) {
    if (argument.kind !== 'id' || !texts.has(argument.name))
      fail(t, 'Pass a declared text buffer to ' + method + '.')
    const out = argument.name
    const name = prefix + 'decimal' + helpers.length
    const [fn] = generated(
      `fn ${name}()->bool {
      let _wide_at=_wide_ptr(${item.index})
      let _wide_d=_wide_digits(_wide_at)
      let _wide_negative=_wide_data[_wide_at]<0
      if !${out}.reserve(_wide_d+int(_wide_negative)) { return false }
      ${out}.clear()
      if _wide_negative { ${out}.append("-") }
      var _wide_pos=_wide_d
      while _wide_pos>0 {
        _wide_pos-=1
        ${out}.appendInt(_wide_digit(_wide_at,_wide_pos))
      }
      return true
    }`,
      '<decimal text>',
    )
    helpers.push(fn)
    return call(t, name)
  }
  function visit(o) {
    if (!o || typeof o !== 'object') return o
    if (Array.isArray(o)) return o.map(visit)
    const { t } = o
    if ((o.kind === 'id' || o.kind === 'call') && o.name?.startsWith(prefix))
      fail(t, 'Use a declared big variable.')
    if (o.kind === 'set' && spec(o.a)) {
      let op = ops.indexOf(o.op === '=' ? '=' : o.op.slice(0, -1)),
        left = pointer(o.a),
        rhs = o.x
      if (op < 0) fail(t, 'Use =, +=, -=, *=, /= or %= on a big integer.')
      if (
        op === 0 &&
        rhs.kind === 'binary' &&
        ops.includes(rhs.op) &&
        (exact(rhs.a) || exact(rhs.b))
      ) {
        op = ops.indexOf(rhs.op)
        left = pointer(rhs.a)
        rhs = rhs.b
      }
      if (op === 0 && rhs.kind === 'unary' && rhs.op === '-' && spec(rhs.x)) {
        op = 6
        rhs = rhs.x
      }
      return { kind: 'discard', t, x: checked(t, op, spec(o.a), left, pointer(rhs), false) }
    }
    if (o.kind === 'binary' && tests.has(o.op) && (exact(o.a) || exact(o.b))) {
      const cmp = runtime(t, 'compare', pointer(o.a), pointer(o.b))
      return { ...o, a: cmp, b: number(t, 0) }
    }
    if (o.kind === 'member' && spec(o.a)) {
      const a = spec(o.a)
      if (o.prop === 'capacity') return number(t, a.precision)
      if (o.prop === 'digits') return runtime(t, 'digits', pointer(o.a))
      if (o.prop === 'negative')
        return {
          kind: 'binary',
          op: '<',
          t,
          a: runtime(t, 'compare', pointer(o.a), runtime(t, 'integer', number(t, 0))),
          b: number(t, 0),
        }
      fail(t, 'Use .digits, .negative or .capacity.')
    }
    if (o.kind === 'call') {
      const [owner, m] = o.name.split('.')
      const a = values.get(owner)
      if (a && m) {
        const left = runtime(t, 'ptr', number(t, a.index))
        const opt = m.startsWith('try') && m.length > 3
        const action = opt ? m[3].toLowerCase() + m.slice(4) : m
        const op = commands.indexOf(action)
        const arity = action === 'negate' ? 0 : 1
        if (o.args.length !== arity || o.args.some(p => p.label))
          fail(t, o.name + ' expects ' + arity + ' positional arguments.')
        const arg = o.args[0]?.x
        if (op >= 0) return checked(t, op, a, left, op === 6 ? left : pointer(arg), opt)
        if (m === 'compare') return runtime(t, 'compare', left, pointer(arg))
        if (m === 'digit') return runtime(t, 'digit', left, visit(arg))
        if (m === 'writeTo') return writeText(t, a, arg, m)
        fail(t, 'Unknown operation on a big integer. Try .tryMul(value) or .writeTo(text).')
      }
    }
    if (o.kind === 'id' && o.t && spec(o))
      fail(
        t,
        'Use an assignment, a comparison or .digits on ' +
          o.name +
          '. Split longer computations into individual statements.',
      )
    if (o.kind === 'decimalInteger')
      fail(t, 'Store this literal in a big variable before returning it.')
    for (const k of Object.keys(o))
      if (!['t', 'file', 'id', 'label'].includes(k)) o[k] = visit(o[k])
    return o
  }
  const output = defs
    .filter(d => d.kind !== 'big' && (options.tests || d.test === undefined))
    .map(visit)
  const before = `const _wide_count = ${specs.length}
    const _wide_largest = ${largest}
    const _wide_size = ${size}
    ${mapFn(
      'origin',
      specs.map(s => s.offset),
    )}
    ${mapFn(
      'max',
      specs.map(s => s.precision),
    )}
  `
  const internal = generated(before + decimal.replaceAll('B_', prefix), '<decimal arithmetic>')
  return { defs: [...internal, ...output, ...helpers], values: specs, images, faults }
}
