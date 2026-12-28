import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import wabtLoader from 'wabt'
import { compile, load } from '../src/index.mjs'
import { compileC } from '../src/native.mjs'
import { pair } from './reference/pair.mjs'

const types = ['real', 'double']
const methods = ['map', 'motion', 'columns', 'reverse', 'partial']
const scalar = { simd: false, optimize: false }
const tag = type => (type === 'real' ? 'f32x4' : 'f64x2')
const has = (vm, fn, kind) => vm.manifest.optimizations.some(o => o.fn === fn && o.kind === kind)

function suite(t, n) {
  return `buffer x: ${t}[160] buffer y: ${t}[160] buffer z: ${t}[160]
state seen=0 state last: ${t}=0.0
pub fn map(seed:int)->${t} {
  var p=0
  var s: ${t}=0.0
  var b: ${t}=0.0
  let row=seed&7
  for i in 1..${n + 1}{
    p=i+row
    let d=x[p+1]-x[p-1]
    y[p]+=d*0.25
    z[p]=min(2.0,max(-2.0,y[p]+x[i]))
    s+=sqrt(abs(z[p]))+floor(x[i])
    b-=z[p]
  }
  seen=p
  last=b
  return s-b
}
pub fn motion(seed:int)->${t}{
  var a: ${t}=0.0
  var b: ${t}=0.0
  var old: ${t}=0.0
  var s: ${t}=0.0
  for i in 1..${n + 1} {
    a=x[i]
    b=y[i]
    for j in 2..=10 {
      old=a
      a=b
      b=old-b*0.25
      if a<=0.0 { a= -a b= -b*0.75 }
    }
    z[i]=old
    y[i]=a
    s+=b
  }
  last=old
  return s
}
pub fn columns(seed:int)->${t}{
  var a: ${t}=0.0
  for row in 1..5 {
    for j in 1..12 {
      a= -0.125
      for k in 0..7 { a+=y[k*13+j]*x[row*9+k] }
      z[row*14+j]=a
    }
  }
  return a
}
pub fn reverse(seed:int)->${t}{
  var a: ${t}=0.0
  var s: ${t}=0.0
  for i in 6..${n + 6} {
    a=0.0
    for j in 0..7 { a+=x[i-j]*y[j] }
    z[i]=a
    s-=a
  }
  last=a
  return s
}
pub fn partial(seed:int)->${t}{
  for i in 0..19 {
    z[i]=x[i]
    y[i]=x[i+150]
  }
  return y[0]
}`
}

function fill(vm, seed) {
  const values = [0, -0, 0.125, -0.125, 3.125, 2 ** 23, -(2 ** 23), 2 ** -90, -11.75]
  for (const [j, key] of ['x', 'y', 'z'].entries()) {
    const data = vm.arrays[key]
    for (let i = 0; i < data.length; i++) {
      data[i] =
        seed < 4 ? values[(i * 7 + j + seed) % values.length] : Math.sin(i + seed * (j + 1)) * 0.9
    }
  }
  vm.exports.seen.value = 0
  vm.exports.last.value = 0
}

const bytes = a => Buffer.from(a.buffer, a.byteOffset, a.byteLength)
function result(run) {
  try {
    return run()
  } catch (e) {
    if (e instanceof WebAssembly.RuntimeError) return 'trap'
    throw e
  }
}

for (const type of types) {
  test(
    type +
      ' packed rows, independent time steps, column tiles and reverse windows agree byte for byte',
    () => {
      for (const n of [16, 17, 18, 19, 24, 31, 32, 63, 64]) {
        const source = suite(type, n)
        const { current: fast, compare } = pair(source)
        const plain = load(source, scalar)
        for (const vm of [fast, compileC(source, { library: true })]) {
          assert(has(vm, 'map', tag(type) + '-rows'))
          assert(has(vm, 'motion', 'parallel-trajectories'))
          assert(has(vm, 'columns', tag(type) + '-columns'))
          assert(has(vm, 'reverse', tag(type) + '-offsets'))
          assert(!has(vm, 'partial', tag(type) + '-rows'))
        }
        for (const fn of methods)
          for (let k = 0; k < 8; k++) {
            fill(fast, k)
            fill(plain, k)
            const expected = result(() => plain.call(fn, k))
            assert.equal(
              result(() => compare(fn, k)),
              expected,
              fn,
            )
            assert.equal(expected === 'trap', fn === 'partial')
            assert.deepEqual(
              Buffer.from(fast.exports.memory.buffer),
              Buffer.from(plain.exports.memory.buffer),
              fn,
            )
            for (const key of ['seen', 'last'])
              assert.equal(fast.exports[key].value, plain.exports[key].value, fn)
          }
      }
    },
  )

  test(
    type + ' emitted Wasm contains vector arithmetic, masked updates, ordered extracts and stores',
    async () => {
      const wabt = await wabtLoader()
      function inspect(options) {
        const module = wabt.readWasm(compile(suite(type, 32), options).bytes, {})
        try {
          module.validate()
          return module.toText({ foldExprs: false, inlineExport: false })
        } finally {
          module.destroy()
        }
      }
      const fast = inspect({})
      for (const op of [
        'v128.load ',
        'v128.store ',
        'v128.bitselect',
        tag(type) + '.mul',
        tag(type) + '.extract_lane',
      ]) {
        assert.ok(fast.includes(op), op)
      }
      for (const options of [
        scalar,
        { simd: false },
        { optimize: 'size' },
        { fuel: 30 },
        { debug: true },
      ]) {
        assert.doesNotMatch(inspect(options), /v128|f32x4|f64x2/)
      }
    },
  )
}

test('loop-carried reads, calls, conditional stores, aliasing and unknown time bounds keep scalar execution', () => {
  const base = suite('double', 32)
  for (const src of [
    base.replace('a=x[i]', 'a=x[i]+a'),
    base.replace('a=x[i]', 'a=x[i]+s'),
    base.replace('a=x[i]', 'a=x[i-1]').replace('y[i]=a', 'x[i]=a'),
    base.replace('old=a', 'old=a if j==4 {continue}'),
    base.replace('old=a', 'old=a if a<0.0 {break}'),
    base.replace('old=a', 'old=a z[i]=b'),
    base.replace('old=a', 'old=a seen+=1'),
    base.replace('old=a', 'old=a a=x[seed]'),
    base.replace('2..=10', '2..seed'),
    base.replace('a=x[i]', 'a=touch(x[i])') + '\nfn touch(t:double)->double{seen+=1 return t}',
  ]) {
    assert.notEqual(src, base)
    const vm = load(src),
      plain = load(src, scalar)
    assert(!has(vm, 'motion', 'parallel-trajectories'), src)
    assert(!has(compileC(src, { library: true }), 'motion', 'parallel-trajectories'), src)
    for (const seed of [-1, 0, 4, 9, 161]) {
      fill(vm, 7)
      fill(plain, 7)
      assert.equal(
        result(() => vm.call('motion', seed)),
        result(() => plain.call('motion', seed)),
      )
      assert.deepEqual(
        Buffer.from(vm.exports.memory.buffer),
        Buffer.from(plain.exports.memory.buffer),
      )
      for (const key of ['seen', 'last'])
        assert.equal(vm.exports[key].value, plain.exports[key].value)
    }
  }
})

const cc = spawnSync('cc', ['--version']).status === 0
test(
  'native C11 and scalar Wasm agree on results, globals and every buffer including after a bounds trap',
  { skip: !cc },
  t => {
    const dir = mkdtempSync(join(tmpdir(), 'veyra-floats-'))
    t.after(() => rmSync(dir, { recursive: true, force: true }))
    const src = join(dir, 'test.c'),
      bin = join(dir, 'run')
    for (const type of types) {
      const T = type === 'real' ? 'float' : 'double',
        View = type === 'real' ? Float32Array : Float64Array
      const text =
        suite(type, 35) +
        `
pub fn extrema(){
  for i in 0..160 {
    z[i]=min(x[i],y[i])
    y[i]=max(x[i],y[i])
  }
}`
      const masks =
        type === 'real'
          ? 'uint32_t pair[2]={0x7fc00123u,0x7f800001u};'
          : 'uint64_t pair[2]={0x7ff8000000000123ull,0x7ff0000000000001ull};'
      const plain = load(text, scalar)
      const input = [],
        expected = []
      for (const fn of methods)
        for (let k = 0; k < 8; k++) {
          fill(plain, k)
          for (const key of ['x', 'y', 'z']) input.push(Buffer.from(bytes(plain.arrays[key])))
          const out = result(() => plain.call(fn, k))
          expected.push(bytes(Int32Array.of(+(out === 'trap'), plain.exports.seen.value)))
          expected.push(bytes(View.of(out === 'trap' ? 0 : out, plain.exports.last.value)))
          for (const key of ['x', 'y', 'z']) expected.push(Buffer.from(bytes(plain.arrays[key])))
        }
      const driver = `
int main(void){
  vy_state *s=vy_new();
  if(!s)return 1;
  char *keys[]={"x","y","z"};
  ${methods
    .map(
      fn => `for(int k=0;k<8;k++){
    vy_reset(s);
    for(int i=0;i<3;i++){
      size_t n; void *v=vy_buffer(s,keys[i],&n);
      if(!v||n!=160*sizeof(${T})||fread(v,n,1,stdin)!=1)return 2;
    }
    ${T} value=0;
    int32_t trap=vy_call_${fn}(s,k,&value);
    if(trap!=${+(fn === 'partial')})return 3;
    fwrite(&trap,4,1,stdout);
    fwrite(vy_global(s,"seen"),4,1,stdout);
    fwrite(&value,sizeof(value),1,stdout);
    fwrite(vy_global(s,"last"),sizeof(value),1,stdout);
    for(int i=0;i<3;i++){
      size_t n; void *v=vy_buffer(s,keys[i],&n);
      fwrite(v,n,1,stdout);
    }
  }`,
    )
    .join('\n')}
  ${masks}
  ${T} *x=vy_buffer(s,"x",NULL), *y=vy_buffer(s,"y",NULL);
  for(int i=0;i<160;i++){
    memcpy(x+i,pair+(i&1),sizeof(*x));
    memcpy(y+i,pair+1-(i&1),sizeof(*y));
  }
  if(vy_call_extrema(s))return 4;
  fwrite(y,sizeof(*y),160,stdout);
  fwrite(vy_buffer(s,"z",NULL),sizeof(*y),160,stdout);
  vy_free(s);return 0;
}`
      const expectedBytes = Buffer.concat(expected)
      let payload
      for (const options of [scalar, {}]) {
        const artifact = compileC(text, { library: true, ...options })
        writeFileSync(src, artifact.code + driver)
        execFileSync('cc', [
          '-O3',
          '-std=c11',
          '-ffp-contract=off',
          '-fno-math-errno',
          src,
          '-lm',
          '-o',
          bin,
        ])
        const actual = execFileSync(bin, [], { input: Buffer.concat(input) })
        assert.deepEqual(actual.subarray(0, expectedBytes.length), expectedBytes, type)
        // The scalar C and Wasm targets may select different NaN payloads.
        // Compare both C versions directly on each ordering of a quiet and a signalling NaN.
        const tail = actual.subarray(expectedBytes.length)
        assert.equal(tail.length, 320 * View.BYTES_PER_ELEMENT)
        if (payload) assert.deepEqual(tail, payload, type + ' NaN payloads')
        payload = tail
      }
    }
  },
)
