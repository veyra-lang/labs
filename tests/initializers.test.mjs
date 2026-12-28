import test from 'node:test'
import assert from 'node:assert/strict'
import { compile, format, load, instantiate } from '../src/index.mjs'
import { readFileSync as file } from 'node:fs'

const source = file('compiler/check/initializers.vey', 'utf8')

test('initializers are part of the module, including a million repeated doubles', () => {
  for (const options of [{}, { optimize: false }, { debug: true }, { tests: true }]) {
    const artifact = compile(source, options)
    assert.equal(artifact.engine, 'veyrac')
    const a = instantiate(artifact),
      b = instantiate(artifact)
    assert.equal(a.arrays.numbers[999999], -3.25)
    assert.ok(Object.is(a.arrays.precise[2], -0))
    assert.deepEqual([...a.arrays.amount], [1, 1.5, 3])
    assert.deepEqual([...a.arrays.order], [4, 5, 6, 7])
    assert.equal(a.call('main'), 271)
    a.call('change')
    assert.notEqual(a.call('main'), 271)
    assert.equal(b.call('main'), 271)
    for (const item of artifact.manifest.tests ?? []) instantiate(artifact).call(item.name)
  }
  const { bytes } = compile(source, { metadata: false })
  assert.ok(bytes.length < 4000, String(bytes.length))
  const e = new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports
  assert.equal(e.main(), 271)
  e.change()
  assert.notEqual(e.main(), 271)
})

test('literal types, shape and numeric errors are diagnosed at compile time', () => {
  for (const [decl, code] of [
    ['buffer a = [true, 3]', 'V2601'],
    ['buffer a: int[] = [1.5]', 'V2601'],
    ['buffer a: int[2] = [8]', 'V2602'],
    ['buffer a: real[4] = [3; 5]', 'V2602'],
    ['buffer a = []', 'V2603'],
    ['buffer a: bool[]', 'V2603'],
    ['state value=4 buffer a=[value]', 'V2604'],
    ['buffer a=[7; 0]', 'V2605'],
    ['buffer a=[7; -1]', 'V2605'],
    ['buffer a=[7; 10] fn f() {a.fill(2, 0, 11)}', 'V2606'],
    ['buffer a=[7; 10] fn f() {a.fill(2, 1, 0)}', 'V2606'],
    ['buffer a=[7; 10] fn f() {a.fill(2, -1)}', 'V2606'],
    ['buffer a=[7; 10] fn f() {a.fill()}', 'V2607'],
    ['buffer a=[7; 10] fn f() {a.fill(1,2,3,4)}', 'V2607'],
    ['buffer a: double[] = [0; 999999999]', 'V8013'],
  ])
    assert.throws(() => compile(decl), { code }, decl)
  for (const decl of [
    'buffer x=[0;2] fn f() {x.fill(false)}',
    'buffer x=[1.0;2] fn f() {x.fill(10, .1)}',
    'buffer x=[0;2] fn f() -> int = x.fill(1)',
    'buffer x=[0;2] kernel fn f(){x.fill(1)}',
    'buffer x=[0;2] flow f(){x.fill(1)}',
    'buffer x=[0;2] fn f(){x.fill(1, ,2)}',
    'buffer x=[1,;2]',
    'buffer x=[1; 3, 5]',
    'buffer x=[1; 3.5]',
  ])
    assert.throws(() => compile(decl), undefined, decl)
})

test('typed fill evaluates arguments once and never touches memory outside its range', () => {
  const script = `buffer fence = [937;9]
buffer pixels:byte[] = [0; 257]
buffer flags = [false; 257]
buffer wide = [-1.0f64;257]
buffer medium = [3.0;257]
buffer keys = [0;257]
buffer more = [15;9]
pub fn set(n:int, first:int, end:int) {
    pixels.fill(n,first,end)
    flags.fill(n != 0,first,end)
    wide.fill(double(n) / 8.0,first,end)
    medium.fill(real(n) * 1.5,first,end)
    keys.fill(n,first,end)
}`
  for (const options of [{}, { optimize: false }, { debug: true }]) {
    const vm = load(script, options)
    const { arrays: x } = vm
    const copy = Object.fromEntries(Object.entries(x).map(([k, a]) => [k, a.slice()]))
    let rand = 121
    const next = () => (rand = (Math.imul(rand, 1664525) + 1013904223) | 0)
    for (let i = 0; i < 1000; i++) {
      const n = i % 17 ? next() : 0
      const first = (next() >>> 0) % 258
      const end = first + ((next() >>> 0) % (258 - first))
      vm.call('set', n, first, end)
      copy.pixels.fill(n, first, end)
      copy.flags.fill(+(n !== 0), first, end)
      copy.keys.fill(n, first, end)
      copy.wide.fill(n / 8, first, end)
      copy.medium.fill(Math.fround(n) * 1.5, first, end)
      for (const [k, a] of Object.entries(x)) assert.deepEqual(a, copy[k])
    }
    for (const [a, b] of [
      [-1, 2],
      [0, 258],
      [2147483647, -1],
      [4, 2],
      [-2147483648, 0],
    ]) {
      assert.throws(
        () => vm.call('set', 7, a, b),
        options.debug
          ? { code: 'V3001', start: a, end: b, length: 257, buffer: 'pixels' }
          : WebAssembly.RuntimeError,
      )
      for (const [k, xs] of Object.entries(x)) assert.deepEqual(xs, copy[k])
    }
  }
})

test('only written cells consume fuel, before the first write', () => {
  const text = 'buffer data=[4; 17] pub fn change(n:int) { data.fill(22,0,n) }'
  for (const debug of [false, true]) {
    const short = load(text, { debug, fuel: 17 })
    assert.throws(
      () => short.call('change', 17),
      debug ? { code: 'V3004' } : WebAssembly.RuntimeError,
    )
    assert.equal(short.exports.$fuel.value, 0)
    assert.ok(short.arrays.data.every(x => x === 4))
    const exact = load(text, { debug, fuel: 18 })
    exact.call('change', 17)
    assert.equal(exact.exports.$fuel.value, 0)
    assert.ok(exact.arrays.data.every(x => x === 22))
  }
})

test('the formatter keeps literals, comments and fills executable', () => {
  const raw =
    'buffer a=[1,2,/*end*/3,]\\nbuffer b:byte[]=[255;3]\\npub fn main()->int{a.fill(9,1,2) return a[1]+b[0]}'.replaceAll(
      '\\n',
      '\n',
    )
  const result = format(raw)
  assert.equal(format(result), result)
  assert.match(result, /a = \[1, 2,/)
  assert.equal(load(result).call('main'), 264)
})
