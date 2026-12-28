// Simulation streams. Both backends compile these same scalar operations.
// A stream is one exported i32 and participates in normal checkpoint restore.
import { generated, fail } from '../../src/parser.mjs'
import { constantScope } from '../../src/check.mjs'

const independent = new Set(['next', 'real', 'seed', 'chance', 'signed'])
const arity = {
  next: 0,
  real: 0,
  signed: 0,
  seed: 1,
  chance: 1,
  int: 2,
  roll: 1,
  pick: 1,
  shuffle: 1,
}

export function lowerRandom(defs, options) {
  if (!defs.some(d => d.kind === 'rng')) return { defs, streams: [], faults: [] }
  const sizes = constantScope()
  const streams = new Map(),
    arrays = new Map(),
    faults = [],
    helpers = new Map()
  for (const d of defs) {
    sizes.record(d)
    if (d.kind === 'buffer') arrays.set(d.id.text, d)
    if (d.kind !== 'rng') continue
    if (d.ty !== null) fail(d.id, 'An rng holds an int seed. Write rng dice = 42.')
    const legacy = d.x.kind === 'call' && d.x.name === 'xorshift32'
    if (legacy && (d.x.args.length !== 1 || d.x.args[0].label))
      fail(d.x.t, 'xorshift32 takes one integer seed.')
    const seed = sizes.readInt(legacy ? d.x.args[0].x : d.x)
    if (!Number.isInteger(seed))
      fail(
        d.x.t,
        'Use a constant int seed. To start from an input, call ' + d.id.text + '.seed(input).',
      )
    streams.set(d.id.text, {
      name: d.id.text,
      algorithm: legacy ? 'xorshift32' : 'pcg32',
      seed: legacy && seed === 0 ? 1 : seed,
    })
  }
  function helper(spec, op, t, buffer) {
    const n = spec.name
    const legacy = spec.algorithm === 'xorshift32'
    const key =
      n +
      '.' +
      op +
      (buffer ? '.' + buffer.id.text : '') +
      (independent.has(op) || buffer ? '' : '.' + helpers.size)
    if (helpers.has(key)) return helpers.get(key).id.text
    const method = other => helper(spec, other, t)
    let code
    if (op === 'seed')
      code = `(_rnd_key:int){${n}=${legacy ? '_rnd_key==0?1:_rnd_key' : '_rnd_key'}}`
    else if (op === 'next')
      code = legacy
        ? `()->int {
        if ${n} == 0 { ${n}=1 }
        ${n} ^= ${n} << 13
        ${n} ^= ${n} >>> 17
        ${n} ^= ${n} << 5
        return ${n}
      }`
        : `()->int {
        ${n} = ${n} * 747796405 - 1403630843
        let _rnd_word = ((${n} >>> ((${n} >>> 28) + 4)) ^ ${n}) * 277803737
        return _rnd_word ^ (_rnd_word >>> 22)
      }`
    else if (op === 'real') code = `()->real = real(${method('next')}() >>> 8) * (1.0 / 16777216.0)`
    else if (op === 'signed') code = `()->real = ${method('real')}() * 2.0 - 1.0`
    else if (op === 'chance') code = `(_rnd_p:real)->bool = ${method('real')}() < _rnd_p`
    else if (op === 'int') {
      const next = method('next')
      // width wraps negative for spans of at least 2^31. Drawing directly
      // from all signed words then accepts at least half the domain.
      code = `(_rnd_lo:int,_rnd_hi:int)->int {
        assert _rnd_hi > _rnd_lo
        let _rnd_span=_rnd_hi - _rnd_lo
        if _rnd_span < 0 {
          var _rnd_raw=${next}()
          while _rnd_raw < _rnd_lo || _rnd_raw >= _rnd_hi {
            _rnd_raw=${next}()
          }
          return _rnd_raw
        }
        let _rnd_limit = (2147483647 % _rnd_span + 1) % _rnd_span
        var _rnd_value = ${next}() >>> 1
        while _rnd_value < _rnd_limit { _rnd_value=${next}() >>> 1 }
        return _rnd_lo + _rnd_value % _rnd_span
      }`
    } else if (op === 'roll') code = `(_rnd_sides:int)->int = 1 + ${method('int')}(0,_rnd_sides)`
    else if (op === 'pick') {
      const b = buffer.id.text
      code = `()->${buffer.byte ? 'int' : buffer.ty} = ${b}[${method('int')}(0,${b}.len)]`
    } else if (op === 'shuffle') {
      const b = buffer.id.text
      code = `(){
        var _rnd_i = ${b}.len
        while _rnd_i > 1 {
          let _rnd_j = ${method('int')}(0,_rnd_i)
          _rnd_i -= 1
          let _rnd_swap = ${b}[_rnd_i]
          ${b}[_rnd_i] = ${b}[_rnd_j]
          ${b}[_rnd_j] = _rnd_swap
        }
      }`
    }
    const name = '_rnd_op_' + helpers.size
    const [fn] = generated('fn ' + name + code, '<rng ' + n + '.' + op + '>')
    if (op === 'int') {
      const detail = {
        name: n,
        operation: t.text.split('.').at(-1),
        line: t.line,
        column: t.col,
        file: (t.file.name || '<source>').split(/[\\/]/).at(-1),
      }
      fn.body[0].t = { ...t, random: { ...detail, site: faults.push(detail) } }
    }
    helpers.set(key, fn)
    return name
  }
  function visit(o) {
    if (!o || typeof o !== 'object') return o
    if (Array.isArray(o)) return o.map(visit)
    if ((o.kind === 'id' || o.kind === 'call') && o.name?.startsWith('_rnd_'))
      fail(o.t, 'Use a declared random stream.')
    if (o.kind === 'set' || o.kind === 'pair') {
      for (const value of o.kind === 'set' ? [o.a] : [o.a, o.b]) {
        if (streams.has(value.name) || streams.has(value.a?.name))
          fail(value.t, 'Use .seed(value) to reset a random stream.')
      }
    }
    if (o.kind === 'member' && streams.has(o.a?.name)) {
      if (o.prop !== 'state')
        fail(o.t, 'An rng exposes .state and methods such as .real() and .int(lo, hi).')
      return o.a
    }
    if (o.kind === 'id' && o.t && streams.has(o.name))
      fail(o.t, 'Read the saved seed with ' + o.name + '.state.')
    if (o.kind === 'call') {
      const [owner, op] = o.name.split('.')
      const spec = streams.get(owner)
      for (const arg of o.args) arg.x = visit(arg.x)
      if (!spec) return o
      if (!Object.hasOwn(arity, op))
        fail(
          o.t,
          'Unknown rng operation. Try .next(), .real(), .int(lo, hi), .chance(p) or .seed(n).',
        )
      const count = arity[op]
      if (o.args.length !== count || o.args.some(a => a.label))
        fail(
          o.t,
          o.name + ' expects ' + count + ' positional argument' + (count === 1 ? '' : 's') + '.',
        )
      let buffer
      if (op === 'shuffle' || op === 'pick') {
        const arg = o.args[0].x
        if (arg.kind !== 'id' || !(buffer = arrays.get(arg.name)))
          fail(arg.t, 'Pass a declared, fixed-size buffer to .' + op + '().')
      }
      const name = helper(spec, op, o.t, buffer)
      return { ...o, name, t: { ...o.t, text: name }, args: buffer ? [] : o.args }
    }
    for (const k of Object.keys(o))
      if (!['t', 'file', 'id', 'label'].includes(k)) o[k] = visit(o[k])
    return o
  }
  const output = []
  for (const d of defs) {
    if (d.test !== undefined && !options.tests) continue
    if (d.kind === 'rng') {
      const spec = streams.get(d.id.text)
      output.push({
        ...d,
        kind: 'state',
        ty: 'int',
        x: { kind: 'num', t: d.x.t, type: 'int', value: spec.seed },
      })
    } else output.push(visit(d))
  }
  return { defs: [...output, ...helpers.values()], streams: [...streams.values()], faults }
}
