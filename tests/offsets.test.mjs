import { test } from 'node:test'
import assert from 'node:assert/strict'
import { load } from '../src/index.mjs'
import { load as loadReference } from './reference/index.mjs'
import { pair } from './reference/pair.mjs'
import { compileC as referenceC } from './reference/native.mjs'
import { compileC } from '../src/native.mjs'
import { offsetCases, foldedCases, supply } from '../bench/compile/offset-cases.mjs'

const keys = ['f32x4-offsets', 'f64x2-offsets', 'parallel-rows']
const selected = artifact => artifact.manifest.optimizations.find(o => keys.includes(o.kind))
test('windowed dot products preserve each sum, its final local, and neighbouring cells', () => {
  for (const { source, reference, kind } of [...offsetCases(), ...foldedCases(true)]) {
    const { current: fast, reference: historical, compare } = pair(source)
    const scalar = load(source, { optimize: false })
    assert.equal(selected(historical)?.kind, kind, source)
    assert.equal(selected(fast)?.kind, kind, source)
    assert.equal(selected(compileC(source, { library: true }))?.kind, kind, source)
    assert.equal(selected(referenceC(source, { library: true }))?.kind, kind, source)
    assert.ok(
      fast.manifest.optimizations.some(o => o.kind === 'proved-bounds'),
      source,
    )
    assert.ok(
      compileC(source, { library: true }).manifest.optimizations.some(
        o => o.kind === 'proved-bounds',
      ),
      source,
    )
    for (let i = 0; i < 16; i++) {
      const { a, b, out } = fast.arrays
      supply(a, i, 908)
      supply(b, i, 37)
      out.fill(-99)
      const check = { a: a.slice(), b: b.slice(), out: out.slice() }
      for (const k of Object.keys(check)) scalar.arrays[k].set(check[k])
      const value = reference(check)
      assert.equal(scalar.call('run'), value)
      assert.equal(compare('run'), value, source)
      for (const k of Object.keys(check)) assert.deepEqual(fast.arrays[k], check[k], source)
    }
  }
})
test('overlapping writes, side effects, out-of-bounds inputs, early returns and short rows decline grouping', () => {
  const base = offsetCases().find(p => p.mode === 'lag' && p.ty === 'real').source
  const side = 'state hits = 0\nfn touch(x: real) -> real { hits += 1 return x }\n'
  for (const src of [
    base.replace('out[lag]', 'a[lag]'),
    base.replace('a[i - lag]', 'b[i - lag]').replace('out[lag]', 'b[lag]'),
    base.replace('acc +=', 'if i == 2 { break } acc +='),
    base.replace('acc +=', 'if i == 2 { continue } acc +='),
    base.replace('acc +=', 'let lag=i acc +='),
    base.replace('acc +=', 'acc += a[2] acc +='),
    base.replace('out: real[6]', 'out: real[1]'),
    base.replace('a: real[193]', 'a: real[192]'),
    base.replace('acc +=', 'if i == 2 { return acc } acc +='),
    side + base.replace('total -= acc', 'total -= touch(acc)'),
    base.replace('acc +=', 'acc -='),
    base.replace('acc +=', 'acc += 1.0 acc +='),
    base.replace('i - lag', 'lag - i'),
    base.replace('i - lag', 'i - lag - 1'),
    base.replace('lag..193', 'lag..9'),
    base.replace('1..5', '1..2'),
  ]) {
    assert.notEqual(src, base)
    const fast = load(src),
      scalar = load(src, { optimize: false })
    assert(!selected(loadReference(src)), src)
    assert(!selected(referenceC(src, { library: true })), src)
    assert(!selected(fast), src)
    assert(!selected(compileC(src, { library: true })), src)
    for (const vm of [fast, scalar]) {
      supply(vm.arrays.a, 6, 45)
      supply(vm.arrays.b, 4, 22)
    }
    const run = vm => {
      try {
        return vm.call('run')
      } catch (e) {
        if (!(e instanceof WebAssembly.RuntimeError)) throw e
        return 'trap'
      }
    }
    assert.equal(run(fast), run(scalar), src)
    assert.deepEqual(fast.arrays, scalar.arrays)
    assert.equal(fast.exports.hits?.value, scalar.exports.hits?.value)
  }
})
test('size, fuel and debugger keep the ordinary loop and its budget', () => {
  const { source } = offsetCases().find(p => p.mode === 'window')
  for (const option of [{ debug: true }, { simd: false }, { optimize: 'size' }, { fuel: 30 }]) {
    const machine = load(source, option)
    assert(!selected(loadReference(source, option)))
    assert(!selected(machine))
    if (option.fuel) assert.throws(() => machine.call('run'), WebAssembly.RuntimeError)
  }
  for (const option of [{ simd: false }, { optimize: 'size' }, { budget: 30 }]) {
    for (const emit of [referenceC, compileC])
      assert(!selected(emit(source, { library: true, ...option })))
  }
})
