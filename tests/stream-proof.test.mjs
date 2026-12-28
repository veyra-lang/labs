import assert from 'node:assert/strict'
import { test } from 'node:test'
import { load } from '../src/index.mjs'
import { pair } from './reference/pair.mjs'
import { load as loadReference } from './reference/index.mjs'
import { compileC } from '../src/native.mjs'
import { compileC as referenceC } from './reference/native.mjs'
const has = (vm, tag) => vm.manifest.optimizations.some(e => e.kind === tag)
const native = (code, options) => referenceC(code, { library: true, ...options })
function check(source, inputs, init, options = {}) {
  const { current: a, reference: historical, compare } = pair(source, options)
  const b = load(source, { optimize: false })
  const run = (vm, args) => {
    try {
      return vm === a ? compare('main', ...args) : vm.call('main', ...args)
    } catch (e) {
      if (!(e instanceof WebAssembly.RuntimeError)) throw e
      return 'stopped'
    }
  }
  for (const args of inputs) {
    init?.(b.arrays, ...args)
    for (const [key, data] of Object.entries(b.arrays)) a.arrays[key].set(data)
    const expect = run(b, args)
    assert.equal(run(a, args), expect, source)
    for (const [key, data] of Object.entries(b.arrays))
      assert.deepEqual(a.arrays[key], data, source)
    for (const g of b.manifest.globals)
      assert.equal(a.exports[g.name].value, b.exports[g.name].value)
  }
  return { current: a, historical }
}
const pivots = [-2147483648, -2, -1, ...Array.from({ length: 76 }, (_, i) => i), 2147483647].map(
  i => [i],
)
const pivot = `buffer d: int[76]
pub fn main(p: int) -> int {
    for i in 3..70 {
        d[i] = d[i] + min(p, i) * 21 - max(i, p)
    }
    return d[32]
}`
test('split a symmetric interval only when the pivot is invariant and the stores stay ordered', () => {
  const table = `buffer d: int[79]
buffer costs: int[79 * 79]
pub fn main(p: int) -> int {
    let v = clamp(p, 0, 78)
    for i in 5..73 {
        d[i] = min(d[i], costs[min(i, v) * 79 + max(v, i)])
    }
    return d[32]
}`
  const init = ({ d, costs }, p) => {
    for (let i = 0; i < d.length; i++) d[i] = Math.imul(i + 3, p)
    if (costs) for (let i = 0; i < costs.length; i++) costs[i] = Math.imul(i + 1, 928433627)
  }
  for (const s of [pivot, table, pivot.replace('d[i] +', 'd[i - 2] +')]) {
    for (const opts of [{}, { simd: false }]) {
      const { current, historical } = check(s, pivots, init, opts)
      // Already vectorizable integer expressions retain the simpler one-pass plan.
      const tag = s === pivot && opts.simd !== false ? 'i32x4-rows' : 'split-pivot'
      assert(has(historical, tag), s)
      assert(has(current, 'proved-bounds'), s)
      if (s === pivot && opts.simd !== false) assert(has(current, 'i32x4-rows'))
      assert(has(native(s, opts), tag), s)
    }
  }
  for (const s of [
    table.replace('min(i, v)', 'min(i, p)'),
    pivot.replace('max(i, p)', 'max(i, i)'),
    pivot.replace('3..70', '3..5'),
    pivot.replace('3..70', '3..=70'),
    pivot.replace('d[i] =', 'if i == p { break } d[i] ='),
    pivot.replace('int[76]', 'int[49]'),
    pivot.replace('3..70', '3..p'),
  ]) {
    for (const vm of Object.values(check(s, pivots, init))) assert(!has(vm, 'split-pivot'), s)
  }
})
const runs = `buffer marks: int[32]
buffer values: int[32]
buffer dest: int[259]
pub fn main(x: int) -> int {
    var p = 3
    for i in 0..32 {
        for j in 0..1 + (marks[i] & 7) {
            dest[p] = values[i]
            p += 1
        }
    }
    return p
}`
test('bounded expansion writes only requested positions, even at full capacity', () => {
  const sizes = [
    ...[0, 1, 2, 3, 4, 5, 6, 7, 8, 2147483647, -2147483648, -1],
    ...Array.from({ length: 86 }, (_, i) => i + 10),
  ].map(i => [i])
  const init = ({ marks, values, dest }, x) => {
    for (let i = 0; i < 32; i++) {
      marks[i] = x <= 8 ? x : Math.imul(x, i + 5)
      values[i] = Math.imul(x + i + 1, 122321)
    }
    dest.fill(129)
  }
  for (const s of [
    runs,
    runs.replace('1 + (marks[i] & 7)', '(marks[i] & 3) + 2'),
    runs.replace('values[i]', 'x'),
    runs.replace('values[i]', '13'),
    runs.replace('marks[i] & 7', 'marks[i] >>> 29'),
  ]) {
    const { current, historical } = check(s, sizes, init)
    assert(has(historical, 'short-runs'), s)
    assert(has(current, 'proved-bounds'), s)
    assert(has(native(s), 'short-runs'), s)
  }
  for (const s of [
    runs.replace('1 + (marks[i] & 7)', 'marks[i] & 7'),
    runs.replace('1 + (marks[i] & 7)', 'marks[i]'),
    runs.replace('1 + (marks[i] & 7)', '2 + (marks[i] & 7)'),
    runs.replace('values[i]', 'values[j]'),
    runs.replace('values[i]', 'dest[p - 1] + 1'),
    runs.replace('values[i]', 'p + 1'),
    runs.replace('p += 1', 'p += 2'),
    runs.replace('int[259]', 'int[258]'),
    runs.replace('var p = 3', 'var p = x'),
    runs.replace('p += 1', 'if x > 0 { p += 1 }'),
    runs.replace('1 + (marks[i] & 7)', '1 + (marks[i] & -1)'),
    runs.replace('p += 1', 'if j == 2 { break } p += 1'),
    runs.replace('0..32', '0..=32'),
  ]) {
    for (const vm of Object.values(check(s, sizes, init))) assert(!has(vm, 'short-runs'), s)
    assert(!has(native(s), 'short-runs'), s)
    assert(!has(compileC(s, { library: true }), 'short-runs'), s)
  }
})
const climb = `buffer link: int[76]
pub fn main(p: int) -> int {
    var q = p
    while q != link[q] {
        link[q] = link[link[q]]
        q = link[q]
    }
    return q
}`
test('reuse a checked integer through a loop with an exact full-width store', () => {
  const init = ({ link }, q) => {
    for (let i = 0; i < link.length; i++) link[i] = i >> 1
    if (q === 42) link[10] = 80
  }
  for (const source of [
    climb,
    climb.replace('while q !=', 'while q >= 0 && q !='),
    climb.replace('link[link[q]]', 'link[q]'),
    climb.replace('link[link[q]]', 'link[link[q]] + (link[q] & 0)'),
  ])
    assert(has(check(source, pivots, init).historical, 'reuse-guard'), source)
  for (const code of [
    climb.replace('while q !=', 'while q == 1 || q !='),
    climb.replace('int[76]', 'byte[76]'),
    climb.replace('q = link[q]', 'if q == 1 { break } q = link[q]'),
    climb.replace('link[q] = link[link[q]]', 'q = q / 2'),
    climb.replace('link[q] = link[link[q]]', 'link[q] += 1'),
  ])
    for (const build of [load, loadReference]) assert(!has(build(code), 'reuse-guard'), code)
})
test('proofs preserve unchanged bounds, unknown writes, signed wrap and skipped updates', () => {
  const code = `buffer a: int[76]
pub fn main(p: int) -> int {
    var k = p & 63
    var i = 0
    var v = 0
    while k > 0 {
        i = (k - 1) / 2
        if a[i] == 3 { break }
        a[k] = a[i]
        k = i
        v += 1
    }
    a[k] = p
    return v
}`
  const init = ({ a }) => {
    for (let i = 0; i < a.length; i++) a[i] = i
  }
  assert(has(check(code, pivots, init).historical, 'while-bounds'))
  for (const s of [
    code.replace('k = i', 'if p == 3 { i = 97 } k = i'),
    code.replace('(k - 1) / 2', '(k - 18) / 2'),
    code.replace('k = i', 'k = i k = -1'),
  ]) {
    for (const vm of Object.values(check(s, pivots, init))) assert(!has(vm, 'while-bounds'), s)
  }
  const lines = `buffer a: int[76]
pub fn main(n: int) -> int {
    var pos = 0
    var sum = 0
    while pos < 76 {
        sum += a[pos]
        if pos + 1 < 76 && a[pos + 1] == n { pos += 1 }
        pos += 1
    }
    return sum
}`
  assert(has(check(lines, pivots, init).historical, 'while-bounds'))
  for (const s of [
    lines.replace('pos += 1 }', 'pos += 2147483647 }'),
    lines.replace('pos += 1 }', 'pos -= 4 }'),
    lines.replace('pos += 1 }', 'for j in 0..n { pos += 1 } }'),
    lines.replace('pos += 1 }', 'pos = -1 }'),
  ])
    for (const build of [load, loadReference]) assert(!has(build(s), 'while-bounds'), s)
  const shifted = `buffer a: int[76]
pub fn main(n: int) -> int {
    var start = n & 31
    var sum = 0
    for i in start..76 {
        sum += a[i - start]
    }
    return sum
}`
  assert(has(check(shifted, pivots, init).historical, 'proved-bounds'))
  for (const change of [
    'start = i + 1',
    'if i == 2 { start = 80 }',
    'for j in 0..1 { start = i + 1 }',
  ]) {
    check(shifted.replace('sum +=', change + '\n        sum +='), pivots, init)
  }
})
test('fuel and debug builds cannot bypass the declared iteration budget', () => {
  for (const src of [climb, runs, pivot]) {
    const hidden = vm =>
      vm.manifest.optimizations.some(o =>
        ['split-pivot', 'short-runs', 'reuse-guard'].includes(o.kind),
      )
    for (const mode of [{ fuel: 7 }, { optimize: 'size' }, { debug: true }])
      for (const build of [load, loadReference]) assert(!hidden(build(src, mode)))
    for (const mode of [{ budget: 7 }, { optimize: 'size' }])
      for (const emit of [compileC, referenceC])
        assert(!hidden(emit(src, { library: true, ...mode })))
  }
})
