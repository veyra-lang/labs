import assert from 'node:assert/strict'
import { test } from 'node:test'
import { load } from '../src/index.mjs'
import { load as reference } from './reference/index.mjs'
import { compileC } from '../src/native.mjs'

const source = `buffer grid: int[39 * 17]
pub fn main(n: int) -> int {
    var row = 19
    var score = n
    for col in 2..39 {
        row = 15
        while row >= 0 && grid[col + row * 39] < n {
            row -= 1
        }
        score += row + 1
    }
    return score + row * 10007
}`
const up = source
  .replace('row = 15', 'row = 2')
  .replace('row >= 0', 'row < 16')
  .replace('row -= 1', 'row += 1')
const has = vm => vm.manifest.optimizations.some(o => o.kind === 'i32x4-search-rows')
function compare(src, expected, current = expected) {
  const ref = load(src, { optimize: false }),
    oracle = reference(src),
    vm = load(src)
  assert.equal(has(oracle), expected, src)
  assert.equal(has(vm), current, src)
  const run = (runtime, n) => {
    try {
      return runtime.call('main', n)
    } catch (e) {
      if (!(e instanceof WebAssembly.RuntimeError)) throw e
      return 'trapped'
    }
  }
  for (const n of [-2147483648, -999, -1, 0, 1, 7, 42, 255, 2147483647]) {
    const { grid } = ref.arrays
    for (let i = 0; i < grid.length; i++)
      grid[i] =
        n === 7 ? (i % 39 === Math.floor(i / 39) ? 7 : 6) : Math.imul(i + 1, 987654313) >> 25
    const initial = grid.slice()
    const result = run(ref, n)
    for (const candidate of [vm, oracle]) {
      candidate.arrays.grid.set(initial)
      assert.equal(run(candidate, n), result, src)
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
test('short pure searches keep the first failure, final local and scalar remainder', () => {
  for (const code of [
    source,
    up,
    source.replace('row >= 0', 'row > 1'),
    up.replace('row < 16', 'row <= 15'),
    source.replace('row * 39', '39 * row').replace('< n', '!= n'),
    source.replace('col + row * 39', 'row * 39 + col').replace('< n', '>= n'),
    source
      .replace('var row = 19', '')
      .replace('row = 15', 'var row = 15')
      .replace('+ row * 10007', ''),
  ])
    for (const end of [36, 37, 38, 39]) compare(code.replace('2..39', '2..' + end), true)
})
test('unproved cells, cross-column dependencies, effects and non-unit steps stay scalar', () => {
  for (const code of [
    source.replace('39 * 17', '39 * 15'),
    source.replace('39 * 17', '39 * 16 - 1'),
    source.replace('row -= 1', 'row -= 2'),
    source.replace('row = 15', 'row = n & 15'),
    source.replace('row = 15', 'row = 16'),
    source.replace('row -= 1', 'if row == 6 { break } row -= 1'),
    source.replace('row -= 1', 'grid[col] = n row -= 1'),
    source.replace('< n', '< score'),
    source.replace('< n', '< n && (1.25f64 * 2.0f64 > 1.5f64 * 1.0f64)'),
    source.replace('row >= 0', 'row >= n'),
    source.replace('row -= 1', 'row -= 1 continue'),
    source.replace('grid[col + row * 39]', 'grid[col + row * 39] / n'),
    source.replace('2..39', '2..11'),
  ])
    compare(code, false)
})
test('column scans accept subtraction and inclusive ranges after checking their endpoints', () => {
  compare(source.replace('score += row + 1', 'score -= row + 1'), false, true)
  compare(source.replace('2..39', '2..=38'), false, true)
})
test('reject wrapping endpoints and preserve non-vector modes', () => {
  for (const code of [
    source
      .replace('row = 15', 'row = -2147483646')
      .replace('row >= 0', 'row >= -2147483648')
      .replace('col + row * 39', 'col'),
    up
      .replace('row = 2', 'row = 2147483645')
      .replace('row < 16', 'row <= 2147483647')
      .replace('col + row * 39', 'col'),
  ])
    for (const build of [load, reference]) assert(!has(build(code)))
  for (const options of [
    { debug: true },
    { fuel: 10000 },
    { simd: false },
    { optimize: false },
    { optimize: 'size' },
  ])
    for (const build of [load, reference]) assert(!has(build(source, options)))
  assert(!has(compileC(source, { library: true })))
})
