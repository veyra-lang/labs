import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync as exec, spawnSync } from 'node:child_process'
import { load } from '../src/index.mjs'
import { load as loadReference } from './reference/index.mjs'
import { pair } from './reference/pair.mjs'
import { compileC } from '../src/native.mjs'
import { compileC as referenceC } from './reference/native.mjs'

const edges = [0, 1, 2, 2147483647, -2147483648, -131077]
const planned = r => r.manifest.optimizations.find(o => o.kind === 'frequency-runs')
const header = `buffer letters: int[607]
buffer bins: int[64]
buffer sentinel: int[16]`
const routine = (name, read, step, start = 3, n = 596) => `
pub fn ${name}(seed: int) -> int {
    var total = seed
    for i in ${start}..${start + n} {
        ${read ? 'total += bins[letters[i]]' : ''}
        bins[letters[i]] ${step === -131077 ? '-= 131077' : '+= ' + step}
    }
    return total
}`
function sample(target, pattern, stop = 607, bad = 64) {
  for (let i = 0; i < target.length; i++) {
    const j = i - 3
    target[i] =
      i === stop
        ? bad
        : pattern === 0
          ? 0
          : pattern === 1
            ? 63
            : pattern === 2
              ? (j >>> 4) & 63
              : pattern === 3
                ? i % 2
                : pattern === 4
                  ? i % 97 > 20
                    ? 11
                    : 12
                  : Math.imul(i, 1234567) & 63
  }
}
function reference(input, bins, start, n, read, step, seed) {
  let v = seed
  for (let i = start; i < start + n; i++) {
    const k = input[i]
    if (k < 0 || k >= bins.length) return null
    if (read) v = (v + bins[k]) | 0
    bins[k] = (bins[k] + step) | 0
  }
  return v
}
test('frequency updates preserve order, overflow, tails and a preceding observation', () => {
  for (const old of [true, false]) {
    for (const [j, step] of edges.entries()) {
      const n = 512 + 4 * j,
        start = j ? 3 : 0
      const code = header + routine('tally', old, step, start, n)
      const { current: group, reference: historical, compare } = pair(code)
      const plain = load(code, { optimize: false })
      assert.equal(planned(historical)?.size, 16, code)
      assert.ok(
        group.manifest.optimizations.some(o => o.kind === 'checked-indirect'),
        code,
      )
      assert.ok(
        group.manifest.optimizations.some(o => o.kind === 'proved-bounds'),
        code,
      )
      for (const emit of [referenceC, compileC])
        assert.equal(planned(emit(code, { library: true }))?.size, 64, code)
      for (let k = 0; k < 6; k++) {
        const expected = Int32Array.from({ length: 64 }, (_, i) => edges[(i + k) % edges.length])
        const input = new Int32Array(607)
        sample(input, k)
        const seed = edges[k]
        for (const vm of [group, plain]) {
          vm.arrays.bins.set(expected)
          vm.arrays.letters.set(input)
          vm.arrays.sentinel.fill(531)
        }
        const result = reference(input, expected, start, n, old, step, seed)
        for (const vm of [group, plain]) {
          assert.equal(vm === group ? compare('tally', seed) : vm.call('tally', seed), result)
          assert.deepEqual(vm.arrays.bins, expected)
          assert.deepEqual(vm.arrays.letters, input)
          assert(vm.arrays.sentinel.every(v => v === 531))
        }
      }
    }
  }
})
test('out-of-range keys preserve every preceding write through the first failing cell', () => {
  for (const read of [true, false]) {
    const { current: vm, compare } = pair(header + routine('tally', read, 37))
    for (let stop = 3; stop < 599; stop++)
      for (const invalid of [-1, 64, 2147483647, -2147483648]) {
        const { letters, bins } = vm.arrays
        sample(letters, stop % 6, stop, invalid)
        bins.fill(-11)
        const expected = bins.slice()
        assert.equal(reference(letters, expected, 3, 596, read, 37, 8), null)
        assert.throws(() => compare('tally', 8), WebAssembly.RuntimeError)
        assert.deepEqual(bins, expected)
      }
  }
})
test('aliases, changing increments and a differently indexed observation use the ordinary path', () => {
  const source = header + routine('tally', true, 1)
  for (const code of [
    source.replace('int[64]', 'byte[64]'),
    source.replace('+= 1', '+= i'),
    source.replace('total += bins[letters[i]]', 'total += bins[letters[i + 1]]'),
    source.replaceAll('bins[letters[i]]', 'letters[letters[i]]'),
    source.replace('total +=', 'total -='),
    source.replace('3..599', '3..603').replace('int[607]', 'int[600]'),
    source.replace('3..599', '0..100'),
  ]) {
    assert(!planned(loadReference(code)), code)
    assert(!planned(referenceC(code, { library: true })), code)
    assert(!planned(load(code)), code)
    assert(!planned(compileC(code, { library: true })), code)
  }
  const irregular = source.replace('int[64]', 'int[61]')
  assert(!planned(loadReference(irregular)))
  assert(!planned(referenceC(irregular, { library: true })))
  assert(!planned(load(irregular)))
  assert.equal(planned(compileC(irregular, { library: true }))?.size, 64)
  for (const mode of [{ fuel: 160 }, { optimize: 'size' }, { debug: true }, { simd: false }])
    for (const emit of [loadReference, load]) assert(!planned(emit(source, mode)))
  for (const mode of [{ budget: 160 }, { optimize: 'size' }, { simd: false }])
    for (const emit of [referenceC, compileC])
      assert(!planned(emit(source, { library: true, ...mode })))
})
const cc = process.env.CC || 'cc'
const hasCC = spawnSync(cc, ['--version']).status === 0
test(
  'native code observes exact bins for both ordinary and repeated groups, including a partial failure',
  { skip: !hasCC },
  t => {
    const path = mkdtempSync(join(tmpdir(), 'frequency-test-'))
    t.after(() => rmSync(path, { recursive: true, force: true }))
    const seed = -188821
    const totals = [...edges, ...edges]
    const program =
      header + totals.map((step, i) => routine('collect' + i, i < edges.length, step)).join('\n')
    const { code } = compileC(program, { library: true })
    const tests = [],
      expected = []
    for (const [i, step] of totals.entries()) {
      for (let j = 0; j < 6; j++) {
        const letters = new Int32Array(607)
        sample(letters, j)
        const bins = Int32Array.from({ length: 64 }, (_, k) => edges[k % edges.length])
        const value = reference(letters, bins, 3, 596, i < edges.length, step, seed)
        expected.push(value, ...bins)
        tests.push(`
    for(int k=0;k<64;++k)b[k]=initial[k%6];
    for(int k=0;k<607;++k)a[k]=${['0', '63', '((uint32_t)(k-3)>>4)&63', 'k%2', 'k%97>20?11:12', '((uint32_t)k*1234567u)&63'][j]};
    if(vy_call_collect${i}(vm,${seed},&answer))return 2;
    if(fwrite(&answer,4,1,stdout)!=1||fwrite(b,4,64,stdout)!=64)return 3;`)
      }
    }
    const c =
      code +
      `
#ifdef _WIN32
#include <io.h>
#include <fcntl.h>
#endif
int main(void){
#ifdef _WIN32
    _setmode(_fileno(stdout), _O_BINARY);
#endif
    vy_state *vm=vy_new();
    if(!vm)return 1;
    int32_t *a=vy_buffer(vm,"letters",NULL),*b=vy_buffer(vm,"bins",NULL);
    int32_t answer,initial[]={0,1,2,INT32_MAX,INT32_MIN,-131077};
    ${tests.join('\n')}
    for(int k=0;k<607;k++)a[k]=3;
    for(int k=3;k<599;k++){
       b[3]=0; a[k]=-1;
       if(vy_call_collect1(vm,0,&answer)!=1 || b[3]!=k-3)return 4;
       b[3]=0; a[k]=64;
       if(vy_call_collect7(vm,0,&answer)!=1 || b[3]!=k-3)return 5;
       a[k]=3;
    }
    vy_free(vm);return 0;
}`
    const src = join(path, 'check.c'),
      bin = join(path, 'check')
    writeFileSync(src, c)
    exec(cc, [
      '-std=c11',
      '-O3',
      '-ffp-contract=off',
      ...(process.argv.includes('--sanitize')
        ? ['-fsanitize=address,undefined', '-fno-sanitize-recover=all']
        : []),
      src,
      '-lm',
      '-o',
      bin,
    ])
    assert.deepEqual(exec(bin), Buffer.from(Int32Array.from(expected).buffer))
  },
)
