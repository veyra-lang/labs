import assert from 'node:assert/strict'
import test from 'node:test'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildNative } from '../src/native-build.mjs'
import { load } from '../src/index.mjs'
import { load as reference } from './reference/index.mjs'

const mapped = (n, lo = 0) => `
buffer a: int[${n + 4}]
buffer b: int[${n + 4}]
pub fn main(seed: int) -> int {
    var changes = seed
    for i in ${lo}..${n} {
        a[i] -= 9
        if a[i] < 0 {
            a[i] += b[i] + 16
            changes += 1
        }
    }
    return changes
}`
function pair(source, check, rounds = 20, current = check) {
  const packed = load(source)
  const oracle = reference(source)
  const plain = load(source, { simd: false, optimize: false })
  check?.(oracle.manifest.optimizations)
  current?.(packed.manifest.optimizations)
  let seed = 127
  const i32 = () => (seed = (Math.imul(seed, 1664525) + 1013904223) | 0)
  for (let i = 0; i < rounds; i++) {
    for (const [name, arr] of Object.entries(plain.arrays)) {
      for (let j = 0; j < arr.length; j++) arr[j] = i32()
      packed.arrays[name].set(arr)
      oracle.arrays[name].set(arr)
    }
    const input = i === 0 ? 0 : i === 1 ? -1 : i === 2 ? 2147483647 : i === 3 ? -2147483648 : i32()
    const result = plain.call('main', input)
    for (const candidate of [packed, oracle]) {
      assert.equal(candidate.call('main', input), result)
      if (plain.exports.memory)
        assert.deepEqual(
          new Uint8Array(candidate.exports.memory.buffer),
          new Uint8Array(plain.exports.memory.buffer),
        )
      for (const g of plain.manifest.globals)
        assert.equal(candidate.exports[g.name].value, plain.exports[g.name].value)
    }
  }
}
const planned = name => list =>
  assert.ok(
    list.some(v => v.kind === name),
    name + ' missing',
  )
test('one visible store with a guarded correction preserves every row, wrap and tail', () => {
  for (const size of [1, 2, 7, 10, 11, 12, 13, 14, 15, 16, 19, 32, 63, 512]) {
    for (const start of [0, 1, 3])
      pair(mapped(size, start), size - start >= 12 ? planned('i32x4-rows') : undefined, 39)
  }
})
test('cadence changes do not lose the previous flag at any SIMD boundary', () => {
  for (const span of [3, 11, 12, 13, 14, 15, 16, 17, 35, 1025]) {
    const source = `buffer marks: int[${span}]
      state tail = 0
      pub fn main(start: int) -> int {
         var inside = start
         var hits = 0
         for i in 0..${span} {
            if (marks[i] & 15) > 3 && marks[i] < 90 {
                if inside == 0 { hits += 1 }
                inside = 1
            } else { inside = 0 }
         }
         tail = inside
         return hits
      }`
    pair(source, span >= 12 ? planned('i32x4-reduction') : undefined, 64)
  }
})
test('a forward recurrence keeps the materialized array and every previous element', () => {
  const text = `buffer d: int[87]
   pub fn main(seed: int) -> int {
      d[4] = seed
      for i in 5..=86 {
        d[i] = min(d[i-1]+9,d[i])
      }
      return d[86]
   }`
  pair(text, planned('forward-stores'), 150)
  pair(
    text.replace('d[i] = min(d[i-1]+9,d[i])', 'd[i] = d[i-1] * seed + d[i]'),
    planned('forward-stores'),
  )
  pair(text.replace('d[i] = min(d[i-1]+9,d[i])', 'd[i-1] = seed d[i] = d[i-1]'), list =>
    assert.ok(!list.some(o => o.kind === 'forward-stores')),
  )
})
test('decline shifted aliases, masked tails and conditional trapping loads', () => {
  for (const update of ['a[i-1]', 'a[i+1]', 'a[0]', 'a[i/2]']) {
    pair(
      'buffer a: int[81] pub fn main(n: int) -> int { for i in 1..80 { a[i] = ' +
        update +
        ' + n } return a[79] }',
      list => assert.ok(!list.some(v => v.kind === 'i32x4-rows')),
    )
  }
  const risky = mapped(128).replace('b[i] + 16', 'b[seed] + 16')
  const vm = load(risky)
  vm.arrays.a.fill(11)
  assert.equal(vm.call('main', -1), -1)
  vm.arrays.a[0] = 1
  assert.throws(() => vm.call('main', -1), WebAssembly.RuntimeError)
  assert.equal(vm.arrays.a[0], -8)
  const alias = mapped(128).replace('b[i] + 16', 'a[0] + 16')
  pair(alias, list => assert.ok(!list.some(v => v.kind === 'guarded-rows')))
})
test('vectorized store-only loops do not change values outside their extent', () => {
  pair(
    `buffer a: int[80] buffer b: byte[80]
    pub fn main(seed: int) -> int {
        var last = 0
        for i in 3..78 {
            last = (b[i] - seed) ^ i
            a[i] = last
        }
        return last
    }`,
    planned('i32x4-rows'),
    75,
  )
})
test('native min and max keep signed zero, propagate NaNs and agree with Wasm', () => {
  const source = `pub fn main(x: int = 0) -> int {
    let a = fromBits(x)
    let b = fromBits(-2147483648)
    let d = fromBits(2143289344)
    assert floatBits(min(a, b)) == -2147483648
    assert floatBits(min(b, a)) == -2147483648
    assert floatBits(max(a, b)) == 0
    assert floatBits(max(b, a)) == 0
    let bad = min(a, d)
    assert bad != bad
    let second = max(double(d), double(a))
    assert second != second
    return 17
  }`
  assert.equal(load(source).call('main'), 17)
  const dir = mkdtempSync(join(tmpdir(), 'veyra-zero-'))
  try {
    const out = join(dir, 'signed')
    buildNative(source, out)
    assert.equal(Number(execFileSync(out, ['0'])), 17)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
test('unsigned interval folding preserves signed boundaries, adjacent intervals and forbidden bits', () => {
  const values = [
    -2147483648, -2147483647, -400, -51, -20, -19, -3, -1, 0, 1, 6, 7, 8, 15, 16, 31, 32, 63, 64,
    65, 66, 90, 91, 96, 97, 122, 123, 128, 255, 2147483646, 2147483647,
  ]
  for (const [lo, hi, add] of [
    [65, 90, 32],
    [50, 66, 16],
    [0, 31, 32],
    [4, 45, 32],
    [-20, 2, 64],
    [1, 1, 1024],
    [-2147483648, -2147483640, 8],
  ]) {
    const src =
      'pub fn main(v: int)->bool = (v >= ' +
      lo +
      ' && v <= ' +
      hi +
      ') || (v >= ' +
      (lo + add) +
      ' && v <= ' +
      (hi + add) +
      ')'
    const fast = load(src),
      slow = load(src, { optimize: false })
    for (const n of [...values, lo, hi, lo + add, hi + add]) {
      const expected = (n >= lo && n <= hi) || (n >= lo + add && n <= hi + add)
      assert.equal(slow.call('main', n), expected)
      assert.equal(fast.call('main', n), expected)
    }
  }
  pair(
    `buffer a: int[259]
    pub fn main(seed: int) -> int {
        var sum = seed
        for i in 0..259 {
            let code = a[i] & 255
            if code < 96 { sum += 1 }
            else if code >= 101 && code <= 155 { sum += 2 }
            else if code > 180 && code < 226 { sum += 3 }
        }
        return sum
    }`,
    planned('i32x4-reduction'),
    160,
  )
})

test('vector integer quotient and remainder match truncation for all signs and extreme divisors', () => {
  const values = Int32Array.from({ length: 4101 }, (_, i) => Math.imul(i * 79, -114664589))
  const divisors = new Set([1, 2, 3, 7, 10, 60, 127, 255, 256, 257, 1000, 65535, 65536, 2147483647])
  for (let q = 1; q <= 30; q++) for (let d = -1; d <= 1; d++) divisors.add(2 ** q + d)
  for (const d of divisors) {
    values.set([
      -2147483648,
      -2147483647,
      -d - 1,
      -d,
      -d + 1,
      -1,
      0,
      1,
      d - 1,
      d,
      d + 1,
      2147483646,
      2147483647,
    ])
    const vm = load(
      'buffer v: int[4101] buffer q: int[4101] buffer r: int[4101] pub fn main(){ for i in 0..4101 { q[i] = v[i] / ' +
        d +
        ' } for i in 0..4101 { r[i] = v[i] % ' +
        d +
        ' } }',
    )
    vm.arrays.v.set(values)
    vm.call('main')
    assert.deepEqual(
      vm.arrays.q,
      values.map(v => Math.trunc(v / d)),
    )
    assert.deepEqual(
      vm.arrays.r,
      values.map(v => v % d),
    )
  }
})

function populationPlan(list) {
  planned('i32x4-reduction')(list)
  planned('popcnt')(list)
}
test('byte population batches widen before overflow and preserve nonzero starts and tails', () => {
  for (const n of [256, 257, 258, 259, 512, 1027, 4096]) {
    const src = `buffer p: int[${n + 9}] buffer q: int[${n + 9}]
      pub fn main(seed: int) -> int {
        var answer = seed
        for i in 7..${n + 7} { answer += popcnt(p[i] ^ q[i]) }
        return answer
      }`
    const vm = load(src)
    vm.arrays.p.fill(-1)
    assert.equal(vm.call('main', 77), 77 + n * 32)
    pair(src, planned('packed-popcnt'), 35, populationPlan)
  }
  pair(
    `buffer a: int[1030]
    pub fn main(seed: int) -> int {
      var acc = 0
      for i in 3..1027 {
        acc += popcnt((a[i-2] + seed) ^ i)
      }
      return acc
    }`,
    planned('packed-popcnt'),
    80,
    populationPlan,
  )
})
test('unrolled map and reduction address displacements use original lanes', () => {
  pair(
    `buffer a: int[4096] buffer b: int[4096]
    pub fn main(seed: int) -> int {
      var sum = seed
      for i in 17..3106 {
        let v = a[i - 1] + i
        sum += v & i
        b[i] = v ^ (i + 1)
      }
      return sum
    }`,
    planned('i32x4-rows'),
    60,
  )
})

test('bulk stores, exact byte patterns, copies and left shifts preserve all memory', () => {
  const changed = kind => list => assert.equal(list.filter(o => o.kind === kind).length, 1)
  const notBulk = list => assert.ok(!list.some(o => o.kind.startsWith('bulk-')))
  for (const [type, zero] of [
    ['byte', '17'],
    ['int', '-1'],
    ['int', '16843009'],
    ['real', '0.0'],
    ['double', '0.0f64'],
  ]) {
    const p =
      'buffer a: ' +
      type +
      '[121] buffer b: ' +
      type +
      '[121] pub fn main(seed: int) { for i in 7..=86 { '
    pair(p + 'a[i+5] = ' + zero + ' } }', changed('bulk-fill'))
    pair(p + 'b[i] = a[i-1] } }', changed('bulk-copy'))
    pair(p + 'a[i] = a[i+1] } }', changed('bulk-copy'))
    pair(p + 'a[i] = a[i-1] } }', notBulk)
    pair(p + 'a[i-1] = a[i-1] } }', changed('bulk-copy'))
  }
  pair('buffer a: real[93] pub fn main(seed: int) { for i in 0..93 { a[i] = -0.0 } }', notBulk)
  pair(
    'buffer a: int[96] buffer b: byte[96] pub fn main(seed:int) { for i in 3..91 { a[i]=b[i] } }',
    notBulk,
  )
  pair('buffer a: int[96] pub fn main(seed: int) { for i in 5..83 { a[i]=257 } }', notBulk)
  const bad = 'buffer a: int[24] pub fn main(){ for i in 2..25 { a[i] = -1 } }'
  const vm = load(bad)
  notBulk(vm.manifest.optimizations)
  assert.throws(() => vm.call('main'), WebAssembly.RuntimeError)
  assert.deepEqual(
    vm.arrays.a,
    Int32Array.from({ length: 24 }, (_, i) => (i >= 2 ? -1 : 0)),
  )
  const fuel = load(bad.replace('25', '24'), { fuel: 8 })
  notBulk(fuel.manifest.optimizations)
  assert.throws(() => fuel.call('main'), WebAssembly.RuntimeError)
  assert.equal(fuel.arrays.a[23], 0)
})
test('native bulk copy follows observable iteration order including both overlap directions', () => {
  const source = `buffer a: int[128]
    buffer b: byte[129]
    pub fn main() -> int {
      for i in 0..128 { a[i]=i }
      for i in 0..64 { a[i]=a[i+13] }
      for i in 64..128 { a[i]=a[i-1] }
      for i in 8..128 { b[i]=253 }
      assert a[0]==13 && a[127]==76 && b[7]==0 && b[127]==253 && b[128]==0
      return a[33]
    }`
  const vm = load(source)
  assert.equal(vm.call('main'), 46)
  const dir = mkdtempSync(join(tmpdir(), 'veyra-copy-'))
  try {
    const out = join(dir, 'copy')
    buildNative(source, out)
    assert.equal(Number(execFileSync(out)), 46)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('stable min and max select the first tie and preserve the original index on an empty selection', () => {
  for (const [op, kind] of [
    ['<', 'argmin'],
    ['>', 'argmax'],
  ]) {
    for (const n of [32, 33, 35, 64, 69, 255]) {
      const source = `buffer d: int[${n + 3}] buffer closed: int[${n + 3}]
        state chosen = 0
        pub fn main(bound: int) -> int {
            var id = -8
            var best = bound
            for i in 3..${n + 3} {
                if closed[i] == 0 && d[i] ${op} best {
                    id = i
                    best = d[i]
                }
            }
            chosen = id
            return best
        }`
      pair(source, planned(kind), 19)
      const vm = load(source)
      vm.arrays.d.fill(3)
      vm.arrays.closed.fill(1)
      const pick = () => vm.exports.chosen.value
      assert.equal(vm.call('main', 3), 3)
      assert.equal(pick(), -8)
      const winner = op === '<' ? -2147483648 : 2147483647
      for (const i of [n + 2, 9, 7, 6, 5, 4, 3]) {
        vm.arrays.d[i] = winner
        vm.arrays.closed[i] = 0
        assert.equal(vm.call('main', 3), winner)
        assert.equal(pick(), i)
        assert.equal(vm.call('main', winner), winner)
        assert.equal(pick(), -8)
      }
      pair(source.replace('closed[i] == 0 && ', ''), planned(kind), 25)
      pair(source.replace('d[i] ' + op + ' best', 'd[i] ' + op + '= best'), list =>
        assert.ok(!list.some(o => o.kind === kind)),
      )
    }
  }
})
test('native masked search and wide reverse sweep keep strict comparison and load before writing', () => {
  const text = `buffer d: int[131] buffer closed: int[131]
  pub fn main()->int {
    var best=1000
    var index= -1
    for i in 0..131 { d[i] = 100 - i }
    d[4]= -450
    d[7]= -450
    d[8]= -450
    d[12]= -450
    closed[4]=1
    for i in 1..131 {
      if closed[i]!=1 && d[i]<best { best=d[i] index=i }
    }
    assert best== -450 && index==7
    var k=130
    while k>=1 { d[k]=max(d[k],d[k-1]+1) k-=1 }
    assert d[8]== -449 && d[7]==95 && d[130]== -28
    return index
  }`
  const vm = load(text)
  assert.equal(vm.call('main'), 7)
  const dir = mkdtempSync(join(tmpdir(), 'veyra-nearest-'))
  try {
    const out = join(dir, 'best')
    buildNative(text, out)
    assert.equal(Number(execFileSync(out)), 7)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
test('range facts include the initial index, loop exits and every assignment', () => {
  for (const option of [{}, { optimize: false }, { simd: false }]) {
    const code = `buffer a: int[64]
     pub fn choose(bad: int) -> int {
        var index = 0
        for i in 0..64 {
            if a[i] < bad { index = i }
            if i == 30 { index = bad break }
        }
        return a[index]
     }
     pub fn moved(bad: int) -> int {
        var gap = 7
        var p = 60
        while p >= gap {
          if p == 39 { p = bad break }
          p -= gap
        }
        return a[p]
     }
     pub fn filtered(bad: int) -> int {
       var p = 0
       var i = 0
       while i < 10 {
         if i == 4 { p = bad } else { p = (p+1)&63 }
         a[p]=1
         i+=1
       }
       return p
     }`
    const v = load(code, option)
    for (const name of ['choose', 'moved', 'filtered'])
      for (const x of [-1, 64, 2147483647, -2147483648]) {
        assert.throws(() => v.call(name, x), WebAssembly.RuntimeError)
      }
  }
})

test('prefix reductions accept variable ends, handle empty ranges and preserve the last scratch row', () => {
  const source = `buffer d: int[129] buffer steps: int[129]
    pub fn main(seed: int) -> int {
        var result=0
        for n in 0..129 {
            steps[n]=seed
            for i in 0..n {
                if d[i]<d[n] {
                    steps[n]=max(steps[n],steps[i]+1)
                }
            }
            result+=steps[n]
        }
        return result
    }`
  pair(
    source,
    list => {
      planned('prefix-accumulator')(list)
      planned('i32x4-reduction')(list)
    },
    100,
    list => {
      planned('i32x4-cell-reduction')(list)
      planned('i32x4-dynamic-range')(list)
    },
  )
  pair(
    source.replace('steps[i]+1', 'steps[n]+1'),
    list => assert.ok(!list.some(o => o.kind === 'prefix-accumulator')),
    20,
    list => assert.ok(!list.some(o => o.kind === 'i32x4-cell-reduction')),
  )
  const d = `buffer d: int[260]
    state last = 0
    pub fn main(seed: int) -> int {
      var temp=7
      var result=8
      let length=clamp(seed,-50,259)
      for i in 0..length {
        temp=d[i]
        result+=temp
      }
      last=temp
      return result
    }`
  const v = load(d)
  planned('i32x4-reduction')(v.manifest.optimizations)
  v.arrays.d.set(Array.from({ length: 260 }, (_, i) => i * 2))
  for (let i = -5; i < 260; i++) {
    const n = Math.max(i, 0)
    assert.equal(v.call('main', i), 8 + n * (n - 1))
    assert.equal(v.exports.last.value, n ? (n - 1) * 2 : 7)
  }
})
