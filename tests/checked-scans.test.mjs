import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { load } from '../src/index.mjs'
import { compileC } from '../src/native.mjs'

const scalar = { optimize: false, simd: false }
const fixtures = [
  { file: 'checked-sums', arrays: ['x', 'y', 'z', 'u', 'w'], globals: ['observed'] },
  { file: 'selection', arrays: ['input', 'keys', 'reached'], globals: ['observed', 'last'] },
  { file: 'signed-products', arrays: ['left', 'right'], globals: ['offsets'] },
]
const source = spec =>
  readFileSync(new URL('./host/optimizer/' + spec.file + '.vey', import.meta.url), 'utf8')
const has = (vm, fn, kind) => vm.manifest.optimizations.some(o => o.fn === fn && o.kind === kind)
const bytes = a => Buffer.from(a.buffer, a.byteOffset, a.byteLength)
const seeds = [
  -2147483648, -1, 0, 1, 2, 3, 7, 8, 15, 16, 17, 31, 32, 63, 64, 127, 128, 133, 134, 135, 136, 137,
  255, 272, 2147483647,
]

function prepare(vm, seed, variant) {
  let n = seed ^ 14685104
  const next = () => (n = (Math.imul(n, 1664525) + 1013904223) | 0)
  const { x, y, z, u, w, input, keys, reached } = vm.arrays
  if (vm.arrays.left) {
    const { left, right } = vm.arrays
    for (const a of [left, right]) {
      for (let j = 0; j < a.length; j++) {
        a[j] =
          variant === 0
            ? next() >>> 24
            : variant === 1
              ? 128
              : variant === 2
                ? (j + seed) & 255
                : variant === 3
                  ? a === left
                    ? 127
                    : 128
                  : j % 2 === 0
                    ? 0
                    : 255
      }
    }
    return
  }
  if (input) {
    if (variant === 4) {
      reached.fill(0)
      for (let i = 0; i < input.length; i++) {
        input[i] = (i + seed) & 63
        keys[i] = (i * 7 + seed) & 63
      }
      input[193] = seed
      return
    }
    for (let i = 0; i < input.length; i++) {
      keys[i] = variant === 2 ? -1 : next()
      reached[i] = 0
    }
    for (let i = 0; i < input.length; i++)
      input[i] =
        variant === 0 ? next() : variant === 1 ? i & 31 : variant === 2 ? seed : next() & 63
    return
  }
  for (const a of [x, y, z, u, w]) for (let i = 0; i < a.length; i++) a[i] = (next() % 127) / 16
  x[269] = y[269] = x[0] = y[0] = 0
  if (variant === 1) {
    // A single off-grid term, late enough to invalidate an entire group.
    // Including two equally large opposite operands makes order visible.
    x.fill(0)
    y.fill(1)
    x[260] = 2 ** 53
    x[261] = 1
    x[262] = -(2 ** 53)
    x[263] = 2 ** -54
    y[269] = 0
  } else if (variant === 2) {
    const values = [
      -0,
      0,
      Infinity,
      -Infinity,
      NaN,
      Number.MIN_VALUE,
      -Number.MIN_VALUE,
      2 ** 31,
      -(2 ** 31),
      2 ** 31 - 0.25,
      -(2 ** 31) + 0.75,
      2 ** 54,
    ]
    x.set(values, 48)
    y.set(values, 160)
    w.set(values, 19)
    x[269] = y[269] = -0
    new BigUint64Array(y.buffer, y.byteOffset, y.length)[238] = 0x7ff000000000003dn
  } else if (variant === 5) {
    // At least three valid groups, then an off-grid square and an overflow.
    x.fill(-0.75)
    x[113] = 0.75 + 2 ** -44
    x[191] = Number.MAX_VALUE
    y[269] = 235.125
  } else if (variant === 4) {
    x.fill(1)
    y.fill(1)
    x[269] = seed === 0 ? -0 : seed < 0 ? NaN : 0
  } else if (variant === 3) {
    for (const a of [x, y, w]) for (let i = 0; i < a.length; i++) a[i] = next() / 4294967295
    x[269] = seed
  }
}

function call(vm, name, seed) {
  try {
    return vm.call(name, seed)
  } catch (e) {
    if (e instanceof WebAssembly.RuntimeError) return 'trap'
    throw e
  }
}

test('checked scans emit only after proving dependencies and bounds', () => {
  const text = source(fixtures[0])
  const wasm = load(text)
  const native = compileC(text, { library: true })
  for (const vm of [wasm, native]) {
    assert(has(vm, 'sumWindow', 'exact-vector-sum'))
    assert(has(vm, 'differenceWindow', 'exact-vector-sum'))
    assert(has(vm, 'guardedSum', 'conditional-float-fold'))
    assert(!has(vm, 'guardedRead', 'conditional-float-fold'))
    assert(has(vm, 'compactPairs', 'bounded-float-window'))
    assert(!has(vm, 'overlappingPairs', 'bounded-float-window'))
    assert(has(vm, 'sampledRows', 'parallel-trajectories'))
    assert(!has(vm, 'convertedSum', 'exact-vector-sum'))
  }
  assert(has(wasm, 'compactEnergy', 'exact-vector-sum'))
  assert(has(wasm, 'residualSequence', 'ordered-blocks'))
  assert(has(wasm, 'neighbourSweep', 'forward-neighbour'))
  assert(!has(wasm, 'neighbourTrap', 'forward-neighbour'))
  assert(has(wasm, 'changedSide', 'adjacent-filter'))
  assert(has(wasm, 'columnWeights', 'resident-columns'))
  assert(!has(wasm, 'columnAlias', 'resident-columns'))
  assert(!has(wasm, 'extraStatement', 'resident-columns'))
  assert(has(wasm, 'severalRows', 'parallel-trajectories'))
  assert(has(wasm, 'adjacentSum', 'adjacent-sum'))
  assert(has(wasm, 'oddAdjacent', 'adjacent-sum'))
  assert(has(wasm, 'inputDelay', 'forward-neighbour'))
  assert(!has(native, 'severalTotals', 'f64x2-rows'))
  assert(has(wasm, 'recurrence', 'ordered-blocks'))
  assert(has(wasm, 'runningMean', 'ordered-blocks'))
  assert(has(native, 'convertedSum', 'packed-float-to-int'))
  assert(has(native, 'convertedReal', 'packed-float-to-int'))
  const filtered = load(source(fixtures[1]))
  assert(has(filtered, 'pairedPredicates', 'grouped-conditions'))
  assert(has(filtered, 'skippedRead', 'grouped-conditions'))
  assert(has(filtered, 'propagatedChange', 'grouped-conditions'))
  assert(!has(filtered, 'changedBase', 'grouped-conditions'))
  assert(has(filtered, 'digitSums', 'packed-table-digits'))
  assert(has(filtered, 'splitInputs', 'packed-table-digits'))
  assert(has(filtered, 'nestedEffect', 'grouped-conditions'))
  assert(!has(filtered, 'lostElse', 'grouped-conditions'))
  const scans = compileC(source(fixtures[1]), { library: true })
  for (const name of ['enterBand', 'switchBand', 'reverseScan', 'shiftedBand'])
    assert(has(scans, name, 'native-vector-selection'), name)
  assert(!has(scans, 'mixedWrites', 'native-vector-selection'))
  assert(!has(scans, 'unboundedSteps', 'clipped-counter'))
  assert(has(scans, 'clippedSteps', 'clipped-counter'))
  assert(has(scans, 'wideSteps', 'clipped-counter'))
  for (const vm of [filtered, scans]) {
    assert(has(vm, 'maskedShifts', 'unsigned-halfword-sum'))
    assert(has(vm, 'shiftedPair', 'unsigned-halfword-sum'))
    assert(!has(vm, 'highBitNeeded', 'unsigned-halfword-sum'))
    assert(!has(vm, 'highCarry', 'unsigned-halfword-sum'))
    for (const name of ['walkToRoot', 'binaryPath'])
      assert.equal(has(vm, name, 'bounded-descent'), vm === scans, name)
    for (const name of ['changingPivot', 'sameColumnPivot', 'untouchedPivot', 'uncheckedStart'])
      assert(!has(vm, name, 'bounded-descent'), name)
  }
})

for (const spec of fixtures) {
  test(
    spec.file + ' preserves return values, state and every memory byte, including failing prefixes',
    () => {
      const text = source(spec)
      const reference = load(text, scalar)
      const fast = load(text)
      for (const { name } of reference.manifest.functions) {
        for (const seed of seeds)
          for (let variant = 0; variant < (spec.file === 'checked-sums' ? 6 : 5); variant++) {
            for (const vm of [reference, fast]) {
              prepare(vm, seed, variant)
              for (const key of spec.globals) vm.exports[key].value = 0
            }
            const label = [name, seed, variant].join(' ')
            const expected = call(reference, name, seed)
            assert.equal(call(fast, name, seed), expected, label)
            if (name === 'neighbourTrap') assert.equal(expected, 'trap')
            if (name === 'longRow' && variant === 1 && seed >= 0 && seed <= 185)
              assert.equal(expected, 3072 * 16384)
            if (name === 'endOfInput') assert.equal(expected === 'trap', seed < 0 || seed > 8)
            if (name === 'compactPairs') assert.equal(expected === 'trap', seed > 135)
            if (name === 'compactEnergy') assert.equal(expected === 'trap', seed > 136)
            if (name === 'crossingZero' && variant === 4) assert(Number.isNaN(expected))
            if (name === 'sumWindow' && variant === 1) assert.equal(expected, 2 ** -54)
            if (name === 'clippedTotal' && variant === 4 && seed === 0) assert.equal(expected, 0)
            if (name === 'nestedEffect') assert.equal(expected, 256)
            if (name === 'adjacentSum') assert.equal(expected === 'trap', seed < 0 || seed >= 272)
            for (const key of spec.globals)
              assert.equal(fast.exports[key].value, reference.exports[key].value, label)
            assert.deepEqual(
              Buffer.from(fast.exports.memory.buffer),
              Buffer.from(reference.exports.memory.buffer),
              label,
            )
          }
      }
    },
  )
}

test('a recurrence can skip only steps with identical finite input and state bits', () => {
  const text = source(fixtures[0])
  const reference = load(text, scalar)
  const fast = load(text)
  const signals = [
    0,
    -0,
    0.0625,
    -13.645,
    Infinity,
    -Infinity,
    NaN,
    Number.MIN_VALUE,
    Number.MAX_VALUE,
  ]
  for (const name of ['inputDelay', 'extraInput', 'varyingIndex']) {
    for (const value of signals) {
      for (const i of [
        1, 2, 3, 4, 5, 9, 10, 11, 12, 17, 18, 19, 129, 130, 257, 258, 259, 265, 266, 267,
      ]) {
        for (const vm of [reference, fast]) {
          const { x, y, z } = vm.arrays
          x.fill(value)
          y.fill(0)
          z.fill(-1)
          x[269] = name === 'inputDelay' ? 0 : 2
          y[269] = 5.125
          if (name === 'extraInput') y[i] = 4.25
          else if (name === 'inputDelay') x[i] = Object.is(value, 0) ? -0 : value === 0 ? 0 : 3.125
        }
        const label = [name, String(value), i].join(' ')
        assert.equal(call(fast, name, 0), call(reference, name, 0), label)
        assert.deepEqual(
          Buffer.from(fast.exports.memory.buffer),
          Buffer.from(reference.exports.memory.buffer),
          label,
        )
      }
    }
  }
})

test('short recurrent scans observe changes at every group boundary and in the scalar tail', () => {
  for (const n of [0, 1, 2, 7, 8, 9, 14, 15, 16, 17, 18, 23, 24, 25, 31, 32, 33, 65, 257]) {
    const input = `buffer data: double[${n + 3}]
      buffer out: double[2]
      pub fn apply()->double {
        var next = data[0]
        var total = data[1]
        for i in 2..${n + 2} {
          next = (next + data[i]) - data[i-1]
          total += abs(next)
        }
        out[0] = next
        out[1] = total
        return total
      }`
    const reference = load(input, scalar)
    const fast = load(input)
    for (const center of [0, -0, 0.375, -2.5, Number.MIN_VALUE, Infinity, NaN]) {
      for (let i = 1; i <= n + 2; i++) {
        for (const vm of [reference, fast]) {
          vm.arrays.data.fill(center)
          vm.arrays.data[0] = -0
          vm.arrays.data[i] = i % 3 === 0 ? Number.MIN_VALUE : i % 3 === 1 ? 0.25 : -0.75
        }
        const label = [n, i, String(center)].join(' ')
        assert.equal(fast.call('apply'), reference.call('apply'), label)
        assert.deepEqual(bytes(fast.arrays.out), bytes(reference.arrays.out), label)
      }
    }
  }
})

const cc = spawnSync('cc', ['--version']).status === 0
test(
  'native group boundaries, conversion, cancellation, aliases and NaN bits agree with scalar C11',
  { skip: !cc },
  t => {
    const dir = mkdtempSync(join(tmpdir(), 'veyra-checked-scans-'))
    t.after(() => rmSync(dir, { recursive: true, force: true }))
    const src = join(dir, 'check.c'),
      bin = join(dir, 'check')
    for (const spec of fixtures) {
      const text = source(spec)
      const vm = load(text, scalar)
      const input = []
      const arrays = spec.arrays.map(k => [k, vm.arrays[k].byteLength])
      for (const seed of seeds)
        for (let variant = 0; variant < (spec.file === 'checked-sums' ? 6 : 5); variant++) {
          prepare(vm, seed, variant)
          input.push(Buffer.from(bytes(Int32Array.of(seed))))
          for (const [k] of arrays) input.push(Buffer.from(bytes(vm.arrays[k])))
        }
      const driver = `
int main(void){
  vy_state *s=vy_new();
  int32_t seed;
  if(!s)return 1;
  ${arrays.map(([k, n]) => 'unsigned char raw_' + k + '[' + n + '];').join('\n')}
  while(fread(&seed,4,1,stdin)==1){
    ${arrays.map(([k, n]) => 'if(fread(raw_' + k + ',' + n + ',1,stdin)!=1)return 2;').join('\n')}
    ${vm.manifest.functions
      .map(
        ({ name, result }) => `{
      vy_reset(s);
      ${arrays.map(([k, n]) => 'memcpy(vy_buffer(s,"' + k + '",NULL),raw_' + k + ',' + n + ');').join('\n')}
      ${result === 'double' ? 'double' : 'int32_t'} answer=0;
      int32_t failed=vy_call_${name}(s,seed,&answer);
      fwrite(&failed,4,1,stdout);
      fwrite(&answer,sizeof(answer),1,stdout);
      ${spec.globals.map(k => 'fwrite(vy_global(s,"' + k + '"),4,1,stdout);').join('\n')}
      ${arrays.map(([k, n]) => 'fwrite(vy_buffer(s,"' + k + '",NULL),' + n + ',1,stdout);').join('\n')}
    }`,
      )
      .join('\n')}
  }
  vy_free(s);return ferror(stdin)||ferror(stdout);
}`
      let reference
      for (const options of [scalar, {}]) {
        writeFileSync(src, compileC(text, { library: true, ...options }).code + driver)
        execFileSync('cc', [
          '-std=c11',
          '-O3',
          '-ffp-contract=off',
          '-fno-math-errno',
          src,
          '-o',
          bin,
          '-lm',
        ])
        const result = execFileSync(bin, [], { input: Buffer.concat(input), maxBuffer: 64 << 20 })
        if (reference) {
          assert.equal(result.length, reference.length)
          const mismatch = reference.findIndex((v, i) => v !== result[i])
          assert.equal(mismatch, -1, spec.file + ' first changed byte ' + mismatch)
        }
        reference = result
      }
    }
  },
)
