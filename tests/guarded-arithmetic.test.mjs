import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { load } from '../src/index.mjs'
import { compileC } from '../src/native.mjs'

const source = id =>
  readFileSync(new URL('./host/optimizer/' + id + '.vey', import.meta.url), 'utf8')
const plain = { optimize: false, simd: false }
const bytes = a => Buffer.from(a.buffer, a.byteOffset, a.byteLength)
const cc = spawnSync('cc', ['--version']).status === 0

function bitInputs() {
  const rows = []
  let state = 47685
  const rand = () => (state = (Math.imul(state, 1664525) + 1013904223) | 0)
  const special = [
    -2147483648, -257, -1, 0, 1, 7, 15, 16, 31, 32, 63, 64, 127, 128, 255, 256, 257, 263, 264, 279,
    2147483647,
  ]
  for (const seed of special) {
    for (const pos of [
      -1, 0, 1, 2, 3, 7, 8, 15, 16, 17, 31, 32, 121, 128, 246, 254, 255, 256, 260, 261, 265, 267,
      273, 278,
    ]) {
      const data = Int32Array.from({ length: 279 }, () => (pos === -1 ? rand() : rand() >>> 24))
      const other = Int32Array.from({ length: 279 }, () => (pos === -1 ? rand() : rand() >>> 24))
      if (pos >= 0) {
        data[pos] = seed
        other[pos] = ~seed
      }
      rows.push({ seed, data, other })
    }
  }
  return rows
}

function sums() {
  const rows = []
  function add(seed, scale, fn) {
    const samples = Float64Array.from({ length: 544 }, (_, i) => fn(i))
    samples[542] = scale
    samples[543] = seed
    rows.push({ seed: 0, samples, out: new Float64Array(4) })
  }
  for (const p of [
    -1022, -30, -1, 0, 1, 2, 4, 8, 11, 30, 51, 52, 53, 54, 102, 700, 1020, 1021, 1022, 1023,
  ]) {
    const b = 2 ** p,
      h = b * 2 ** -52
    for (const seed of [0, -0, b - h / 2, b, b + h, 1.5 * b, 2 * b - h, -b, -1.5 * b]) {
      // Half-way ties alternate with values just below and just above a
      // tie. Crossing a power of two changes the rounding distance.
      const edge = [
        0,
        -0,
        h / 2,
        h * 1.5,
        h * 2.5,
        h / 2 - h * 2 ** -54,
        h / 2 + h * 2 ** -53,
        h / 4,
        h * 0.75,
        h * 1.75,
        h,
        b,
        0,
        -0,
      ]
      add(seed, 0.75, i => edge[i % edge.length])
      add(seed, -0.25, i => (i === 34 ? b / 2 : i < 137 ? h * (1 + (i % 3)) : h / 2))
      add(seed, b, i => (i % 7 === 0 ? -h * 1.5 : h))
    }
  }
  const special = [
    NaN,
    -NaN,
    Infinity,
    -Infinity,
    0,
    -0,
    Number.MIN_VALUE,
    -Number.MIN_VALUE,
    Number.MAX_VALUE,
    -Number.MAX_VALUE,
  ]
  for (const seed of special) {
    for (const pos of [
      3, 4, 16, 17, 18, 19, 20, 126, 127, 128, 129, 130, 131, 132, 147, 256, 258, 259, 501, 512,
      514,
    ]) {
      add(seed, seed, i => (i === pos ? special[pos % special.length] : Math.cos(i + 0.3)))
    }
  }
  return rows
}

test('checked word placement, byte folds and bounded divisions reject unsupported dependencies', () => {
  const vm = compileC(source('bitgroups'), { library: true })
  const has = (fn, kind) => vm.manifest.optimizations.some(o => o.fn === fn && o.kind === kind)
  for (const name of ['placedMasks', 'placedUnsigned', 'placedSum'])
    assert(has(name, 'placed-words'), name)
  for (const name of ['changingAddress', 'unknownAddress', 'changingWord'])
    assert(!has(name, 'placed-words'), name)
  for (const name of ['sparseCount', 'directCount']) assert(has(name, 'popcnt'), name)
  for (const name of [
    'remapBits',
    'arithmeticShift',
    'complementary',
    'reversedWeights',
    'fixedWeights',
  ])
    assert(has(name, 'checked-byte-fold'), name)
  for (const name of [
    'fullWidthShift',
    'weightOverflow',
    'negativeIntermediate',
    'nonlinearWeight',
  ])
    assert(!has(name, 'checked-byte-fold'), name)
})

for (const [id, make, keys, globals] of [
  ['bitgroups', bitInputs, ['data', 'other'], ['observed']],
  ['rounded-sums', sums, ['samples', 'out'], []],
]) {
  test(id + ' preserves scalar answers, all memory and the trap prefix', () => {
    const code = source(id),
      ref = load(code, plain),
      fast = load(code)
    const rows = make()
    for (const { name } of ref.manifest.functions) {
      for (const [i, row] of rows.entries()) {
        function call(vm) {
          for (const k of keys) vm.arrays[k].set(row[k])
          for (const k of globals) vm.exports[k].value = 0
          try {
            return vm.exports[name](row.seed)
          } catch (error) {
            if (error instanceof WebAssembly.RuntimeError) return 'trap'
            throw error
          }
        }
        const label = [name, i, row.seed].join(' ')
        const actual = call(fast)
        assert.equal(actual, call(ref), label)
        if (name === 'unknownAddress')
          assert.equal(actual === 'trap', row.seed < 0 || row.seed > 263, label)
        for (const k of globals) assert.equal(fast.exports[k].value, ref.exports[k].value, label)
        for (const k of keys) assert.deepEqual(bytes(fast.arrays[k]), bytes(ref.arrays[k]), label)
      }
    }
  })
  test(id + ' preserves the complete native result including sign bits', { skip: !cc }, t => {
    const dir = mkdtempSync(join(tmpdir(), 'veyra-arithmetic-'))
    t.after(() => rmSync(dir, { recursive: true, force: true }))
    const code = source(id),
      ref = load(code, plain),
      rows = make()
    const input = Buffer.concat(
      rows.flatMap(r => [bytes(Int32Array.of(r.seed)), ...keys.map(k => bytes(r[k]))]),
    )
    const arrays = keys.map(k => [k, ref.arrays[k].byteLength])
    const driver = `
int main(void){
  vy_state *s=vy_new();
  int32_t seed;
  if(!s)return 1;
  ${arrays.map(([k, n]) => 'unsigned char raw_' + k + '[' + n + '];').join('\n')}
  while(fread(&seed,4,1,stdin)==1){
    ${arrays.map(([k, n]) => 'if(fread(raw_' + k + ',' + n + ',1,stdin)!=1)return 2;').join('\n')}
    ${ref.manifest.functions
      .map(
        ({ name, result }) => `{
       vy_reset(s);
       ${arrays.map(([k, n]) => 'memcpy(vy_buffer(s,"' + k + '",NULL),raw_' + k + ',' + n + ');').join('\n')}
       ${result === 'double' ? 'double' : 'int32_t'} answer=0;
       int32_t trap=vy_call_${name}(s,seed,&answer);
       fwrite(&trap,4,1,stdout);
       fwrite(&answer,sizeof(answer),1,stdout);
       ${globals.map(k => 'fwrite(vy_global(s,"' + k + '"),4,1,stdout);').join('\n')}
       ${arrays.map(([k, n]) => 'fwrite(vy_buffer(s,"' + k + '",NULL),' + n + ',1,stdout);').join('\n')}
     }`,
      )
      .join('\n')}
  }
  vy_free(s);return ferror(stdin)||ferror(stdout);
}`
    function run(opts) {
      const path = join(dir, 'check.c'),
        bin = join(dir, 'check')
      writeFileSync(path, compileC(code, { library: true, ...opts }).code + driver)
      execFileSync('cc', [
        '-O3',
        '-std=c11',
        '-ffp-contract=off',
        '-fno-math-errno',
        path,
        '-o',
        bin,
        '-lm',
      ])
      return execFileSync(bin, [], { input, maxBuffer: 64 << 20 })
    }
    const expected = run(plain),
      actual = run({})
    assert.equal(actual.length, expected.length)
    const changed = expected.findIndex((v, i) => actual[i] !== v)
    assert.equal(changed, -1, 'first differing result byte ' + changed)
  })
}
