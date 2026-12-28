import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compile, load } from '../src/index.mjs'
import { load as reference } from './reference/index.mjs'
import { compileC as referenceC } from './reference/native.mjs'
import { compileC } from '../src/native.mjs'

const has = (vm, kind) => vm.manifest.optimizations.some(o => o.kind === kind)
const seeds = [-2147483648, -99, -3, -1, ...Array.from({ length: 64 }, (_, i) => i), 2147483647]

function check(src, tag, expect = true, options = {}, current = expect) {
  const ref = load(src, { optimize: false })
  const oracle = reference(src, options)
  const vm = load(src, options)
  assert.equal(has(oracle, tag), expect, src)
  assert.equal(has(vm, tag), current, src)
  const run = (runtime, seed) => {
    try {
      return runtime.call('main', seed)
    } catch (e) {
      if (!(e instanceof WebAssembly.RuntimeError)) throw e
      return 'trapped'
    }
  }
  for (const seed of seeds) {
    for (const [name, a] of Object.entries(ref.arrays)) {
      for (let i = 0; i < a.length; i++) a[i] = Math.imul(seed + i, 987654313) >>> 26
      a[a.length - 1] = -9
      vm.arrays[name].set(a)
      oracle.arrays[name].set(a)
    }
    const result = run(ref, seed)
    for (const candidate of [vm, oracle]) {
      assert.equal(run(candidate, seed), result, src)
      assert.deepEqual(
        new Uint8Array(candidate.exports.memory.buffer),
        new Uint8Array(ref.exports.memory.buffer),
        src,
      )
      for (const g of ref.manifest.globals)
        assert.equal(candidate.exports[g.name].value, ref.exports[g.name].value, src)
    }
  }
}

const sample = `buffer data: int[29]
buffer marks: int[29]
pub fn main(n: int) -> int {
  var step = 1 + (n & 7)
  var cursor = 0
  var saved = 0
  for i in step..29 {
    saved = data[i]
    cursor = i
    while cursor >= step && marks[cursor - step] < n {
      data[cursor] = cursor + 11
      cursor -= step
    }
    data[cursor] = saved
  }
  return cursor + saved
}`

test('only an unchanged cell can skip a zero-trip writeback', () => {
  const same = sample.replace('marks[cursor - step] < n', 'data[cursor - step] > saved')
  for (const src of [
    sample,
    same,
    same.replace('step..29', 'step..=28'),
    same.replace('step..29', 'step..(n & 15)'),
    same
      .replace('step..29', '2..29')
      .replace('>= step', '> 0')
      .replaceAll('- step', '- 1')
      .replace('-= step', '-= 1'),
    sample.replace('saved = data[i]', 'let v = data[i]').replace('= saved', '= v'),
  ]) {
    check(src, 'guarded-store')
    check(src, 'guarded-store', true, { simd: false }, false)
  }
  for (const src of [
    sample.replace('cursor = i', 'cursor = i - 1'),
    sample.replace('cursor >= step', 'cursor > step'),
    sample.replace('data[i]', 'marks[i]'),
    sample.replace('data[i]', 'data[i - 1]'),
    sample.replace('= saved', '+= saved'),
    sample.replace('= saved', '= n'),
    sample.replace('data[cursor] = saved', 'data[cursor + 1] = saved'),
    sample.replace('cursor -= step', 'cursor -= step step += 1'),
    sample.replace('cursor -= step', 'if n == 7 { break } cursor -= step'),
    sample.replace('cursor -= step', 'cursor -= step continue'),
    sample.replace('cursor = i', 'cursor = i data[i] = -1'),
    sample.replace('data[i]', 'data[n]'),
    sample
      .replace('cursor = i', 'saved = i')
      .replace('cursor >= step', 'saved >= step')
      .replace('cursor -= step', 'saved -= step')
      .replace('data[cursor] = saved', 'data[saved] = saved'),
  ])
    check(src, 'guarded-store', false)
})

const walk = `buffer list: int[16]
buffer found: int[16]
pub fn main(key: int) -> int {
  var i = key & 15
  var count = 0
  while list[i] >= 0 && list[i] != key {
    i = (i + 3) & 15
    count += 1
  }
  found[i] = key
  return count
}`

test('paired cell comparisons preserve early exits, wraparound and traps', () => {
  for (const src of [
    walk,
    walk.replace('list[i] != key', 'list[i] < key'),
    walk.replace('count += 1', 'count += 1 / list[i]'),
  ]) {
    check(src, 'paired-guard')
    check(src, 'paired-guard', true, { simd: false })
  }
  for (const src of [
    walk.replace('list[i] != key', 'found[i] != key'),
    walk.replace('list[i] != key', 'list[i + 1] != key'),
    walk.replace('count += 1', 'if i == 2 { break } count += 1'),
    walk.replace('count += 1', 'if i == 2 { continue } count += 1'),
    walk.replace('count += 1', 'found[i] = key'),
    walk.replace('key & 15', 'key'),
  ])
    check(src, 'paired-guard', false)
})

test('keep instrumentation intact and use only compact scalar guards in size builds', () => {
  for (const [src, tag] of [
    [sample, 'guarded-store'],
    [walk, 'paired-guard'],
  ]) {
    for (const options of [
      { debug: true },
      { optimize: false },
      { optimize: 'size' },
      { fuel: 4000 },
    ]) {
      assert(!has(reference(src, options), tag))
      const compactPair = options.optimize === 'size' && tag === 'paired-guard'
      assert.equal(has(load(src, options), tag), compactPair)
    }
    const size = settings => compile(src, { metadata: false, ...settings }).bytes.length
    assert.equal(size({ simd: false }), size({ optimize: 'size' }))
    assert.ok(size({ optimize: 'size' }) < size({ optimize: false }))
    for (const build of [compileC, referenceC]) assert(!has(build(src, { library: true }), tag))
  }
})
