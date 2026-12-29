import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildCompilerWasm } from '../compiler/build.mjs'
import { createCompiler } from '../compiler/browser.mjs'
import { instantiate, collection } from '../src/index.mjs'

const compiler = createCompiler(buildCompilerWasm())
const budget = 64
const initial = 'π'
const value = '∆Ω🙂あ'
const operations = ['set', 'append', 'trySet', 'tryAppend'].flatMap(op =>
  ['b', JSON.stringify(value)].map(arg => ({ op, arg, append: /append/i.test(op) })),
)
const size = text => Buffer.byteLength(text, 'utf8')
function program(dynamic) {
  const storage = dynamic ? '[] limit 48' : '[48]'
  const methods = operations
    .map(({ op, arg }, index) => {
      const call = 'a.' + op + '(' + arg + ')'
      const body = op.startsWith('try') ? 'return ' + call : call + ' return true'
      return `pub fn transfer${index}(spend:int)->bool {repeat spend {}
  ${body}
}`
    })
    .join('\n')
  return `text a${storage}
text b${storage}
pub fn seed(){a.set("${initial}") b.set("${value}")}
pub fn self(){a.set(a) a.append(a)}
pub fn empty(){a.set(b) a.append(a)}
${methods}`
}

test('metered text copies commit every byte together, even across a growing region', () => {
  for (const dynamic of [false, true])
    for (const debug of [false, true]) {
      const source = program(dynamic)
      const { bytes } = compiler.compile(source, {
        file: 'move.vey',
        debug,
        budget,
        metadata: true,
      })
      const module = new WebAssembly.Module(bytes)
      const required = 2 + size(value) + Number(dynamic)
      for (const [id, { append }] of operations.entries()) {
        for (let remaining = 0; remaining <= required + 1; remaining++) {
          const vm = instantiate(module),
            a = collection(vm, 'a'),
            b = collection(vm, 'b')
          vm.call('seed')
          const before = new Uint8Array(vm.exports.memory.buffer).slice()
          const capacity = a.capacity
          vm.exports.$fuel.value = budget
          const run = () => vm.call('transfer' + id, budget - remaining)
          if (remaining < required) {
            assert.throws(run, e =>
              debug ? e.code === 'V3004' : e instanceof WebAssembly.RuntimeError,
            )
            assert.equal(vm.exports.$fuel.value, 0)
            assert.equal(a.capacity, capacity)
            assert.deepEqual(new Uint8Array(vm.exports.memory.buffer), before)
            assert.equal(a.string(), initial)
            vm.exports.$fuel.value = required
            assert.equal(runOnce(vm, id), true)
            assert.equal(vm.exports.$fuel.value, 0)
          } else {
            assert.equal(run(), true)
            assert.equal(vm.exports.$fuel.value, remaining - required)
          }
          assert.equal(a.string(), (append ? initial : '') + value)
          assert.equal(b.string(), value)
        }
      }
      const vm = instantiate(module)
      vm.call('empty')
      assert.equal(collection(vm, 'a').string(), '')
      vm.call('seed')
      vm.call('self')
      assert.equal(collection(vm, 'a').string(), initial + initial)
      vm.exports.$fuel.value = 8
      assert.throws(
        () => vm.call('transfer0', 0),
        e => !debug || (e.file === 'move.vey' && e.line === 7),
      )
    }
})
function runOnce(vm, id) {
  return vm.call('transfer' + id, 0)
}

test('a corrupt logical length cannot cross a text column or reach a neighbouring region', () => {
  for (const dynamic of [false, true]) {
    const vm = instantiate(compiler.compile(program(dynamic), { metadata: true }))
    vm.call('seed')
    const before = new Uint8Array(vm.exports.memory.buffer).slice()
    for (const n of [-1, 49, 2147483647, -2147483648]) {
      vm.exports._seq_b_length.value = n
      assert.equal(vm.call('transfer4', 0), false)
      assert.throws(() => vm.call('transfer0', 0))
      vm.exports._seq_b_length.value = size(value)
      vm.exports._seq_a_length.value = n
      assert.equal(vm.call('transfer6', 0), false)
      assert.throws(() => vm.call('transfer2', 0))
      vm.exports._seq_a_length.value = size(initial)
      assert.deepEqual(new Uint8Array(vm.exports.memory.buffer), before)
    }
    assert.equal(collection(vm, 'b').string(), value)
  }
})

const native = !spawnSync('cc', ['--version']).error
test(
  'native transfer traps leave every byte, borrowed allocation and result untouched',
  { skip: !native },
  t => {
    const dir = mkdtempSync(join(tmpdir(), 'veyra-move-'))
    t.after(() => rmSync(dir, { recursive: true, force: true }))
    for (const dynamic of [false, true]) {
      const { code, header } = compiler.emitLibrary(program(dynamic), { budget })
      const bytes = text => [...Buffer.from(text)].join(',')
      const required = 2 + size(value) + Number(dynamic)
      const host = `#include "module.h"
#include <stdio.h>
#include <string.h>
#define CHECK(x) do { if(!(x)) {fprintf(stderr,"line %d failed: %s\\n",__LINE__,#x);return 1;} } while(0)
int main(void){
  int (*methods[])(vy_state*,int32_t,int32_t*)={${operations.map((_, i) => 'vy_call_transfer' + i).join(',')}};
  unsigned char first[]={${bytes(initial)}}, next[]={${bytes(value)}};
  vy_state *s=vy_new();
  CHECK(s && vy_call_empty(s)==0);
  for(unsigned i=0;i<${operations.length};i++){
    for(int left=0;left<=${required + 1};left++){
      vy_reset(s);
      CHECK(!vy_call_seed(s));
      size_t cap=0,after=0;
      int32_t result=12;
      unsigned char old[48];
      unsigned char *p=vy_buffer(s,"_seq_a_data",&cap);
      CHECK(p && cap>=sizeof first && cap<=sizeof old);
      memcpy(old,p,cap);
      int status=methods[i](s,${budget}-left,&result);
      if(left<${required}){
        CHECK(status==3 && result==12 && !*(int32_t*)vy_global(s,"$fuel"));
        CHECK(vy_buffer(s,"_seq_a_data",&after)==p && after==cap && !memcmp(old,p,cap));
        CHECK(*(int32_t*)vy_global(s,"_seq_a_length")==sizeof first);
        CHECK(!methods[i](s,0,&result));
      }else{
        CHECK(!status && *(int32_t*)vy_global(s,"$fuel")==left-${required});
      }
      p=vy_buffer(s,"_seq_a_data",&after);
      size_t prefix=i&2?sizeof first:0;
      CHECK(result && p && after>=prefix+sizeof next);
      CHECK(*(int32_t*)vy_global(s,"_seq_a_length")==prefix+sizeof next);
      CHECK(!memcmp(p,first,prefix) && !memcmp(p+prefix,next,sizeof next));
      CHECK(!memcmp(vy_buffer(s,"_seq_b_data",NULL),next,sizeof next));
    }
  }
  vy_reset(s);
  CHECK(!vy_call_seed(s) && !vy_call_self(s));
  unsigned char *self=vy_buffer(s,"_seq_a_data",NULL);
  CHECK(!memcmp(self,first,sizeof first) && !memcmp(self+sizeof first,first,sizeof first));
  int32_t result=99;
  *(int32_t*)vy_global(s,"_seq_b_length")=2147483647;
  CHECK(vy_call_transfer0(s,0,&result)==6 && result==99);
  vy_free(s);
  return 0;
}`
      for (const [name, text] of [
        ['generated.c', code],
        ['module.h', header],
        ['host.c', host],
      ])
        writeFileSync(join(dir, name), text)
      const exe = join(dir, process.platform === 'win32' ? 'run.exe' : 'run')
      execFileSync('cc', ['-std=c11', '-O3', 'generated.c', 'host.c', '-lm', '-o', exe], {
        cwd: dir,
      })
      execFileSync(exe, [], { cwd: dir })
    }
  },
)
