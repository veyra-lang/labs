import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync as read, writeFileSync as write, rmSync } from 'node:fs'
import { execFileSync, spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { buildNative } from '../src/native-build.mjs'
import { load } from '../src/index.mjs'
const available = !spawnSync(process.env.CC || 'cc', ['--version']).error
const run = (exe, args = []) => execFileSync(exe, args, { encoding: 'utf8' }).trim()
test('C11 native examples run without Node or a Wasm engine', { skip: !available }, () => {
  const dir = mkdtempSync(tmpdir() + '/veyra-binaries-')
  try {
    for (const name of [
      'hello',
      'masks',
      'fibonacci',
      'wave',
      'attention',
      'classifier',
      'compute',
      'stars',
      'route',
      'island',
      'xor',
    ]) {
      const code = read('examples/' + name + '.vey', 'utf8')
      const expected = load(code).call('main')
      const exe = dir + '/' + name
      buildNative(code, exe)
      const value = Number(run(exe))
      assert.ok(
        Math.abs(value - expected) < Math.max(1, Math.abs(expected)) * 1e-6,
        name + ' ' + value + ' expected ' + expected,
      )
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
test('native library instances, short circuiting, traps and ABI', { skip: !available }, () => {
  const dir = mkdtempSync(tmpdir() + '/veyra-library-')
  try {
    const code = `buffer a:byte[10] state n=0
      pub fn next(i:int)->int{ n+=1 a[i]=n return a[i] }
      pub fn div(a:int,b:int)->int = a/b
      pub fn flip(k:int)->int { var a=k var b=2 a,b=b,a return a+b }
      pub fn skip(i:int)->bool = i>=0 && i<10 && a[i]!=0
      pub fn forever(){while true{}}
      pub fn bo(x:real)->bool=bool(x/x)
    `
    buildNative(code, dir + '/mod.a', { library: true, budget: 512 })
    const harness = `#include "mod.h"
#include <assert.h>
#include <limits.h>
int main(void){
  vy_state *a=vy_new(), *b=vy_new();
  int32_t x=0;
  assert(!vy_call_next(a,2,&x) && x==1);
  assert(!vy_call_next(a,2,&x) && x==2);
  assert(!vy_call_next(b,2,&x) && x==1);
  assert(!vy_call_skip(b,12,&x) && x==0);
  assert(vy_call_next(a,10,&x)==1);
  assert(vy_call_div(a,1,0,&x)==2);
  assert(vy_call_div(a,INT_MIN,-1,&x)==2);
  assert(!vy_call_flip(a,INT_MAX,&x)&&x==INT_MIN+1);
  assert(!vy_call_bo(a,0.0f,&x)&&x==1);
  assert(vy_call_forever(a)==3);
  assert(!vy_call_next(b,3,&x) && x==2);
  vy_free(a);vy_free(b);return 0;
}`
    write(dir + '/test.c', harness)
    run(process.env.CC || 'cc', [
      '-O2',
      dir + '/test.c',
      dir + '/mod.a',
      '-lm',
      '-o',
      dir + '/test',
    ])
    run(dir + '/test')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test(
  'native, source, and Wasm with metadata reject the same invalid command line numbers',
  { skip: !available },
  () => {
    const dir = mkdtempSync(tmpdir() + '/veyra-args-')
    try {
      const code = 'pub fn main(n:int,x:real)->int=n'
      const exe = dir + '/args',
        file = exe + '.vey',
        wasm = exe + '.wasm'
      write(file, code)
      buildNative(code, exe)
      run(process.execPath, ['src/cli.mjs', 'build', file, '-o', wasm])
      for (const [command, prefix] of [
        [exe, []],
        ...[file, wasm].map(p => [process.execPath, ['src/cli.mjs', 'run', p, 'main']]),
      ]) {
        for (const pair of [
          ['1.5', '2'],
          ['2147483648', '2'],
          ['-2147483649', '2'],
          ['1', '1e40'],
          ['1', 'NaN'],
          ['1', '0xff'],
          ['', '2'],
        ]) {
          assert.notEqual(spawnSync(command, [...prefix, ...pair]).status, 0, pair.join(','))
        }
        assert.equal(run(command, [...prefix, '-2147483648', '-.5e+2']), '-2147483648')
      }
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  },
)

test(
  'native column tiles match Wasm and the scalar reference including their tails',
  { skip: !available },
  () => {
    const dir = mkdtempSync(tmpdir() + '/veyra-tiles-')
    const src = `tensor left[3,5] tensor right[5,19] tensor answer[3,19]
    buffer a:double[5] buffer b:double[45] buffer c:double[9]
    pub fn main()->double{
      for i in 0..3{for j in 0..5{left[i,j]=real(i-j)*0.338}}
      for i in 0..5{for j in 0..19{right[i,j]=real(i+j)*0.101}}
      matmul(left,right,answer)
      for k in 0..5{a[k]=double(k)*2.5}
      for j in 0..45{b[j]=double(j)*0.0061}
      var acc=1.0f64
      for col in 0..9{
        acc=0.25f64
        for k in 0..5{acc+=a[k]*b[k*9+col]}
        c[col]=acc
      }
      for j in 0..9{acc+=c[j]}
      for i in 0..3{for j in 0..19{acc+=double(answer[i,j])}}
      return acc
    }`
    try {
      const exe = dir + '/tiles'
      const expected = load(src, { simd: false, optimize: false }).call('main')
      assert.equal(load(src).call('main'), expected)
      buildNative(src, exe)
      assert.equal(Number(run(exe)), expected)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  },
)

test(
  'native and Wasm keep a temporary read by a compound update after a conditional swap',
  { skip: !available },
  () => {
    const text = `pub fn main(a: int, b: int) -> int {
    var x = a
    var y = b
    var t = 0
    if x > y {
        t = x
        x = y
        y = t
    }
    t /= -1
    return y
  }`
    const dir = mkdtempSync(tmpdir() + '/veyra-temporary-')
    try {
      const exe = dir + '/program'
      buildNative(text, exe)
      const scalar = load(text, { optimize: false, simd: false }),
        optimized = load(text)
      for (const [a, b] of [
        [-2147483648, 0],
        [-2147483648, -2147483648],
        [5, -2147483648],
        [3, 7],
        [8, 1],
      ]) {
        const expected = scalar.call('main', a, b)
        assert.equal(optimized.call('main', a, b), expected)
        assert.equal(Number(run(exe, [String(a), String(b)])), expected)
      }
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  },
)

test(
  'host writes to a bool global preserve scalar, vector and native semantics',
  { skip: !available },
  () => {
    const code = `state enabled = false
  buffer input: int[19]
  pub fn sum() -> int {
    var acc = 0
    for i in 0..19 {
        acc += enabled ? input[i] + 1 : 0
    }
    return acc
  }
  pub fn norm() -> int = int(enabled)
  pub fn both() -> bool = enabled && true`
    const values = [0, 1, -1, 42, -42, -2147483648, 2147483647]
    for (const settings of [{}, { simd: false }, { optimize: false, simd: false }]) {
      const instance = load(code, settings)
      for (const n of values) {
        instance.exports.enabled.value = n
        assert.equal(instance.call('sum'), n ? 19 : 0)
        assert.equal(instance.call('norm'), n ? 1 : 0)
        assert.equal(instance.call('both'), Boolean(n))
        assert.equal(instance.exports.enabled.value, n)
      }
    }
    const dir = mkdtempSync(tmpdir() + '/veyra-global-')
    try {
      buildNative(code, dir + '/logic.a', { library: true })
      write(
        dir + '/main.c',
        `#include "logic.h"
    #include <assert.h>
    int main(void) {
      vy_state *s=vy_new();
      assert(s);
      int32_t *p=vy_global(s,"enabled");
      assert(p);
      int32_t cases[]={0,1,-1,42,-42,INT32_MIN,INT32_MAX};
      for (size_t i=0;i<sizeof(cases)/sizeof(*cases);i++) {
        int32_t result=-1;
        *p=cases[i];
        assert(!vy_call_sum(s,&result) && result==19*!!cases[i]);
        assert(!vy_call_norm(s,&result) && result==!!cases[i]);
        assert(!vy_call_both(s,&result) && result==!!cases[i]);
        assert(*p==cases[i]);
      }
      vy_free(s);
      return 0;
    }`,
      )
      execFileSync(process.env.CC || 'cc', [
        '-std=c11',
        dir + '/main.c',
        dir + '/logic.a',
        '-lm',
        '-o',
        dir + '/host',
      ])
      run(dir + '/host')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  },
)
