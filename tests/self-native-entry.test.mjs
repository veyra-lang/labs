import assert from 'node:assert/strict'
import { test } from 'node:test'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { compilerSource } from '../compiler/source.mjs'
import { createCompiler } from '../compiler/browser.mjs'
import { buildCompilerWasm } from '../compiler/build.mjs'

const text = compilerSource()
const engine = createCompiler(buildCompilerWasm())
const source = `buffer x = [1, 2, 3, 4]
buffer b:byte[8]
mask flags[7]
list queued:int[] limit 12
text caption[6]
rng stream=42
pub fn total()->int {
    var sum=0
    for i in 0..x.len {sum+=x[i]}
    return sum
}
pub fn safe(n:int)->int=n/7
pub fn rem(n:int)->int=n % -1
pub fn neg(n:int)->int=n / -1
pub fn change(n:int)->int {
    var k=n
    k/= -3
    k%= 19
    return k
}
pub fn at(n:int)->int=x[n]
pub fn by(n:int)->int=1/n
pub fn shift(n:int)->int=at(n)+1
pub fn bit(n:int)->bool=flags[n]
pub fn pop()->int=queued.pop()
pub fn longWord(){caption.append("Too long")}
pub fn roll(n:int)->int=stream.roll(n)
pub fn operation(n:int){x.fill(7,0,n)}
pub fn runCheck(n:int){assert n>0}
pub fn depth(n:int)->int=if n>0{depth(n-1)+1}else{n}
pub fn packed(n:int)->int=dotI8(b,n,b,0,4)
pub fn early(n:int)->int{
    for i in 0..x.len{if i==n {return x[n+7]}}
    return n
}`
const fast = ['total', 'safe', 'rem', 'change']
const guarded = [
  'neg',
  'at',
  'by',
  'shift',
  'bit',
  'pop',
  'longWord',
  'roll',
  'operation',
  'runCheck',
  'depth',
  'packed',
  'early',
]
function wrapper(code, name) {
  const start = code.indexOf('int vy_call_' + name + '(')
  assert(start >= 0, name)
  return code.slice(start, code.indexOf('}\n', start))
}
test('only checked non-throwing library calls omit native recovery in an unmetered build', () => {
  for (const options of [{}, { optimize: false }, { budget: 100 }, { optimize: 'size' }, {}]) {
    const { code } = engine.emitLibrary(source, options)
    const { optimizations } = engine.copyManifest()
    const named = optimizations.filter(o => o.kind === 'native-direct-entry').map(o => o.fn)
    assert.deepEqual(named, options.optimize === false || options.budget ? [] : fast)
    for (const name of fast.concat(guarded)) {
      assert.equal(wrapper(code, name).includes('setjmp('), !named.includes(name), name)
    }
  }
})

test('the final native body check is closed to unfamiliar helpers and directives', () => {
  const testSource = text + '\n' + 'pub fn checkBody(n:int)->bool{used=n return plainBody(0)}'
  const { bytes } = engine.compile(testSource)
  const { exports } = new WebAssembly.Instance(new WebAssembly.Module(bytes))
  const input = new Uint8Array(exports.memory.buffer, exports.inputCapacity())
  const check = code => {
    const bytes = new TextEncoder().encode(code)
    input.set(bytes)
    return Boolean(exports.checkBody(bytes.length))
  }
  for (const body of [
    'I v0;v0=high(1,-2);',
    'for(;;){if(v0)break;}',
    'v0=(I)((U)v2+v4);',
    'v0=top(7);',
  ])
    assert(check(body), body)
  for (const body of [
    'unknown(v0);',
    'stop(3);',
    'stopped(ctx,4,0,0);',
    'f3(v0);',
    'indexOf(v0,3);',
    'divide(v1,v2);',
    'remain(v1,v2);',
    'checkedIndex(ctx,n,4);',
    '(*p)(v1);',
    'calls[n](v1);',
    '(stop)(3);',
    'stop /* before call */ (3);',
    'stop\\\n(3);',
    '\n#define low(x,y) stop(2)\nlow(1,2);',
    '\n#undef stop\n',
    '\n#include <other.h>\n',
    '\n#pragma clang loop unroll_count(7)\n',
    '%:define x 1\n',
    'x??/n',
  ])
    assert(!check(body), body)
})

test(
  'native status codes, output parameters and state survive all guarded failures',
  {
    skip: spawnSync('cc', ['--version']).status !== 0,
  },
  t => {
    const dir = mkdtempSync(join(tmpdir(), 'veyra-direct-'))
    t.after(() => rmSync(dir, { recursive: true, force: true }))
    const { code, header } = engine.emitLibrary(source)
    const harness = `#include "unit.h"
#include <stdio.h>
#define CHECK(x) do{if(!(x)){fprintf(stderr,"%d %s\\n",__LINE__,#x);return 1;}}while(0)
int main(void){
 vy_state*s=vy_new();
 int32_t x=987;
 CHECK(s && vy_call_total(s,&x)==0 && x==10);
 CHECK(vy_call_neg(s,INT32_MIN,&x)==2 && x==10);
 CHECK(vy_call_by(s,0,&x)==2 && x==10);
 CHECK(vy_call_at(s,-1,&x)==1 && x==10);
 CHECK(vy_call_shift(s,4,&x)==1 && x==10);
 CHECK(vy_call_early(s,3,&x)==1 && x==10);
 CHECK(vy_call_bit(s,7,&x)==1 && x==10);
 CHECK(vy_call_packed(s,5,&x)==1 && x==10);
 CHECK(vy_call_pop(s,&x)==6 && x==10);
 CHECK(vy_call_longWord(s)==6);
 CHECK(vy_call_roll(s,0,&x)==7 && x==10);
 CHECK(vy_call_runCheck(s,0)==5);
 CHECK(vy_call_operation(s,5)==1);
 CHECK(!vy_call_total(s,&x) && x==10);
 CHECK(!vy_call_operation(s,4));
 CHECK(!vy_call_total(s,&x) && x==28);
 vy_reset(s);
 CHECK(!vy_call_total(s,&x) && x==10);
 uint32_t state=42;
 for(unsigned i=0;i<65536;i++){
  state=state*1664525u+1013904223u;
  int32_t k=i==0?INT32_MIN:i==1?INT32_MAX:(int32_t)state;
  CHECK(!vy_call_safe(s,k,&x) && x==k/7);
  CHECK(!vy_call_rem(s,k,&x) && x==0);
  CHECK(!vy_call_change(s,k,&x) && x==(k/(-3))%19);
 }
 vy_free(s);
 return 0;
}`
    for (const [name, data] of [
      ['unit.h', header],
      ['unit.c', code],
      ['check.c', harness],
    ])
      writeFileSync(join(dir, name), data)
    const executable = join(dir, process.platform === 'win32' ? 'check.exe' : 'check')
    execFileSync(
      'cc',
      ['-std=c11', '-O3', '-ffp-contract=off', 'unit.c', 'check.c', '-lm', '-o', executable],
      { cwd: dir },
    )
    execFileSync(executable, [], { cwd: dir, timeout: 30000 })
  },
)
