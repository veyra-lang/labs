import test from 'node:test'
import assert from 'node:assert/strict'
import { transform } from 'esbuild'
import { transformKernels } from '../packages/typescript/index.mjs'

async function execute(source, required = false) {
  if (required) {
    // Make a disabled Wasm path observable. An equivalence test must not
    // silently compare the original JavaScript function with itself.
    const patched = source.replace(
      /(function __vy\d+_fallback[^{]+\{)/g,
      "$1 throw Error('unexpected fallback');",
    )
    assert.notEqual(patched, source)
    source = patched
  }
  const { code } = await transform(source, { loader: 'ts', format: 'esm', target: 'es2022' })
  return import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'))
}

function kernel(
  body,
  {
    n = 4,
    precision = 'js',
    args = 'x: Float32Array, y: Float32Array, a: number',
    prefix = '',
  } = {},
) {
  return `${prefix}// @veyra size=${n}${precision ? ' precision=' + precision : ''}
export function step(${args}): void {
  for (let i: number = 0; i < x.length; ++i) {
    ${body}
  }
}`
}

const cancellation = 'x[i] = (x[i] + 1) - x[i]'
test('only an explicit single-precision marker changes arithmetic; function declarations stay hoisted', async () => {
  for (const [precision, expected] of [
    ['', 0],
    ['f32', 0],
    ['js', 1],
  ]) {
    const source = kernel(cancellation, {
      n: 1,
      precision,
      args: 'x: Float32Array',
      prefix: `#!/usr/bin/env node
'use client'
const x = new Float32Array([33554432])
step(x)
export const result = x[0]
`,
    })
    const result = transformKernels(source, { strict: true })
    assert.equal(result.kernels[0].precision, precision || 'f32')
    assert.ok(result.code.startsWith("#!/usr/bin/env node\n'use client'"))
    assert.doesNotMatch(result.code, /from\s+['"]@veyra-lang/)
    assert.equal((await execute(result.code, true)).result, expected)
    assert.equal((await execute(source)).result, 1)
  }
})

test('JS precision agrees at every store for two array widths, signed zero, non-finite inputs and extreme values', async () => {
  const values = [
    Infinity,
    -Infinity,
    NaN,
    -0,
    0,
    1e-40,
    -1e-40,
    1e33,
    -1e33,
    0.3,
    -1.7,
    -537,
    -1 / 7,
    1 / 31,
    33554432,
    -33554432,
    1e308,
    5e-324,
    Number.MAX_SAFE_INTEGER,
  ]
  const terms = [
    'x[i] + a',
    'x[i] - a',
    'x[i] * a',
    'x[i] / a',
    'x[i] * 0',
    'x[i] + 0',
    '0 - x[i]',
    '-x[i]',
    '-0.0',
    '1/(x[i]+0)',
    'x[i] / -0',
    'Math.abs(x[i])',
    'Math.min(x[i],a)',
    'Math.max(x[i],a)',
    'Math.max(x[i],-0,0)',
    'Math.floor(x[i])',
    'Math.trunc(x[i])',
    'Math.ceil(x[i])',
    'Math.fround(x[i])',
    'Math.sqrt(x[i] + a)',
    'x[i] + a - x[i]',
    'x[i] * a + x[i]',
    'x[i]*1.3e-80+5e-324',
    'x[i] * 1_000.0_5e-1 + .25',
    '5. / +x[i]',
  ]
  for (const View of [Float32Array, Float64Array]) {
    for (const term of terms) {
      const src = kernel('x[i] = ' + term, { n: values.length, args: `x: ${View.name}, a:number` })
      const { code } = transformKernels(src, { strict: true })
      const ref = await execute(src),
        actual = await execute(code, true)
      for (const a of values) {
        const x = new View(values),
          expected = x.slice()
        ref.step(expected, a)
        actual.step(x, a)
        assert.deepEqual(x, expected, View.name + ' · ' + term + ' · a=' + a)
      }
    }
  }
})

test('mixed float widths preserve store order, argument names, scalar order and exact copy sets', async () => {
  const body = `x[i] = (state[i] + p) * $rate
state[i] -= x[i]
x[i] += state[i] / vectors
state[i] *= -0.5
x[i] /= state[i] + .1`
  for (const n of [1, 3, 4, 5, 16, 31, 257]) {
    const source = kernel(body, {
      n,
      args: 'p:number,x:Float32Array,state:Float64Array,$rate:number,vectors:number',
    })
    const { code, kernels } = transformKernels(source, { strict: true })
    const [{ parameters }] = kernels
    assert.deepEqual(
      parameters.filter(x => x.copyIn).map(x => x.name),
      ['state'],
    )
    assert.deepEqual(
      parameters.filter(x => x.copyOut).map(x => x.name),
      ['x', 'state'],
    )
    const ref = await execute(source),
      actual = await execute(code, true)
    const x = new Float32Array(n).fill(777),
      state = Float64Array.from(x, (_, i) => Math.sin(i) * 273.02)
    const a = x.slice(),
      b = state.slice()
    for (let i = 0; i < 12; i++) {
      ref.step(0.001, a, b, 1.3, 1 / 3)
      actual.step(0.001, x, state, 1.3, 1 / 3)
      assert.deepEqual(x, a)
      assert.deepEqual(state, b)
    }
  }
})

test('ordinary JavaScript handles unsupported runtime inputs without extra reads or conversions', async () => {
  const src = kernel('x[i] += a', { args: 'x: Float32Array, a: number', precision: 'f32' })
  const result = transformKernels(src, { strict: true })
  const { step } = await execute(result.code)
  const target = new Float32Array(4)
  let reads = 0,
    coercions = 0
  const proxy = new Proxy(target, {
    get(obj, key) {
      if (key === 'length') reads++
      return Reflect.get(obj, key, obj)
    },
  })
  step(proxy, 3)
  assert.equal(reads, 5)
  assert.deepEqual([...target], [3, 3, 3, 3])
  step(target, { valueOf: () => ++coercions })
  assert.equal(coercions, 4)
  assert.deepEqual([...target], [4, 5, 6, 7])
  step(target, '1')
  assert.deepEqual([...target], [41, 51, 61, 71])
  let lengths = 0
  const custom = new Float32Array(4)
  Object.defineProperties(custom, {
    length: {
      get() {
        lengths++
        return 2
      },
    },
    buffer: {
      get() {
        throw Error('The original loop would not read .buffer')
      },
    },
    set: {
      get() {
        throw Error('The original loop would not call .set')
      },
    },
  })
  step(custom, 5)
  assert.equal(lengths, 3)
  assert.deepEqual([...custom], [5, 5, 0, 0])
  const detached = new Float32Array(4)
  structuredClone(detached.buffer, { transfer: [detached.buffer] })
  assert.doesNotThrow(() => step(detached, 2))
})

test('aliases, wrong lengths, subclasses, shared storage and a missing Wasm runtime use the original body', async () => {
  const { code } = transformKernels(
    kernel(cancellation, { args: 'x:Float32Array,y:Float32Array', precision: 'f32' }),
    { strict: true },
  )
  const { step } = await execute(code)
  class Derived extends Float32Array {}
  const ordinary = () => new Float32Array(4).fill(33554432)
  for (const pair of [
    [new Float32Array(3), ordinary()],
    [new Derived(4), ordinary()],
    [new Float32Array(new SharedArrayBuffer(16)), ordinary()],
    [new Float64Array(4), ordinary()],
    [ordinary(), new Float32Array(2)],
  ]) {
    const [x, y] = pair
    x.fill(33554432)
    step(x, y)
    assert.equal(x[0], 1)
  }
  const alias = ordinary()
  step(alias, alias)
  assert.equal(alias[0], 1)
  // Simulate a host without WebAssembly, without mutating process globals.
  const plain = await execute(
    'const isolated={...globalThis,ArrayBuffer,Object,Symbol,Float32Array,Uint8Array,atob,WebAssembly:undefined}\n' +
      code.replaceAll('globalThis', 'isolated'),
  )
  const sample = ordinary()
  plain.step(sample, ordinary())
  assert.equal(sample[0], 1)
})

test('captured or shadowed names, invalid markers and unsupported syntax are explicit fallbacks', async () => {
  const cases = [
    kernel('x[i]=Math.max(x[i], y[i])', {
      prefix: 'const Math = {max:(a:number,b:number)=>a-b}\n',
    }),
    kernel('x[i]=_1', { prefix: 'const _1 = 57\n' }),
    kernel('x[i]=y[i]', { prefix: 'const n = 1 ' }),
    kernel('x[i]=y[i]', { prefix: 'const globalThis = {}\n' }),
    kernel('x[i]=y[i]', { prefix: 'const __vyAlias = 1\n' }),
    kernel('x[i] = y[i+1]'),
    kernel('x[i] = Math.round(y[i])'),
    kernel('x[i] = Math.max()'),
    kernel('x[i] = Math.abs(y[i],x[i])'),
    kernel('x[i] = Number(y[i])'),
    kernel('x[i] = Math.max(y[i], x[i]=1)'),
    kernel('x[i] += x[i]', { args: 'x:Float64Array', precision: 'f32' }),
    kernel('x[i] = y[i]', { precision: 'unknown' }),
    kernel('x[i] = y[i]', { n: 0 }),
    kernel('x[i] = y[i]', { n: 4_194_305 }),
    kernel('x[i] = y[i]').replace('++i', 'i\n++'),
    'namespace Nested {\n' + kernel('x[i]=0') + '\n}',
  ]
  for (const source of cases) {
    const result = transformKernels(source)
    assert.equal(result.code, source)
    assert.equal(result.kernels.length, 0)
    assert.equal(result.skipped.length, 1)
    assert.ok(result.skipped[0].reason)
    assert.throws(() => transformKernels(source, { strict: true }), SyntaxError)
  }
  for (const [index, answer] of [
    [0, 5],
    [1, 57],
  ]) {
    const { step } = await execute(transformKernels(cases[index]).code)
    const x = Float32Array.of(7, 7, 7, 7)
    step(x, new Float32Array(4).fill(2), 0)
    assert.equal(x[0], answer)
  }
})

test('UTF-16 offsets preserve the BOM, Unicode comments and every JavaScript line terminator', async () => {
  for (const newline of ['\n', '\r', '\r\n', '\u2028', '\u2029']) {
    const source = kernel('x[i]=2\ny[i]+=x[i]', { prefix: '\ufeff// αβγδεζ 🎻\n' }).replaceAll(
      '\n',
      newline,
    )
    const result = transformKernels(source, { strict: true })
    assert.equal(result.kernels.length, 1)
    assert.ok(result.code.startsWith('\ufeff// αβγδεζ 🎻' + newline))
    const { step } = await execute(result.code, true)
    const x = new Float32Array(4),
      y = x.slice()
    step(x, y, 0)
    assert.equal(y[0], 2)
  }
})
