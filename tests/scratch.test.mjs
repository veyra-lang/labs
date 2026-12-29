import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read, writeFileSync as write, mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync as exec, spawnSync } from 'node:child_process'
import { Worker } from 'node:worker_threads'
import { analyze, compile, instantiate, format, load, prepareFlow } from '../src/index.mjs'
import { compileC } from '../src/native.mjs'
import { documentInfo } from '../src/language-service.mjs'

const sample = read(new URL('../examples/scratch.vey', import.meta.url), 'utf8')
const variants = [
  {},
  { debug: true },
  { optimize: false },
  { optimize: 'size' },
  { metadata: false },
]
const supportingNative = process.platform !== 'win32' && !spawnSync('cc', ['--version']).error

test('The arena reuses a temporary histogram without overwriting the caller or persistent HUD', () => {
  for (const options of variants) {
    const game = load(sample, options)
    assert.deepEqual(Object.keys(game.arrays), ['hud'])
    assert.equal(game.manifest.footprint.scratch, 16448)
    assert.equal(game.manifest.footprint.payload, 16)
    const memory = game.exports.memory.buffer
    for (const seed of [17, 21, 17]) {
      const answer = game.call('main', seed)
      if (seed === 17) assert.equal(answer, 906011)
      assert.equal(game.arrays.hud[3], seed)
    }
    assert.deepEqual(Array.from(game.arrays.hud), [906, 11, 0, 17])
    assert.equal(game.exports.memory.buffer, memory)
  }
  assert.equal(compileC(sample, { library: true }).manifest.footprint.scratch, 16448)
  assert.equal(analyze(sample, { maxBytes: 16464 }).manifest.footprint.scratch, 16448)
  assert.throws(() => compile(sample, { maxBytes: 16463 }), { code: 'V8013' })
})

test('Hundreds of sequential functions share a single 16 KiB slab, across the page boundary too', () => {
  const owners = Array.from(
    { length: 320 },
    (_, i) =>
      `fn f${i}()->int {scratch tmp:int[4096] let old=tmp[7] tmp[7]=${i + 1} return old+tmp[7]}`,
  )
  const calls = owners.map((_, i) => 'sum += f' + i + '()').join('\n')
  const s = owners.join('\n') + '\npub fn main()->int{var sum=0\n' + calls + '\nreturn sum}'
  const vm = load(s, { maxBytes: 16384 })
  assert.equal(vm.manifest.footprint.scratch, 16384)
  assert.equal(vm.manifest.memory, 65536)
  assert.equal(vm.call('main'), 51360)
  assert.equal(vm.call('main'), 51360)
  assert.throws(() => compile(s, { maxBytes: 16383 }), { code: 'V8013' })
  const edge = analyze('pub fn main(){scratch tmp:byte[65537]}', { maxBytes: 65537 }).manifest
  assert.equal(edge.footprint.scratch, 65537)
  assert.equal(edge.memory, 131072)
})

test('A zero-storage recursive component preserves the largest child requirement', () => {
  const source = `
  fn stage(n:int)->int {scratch tmp:int[9] tmp[0]=100 return g(n)+tmp[0]}
  fn g(n:int)->int=n==0?s(1):h(n-1)
  fn h(n:int)->int=g(n)
  fn s(n:int)->int{scratch tmp:int[7] tmp[0]=4 return tmp[0]}
  pub fn main()->int=stage(5)`
  const vm = load(source)
  assert.equal(vm.call('main'), 104)
  assert.equal(vm.manifest.footprint.scratch, 64)
  for (const path of ['owner(n)', '((owner))(n)', 'n |> owner', 'n |> ((owner))']) {
    const s = `fn owner(n:int)->int {scratch live:int[32] return helper(n)} fn helper(n:int)->int=${path}`
    for (const build of [compile, compileC, analyze])
      assert.throws(
        () => build(s),
        e => e.code === 'V2611' && e.message.includes('live'),
      )
  }
})

test('The compiler checks placement, aliases, overflow, worker boundaries and precise diagnostics', () => {
  for (const [text, code] of [
    ['scratch name:int[9]', 'V2610'],
    ['fn f(){let value=1 scratch name:int[4]}', 'V2610'],
    ['fn f(){ if true {scratch name:int[3]} }', 'V2610'],
    ['fn f(){scratch a:int[8] scratch a:int[2]}', 'V8005'],
    ['fn f(k:int){scratch name:int[k]}', 'V2613'],
    ['fn f(){scratch name:byte[0]}', 'V2613'],
    ['fn f(){scratch name:double[2147483647]}', 'V2613'],
    ['fn f(){scratch name:int[8]=[1;8]}', 'V2616'],
    ['fn f()->int{scratch name:int[12] return name}', 'V8007'],
    ['fn f(){scratch name:int[12]} pub fn read()->int=name[0]', 'V2102'],
    [
      'field a[16]{x:real} pub kernel fn draw(){scratch tmp:real[16] each v in a{v.x=2.0}}',
      'V2612',
    ],
  ]) {
    for (const build of [compile, compileC, analyze])
      assert.throws(
        () => build(text),
        { code: build === compileC && code === 'V2102' ? 'V8006' : code },
        text,
      )
  }
  const sources = [
    { name: 'main.vey', source: 'pub fn main()->int = recurse()' },
    {
      name: 'stage.vey',
      source: 'fn recurse()->int {\\n scratch binsλ:int[7]\\n return recurse()\\n}'.replaceAll(
        '\\n',
        '\n',
      ),
    },
  ]
  assert.throws(() => compile(sources), {
    code: 'V2611',
    file: 'stage.vey',
    line: 2,
    column: 10,
    length: 5,
  })
  assert.equal(load('pub fn main()->int { let scratch=42 return scratch }').call('main'), 42)
  assert.equal(analyze('pub fn main()->int=42').manifest.footprint.scratch, undefined)
})

test('Bounds traps, early returns and exhausted budgets cannot leak old values into a later call', () => {
  const source = `pub fn main(i:int)->int {
    scratch local:int[8]
    let old=local[0]
    local[0]=42
    if i==0 { return old }
    return local[i]+old
  }`
  for (const debug of [false, true]) {
    const vm = load(source, { debug, fuel: 9 })
    vm.exports.$fuel.value = 8
    assert.throws(() => vm.call('main', 0))
    assert.equal(vm.exports.$fuel.value, 0)
    vm.exports.$fuel.value = 9
    assert.equal(vm.call('main', 0), 0)
    assert.equal(vm.exports.$fuel.value, 0)
    vm.exports.$fuel.value = 9
    assert.throws(
      () => vm.call('main', 8),
      e => !debug || (e.code === 'V3001' && e.buffer === 'local' && e.length === 8),
    )
    vm.exports.$fuel.value = 9
    assert.equal(vm.call('main', 0), 0)
    assert.deepEqual(Object.keys(vm.arrays), [])
  }
})

test('Test-only scratch is omitted from production and cleared for every generated sample', () => {
  const source =
    'pub fn main()->int=2 test "scratch" for n in samples(200,seed:3){scratch tmp:int[32] assert tmp[0]==0 tmp[0]=n}'
  const release = compile(source).manifest
  assert.equal(release.memory, 0)
  assert.equal(release.footprint.scratch, undefined)
  const check = load(source, { tests: true })
  assert.equal(check.manifest.footprint.scratch, 128)
  check.call(check.manifest.tests[0].name)
})

test('Mixed typed slabs, decimals and growing collections retain their own storage', () => {
  const source = `
    big price[10]
    list items:int[] limit 50000
    pub fn main()->int{
      scratch a:byte[7]
      scratch b:int[26]
      scratch c:real[3]
      scratch d:double[5]
      scratch x:bool[9]
      a[4]=261 b[24]=2 c[0]=3.0 d[2]=6.0 x[0]=true
      items.reserve(50000)
      items.push(1)
      price=4n
      return a[4]+b[24]+int(c[0])+int(d[2])+int(x[0])+price.digits+items[0]
    }`
  for (const opts of variants) {
    const vm = load(source, opts)
    assert.equal(vm.manifest.footprint.scratch, 199)
    assert.equal(vm.call('main'), 19)
    assert.equal(vm.call('main'), 19)
  }
})

test('The formatter and language service preserve local scratch references', () => {
  const source = 'pub fn main(n:int)->int{scratch taps:int[8] taps.fill(8) return taps[n]}'
  const first = format(source)
  assert.equal(format(first), first)
  assert.match(first, /scratch taps: int\[8\]\n/)
  const ide = documentInfo(source)
  const position = { line: 0, character: source.lastIndexOf('taps') }
  assert.deepEqual(ide.diagnostics, [])
  assert.match(ide.hover(position), /^local buffer taps: int/)
  assert.equal(ide.findReferences(position).length, 3)
  assert.ok(ide.complete().some(term => term.label === 'buffer'))
  assert.ok(!ide.complete().some(term => term.label === 'scratch'))
})

test('Parallel Wasm instances never share scratch state', async () => {
  const module = new WebAssembly.Module(compile(sample, { metadata: false }).bytes)
  const run = seed =>
    new Promise((resolve, reject) => {
      const code = `import {workerData,parentPort} from 'node:worker_threads'
      const e=new WebAssembly.Instance(workerData.module,{math:Math}).exports
      let value=0
      for(let i=0;i<80;i++)value=e.main(workerData.seed)
      parentPort.postMessage(value)`
      const thread = new Worker(new URL('data:text/javascript,' + encodeURIComponent(code)), {
        workerData: { module, seed },
      })
      thread.once('message', resolve)
      thread.once('error', reject)
    })
  const expected = load(sample)
  const seeds = [17, 63, 38, 19]
  assert.deepEqual(
    await Promise.all(seeds.map(run)),
    seeds.map(seed => expected.call('main', seed)),
  )
})

test(
  'A native library owns each slab, charges initialization and recovers after a trap',
  { skip: !supportingNative },
  () => {
    const dir = mkdtempSync(join(tmpdir(), 'veyra-transient-'))
    try {
      const code = `pub fn main(n:int)->int {
      scratch local:int[64]
      let old=local[0]
      local[0]=n
      if n<0{return local[n]}
      return old+local[0]
    }`
      for (const budget of [64, 65]) {
        const module = compileC(code, { library: true, budget })
        write(join(dir, 'module.c'), module.code)
        write(join(dir, 'module.h'), module.header)
        write(
          join(dir, 'runner.c'),
          `#include "module.h"
        #include <pthread.h>
        #include <stdint.h>
        #include <stdlib.h>
        static void *work(void *opaque){
          int32_t n=(int32_t)(intptr_t)opaque,out=-1;
          vy_state *s=vy_new();
          if(!s||vy_buffer(s,"local",NULL))abort();
          if(${budget}==64){
            if(vy_call_main(s,3,&out)!=3||out!=-1)abort();
          }else{
            for(int i=0;i<2000;i++){
              if(vy_call_main(s,n,&out)||out!=n)abort();
              if(vy_call_main(s,-1,&out)!=1||out!=n)abort();
            }
          }
          vy_free(s);return NULL;
        }
        int main(void){
          pthread_t t;
          if(pthread_create(&t,NULL,work,(void*)(intptr_t)33))return 1;
          work((void*)(intptr_t)11);
          return pthread_join(t,NULL);
        }`,
        )
        exec('cc', ['-std=c11', '-O3', '-pthread', 'module.c', 'runner.c', '-lm', '-o', 'run'], {
          cwd: dir,
        })
        exec(join(dir, 'run'), [], { cwd: dir })
      }
    } finally {
      rmSync(dir, { force: true, recursive: true })
    }
  },
)

test('Worker row ranges cannot overwrite temporary or retained storage', async t => {
  const source = `
  field dots[1025]{x:real}
  kernel fn grow(amount:real){each d in dots {d.x+=amount}}
  flow move(dx:real){grow(dx)}
  pub fn work(value:int)->int{
    scratch slots:int[1030]
    let old=slots[0]
    slots.fill(value)
    return old+slots[1029]
  }`
  const vm = load(source)
  assert.equal(vm.call('work', 33), 33)
  const memory = new Uint8Array(vm.exports.memory.buffer)
  const scratchStart = vm.manifest.footprint.payload + vm.manifest.footprint.alignment
  const previous = memory.slice(scratchStart)
  const runner = await prepareFlow(vm, 'move', { backend: 'workers', workers: 2 })
  t.after(() => runner.dispose())
  await runner.run(0.5)
  assert.equal(vm.arrays['dots.x'][1024], 0.5)
  assert.deepEqual(memory.slice(scratchStart), previous)
  assert.equal(vm.call('work', 8), 8)
})

test('A previous constant scratch length can size a sibling and parameters hide global constants', () => {
  const text =
    'pub fn main()->int {scratch a:byte[17] scratch b:int[a.len] a[16]=7 b[16]=9 return a[16]+b[16]}'
  const vm = load(text)
  assert.equal(vm.call('main'), 16)
  assert.equal(vm.manifest.footprint.scratch, 85)
  assert.throws(() => compile('const N=8 pub fn main(N:int){scratch tmp:int[N]}'), {
    code: 'V2613',
  })
})

test('Unaligned sibling starts and byte helpers keep their bounds and reset at entry', () => {
  const text = `
    pub fn main(x:int)->int{
      scratch prefix:int[1]
      scratch a:int[128]
      scratch chars:byte[16]
      let old=chars[0]
      let n=writeText(chars,0,"hi")
      prefix[0]=x
      a.fill(x)
      for i in 0..a.len{a[i]+=i}
      return prefix[0]+a[127]+n+old
    }`
  for (const options of variants) {
    const vm = load(text, options)
    new Uint8Array(vm.exports.memory.buffer).fill(255)
    assert.equal(vm.call('main', 17), 163)
    assert.equal(vm.call('main', 18), 165)
  }
})
