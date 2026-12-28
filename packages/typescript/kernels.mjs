// A marked loop still needs the original TypeScript when its inputs change.
// Keep its body intact as a callable fallback. Only translate a closed grammar
// of numeric expressions with no effects besides the listed element writes.
import { compile } from '@veyra-lang/veyra'
import { encode, reserved } from './bridge.mjs'

const assignments = new Set(['=', '+=', '-=', '*=', '/='])
const math = new Set(['sqrt', 'abs', 'min', 'max', 'floor', 'ceil', 'trunc', 'fround'])
const precedence = new Map([
  ['+', 1],
  ['-', 1],
  ['*', 2],
  ['/', 2],
])
const linebreak = /[\r\n\u2028\u2029]/
const number = /^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/

// Check the brand before touching properties. Proxies and spoofed views must
// not run additional user getters. SharedArrayBuffer, subclasses, cross-realm
// views and shadowed accessors all use the original loop.
const viewCheck = `
function __vyView(value: Float32Array | Float64Array, view: typeof Float32Array | typeof Float64Array, length: number) {
  const {ArrayBuffer, Object, Symbol}=globalThis
  return ArrayBuffer.isView(value) && Object.getPrototypeOf(value) === view.prototype
    && !Object.hasOwn(value, 'length') && !Object.hasOwn(value, 'buffer')
    && !Object.hasOwn(value, 'set') && !Object.hasOwn(value, Symbol.toStringTag)
    && Object.prototype.toString.call(value) === '[object '+view.name+']'
    && value.length === length && Object.getPrototypeOf(value.buffer) === ArrayBuffer.prototype
}
`

// Everything needed by a wrapper is hoisted. A call before the marked
// declaration works. Unused kernels allocate no memory. No runtime package
// import is needed because the generated Wasm is closed over its own memory.
function wrapper({ tag, fn, args, columns, inputs, writes, scalars, count, artifact, original }) {
  const checks = columns.map(({ name, type }) => `__vyView(${name},globalThis.${type},${count})`)
  for (const n of scalars) checks.push(`typeof ${n} === 'number'`)
  if (columns.length > 6) {
    checks.push(
      `new globalThis.Set([${columns.map(x => x.name + '.buffer').join(',')}]).size === ${columns.length}`,
    )
  } else {
    for (let i = 0; i < columns.length; i++)
      for (let j = 0; j < i; j++)
        checks.push(columns[i].name + '.buffer!==' + columns[j].name + '.buffer')
  }
  const views = columns.map(({ type, slot }) => {
    const a = artifact.manifest.arrays.find(x => x.name === 'vectors.' + slot)
    return `${slot}:new globalThis.${type}(memory.buffer,${a.offset},${count})`
  })
  const names = args.map(x => x.name).join(',')
  const typed = args.map(x => x.name + ': ' + x.type).join(', ')
  const setup = `function ${tag}init(){
  try {
    const {WebAssembly, Uint8Array}=globalThis
    const bytes=Uint8Array.from(globalThis.atob('${encode(artifact.bytes)}'), c=>c.charCodeAt(0))
    const {memory,step}=new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports as unknown as {
      memory: WebAssembly.Memory, step: (...args:number[])=>void
    }
    return {step,${views.join(',')}}
  } catch {return null}
}
var ${tag}cache: ReturnType<typeof ${tag}init> | undefined
`
  const copyIn = columns.filter(x => inputs.has(x.name)).map(x => `__vyVm.${x.slot}.set(${x.name})`)
  const copyOut = columns
    .filter(x => writes.has(x.name))
    .map(x => `${x.name}.set(__vyVm.${x.slot})`)
  return `${original}
${setup}
export function ${fn}(${typed}):void {
  if(!(${checks.join(' && ')}))return ${tag}fallback(${names})
  const __vyVm=${tag}cache===void 0 ? (${tag}cache=${tag}init()) : ${tag}cache
  if(!__vyVm)return ${tag}fallback(${names})
  ${copyIn.join('\n  ')}
  __vyVm.step(${scalars.join(',')})
  ${copyOut.join('\n  ')}
}
`
}

function parseKernel(source, tokens, mark, index, shadowedMath) {
  let pos = mark
  const at = (d = 0) => tokens[pos + d]?.text
  const next = () => tokens[pos++]?.text
  const is = s => at() === s
  const fail = reason => {
    throw SyntaxError(
      'Veyra kernel near offset ' + (tokens[pos]?.start ?? source.length) + ': ' + reason,
    )
  }
  function take(s) {
    if (!is(s)) fail('Expected ' + s)
    return next()
  }
  function name() {
    if (!/^[a-zA-Z_$][a-zA-Z_$0-9]*$/.test(at() || '') || reserved.has(at()))
      fail('Expected a simple identifier')
    return next()
  }
  const begin = tokens[mark]?.start
  if (begin == null) fail('Missing function')
  const pre = source.slice(mark ? tokens[mark - 1].end : 0, begin)
  const opt = pre.match(
    /\/\/ @veyra[ \t]+(?:size=)?(\d+(?:_\d+)*)(?:[ \t]+precision=(js|f32))?[ \t]*(?:\r\n?|[\n\u2028\u2029])\s*$/,
  )
  if (
    !opt ||
    (mark && !linebreak.test(pre.slice(0, opt.index))) ||
    !/(?:^|[\r\n\u2028\u2029])[^\S\r\n\u2028\u2029]*$/.test(pre.slice(0, opt.index))
  )
    fail('Use // @veyra size=4096 on its own line. Optional precision=js or precision=f32.')
  const count = Number(opt[1].replaceAll('_', ''))
  if (!Number.isInteger(count) || count <= 0 || count > 4194304)
    fail('Choose a length from 1 to 4,194,304')
  const precision = opt[2] ?? 'f32'
  const js = precision === 'js'
  take('export')
  take('function')
  const fn = name()
  take('(')
  const args = new Map(),
    columns = [],
    scalars = [],
    inputs = new Set(),
    writes = new Set()
  while (!is(')')) {
    const arg = name()
    take(':')
    const type = name()
    if (args.has(arg) || arg === 'Math' || arg === 'globalThis')
      fail('Reserved or repeated argument')
    if (args.size >= 128) fail('Use at most 128 parameters')
    const spec = { name: arg, type, slot: 'arg' + args.size }
    if (type === 'Float32Array' || type === 'Float64Array') {
      if (type === 'Float64Array' && !js) fail('Use precision=js with Float64Array')
      columns.push(spec)
    } else if (type === 'number') scalars.push(arg)
    else fail('Use Float32Array, Float64Array or number')
    args.set(arg, spec)
    if (!is(',')) break
    next()
  }
  take(')')
  if (is(':')) {
    next()
    take('void')
  }
  take('{')
  take('for')
  take('(')
  take('let')
  const i = name()
  if (args.has(i) || i === 'Math') fail('Index shadows an argument or Math')
  if (is(':')) {
    next()
    take('number')
  }
  take('=')
  take('0')
  take(';')
  take(i)
  take('<')
  const column = n => args.has(n) && args.get(n).type !== 'number'
  if (!column(next())) fail('Use a typed array length')
  take('.')
  take('length')
  take(';')
  if (is('++')) {
    next()
    take(i)
  } else {
    take(i)
    if (linebreak.test(source.slice(tokens[pos - 1].end, tokens[pos]?.start)))
      fail('Place ++ on the same line as the index')
    take('++')
  }
  take(')')
  take('{')
  const cell = n => 'p.' + args.get(n).slot
  const promote = n => js && args.get(n).type === 'Float32Array'
  function read(n) {
    if (!writes.has(n)) inputs.add(n)
    return promote(n) ? 'double(' + cell(n) + ')' : cell(n)
  }
  function indexed() {
    take('[')
    take(i)
    take(']')
  }
  function atom(depth) {
    if (depth > 64) fail('Expression nesting exceeds 64 levels')
    const s = next()
    if (s === '(') {
      const expr = arithmetic(1, depth + 1)
      if (is(',')) fail('A comma expression is not an array update')
      take(')')
      return '(' + expr + ')'
    }
    if (s === '+' || s === '-') {
      const arg = atom(depth + 1)
      return s === '-' ? '(-' + arg + ')' : '(' + arg + ')'
    }
    if (column(s)) {
      indexed()
      if (assignments.has(at())) fail('Use a separate statement for each array write')
      return read(s)
    }
    if (args.has(s)) return args.get(s).slot
    if (s === 'Math') {
      take('.')
      const method = next()
      if (!math.has(method)) fail('Unsupported math operation ' + method)
      if (shadowedMath) fail('Math might refer to a local binding or a changed implementation')
      take('(')
      const operands = []
      while (!is(')')) {
        if (operands.length === 32) fail('Use at most 32 math operands')
        operands.push(arithmetic(1, depth + 1))
        if (!is(',')) break
        next()
      }
      take(')')
      if (method === 'min' || method === 'max') {
        if (!operands.length) fail('Expected at least one math operand')
        return operands.reduce((a, b) => method + '(' + a + ', ' + b + ')')
      }
      if (operands.length !== 1) fail(method + ' expects one operand')
      const x = operands[0]
      if (method === 'fround') return js ? 'double(real(' + x + '))' : '(' + x + ')'
      return method + '(' + x + ')'
    }
    // Only numeric tokens may contain digit separators. _1 can be a captured name.
    if (!/^[\d.]/.test(s || '')) fail('Unsupported expression token ' + s)
    const literal = s.replaceAll('_', '')
    if (!number.test(literal || '') || !Number.isFinite(Number(literal)))
      fail('Unsupported expression token ' + s)
    return String(Number(literal)) + (js ? 'f64' : 'f32')
  }
  function arithmetic(level = 1, depth = 0) {
    let left = atom(depth)
    while ((precedence.get(at()) || 0) >= level) {
      const op = next()
      const right = arithmetic(precedence.get(op) + 1, depth + 1)
      left = '(' + left + ' ' + op + ' ' + right + ')'
    }
    return left
  }
  const body = []
  while (!is('}')) {
    const dst = name()
    if (!column(dst)) fail('Each statement must write one array element')
    indexed()
    const op = next()
    if (!assignments.has(op)) fail('Unsupported assignment')
    let rhs = arithmetic()
    if (op !== '=') rhs = '(' + read(dst) + ' ' + op[0] + ' ' + rhs + ')'
    if (is(';')) next()
    else if (
      !is('}') &&
      !(column(at()) && linebreak.test(source.slice(tokens[pos - 1].end, tokens[pos].start)))
    )
      fail('Use a separate statement for each array write')
    if (promote(dst)) rhs = 'real(' + rhs + ')'
    writes.add(dst)
    body.push(cell(dst) + ' = ' + rhs + ';')
  }
  take('}')
  take('}')
  if (!body.length || !columns.length) fail('Empty kernel')
  const end = tokens[pos - 1].end
  const fields = columns
    .map(c => c.slot + ': ' + (c.type === 'Float64Array' ? 'double' : 'real'))
    .join(', ')
  const params = scalars.map(n => args.get(n).slot + ': ' + (js ? 'double' : 'real')).join(', ')
  const src = `field vectors[${count}] { ${fields} }
pub fn step(${params}) {
    each p in vectors {
        ${body.join('\n        ')}
    }
}`
  const artifact = compile(src, { metadata: false })
  if (WebAssembly.Module.imports(new WebAssembly.Module(artifact.bytes)).length)
    fail('The kernel needs a host import')
  const tag = '__vy' + index + '_'
  const original = 'function ' + tag + 'fallback' + source.slice(tokens[mark + 3].start, end)
  const code = wrapper({
    tag,
    fn,
    args: [...args.values()],
    columns,
    inputs,
    writes,
    scalars,
    count,
    artifact,
    original,
  })
  const parameters = [...args.values()].map(spec => ({
    ...spec,
    copyIn: inputs.has(spec.name),
    copyOut: writes.has(spec.name),
  }))
  return {
    begin,
    end,
    code,
    src,
    name: fn,
    bytes: artifact.bytes.length,
    length: count,
    precision,
    parameters,
  }
}

export function accelerate(source, scanner, { strict = false } = {}) {
  const skipped = [],
    kernels = []
  const unchanged = { code: source, kernels: [], skipped }
  function fallback(offset, reason) {
    if (strict) throw SyntaxError(reason)
    const line = source.slice(0, offset).split(/\r\n?|\n|\u2028|\u2029/).length
    skipped.push({ offset, line, reason })
  }
  if (!source.includes('// @veyra')) return unchanged
  const scan = scanner.scan(source)
  if (!scan.ok) {
    fallback(scan.offset, scan.reason || 'The marked module uses unsupported syntax.')
    return unchanged
  }
  if (!scan.marks.length) return unchanged
  const { tokens, marks } = scan
  const collision = tokens.find(
    (t, i) => t.text.startsWith('__vy') || (t.text === 'globalThis' && tokens[i + 1]?.text !== '.'),
  )
  if (collision) {
    fallback(
      collision.start,
      'Keep globalThis unshadowed and reserve names starting with __vy for generated bindings.',
    )
    return unchanged
  }
  const shadowedMath = tokens.some(
    (t, i) =>
      t.text === 'Math' && (tokens[i + 1]?.text !== '.' || assignments.has(tokens[i + 3]?.text)),
  )
  if (new Set(marks).size !== marks.length) {
    fallback(source.indexOf('// @veyra'), 'Use one marker per exported function.')
    return unchanged
  }
  let depth = 0,
    seen = 0
  for (const [i, mark] of marks.entries()) {
    while (seen < mark) {
      const s = tokens[seen++].text
      if (s === '{') depth++
      if (s === '}') depth--
    }
    const offset = tokens[mark]?.start ?? source.length
    try {
      if (depth !== 0) throw SyntaxError('Only mark a top-level exported function.')
      const k = parseKernel(source, tokens, mark, i, shadowedMath)
      if (k.begin < (kernels.at(-1)?.end ?? 0)) throw SyntaxError('Overlapping kernels')
      kernels.push(k)
    } catch (error) {
      if (!(
        error instanceof SyntaxError ||
        error instanceof RangeError ||
        error instanceof WebAssembly.CompileError
      ))
        throw error
      fallback(offset, error.message)
    }
  }
  let code = source
  for (const k of [...kernels].reverse())
    code = code.slice(0, k.begin) + k.code + (k === kernels[0] ? viewCheck : '') + code.slice(k.end)
  return {
    code,
    skipped,
    kernels: kernels.map(({ name, length, src, bytes, precision, parameters }) => ({
      name,
      length,
      src,
      bytes,
      precision,
      parameters,
    })),
  }
}
