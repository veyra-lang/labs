import assert from 'node:assert/strict'
import { test } from 'node:test'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { instantiate } from '../src/index.mjs'
import { buildCompilerWasm } from '../compiler/build.mjs'
import { createCompiler } from '../compiler/browser.mjs'

const engine = createCompiler(buildCompilerWasm())
const pair = 'paired-indices'
const source = `buffer a:int[53]
buffer b:int[53]
buffer bins:int[16]
pub fn add() {
    for i in 3..51 {
        bins[a[i]] += 2147483647
        bins[a[i]+b[i]+1] -= 2147483647
    }
}
pub fn subtract() {
    for i in 3..51 {
        bins[a[i]] -= -2147483648
        bins[b[i]-a[i]-7] += 5
    }
}`

test('both targets need two independent streams, fixed bounds and constant additions', () => {
  const base = source.slice(0, source.indexOf('pub fn subtract'))
  const check = (input, enabled = false, options = {}) => {
    for (const native of [true, false]) {
      const tags = engine.inspect(input, { native, ...options }).optimizations
      assert.equal(
        tags.some(o => o.kind === pair),
        enabled,
        input + ' ' + JSON.stringify({ native, ...options }),
      )
    }
  }
  check(base, true)
  check(base.replace('a[i]+b[i]+1', 'b[i]'), true)
  check(base.replace('a[i]+b[i]+1', 'a[i]'), true)
  for (const text of [
    base.replace('a[i]+b[i]+1', 'bins[i&15]'),
    base.replace('a[i]+b[i]+1', 'b[i+1]'),
    base.replace('+= 2147483647', '+= i'),
    base.replace('-= 2147483647', '-= bins[i&15]'),

    base.replace('3..51', '3..55'),

    base.replace('b:int[53]', 'b:int[50]'),
    base.replace('bins[a[i]+b[i]+1]', 'if i == 11 { break } bins[a[i]+b[i]+1]'),
    base.replace('bins[a[i]]', 'bins[bins[i&15]]'),
    base.replace('+= 2147483647', '^= 2147483647'),
  ])
    check(text)
  // A scalar suffix and per-key range comparisons allow both of
  // these cases on the native target. WebAssembly still requires full
  // groups with an OR bound on a power-of-two destination.
  for (const text of [
    base.replace('3..51', '3..49'),
    base.replace('bins:int[16]', 'bins:int[13]'),
  ]) {
    for (const native of [true, false]) {
      const tags = engine.inspect(text, { native }).optimizations
      assert.equal(
        tags.some(o => o.kind === pair),
        native,
        text,
      )
    }
  }
  for (const config of [
    { simd: false },
    { optimize: false },
    { optimize: 'size' },
    { budget: 256 },
  ])
    check(base, false, config)
})

const words = a => Buffer.from(Int32Array.from(a).buffer)
function cases() {
  const inputs = [],
    expected = []
  const vm = instantiate(engine.compile(source, { metadata: true }).bytes)
  assert.deepEqual(
    vm.manifest.optimizations.filter(o => o.kind === pair).map(o => o.fn),
    ['add', 'subtract'],
  )
  const { a, b, bins } = vm.arrays
  for (const subtract of [false, true])
    for (const common of [true, false])
      for (const bad of [-1, 16, 2147483647, -2147483648])
        for (let stop = 0; stop <= 96; stop++) {
          for (let i = 0; i < 53; i++) {
            const first = common ? 7 : i & 15
            const second = common ? 7 : 15 - first
            a[i] = first
            b[i] = subtract ? second + first + 7 : second - first - 1
            if (i === 3 + (stop >> 1) && i < 51) {
              if (stop & 1) b[i] = subtract ? bad + first + 7 : bad - first - 1
              else a[i] = bad
            }
          }
          for (let i = 0; i < 16; i++) bins[i] = Math.imul(i + 1, 2147483647)
          inputs.push(words([+subtract, ...a, ...b, ...bins]))
          const wanted = bins.slice()
          let status = 0
          for (let i = 3; i < 51; i++) {
            const x = a[i],
              y = (subtract ? b[i] - x - 7 : x + b[i] + 1) | 0
            if (x < 0 || x >= 16) {
              status = 1
              break
            }
            wanted[x] += subtract ? 2147483648 : 2147483647
            if (y < 0 || y >= 16) {
              status = 1
              break
            }
            wanted[y] += subtract ? 5 : -2147483647
          }
          assert.equal(status, +(stop !== 96))
          const run = () => vm.exports[subtract ? 'subtract' : 'add']()
          if (status) assert.throws(run, WebAssembly.RuntimeError)
          else run()
          assert.deepEqual(bins, wanted)
          assert.deepEqual(words([+subtract, ...a, ...b]), inputs.at(-1).subarray(0, 107 * 4))
          expected.push(words([status, ...a, ...b, ...wanted]))
        }
  return { input: Buffer.concat(inputs), expected: Buffer.concat(expected) }
}
let transcript
function fixture() {
  return (transcript ??= cases())
}
test('Wasm replays the first failing group and preserves each preceding store', () => {
  assert.equal(fixture().expected.length, 4 * 123 * 2 * 2 * 4 * 97)
})
const cc = process.env.CC || 'cc'
test(
  'native replays the first failing group and preserves each preceding store',
  { skip: spawnSync(cc, ['--version']).status !== 0 },
  t => {
    const dir = mkdtempSync(join(tmpdir(), 'veyra-index-pair-'))
    t.after(() => rmSync(dir, { recursive: true, force: true }))
    const { code } = engine.emitLibrary(source)
    assert.deepEqual(
      engine
        .copyManifest()
        .optimizations.filter(o => o.kind === pair)
        .map(o => o.fn),
      ['add', 'subtract'],
    )
    const file = join(dir, 'check.c'),
      bin = join(dir, 'check')
    writeFileSync(
      file,
      code +
        `
#ifdef _WIN32
#include <io.h>
#include <fcntl.h>
#endif
int main(void){
#ifdef _WIN32
    _setmode(_fileno(stdin), _O_BINARY);
    _setmode(_fileno(stdout), _O_BINARY);
#endif
    vy_state *vm=vy_new();
    if(!vm) return 1;
    int32_t key, *a=vy_buffer(vm,"a",NULL), *b=vy_buffer(vm,"b",NULL);
    int32_t *bins=vy_buffer(vm,"bins",NULL);
    while(fread(&key,4,1,stdin)==1){
        if(fread(a,4,53,stdin)!=53||fread(b,4,53,stdin)!=53||fread(bins,4,16,stdin)!=16)return 2;
        int32_t status=key?vy_call_subtract(vm):vy_call_add(vm);
        if(fwrite(&status,4,1,stdout)!=1||fwrite(a,4,53,stdout)!=53||
           fwrite(b,4,53,stdout)!=53||fwrite(bins,4,16,stdout)!=16)return 3;
    }
    vy_free(vm);return 0;
}`,
    )
    execFileSync(cc, [
      '-std=c11',
      '-O3',
      '-ffp-contract=off',
      ...(process.argv.includes('--sanitize')
        ? ['-fsanitize=address,undefined', '-fno-sanitize-recover=all']
        : []),
      file,
      '-lm',
      '-o',
      bin,
    ])
    const actual = execFileSync(bin, { input: fixture().input })
    assert.deepEqual(actual, fixture().expected)
  },
)
