import test from 'node:test'
import assert from 'node:assert/strict'
import { compile, load, supportsSIMD } from '../src/index.mjs'

test('signed byte products agree with scalar multiplication including tails, overlap, and unaligned reads', () => {
  let bits = 3387
  const next = () => (bits = (Math.imul(bits, 1664525) + 1013904223) | 0) >>> 24
  const signed = x => (x ^ 128) - 128
  for (const n of [
    ...Array.from({ length: 68 }, (_, i) => i + 1),
    127,
    128,
    255,
    256,
    257,
    704,
    1024,
    3072,
    4095,
  ]) {
    const source = `
    buffer a:byte[${n + 8}] buffer b:byte[${n}]
    pub fn all(k:int)->int=dotI8(a,k,b)
    pub fn same(k:int)->int=dotI8(a,k,a,0,${n})
    pub fn reverse(k:int)->int=b |> dotI8(0,a,k,${n})`
    const a = Uint8Array.from({ length: n + 8 }, next)
    const b = Uint8Array.from({ length: n }, next)
    for (const simd of supportsSIMD() ? [true, false] : [false]) {
      const vm = load(source, { simd })
      vm.arrays.a.set(a)
      vm.arrays.b.set(b)
      assert.equal(
        vm.manifest.optimizations.some(o => o.kind === 'packed-dot-i8'),
        n >= 8 && simd,
      )
      for (let k = 0; k <= 8; k++) {
        const sum = other =>
          a.slice(k, k + n).reduce((s, v, j) => (s + signed(v) * signed(other[j])) | 0, 0)
        assert.equal(vm.call('all', k), sum(b))
        assert.equal(vm.call('same', k), sum(a))
        assert.equal(vm.call('reverse', k), sum(b))
      }
      for (const i of [-2147483648, -1, 9, 2147483647])
        assert.throws(() => vm.call('all', i), WebAssembly.RuntimeError)
    }
  }
})

test('packed products require byte buffers, a positive constant extent and valid slices', () => {
  const text = 'buffer a:byte[7] buffer b:byte[8] buffer c:int[7] buffer d:real[7] '
  for (const expr of [
    'dotI8(a,b)',
    'dotI8(c,c)',
    'dotI8(d,d)',
    'dotI8(a,0,b)',
    'dot(a,a)',
    'dotI8(a,0,b,2,7)',
    'dotI8(a,0,b,0,0)',
    'dotI8(a,0,b,0,x)',
    'dotI8(a,0,a,0)',
    'dotI8(a,0,a,-1,3)',
  ]) {
    assert.throws(() => compile(text + 'fn f(x:int)->int=int(' + expr + ')'), SyntaxError, expr)
  }
  for (const opts of [{}, { simd: false }, { debug: true }]) {
    const instance = load('buffer a:byte[]=[-128;262145] pub fn product()->int=dotI8(a,a)', opts)
    assert.equal(instance.call('product'), 16384)
  }
})

test('left and right offsets run once; short-circuiting skips both and the budget debit', () => {
  const source = `
  state calls=0
  buffer a:byte[]=[-1;98]
  fn next()->int{calls+=1 return calls}
  pub fn row()->int=dotI8(a,next(),a,next(),96)
  pub fn skip()->bool=true || dotI8(a,next(),a,next(),96)==97`
  const vm = load(source, { fuel: 10 })
  assert.equal(vm.call('skip'), true)
  assert.equal(vm.exports.calls.value, 0)
  assert.equal(vm.call('row'), 96)
  assert.equal(vm.exports.calls.value, 2)
  assert.equal(vm.exports.$fuel.value, 0)
})

test('a short row dot keeps the four floating-point lanes, including every tail length', () => {
  for (const n of [
    4, 5, 6, 7, 9, 15, 16, 17, 28, 30, 31, 32, 39, 42, 44, 55, 61, 72, 81, 127, 253, 511, 2050,
  ]) {
    const source = `buffer a:real[${n + 3}] buffer b:real[${n}]
    pub fn row(i:int)->real=dot(a,i,b)`
    const reference = load(source, { simd: false })
    const optimized = load(source, { simd: true })
    for (const vm of [reference, optimized]) {
      for (let i = 0; i < vm.arrays.a.length; i++)
        vm.arrays.a[i] = Math.sin(i) * 10 ** ((i % 7) - 3)
      for (let i = 0; i < n; i++) vm.arrays.b[i] = Math.cos(i) * (-1) ** i
    }
    for (let i = 0; i < 4; i++) assert.equal(optimized.call('row', i), reference.call('row', i))
    assert.ok(optimized.manifest.optimizations.some(v => v.kind === 'f32x4-dot'))
  }
})
