import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { load } from '../src/index.mjs'
import { compileC } from '../src/native.mjs'

// A separate scalar model observes each source statement. A bad second
// key leaves the first update of that same row visible.
const lengths = [
  31, 32, 33, 34, 35, 63, 64, 65, 66, 100, 127, 128, 129, 130, 131, 259, 515, 701, 65539, 138013,
]
const counts = [1, 3, 7, 9, 13, 16, 31, 37, 48, 61, 64, 127, 128, 131]
const increments = [0, 1, -1, 37, -131077, 2147483647, -2147483648]
const functions = lengths.map((n, id) => ({
  n,
  id,
  name: 'charge' + id,
  slots: counts[(id * 5 + 1) % counts.length],
  first: 1 + ((id * 3) % 11),
  fee: increments[id % increments.length],
  kind: ['prior', 'after', 'pair', 'deposit', 'read'][id % 5],
}))
// Include long constant-key folds where n*(n-1) exceeds 32 bits.
functions[18].kind = 'prior'
functions[19].kind = 'prior'
const keys = Math.max(...functions.map(o => o.n + o.first)) + 3
const source =
  'buffer p: int[' +
  keys +
  ']\nbuffer q: int[' +
  keys +
  ']\n' +
  functions
    .map(({ id, name, first, n, slots, fee, kind }) => {
      const cell = 'b' + id + '[p[i]]'
      const update = cell + ' += ' + fee
      const body = {
        prior: 'result += ' + cell + '\n        ' + update,
        after: update + '\n        result -= ' + cell,
        pair: update + '\n        b' + id + '[p[i] - q[i] + 7] -= 2147483647',
        deposit: update,
        read: 'result -= ' + cell,
      }[kind]
      return `buffer b${id}: int[${slots}]
pub fn ${name}(seed: int) -> int {
    var result = seed
    for i in ${first}..${first + n} {
        ${body}
    }
    return result
}
`
    })
    .join('\n')
const bytes = a => Buffer.from(a.buffer, a.byteOffset, a.byteLength)
const words = a => bytes(Int32Array.from(a))
const statuses = [-1, 2147483647, -2147483648]

function make() {
  const fast = load(source)
  const ref = load(source, { simd: false, optimize: false })
  const rows = [],
    answers = []
  const edges = [
    0, 1, 2, 3, 4, 5, 6, 7, 15, 16, 31, 32, 63, 64, 65, 66, 67, 68, 127, 128, 129, 130, 255, 256,
  ]
  let serial = 0,
    traps = 0
  for (const { id, name, n, slots, first, fee, kind } of functions) {
    const stops =
      n < 720
        ? Array.from({ length: n + 1 }, (_, i) => i)
        : [...edges, 65534, 65535, 65536, n - 4, n - 3, n - 2, n - 1, n]
    for (const stop of stops) {
      for (const second of kind === 'pair' ? [false, true] : [false]) {
        const p = new Int32Array(n + first),
          q = new Int32Array(n + first)
        const b = Int32Array.from(
          { length: slots },
          (_, j) => increments[(serial + j) % increments.length],
        )
        const seed = Math.imul(++serial, 0x9e3779b1)
        for (let i = 0; i < p.length; i++) {
          const row = i - first
          const key =
            n >= 65539 || serial % 5 === 0
              ? 0
              : serial % 5 === 1
                ? Math.floor(Math.max(row, 0) / 17)
                : serial % 5 === 2
                  ? i
                  : row < 63
                    ? 1
                    : row < 69
                      ? 2
                      : Math.floor(i / 65)
          p[i] = key % slots
          q[i] = p[i] + 7 - ((Math.imul(i, 34267) >>> 0) % slots)
        }
        if (stop < n) {
          const idx = first + stop
          const bad = serial % 4 === 0 ? slots : statuses[serial % 3]
          if (second) q[idx] = p[idx] + 7 - bad
          else p[idx] = bad
        }
        const before = b.slice()
        let expected = seed,
          status = 0
        for (let i = first; i < first + n; i++) {
          const k = p[i]
          if (k < 0 || k >= slots) {
            status = 1
            break
          }
          if (kind === 'prior') expected = (expected + b[k]) | 0
          if (kind === 'read') expected = (expected - b[k]) | 0
          else b[k] += fee
          if (kind === 'after') expected = (expected - b[k]) | 0
          if (kind === 'pair') {
            const d = (p[i] - q[i] + 7) | 0
            if (d < 0 || d >= slots) {
              status = 1
              break
            }
            b[d] -= 2147483647
          }
        }
        assert.equal(status, +(stop < n))
        traps += status
        const label = [id, kind, n, slots, stop, second].join(' ')
        for (const vm of [fast, ref]) {
          const target = vm.arrays['b' + id]
          vm.arrays.p.set(p)
          vm.arrays.q.set(q)
          target.set(before)
          if (status) assert.throws(() => vm.exports[name](seed), WebAssembly.RuntimeError, label)
          else assert.equal(vm.exports[name](seed), expected, label)
          assert.deepEqual(target, b, label)
          assert(bytes(vm.arrays.p.subarray(0, p.length)).equals(bytes(p)), label)
          assert(bytes(vm.arrays.q.subarray(0, q.length)).equals(bytes(q)), label)
        }
        rows.push(words([id, seed, n + first, slots]), bytes(p), bytes(q), bytes(before))
        answers.push(words([status, status ? 0 : expected]), bytes(b))
      }
    }
  }
  return { serial, traps, input: Buffer.concat(rows), expected: Buffer.concat(answers) }
}
let data
test('irregular key tables match every scalar update through the precise trap prefix', t => {
  data = make()
  t.diagnostic('Cases ' + data.serial + ', expected traps ' + data.traps)
  assert(data.traps > 2000)
})
test(
  'native observations, paired keys and wrapping progressions agree with the independent oracle',
  { skip: spawnSync('cc', ['--version']).status !== 0 },
  t => {
    const { input, expected } = data ?? make()
    const dir = mkdtempSync(join(tmpdir(), 'veyra-guarded-groups-'))
    t.after(() => rmSync(dir, { recursive: true, force: true }))
    const file = join(dir, 'test.c'),
      bin = join(dir, 'test')
    const { code, manifest } = compileC(source, { library: true })
    const marks = (name, kind) => manifest.optimizations.some(o => o.fn === name && o.kind === kind)
    for (const { name, n, kind } of functions) {
      if (n >= 32) assert(marks(name, kind === 'pair' ? 'paired-indices' : 'grouped-indices'), name)
      assert.equal(
        marks(name, 'frequency-runs'),
        n >= 128 && (kind === 'prior' || kind === 'deposit'),
        name,
      )
    }
    const host = `
#ifdef _WIN32
#include <io.h>
#include <fcntl.h>
#endif
int main(void){
#ifdef _WIN32
 _setmode(_fileno(stdin),_O_BINARY);
 _setmode(_fileno(stdout),_O_BINARY);
#endif
 vy_state *vm=vy_new();
 if(!vm)return 1;
 int32_t h[4],*p=vy_buffer(vm,"p",NULL),*q=vy_buffer(vm,"q",NULL);
 static int32_t oldp[${keys}],oldq[${keys}];
 while(fread(h,4,4,stdin)==4){
  int32_t answer=0,status=0,*b=NULL;
  if((uint32_t)h[2]>${keys}u)return 2;
  size_t count=(size_t)h[2],bytes=0;
  if(fread(oldp,4,count,stdin)!=count||fread(oldq,4,count,stdin)!=count)return 3;
  memcpy(p,oldp,4*count);
  memcpy(q,oldq,4*count);
  char label[32];snprintf(label,sizeof label,"b%d",h[0]);
  b=vy_buffer(vm,label,&bytes);
  if(!b||bytes!=(size_t)h[3]*4||fread(b,bytes,1,stdin)!=1)return 4;
  switch(h[0]){
    ${functions.map(({ id, name }) => 'case ' + id + ':status=vy_call_' + name + '(vm,h[1],&answer);break;').join('\n')}
    default:return 5;
  }
  if(memcmp(oldp,p,4*count)||memcmp(oldq,q,4*count))return 6;
  if(fwrite(&status,4,1,stdout)!=1||fwrite(&answer,4,1,stdout)!=1||fwrite(b,bytes,1,stdout)!=1)return 7;
 }
 vy_free(vm);return ferror(stdin)||ferror(stdout);
}`
    writeFileSync(file, code + host)
    execFileSync('cc', [
      '-O3',
      '-std=c11',
      '-ffp-contract=off',
      '-fno-math-errno',
      ...(process.argv.includes('--sanitize')
        ? ['-fsanitize=undefined', '-fno-sanitize-recover=all']
        : []),
      file,
      '-o',
      bin,
      '-lm',
    ])
    const output = execFileSync(bin, [], {
      input,
      maxBuffer: expected.length + 1024,
      timeout: 60000,
    })
    assert.equal(output.length, expected.length)
    assert.equal(
      output.findIndex((v, i) => v !== expected[i]),
      -1,
    )
  },
)
