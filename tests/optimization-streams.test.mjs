import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { writeFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { load } from '../src/index.mjs'
import { analyze, load as loadReference } from './reference/index.mjs'
import { pair as paired } from './reference/pair.mjs'
import { compileC } from '../src/native.mjs'
import { compileC as referenceC } from './reference/native.mjs'

const baseline = { optimize: false, simd: false }
const planned = (vm, name) => vm.manifest.optimizations.some(o => o.kind === name)
const limits = [0, 1, -1, 2147483647, -2147483648, 257, -31]
function random(seed) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) | 0)
}
function memory(vm) {
  return Buffer.from(vm.exports.memory.buffer)
}

const operations = {
  min: ['min(answer,v)', Math.min],
  max: ['max(answer,v)', Math.max],
  and: ['answer & v', (a, v) => a & v],
  or: ['answer | v', (a, v) => a | v],
  xor: ['answer ^ v', (a, v) => a ^ v],
  sum: ['answer + v', (a, v) => (a + v) | 0],
}
function reduction(name, stride, range = 'low..high', bias = 0) {
  return `pub fn scan_${name}(a:int,b:int,seed:int)->int{
    let low=(a&63)-${bias}
    let high=(b&63)-${bias}
    var answer=seed
    var v=-19
    for i in ${range}{
      let k=(i+${bias})*${stride}
      v=data[k]+data[k+${stride - 1}]
      answer=${operations[name][0]}
    }
    last=v
    return answer
  }`
}
function program(stride, range, bias) {
  return `buffer data:int[${64 * stride}]
  state last=0
  ${Object.keys(operations)
    .map(name => reduction(name, stride, range, bias))
    .join('\n')}`
}

test('shifted row reductions keep wrapping results, the last local and empty or reversed bounds', () => {
  const next = random(102)
  for (const [stride, range, bias] of [
    [2, 'low..high', 0],
    [3, 'low..high', 40],
    [8, 'low..63', 0],
    [37, '4..high', 0],
    [3, '-128..high', 128],
    [4, '3..63', 0],
  ]) {
    const src = program(stride, range, bias)
    const ir = analyze(src).mod.funcs[0].checked.find(s => s.kind === 'range')
    assert.ok(ir.reduction, range)
    const pair = ir.reduction.plan[1].value
    for (const cell of [pair.a, pair.b]) {
      assert.equal(cell.kind, 'gather')
      assert.equal(cell.step, stride)
    }
    const historical = [loadReference(src), loadReference(src, { optimize: 'size' })]
    for (const vm of historical) assert.ok(planned(vm, 'i32x4-reduction'))
    const builds = [load(src), load(src, { optimize: 'size' }), load(src, baseline), ...historical]
    assert.ok(planned(builds[0], 'proved-bounds'))
    assert.ok(!planned(builds[1], 'i32x4-reduction'))
    if (stride === 2 || range === '3..63') {
      assert.ok(planned(builds[0], 'i32x4-reduction'))
      assert.ok(planned(builds[0], 'i32x4-gather'))
      assert.ok(planned(builds[0], 'i32x4-taps'))
    }
    const data = Int32Array.from({ length: 64 * stride }, next)
    for (const vm of builds) vm.arrays.data.set(data)
    for (const a of [0, 1, 7, 18, 42, 61, 63])
      for (let b = 0; b <= 63; b++) {
        const lo = range.startsWith('low') ? a : Number(range.split('..')[0]) + bias
        const hi = range.endsWith('high') ? b : 63
        const seed = limits[(a + b) % limits.length]
        for (const [name, [, op]] of Object.entries(operations)) {
          let want = seed,
            last = -19
          for (let i = lo; i < hi; i++) {
            last = (data[i * stride] + data[i * stride + stride - 1]) | 0
            want = op(want, last)
          }
          for (const vm of builds) {
            assert.equal(
              vm.call('scan_' + name, a, b, seed),
              want,
              range + ' ' + name + ' ' + a + ' ' + b,
            )
            assert.equal(vm.exports.last.value, last)
          }
        }
      }
  }
})

test('strided loads stop exactly on a page boundary and never widen an unproved address', () => {
  const src = `buffer data:int[16384]
  pub fn run()->int{
    var total=0
    for i in 0..1024 { total+=data[i*16+15] }
    return total
  }`
  const vm = load(src)
  assert.ok(planned(vm, 'i32x4-reduction'))
  vm.arrays.data.fill(7)
  assert.equal(vm.call('run'), 7 * 1024)
  const unsafe = load(src.replace('1024 {', '1025 {'))
  assert.ok(!planned(unsafe, 'i32x4-reduction'))
  assert.throws(() => unsafe.call('run'))
  const aliased = load(src.replace('total+=data[i*16+15]', 'data[i]=data[i*16+15] total+=data[i]'))
  assert.ok(!planned(aliased, 'i32x4-rows'))
})

function stencil(width, body) {
  return `buffer data:int[${width * 6}]
  buffer other:int[${width * 6}]
  state committed=0
  pub fn run(seed:int)->int{
    var score=seed
    committed=0
    for row in 1..5 {
      for col in 1..${width - 1} {
        let at=row*${width}+col
        ${body}
      }
    }
    return score
  }`
}
function compare(src, active = true) {
  const { current: a, reference: historical, compare: both } = paired(src)
  const b = load(src, baseline)
  assert.equal(planned(historical, 'address-streams'), active, src)
  if (active) assert.ok(planned(a, 'proved-bounds'))
  const next = random(58)
  for (const seed of limits) {
    for (const name of Object.keys(a.arrays)) {
      const row = a.arrays[name]
      for (let i = 0; i < row.length; i++) row[i] = next()
      b.arrays[name].set(row)
    }
    const invoke = vm => {
      try {
        return vm === a ? both('run', seed) : vm.call('run', seed)
      } catch (err) {
        assert.ok(err instanceof WebAssembly.RuntimeError || err.code)
        return 'trap'
      }
    }
    assert.equal(invoke(a), invoke(b), src)
    assert.equal(a.exports.committed.value, b.exports.committed.value, src)
    assert.ok(memory(a).equals(memory(b)), src)
  }
}

test('address streams preserve conditional neighbours, reverse order, repeated stores and shadowed names', () => {
  for (const width of [19, 26, 38]) {
    compare(
      stencil(
        width,
        `if data[at]>seed{
      data[at]-=4
      data[at-1]+=1
      data[at+1]+=1
      data[at-${width}]+=1
      data[at+${width}]+=1
      score+=1
    }`,
      ),
    )
    compare(
      stencil(
        width,
        `let p=${width * 6 - 1}-at
      data[p]=data[p+1]^data[p-1]
      other[p]=data[p]+other[0]
      score+=data[p]`,
      ),
    )
    compare(
      stencil(
        width,
        `data[at]+=data[at+1]
      if data[at]>0 {
        let at=row*${width}
        data[at]+=data[at+1]
      } else {
        let at=col
        data[at]+=other[at]
      }
      score+=data[row*${width}+col]`,
      ),
    )
    compare(
      stencil(
        width,
        `data[at]=min(data[at],data[row*${width}+2]+data[${width}+col])
      score+=data[at]`,
      ),
    )
  }
})

test('calls, early exits and checked accesses retain their order at each possible interruption', () => {
  const base = 'data[at]+=other[at] data[at+1]+=data[at-1] committed+=1'
  for (const body of [
    'if col==3 {continue} ' + base,
    'if col==5 {break} ' + base,
    'if col==4 {return score} ' + base,
    'data[at]+=other[seed] ' + base,
    'data[at]=100/(col-4) ' + base,
    'assert col!=6 ' + base,
  ])
    compare(stencil(19, body), false)
  compare(
    stencil(19, 'data[at]+=mutate(at) ' + base) +
      ' fn mutate(i:int)->int{other[i]+=1 return other[i]}',
    false,
  )
  const src = stencil(26, base)
  for (const options of [{ fuel: 11 }, { debug: true }, { optimize: 'size' }, baseline]) {
    const vm = load(src, options)
    assert.ok(!planned(loadReference(src, options), 'address-streams'))
    assert.ok(!planned(vm, 'address-streams'))
  }
})

function columns(type, width, extra = '') {
  return `buffer src:${type}[${17 * width}]
    buffer weight:${type}[17]
    buffer sum:${type}[${width}]
    buffer product:${type}[${width}]
    pub fn fold(){
      for row in 0..17{
        for k in 0..${width}{
          sum[k]+=src[row*${width}+k]*weight[row]
          product[k]-=src[row*${width}+k]
          ${extra}
        }
      }
    }`
}
test('independent SIMD column accumulators retain every f32 and f64 rounding and the initial data', () => {
  const next = random(39)
  for (const type of ['real', 'double'])
    for (const width of [4, 8, 16]) {
      const src = columns(type, width)
      const kind = type === 'real' ? 'f32x4-accumulate' : 'f64x2-accumulate'
      const { current: a, reference: historical, compare: both } = paired(src)
      const b = load(src, baseline)
      assert.ok(planned(historical, kind))
      assert.ok(planned(a, 'proved-bounds'))
      for (let i = 0; i < 40; i++) {
        for (const name of Object.keys(a.arrays)) {
          const row = a.arrays[name]
          for (let j = 0; j < row.length; j++) row[j] = i === 0 ? -0 : next() / 104729
          b.arrays[name].set(row)
        }
        both('fold')
        b.call('fold')
        assert.ok(memory(a).equals(memory(b)), type + ' width ' + width)
      }
      const variants = [
        columns(type, width + 1),
        src.replace('weight[row]', 'product[k]'),
        src.replace('product[k]-=', 'sum[k]-='),
        src.replace('weight[row]', 'weight[row+1]'),
        src.replace('weight[row]', 'change(row)') +
          ' fn change(i:int)->' +
          type +
          '{ return weight[i] }',
        columns(type, width, 'if k==3 {break}'),
      ]
      for (const input of variants)
        for (const build of [loadReference, load]) assert.ok(!planned(build(input), kind), input)
      for (const options of [{ fuel: 200 }, { optimize: 'size' }, { simd: false }, { debug: true }])
        for (const build of [loadReference, load]) assert.ok(!planned(build(src, options), kind))
    }
})

const sanitizer = process.argv.indexOf('--sanitize')
const compiler = sanitizer === -1 ? 'cc' : process.argv[sanitizer + 1]
test(
  'native min, max and bitwise tails agree with every scalar row for 0–63 samples',
  {
    skip: sanitizer === -1 && !!spawnSync(compiler, ['--version']).error,
  },
  () => {
    const input = program(3, 'low..high', 0)
    const { code } = compileC(input, { library: true })
    assert.match(referenceC(input, { library: true }).code, /vectorEnd/)
    const harness = `
int main(void){
  vy_state *s=vy_new();
  if(!s)return 1;
  int32_t *data=vy_buffer(s,"data",NULL),out;
  uint32_t seed=53;
  for(int i=0;i<192;i++){
    seed=1664525u*seed+1013904223u;
    data[i]=(int32_t)seed;
  }
  for(int lo=0;lo<=63;lo++)for(int hi=0;hi<=63;hi++){
    int32_t last=-19,min=INT32_MAX,max=INT32_MIN;
    uint32_t ands=UINT32_MAX,ors=0,xors=0,sum=0;
    for(int k=lo;k<hi;k++){
      last=(int32_t)((uint32_t)data[3*k]+(uint32_t)data[3*k+2]);
      if(min>last)min=last;
      if(max<last)max=last;
      ands&=(uint32_t)last;
      ors|=(uint32_t)last;
      xors^=(uint32_t)last;
      sum+=(uint32_t)last;
    }
    if(vy_call_scan_min(s,lo,hi,INT32_MAX,&out)||out!=min)return 2;
    if(vy_call_scan_max(s,lo,hi,INT32_MIN,&out)||out!=max)return 3;
    if(vy_call_scan_and(s,lo,hi,-1,&out)||(uint32_t)out!=ands)return 4;
    if(vy_call_scan_or(s,lo,hi,0,&out)||(uint32_t)out!=ors)return 5;
    if(vy_call_scan_xor(s,lo,hi,0,&out)||(uint32_t)out!=xors)return 6;
    if(vy_call_scan_sum(s,lo,hi,0,&out)||(uint32_t)out!=sum)return 7;
    if(*(int32_t*)vy_global(s,"last")!=last)return 8;
  }
  vy_free(s);
  return 0;
}`
    const dir = mkdtempSync(join(tmpdir(), 'veyra-streams-'))
    try {
      const input = join(dir, 'check.c'),
        output = join(dir, 'check')
      writeFileSync(input, code + harness)
      const flags =
        sanitizer === -1
          ? ['-O3']
          : [
              '-O1',
              '-g',
              '-fsanitize=address,undefined',
              '-fno-sanitize-recover=all',
              '-fno-omit-frame-pointer',
            ]
      execFileSync(compiler, ['-std=c11', ...flags, input, '-o', output, '-lm'])
      execFileSync(output)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  },
)

test('only invariant factors of proved integer gathers move before the loop', () => {
  const source = `buffer samples:int[352]
    buffer weights:int[27]
    state previous=0
    pub fn cost(first:int,stop:int,seed:int)->int{
      let lo=first&15
      let hi=stop&15
      var best=seed
      var last=0
      for k in lo..hi{
        last=((weights[lo]+1)*(weights[k+1]+1))*(weights[hi+1]+1)
        best=min(best,samples[lo*16+k]+samples[(k+1)*16+hi]+last)
      }
      previous=last
      return best
    }`
  const next = random(96)
  const { current: fast, reference: historical, compare: both } = paired(source)
  const reference = load(source, baseline)
  assert.ok(planned(historical, 'i32x4-inputs'))
  assert.ok(planned(fast, 'proved-bounds'))
  for (let trial = 0; trial < 8; trial++) {
    for (const name of ['samples', 'weights']) {
      const row = fast.arrays[name]
      for (let j = 0; j < row.length; j++) row[j] = trial === 0 ? limits[j % limits.length] : next()
      reference.arrays[name].set(row)
    }
    for (let i = 0; i < 16; i++)
      for (let j = 0; j < 16; j++) {
        const seed = next()
        assert.equal(both('cost', i, j, seed), reference.call('cost', i, j, seed))
        assert.equal(fast.exports.previous.value, reference.exports.previous.value)
      }
  }
  for (const options of [
    baseline,
    { optimize: 'size' },
    { simd: false },
    { fuel: 22 },
    { debug: true },
  ])
    for (const build of [loadReference, load])
      assert.ok(!planned(build(source, options), 'i32x4-inputs'))
  for (const unsafe of [
    source.replace('weights[hi+1]', 'weights[seed]'),
    source.replace('last=((', 'weights[k]=seed last=(('),
    source.replace('weights[k+1]', 'previousValue(k)') +
      ' fn previousValue(k:int)->int=weights[k+1]',
    source.replace('last=((', 'if k==3 {break} last=(('),
  ])
    for (const build of [loadReference, load]) assert.ok(!planned(build(unsafe), 'i32x4-inputs'))
})
