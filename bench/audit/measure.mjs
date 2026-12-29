// Measure generated programs with identical batch sizes and compare all buffers after every round.
import { execFileSync as execute } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync as read, writeFileSync as write, rmSync } from 'node:fs'
import { tmpdir, cpus } from 'node:os'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import assert from 'node:assert/strict'
import { createCompiler } from '../../compiler/browser.mjs'
import { instantiate } from '../../src/index.mjs'
import { common, ld, suffix } from '../atlas/c-flags.mjs'
import { geometry, program, fill, modes } from './programs.mjs'
const { values: options } = parseArgs({
  options: {
    before: { type: 'string' },
    after: { type: 'string' },
    out: { type: 'string' },
    seed: { type: 'string', default: '914011' },
    quick: { type: 'boolean' },
  },
})
const seed = Number(options.seed)
assert(Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff)
assert(options.out, 'Pass --out=measurements.json')
const defaultTool = new URL('../../compiler/veyrac.wasm', import.meta.url)
const hash = v => createHash('sha256').update(v).digest('hex')
const files = [
  options.after ?? defaultTool,
  options.before ?? defaultTool,
  options.after ?? defaultTool,
]
const variants = files.map((f, i) => {
  const bytes = read(f)
  return {
    compiler: hash(bytes),
    tool: createCompiler(bytes),
    options: i === 2 ? { optimize: false, simd: false } : {},
  }
})
const directory = mkdtempSync(join(tmpdir(), 'veyra-test-timing-'))
const rounds = options.quick ? 3 : 13
const goal = options.quick ? 100000 : 1400000
const inputs = options.quick
  ? ['dense']
  : ['dense', 'irregular', 'flat', 'boundary', 'precision', 'spread']
const report = {
  seed,
  rounds,
  targetNs: goal,
  inputs,
  driver: hash(read(new URL('./measure.mjs', import.meta.url))),
  generator: hash(read(new URL('./programs.mjs', import.meta.url))),
  system: {
    node: process.version,
    machine: cpus()[0].model,
    flags: common,
    cc: execute('cc', ['--version'], { encoding: 'utf8' }).split('\n')[0],
  },
  builds: variants.map(({ compiler, options }) => ({ compiler, options })),
  shapes: [],
}
const bytes = a => Buffer.from(a.buffer, a.byteOffset, a.byteLength)
const median = a => a.slice().sort((x, y) => x - y)[a.length >> 1]
function stats(batch, samples) {
  const medians = samples.map(median)
  return {
    batch,
    samples,
    medians,
    before: medians[1] / medians[0],
    scalar: medians[2] / medians[0],
  }
}
function driver(arrays, names) {
  return `#define _POSIX_C_SOURCE 200809L
#include <stdlib.h>
#include <stdio.h>
#include <stdint.h>
#include <time.h>
#include <dlfcn.h>
#include <string.h>
enum { F=${names.length}, N=${arrays.length}, K=3, R=${rounds}, GOAL=${goal} };
const char *name[F]={${names.map(n => '"vy_call_' + n + '"')}};
const char *key[N]={${arrays.map(([n]) => '"' + n + '"')}};
size_t lengths[N]={${arrays.map(([, n]) => n)}};
typedef struct vy_state vy_state;
typedef int (*action)(vy_state*,int32_t,int32_t*);
typedef vy_state* (*factory)(void);
typedef void* (*column)(vy_state*,const char*,size_t*);
typedef void (*cleanup)(vy_state*);
static unsigned char *source[N],*dest[K][N];
static action calls[K][F];
static vy_state *state[K];
static void *lib[K];
static int32_t answer[K];
static volatile int32_t sink;
static int32_t arg;
static double now(void){
 struct timespec t;
 clock_gettime(CLOCK_MONOTONIC,&t);
 return 1000000000.0*t.tv_sec+t.tv_nsec;
}
static double run(int k,int f,int n){
 for(int i=0;i<N;i++)memcpy(dest[k][i],source[i],lengths[i]);
 int32_t result=0;
 int status=0;
 action fn=calls[k][f];
 double start=now();
 for(int j=0;j<n;j++)status|=fn(state[k],arg,&result);
 double dt=now()-start;
 sink=result;
 if(status)exit(4);
 answer[k]=result;
 return dt;
}
int main(int argc,char **argv){
 if(argc!=K+1)return 1;
 for(int k=0;k<K;k++){
  lib[k]=dlopen(argv[1+k],RTLD_NOW|RTLD_LOCAL);
  if(!lib[k]){fputs(dlerror(),stderr);return 2;}
  state[k]=((factory)dlsym(lib[k],"vy_new"))();
  if(!state[k])return 3;
  for(int i=0;i<N;i++){
   size_t size=0;
   dest[k][i]=((column)dlsym(lib[k],"vy_buffer"))(state[k],key[i],&size);
   if(!dest[k][i]||size!=lengths[i])return 5;
   if(!k)source[i]=malloc(lengths[i]);
   if(!source[i])return 10;
  }
  for(int f=0;f<F;f++){
   calls[k][f]=(action)dlsym(lib[k],name[f]);
   if(!calls[k][f])return 6;
  }
 }
 while(fread(&arg,4,1,stdin)==1){
  for(int i=0;i<N;i++)if(fread(source[i],lengths[i],1,stdin)!=1)return 7;
  for(int f=0;f<F;f++){
   for(int k=0;k<K;k++)run(k,f,1);
   int n=4;
   double dt=0;
   do {
    dt=0;
    for(int k=0;k<K;k++){double t=run(k,f,n);if(k<2&&t>dt)dt=t;}
    if(dt>=GOAL*0.25||n>=131072)break;
    n*=2;
   }while(1);
   double scaled=GOAL*(double)n/(dt>0?dt:1);
   n=scaled<8?8:scaled>32768?32768:(int)scaled;
   double samples[K][R];
   for(int r=-1;r<R;r++){
    for(int j=0;j<K;j++){
     int k=(f+r+K+(r%2?j:K-j))%K;
     double ns=run(k,f,n)/n;
     if(r>=0)samples[k][r]=ns;
    }
    for(int k=1;k<K;k++){
     if(answer[k]!=answer[0])return 8;
     for(int i=0;i<N;i++)if(memcmp(dest[k][i],dest[0][i],lengths[i]))return 9;
    }
   }
   printf("%d",n);
   for(int k=0;k<K;k++)for(int r=0;r<R;r++)printf(" %.9f",samples[k][r]);
   puts("");
  }
 }
 for(int i=0;i<N;i++)free(source[i]);
 for(int k=0;k<K;k++){((cleanup)dlsym(lib[k],"vy_free"))(state[k]);dlclose(lib[k]);}
 return ferror(stdin)||ferror(stdout);
}`
}

function measureWasm(engines, names, arrays, arg, base) {
  const snapshot = vm => Buffer.from(vm.exports.memory.buffer)
  const out = {}
  for (const [f, name] of names.entries()) {
    const work = engines.map(vm => {
      const invoke = vm.exports[name]
      const restore = arrays.map(([k], i) => [bytes(vm.arrays[k]), base[i]])
      return n => {
        for (const [to, from] of restore) from.copy(to)
        let result = 0
        const start = performance.now()
        for (let i = 0; i < n; i++) result = invoke(arg)
        return { duration: (performance.now() - start) * 1e6, result }
      }
    })
    for (const call of work) call(1)
    let n = 4,
      dt
    for (;;) {
      dt = Math.max(...work.map(call => call(n).duration))
      if (dt >= goal * 0.25 || n >= 131072) break
      n *= 2
    }
    n = Math.max(8, Math.min(500000, Math.floor((goal * n) / Math.max(1, dt))))
    const samples = work.map(() => [])
    for (let i = -1; i < rounds; i++) {
      const answer = []
      for (let j = 0; j < 3; j++) {
        const k = (f + i + 3 + (i % 2 ? j : 3 - j)) % 3
        const { result, duration } = work[k](n)
        answer[k] = result
        if (i >= 0) samples[k].push(duration / n)
      }
      for (let k = 1; k < 3; k++) {
        assert.equal(answer[k], answer[0], name)
        assert(snapshot(engines[k]).equals(snapshot(engines[0])), name)
      }
    }
    assert(
      samples.flat().every(v => Number.isFinite(v) && v > 0),
      JSON.stringify({ name, n, samples }),
    )
    out[name] = stats(n, samples)
  }
  return out
}
function check(index) {
  const shape = geometry(seed, index),
    text = program(shape)
  const engines = variants.map(({ tool, options }) =>
    instantiate(tool.compile(text, { ...options, metadata: true }).bytes),
  )
  const names = engines[0].manifest.functions.map(f => f.name)
  const arrays = Object.entries(engines[0].arrays).map(([k, a]) => [k, a.byteLength])
  const row = {
    index,
    shape,
    source: hash(text),
    wasmLabels: engines.map(e => e.manifest.optimizations),
    nativeLabels: [],
    data: {},
  }
  const libraries = variants.map(({ tool, options }, i) => {
    const { code } = tool.emitLibrary(text, options)
    row.nativeLabels.push(tool.copyManifest().optimizations)
    const base = join(directory, 'build' + i)
    write(base + '.c', code)
    execute('cc', [...common, ...ld, '-std=c11', base + '.c', '-o', base + suffix, '-lm'])
    return base + suffix
  })
  const cli = join(directory, 'driver')
  write(cli + '.c', driver(arrays, names))
  execute('cc', ['-O3', '-std=c11', cli + '.c', '-o', cli, '-ldl'])
  const nativeInput = []
  for (const mode of inputs) {
    const arg =
      (seed ^ Math.imul(index + 1, 65537) ^ Math.imul(modes.indexOf(mode) + 1, 1234567)) | 0
    fill(engines[0], arg, shape, mode)
    const base = arrays.map(([k]) => Buffer.from(bytes(engines[0].arrays[k])))
    const batch = Buffer.concat([bytes(Int32Array.of(arg)), ...base])
    nativeInput.push(batch)
    row.data[mode] = {
      arg,
      input: hash(batch),
      wasm: measureWasm(engines, names, arrays, arg, base),
      native: {},
    }
  }
  const raw = execute(cli, libraries, { input: Buffer.concat(nativeInput), encoding: 'utf8' })
    .trim()
    .split('\n')
  assert.equal(raw.length, names.length * inputs.length)
  let t = 0
  for (const mode of inputs)
    for (const name of names) {
      const [batch, ...samples] = raw[t++].split(' ').map(Number)
      assert.equal(samples.length, 3 * rounds)
      assert(
        samples.every(v => Number.isFinite(v) && v > 0),
        JSON.stringify({ name, batch, samples }),
      )
      row.data[mode].native[name] = stats(
        batch,
        [0, 1, 2].map(k => samples.slice(k * rounds, (k + 1) * rounds)),
      )
    }
  report.shapes.push(row)
  console.log(new Date().toISOString(), index, shape.n, shape.slots)
}
try {
  for (let i = 0; i < (options.quick ? 1 : 6); i++) check(i)
  for (const [i, file] of files.entries()) assert.equal(hash(read(file)), report.builds[i].compiler)
  assert.equal(hash(read(new URL('./measure.mjs', import.meta.url))), report.driver)
  assert.equal(hash(read(new URL('./programs.mjs', import.meta.url))), report.generator)
  write(options.out, JSON.stringify(report) + '\n', { flag: 'wx' })
} finally {
  rmSync(directory, { recursive: true, force: true })
}
