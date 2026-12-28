import { shaderTree } from '@veyra-lang/veyra/shader-tree'

// Library source for GLSL ES 3.00. The host owns the shader stage, uniforms,
// output format and draw call. Only names made here reach GLSL identifiers.
export class ShaderError extends SyntaxError {
  constructor(message, token, fn = '') {
    const file = token?.file?.name ?? token?.file ?? 'shader.vey'
    const line = token?.line ?? 1,
      column = token?.column ?? token?.col ?? 1
    super(file + ':' + line + ':' + column + ' · ' + message)
    this.name = 'ShaderError'
    this.code = 'VSHADER'
    this.file = file
    this.line = line
    this.column = column
    this.functionName = fn
  }
}
const helpers = {
  realSquare: 'float vySquare(float x) { return x * x; }',
  intSquare: 'int vySquare(int x) { return x * x; }',
  mix: 'float vyMix(float a, float b, float t) { return a + (b - a) * t; }',
  smooth:
    'float vySmooth(float x) { float t = clamp(x, 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }',
  toInt:
    'int vyToInt(float x) { if (isnan(x)) return 0; if (x >= 2147483648.0) return 2147483647; if (x <= -2147483648.0) return (-2147483647 - 1); return int(x); }',
  atan2:
    'float vyAtan2(float y, float x) { if (x == 0.0) return y > 0.0 ? 1.570796327 : (y < 0.0 ? -1.570796327 : 0.0); return atan(y, x); }',
}
const functions = new Set([
  'sin',
  'cos',
  'tan',
  'tanh',
  'asin',
  'acos',
  'atan',
  'pow',
  'exp',
  'log',
  'log2',
])
const intrinsics = new Set(['abs', 'min', 'max', 'sqrt', 'floor', 'ceil', 'trunc', 'fract'])
const operators = new Set([
  '+',
  '-',
  '*',
  '/',
  '<',
  '>',
  '<=',
  '>=',
  '==',
  '!=',
  '&&',
  '||',
  '&',
  '|',
  '^',
])

export function compileShader(
  source,
  { entry = 'sample', file = 'shader.vey', allowNarrowing = false } = {},
) {
  if (typeof entry !== 'string' || !entry.length) throw TypeError('Expected an entry name')
  if (typeof allowNarrowing !== 'boolean') throw TypeError('Expected a boolean allowNarrowing')
  // Debug metadata supplies statement positions. Analyze does not instantiate
  // a VM and no user code is executed here.
  const mod = shaderTree(source, { file })
  const root = mod.funcs.find(f => f.pub && f.name === entry)
  if (!root)
    throw new ShaderError('Expected a public scalar function named ' + entry + '.', { file }, entry)
  const required = new Set(),
    visiting = new Set(),
    names = new Map(),
    output = []
  let narrowed = false,
    active = root
  const fail = (message, position) => {
    throw new ShaderError(message, position ?? active.id, active.name)
  }
  function type(ty, t) {
    if (ty === 'int' || ty === 'bool') return ty
    if (ty === 'real') return 'float'
    if (ty === 'double' && allowNarrowing) {
      narrowed = true
      return 'float'
    }
    if (ty === 'double')
      fail('GLSL ES has no double type. Use real or explicitly enable allowNarrowing.', t)
    fail('The shader subset requires scalar arguments and a scalar result.', t)
  }
  function literal(x) {
    if (x.ty === 'bool') return x.value ? 'true' : 'false'
    if (x.ty === 'int') return x.value === -2147483648 ? '(-2147483647 - 1)' : String(x.value)
    const v = Math.fround(x.value)
    if (!Number.isFinite(v)) fail('The shader needs a finite float literal.', x.t)
    if (Object.is(v, -0)) return '(-0.0)'
    const s = String(v)
    return (v < 0 ? '(' : '') + s + (/[.e]/.test(s) ? '' : '.0') + (v < 0 ? ')' : '')
  }
  function local(sym, t) {
    if (sym.kind !== 'local') fail('Mutable global state is unavailable in a shader function.', t)
    return 'vyV' + sym.index
  }
  function builtin(name, ty, args, t) {
    const list = args.join(', ')
    if (intrinsics.has(name)) return name + '(' + list + ')'
    if (name === 'round') return 'roundEven(' + list + ')'
    if (name === 'sqr') {
      required.add(ty === 'int' ? 'intSquare' : 'realSquare')
      return 'vySquare(' + list + ')'
    }
    if (name === 'clamp') return 'min(max(' + args[0] + ', ' + args[1] + '), ' + args[2] + ')'
    if (name === 'sat') return 'clamp(' + list + ', 0.0, 1.0)'
    if (name === 'mix' || name === 'smooth') {
      required.add(name)
      return (name === 'mix' ? 'vyMix(' : 'vySmooth(') + list + ')'
    }
    if (name === 'floatBits') return 'floatBitsToInt(' + list + ')'
    if (name === 'fromBits') return 'intBitsToFloat(' + list + ')'
    fail('Unsupported shader operation ' + name + '.', t)
  }
  function expr(x) {
    const ty = type(x.ty, x.t)
    switch (x.kind) {
      case 'num':
        return literal(x)
      case 'read':
        return local(x.sym, x.t)
      case 'unary':
        return '(' + x.op + '(' + expr(x.x) + '))'
      case 'convert': {
        const value = expr(x.x)
        if (ty === 'int' && ['real', 'double'].includes(x.x.ty)) {
          required.add('toInt')
          return 'vyToInt(' + value + ')'
        }
        return ty + '(' + value + ')'
      }
      case 'binary': {
        const a = expr(x.a),
          b = expr(x.b)
        if (x.op === '/' && x.a.ty === 'int' && (x.b.kind !== 'num' || x.b.value <= 0))
          fail('Integer division needs a positive constant divisor.', x.t)
        if (x.op === '>>>') return 'int(uint(' + a + ') >> uint(' + b + ' & 31))'
        if (x.op === '<<' || x.op === '>>') return '(' + a + ' ' + x.op + ' (' + b + ' & 31))'
        if (!operators.has(x.op)) fail('Unsupported shader operator ' + x.op + '.', x.t)
        return '(' + a + ' ' + x.op + ' ' + b + ')'
      }
      case 'choose':
        return '(' + expr(x.test) + ' ? ' + expr(x.yes) + ' : ' + expr(x.no) + ')'
      case 'builtin':
        return builtin(x.name, x.ty, x.args.map(expr), x.t)
      case 'call': {
        const args = x.args.map(expr).join(', ')
        if (mod.imports.includes(x.sym)) {
          const name = x.sym.name
          if (name === 'atan2') {
            required.add('atan2')
            return 'vyAtan2(' + args + ')'
          }
          if (name === 'log10') return '(log2(' + args + ') * 0.3010299957)'
          if (!functions.has(name)) fail('Unknown shader import.', x.t)
          return name + '(' + args + ')'
        }
        return emit(x.sym) + '(' + args + ')'
      }
      default:
        fail('Unsupported shader expression ' + x.kind + '. Use scalar locals only.', x.t)
    }
  }
  function emit(fn) {
    if (visiting.has(fn)) fail('Shader functions cannot be recursive.', fn.id)
    if (names.has(fn)) return names.get(fn)
    const before = active
    active = fn
    visiting.add(fn)
    const name = fn === root ? 'vyEntry' : 'vyFn' + names.size
    names.set(fn, name)
    const args = fn.params.map((p, i) => type(p.ty, p.id) + ' vyV' + i)
    const lines = [type(fn.ty, fn.id) + ' ' + name + '(' + args.join(', ') + ') {']
    let temporary = 0
    function block(body, depth) {
      const indent = '  '.repeat(depth)
      const line = code => lines.push(indent + code)
      for (const s of body) {
        switch (s.kind) {
          case 'init':
            line(type(s.sym.ty, s.t) + ' ' + local(s.sym, s.t) + ' = ' + expr(s.x) + ';')
            break
          case 'set':
            if (s.a.kind !== 'read' || s.transfer)
              fail('A shader can only assign local scalars.', s.t)
            line(local(s.a.sym, s.t) + ' = ' + expr(s.x) + ';')
            break
          case 'pair': {
            const a = 'vyTmp' + temporary++,
              b = 'vyTmp' + temporary++
            line(type(s.x.ty, s.t) + ' ' + a + ' = ' + expr(s.x) + ';')
            line(type(s.y.ty, s.t) + ' ' + b + ' = ' + expr(s.y) + ';')
            line(local(s.a.sym, s.t) + ' = ' + a + ';')
            line(local(s.b.sym, s.t) + ' = ' + b + ';')
            break
          }
          case 'branch':
            line('if (' + (s.negate ? '!(' : '') + expr(s.test) + (s.negate ? ')' : '') + ') {')
            block(s.yes, depth + 1)
            if (s.no.length) {
              line('} else {')
              block(s.no, depth + 1)
            }
            line('}')
            break
          case 'range': {
            if (s.start.kind !== 'num' || s.end.kind !== 'num')
              fail('Use constant loop bounds and a conditional break.', s.t)
            const count = Math.max(0, s.end.value - s.start.value + Number(!!s.inclusive))
            if (count > 4096) fail('A shader loop is limited to 4096 iterations.', s.t)
            const counter = 'vyI' + s.idx.index
            line(
              'for (int ' + counter + ' = 0; ' + counter + ' < ' + count + '; ++' + counter + ') {',
            )
            line('  int ' + local(s.idx, s.t) + ' = ' + literal(s.start) + ' + ' + counter + ';')
            block(s.body, depth + 1)
            line('}')
            break
          }
          case 'return':
            line('return ' + expr(s.x) + ';')
            break
          case 'break':
          case 'continue':
            line(s.kind + ';')
            break
          default:
            fail('Unsupported shader statement ' + s.kind + '.', s.t)
        }
      }
    }
    block(fn.checked, 1)
    lines.push('}')
    output.push(lines.join('\n'))
    visiting.delete(fn)
    active = before
    return name
  }
  const symbol = emit(root)
  const parameters = root.params.map(p => ({
    name: p.id.text,
    type: p.ty,
    glsl: type(p.ty, p.id),
    ...(p.defaultValue
      ? { default: p.ty === 'bool' ? !!p.defaultValue.value : p.defaultValue.value }
      : {}),
  }))
  return {
    source: [...[...required].map(key => helpers[key]), ...output].join('\n\n') + '\n',
    entry: symbol,
    parameters,
    result: root.ty,
    glslResult: type(root.ty, root.id),
    precision: 'highp',
    narrowed,
    functions: names.size,
  }
}
