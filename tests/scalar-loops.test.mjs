// Compare transformed loops to both a slow implementation and independent
// arithmetic. Exercise the exact values at which a 32-bit shortcut overflows.
import test from 'node:test'
import assert from 'node:assert/strict'
import { compile, instantiate, load } from '../src/index.mjs'
import { pair } from './reference/pair.mjs'
import { load as loadReference } from './reference/index.mjs'

const modes = vm => vm.manifest.optimizations.map(s => s.kind)
const wrap = n => Number(BigInt.asIntN(32, n))
const min = -2147483648,
  max = 2147483647
const edges = [min, min + 1, -65537, -1, 0, 1, 2, 65535, 65536, 65537, max - 1, max]

function sequence(advance, change, rule, factor) {
  const update = 'k ' + change + '= amount'
  const add = 'sum ' + rule + '= ' + factor
  return `state last = 0
pub fn series(n:int, start:int, amount:int, weight:int, initial:int)->int {
    var k=start
    var sum=initial
    for i in 0..n {
        ${advance ? update : add}
        ${advance ? add : update}
    }
    last=k
    return sum
}`
}

test('integer series preserves 32-bit wrap and the last value in both statement orders', () => {
  let seed = 12345678
  const next = () => (seed = (Math.imul(seed, 1664525) + 1013904223) | 0)
  for (const advance of [true, false])
    for (const change of ['+', '-'])
      for (const rule of ['+', '-'])
        for (const factor of ['k', 'k * weight', 'weight * k']) {
          const source = sequence(advance, change, rule, factor)
          const vm = load(source)
          assert(modes(vm).includes('integer-series'), source)
          const scalar = load(source, { optimize: false })
          for (let index = 0; index < 192; index++) {
            const start = next(),
              amount = next(),
              weight = next(),
              initial = next()
            const n = index < edges.length ? edges[index] : index % 2 ? next() : index
            const length = BigInt(Math.max(0, n))
            const step = BigInt(amount) * (change === '+' ? 1n : -1n)
            const total =
              length * BigInt(start) + (step * length * (length + (advance ? 1n : -1n))) / 2n
            const expected = wrap(
              BigInt(initial) +
                total * (rule === '+' ? 1n : -1n) * BigInt(factor === 'k' ? 1 : weight),
            )
            const args = [n, start, amount, weight, initial]
            assert.equal(vm.call('series', ...args), expected)
            assert.equal(vm.exports.last.value, wrap(BigInt(start) + length * step))
            if (n < 1000) {
              assert.equal(scalar.call('series', ...args), expected)
              assert.equal(scalar.exports.last.value, vm.exports.last.value)
            }
          }
        }
})

test('inexact, changing, dependent, hazardous or observable loops keep their semantics', () => {
  const base = sequence(false, '+', '+', 'k * weight')
  const shifted = base.replace('0..n', '1..n')
  const changes = [
    base.replace('k * weight', 'k * i'),
    base.replace('k * weight', 'k * sum'),
    base.replace('k * weight', 'k * k'),
    base.replace('k += amount', 'k += sum'),
    base.replace('k += amount', 'k += k'),
    base.replace('k += amount', 'k += i'),
    base.replace('k * weight', 'k * (weight / amount)'),
    shifted,
    base.replace('0..n', '0..=n'),
    base.replace('k += amount', 'last += amount'),
    base.replace('sum +=', 'if i == 2 { break } sum +='),
    base.replace('sum +=', 'if i == 2 { continue } sum +='),
    base.replace('k * weight', 'k * inc()') + '\nfn inc()->int {last+=1 return last}',
  ]
  for (const s of changes) {
    const a = load(s),
      b = load(s, { optimize: false })
    const historical = loadReference(s)
    assert(!modes(historical).includes('integer-series'), s)
    assert.equal(modes(a).includes('integer-series'), s === shifted, s)
    for (const n of [-1, 0, 1, 8, 105]) {
      const args = [n, 7, 3, 4, 0]
      const value = b.call('series', ...args)
      assert.equal(a.call('series', ...args), value, s)
      assert.equal(historical.call('series', ...args), value, s)
      assert.equal(historical.exports.last.value, b.exports.last.value, s)
      assert.equal(a.exports.last.value, b.exports.last.value)
    }
  }
  const trap = load(changes[6])
  assert.equal(trap.call('series', 0, 1, 0, 1, 0), 0)
  assert.throws(() => trap.call('series', 1, 1, 0, 1, 0), WebAssembly.RuntimeError)
  for (const ty of ['real', 'double']) {
    const vm = load(`pub fn main(n:int,x:${ty})->${ty}{
    var y=x
    var total=x
    for i in 0..n { total+=y y+=x }
    return total
   }`)
    assert(!modes(vm).includes('integer-series'))
  }
})

function neighbours(type, guard, step = 0) {
  const elem = type === 'byte' ? 'int' : type
  const tol = type === 'double' ? '0.5f64' : '0.5'
  const when = guard.replaceAll('@', tol)
  return `buffer samples: ${type}[33]
pub fn main() -> int {
    var total=0
    for i in ${step}..32 {
        let x: ${elem} = samples[i] - samples[i + 1]
        if ${when} {
            total += i + 1
        }
    }
    return total
}`
}
test('a range of neighbouring reads reuses only proven in-bounds loads', () => {
  for (const type of ['int', 'byte', 'double', 'real'])
    for (const start of [0, 5]) {
      const src = neighbours(type, 'x > 0', start)
      const { current: vm, reference, compare } = pair(src, { simd: false })
      const vector = load(src),
        ref = load(src, { optimize: false })
      assert(modes(reference).includes('adjacent-loads'), type)
      assert(modes(vm).includes('proved-bounds'), type)
      if (type === 'int' || type === 'byte') assert(modes(vector).includes('i32x4-reduction'), type)
      for (let seed = 7; seed < 51; seed++) {
        const a = vm.arrays.samples
        for (let i = 0; i < a.length; i++) a[i] = Math.imul(i * seed + 617, 1566083941)
        ref.arrays.samples.set(a)
        vector.arrays.samples.set(a)
        const expected = ref.call('main')
        assert.equal(compare('main'), expected)
        assert.equal(vector.call('main'), expected)
        assert.deepEqual(vector.arrays.samples, ref.arrays.samples)
        assert.deepEqual(vm.arrays.samples, ref.arrays.samples)
      }
    }
})
test('symmetric bounds keep open and closed endpoints, infinities, signed zero and NaN', () => {
  const cases = [
    'x > -@ && x < @',
    'x <= @ && x >= -@',
    'x < @ && x >= -@',
    'x > -@ && x <= @',
    'x >= @ && x <= @',
  ]
  for (const type of ['real', 'double']) {
    for (const [index, condition] of cases.entries()) {
      const src = neighbours(type, condition)
      const vm = load(src),
        ref = load(src, { optimize: false })
      if (index >= 2) assert(!modes(vm).includes('symmetric-bounds'))
      else assert(modes(vm).includes('symmetric-bounds'), src)
      const values = [
        -0,
        +0,
        Infinity,
        -Infinity,
        NaN,
        -0.5,
        0.5,
        0.5 + 2 ** -23,
        -0.5 + 2 ** -23,
        0.499,
        1,
        -1,
        Number.MIN_VALUE,
      ]
      for (const x of values)
        for (const y of values) {
          const input = vm.arrays.samples
          input.fill(0)
          input[0] = x
          input[1] = y
          input[31] = y
          input[32] = x
          ref.arrays.samples.set(input)
          assert.equal(vm.call('main'), ref.call('main'))
        }
    }
  }
})
test('debug, size, metering and disabled optimisations do not collapse source steps', () => {
  const src =
    sequence(true, '+', '-', 'weight * k') + '\n' + neighbours('real', 'x <= @ && x >= -@')
  for (const options of [
    { debug: true },
    { fuel: 30 },
    { optimize: 'size' },
    { optimize: false },
  ]) {
    const vm = instantiate(compile(src, options))
    for (const k of ['adjacent-loads', 'integer-series', 'symmetric-bounds'])
      assert(!modes(vm).includes(k), k)
    if (options.fuel) assert.throws(() => vm.call('series', max, 0, 1, 1, 0))
  }
})

test('conditional loads, writes, dynamic indices and helpers retain traps and state', () => {
  const src = neighbours('int', 'x > 0')
  const examples = [
    src.replace('let x:', 'samples[i+1]=i let x:'),
    src.replace('let x:', 'if i==8 {continue} let x:'),
    src.replace('let x:', 'if i==8 {break} let x:'),
    src.replace('let x:', 'touch(i) let x:') + '\nfn touch(i:int){samples[i+1]=i}',
    src.replace('samples[i + 1]', 'samples[total]'),
    src.replace('0..32', '0..33'),
  ]
  for (const s of examples) {
    const a = load(s),
      b = load(s, { optimize: false })
    assert(!modes(a).includes('adjacent-loads'), s)
    const fill = Array.from({ length: 33 }, (_, i) => 121 - i * i)
    a.arrays.samples.set(fill)
    b.arrays.samples.set(fill)
    const call = vm => {
      try {
        return vm.call('main')
      } catch (e) {
        if (e instanceof WebAssembly.RuntimeError) return 'trap'
        throw e
      }
    }
    assert.equal(call(a), call(b), s)
    assert.deepEqual(a.arrays.samples, b.arrays.samples)
  }
})

test('ordered blocks preserve floating-point sums, signed zero, non-finite inputs and cancellation', () => {
  const values = [
    0,
    -0,
    NaN,
    Number.MIN_VALUE,
    -Number.MIN_VALUE,
    -Infinity,
    Infinity,
    Number.MAX_VALUE,
    -Number.MAX_VALUE,
    0.1,
    0.9,
    -2,
  ]
  for (const length of [256, 260, 512, 1024]) {
    for (const expression of [
      'max(0.0f64, min(1.0f64, x[i] * 1.8f64 - 0.4f64))',
      'min(x[i] * 1.0f64, 0.0f64)',
      'max(x[i] * 1.0f64, -0.0f64)',
      'min(-0.0f64, x[i] / 1.0f64)',
      'max(0.0f64, x[i] * 1.0f64)',
      'min(1.0f64, x[i])',
    ]) {
      const src = `buffer x: double[${length}]
state end = 0.0f64
pub fn main() -> double {
  var sum = 0.0f64
  var v = 0.0f64
  for i in 0..${length} {
    v = ${expression}
    sum += v
  }
  end = v
  return sum
}`
      const fast = load(src),
        scalar = load(src, { optimize: false }),
        small = load(src, { optimize: 'size' })
      assert(modes(fast).includes('ordered-blocks'), src)
      assert(!modes(small).includes('ordered-blocks'))
      const input = scalar.arrays.x
      for (const last of values) {
        for (let i = 0; i < length - 1; i++) input[i] = Math.sin(i * 1.1) * i
        input[length - 1] = last
        const result = scalar.call('main')
        for (const candidate of [fast, small]) {
          candidate.arrays.x.set(input)
          assert(Object.is(candidate.call('main'), result))
          assert(Object.is(candidate.exports.end.value, scalar.exports.end.value))
        }
      }
    }
  }
})

test('independent prefix stores retain both histories in order', () => {
  const src = `buffer a: int[65]
buffer b: int[65]
pub fn main(seed: int) -> int {
    a[0] = seed
    b[0] = seed * seed
    for i in 1..65 {
        a[i] = a[i - 1] + i
        b[i] = b[i - 1] - a[i]
    }
    return b[64]
}`
  for (const [text, expected] of [
    [src, 2],
    [src.replace('b[i] = b[i - 1]', 'a[i] = b[i - 1]'), 0],
  ]) {
    const { current: vm, reference, compare } = pair(text)
    const ref = load(text, { optimize: false })
    assert.equal(
      reference.manifest.optimizations.find(o => o.kind === 'forward-stores')?.size ?? 0,
      expected,
    )
    assert.equal(modes(vm).includes('forward-stores'), expected !== 0)
    for (const value of edges) {
      assert.equal(compare('main', value), ref.call('main', value))
      assert.deepEqual(vm.arrays.a, ref.arrays.a)
      assert.deepEqual(vm.arrays.b, ref.arrays.b)
    }
  }
})
