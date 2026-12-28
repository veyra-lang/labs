import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { load } from '../src/index.mjs'
import { load as loadReference } from './reference/index.mjs'
import { pair } from './reference/pair.mjs'
import { compileC } from '../src/native.mjs'
import { compileC as referenceC } from './reference/native.mjs'

const baseline = { optimize: false, simd: false }
const planned = (vm, kind) => vm.manifest.optimizations.some(o => o.kind === kind)
const limits = [0, 1, -1, 2147483647, -2147483648, 37, -49]
function random(seed) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) | 0)
}
function sameMemory(a, b) {
  assert.deepEqual(new Uint8Array(a.exports.memory.buffer), new Uint8Array(b.exports.memory.buffer))
  for (const g of a.manifest.globals)
    assert.equal(a.exports[g.name].value, b.exports[g.name].value, g.name)
}

test('masked sums expose only the low bits across overflow, empty slices and dependent reads', () => {
  const next = random(83)
  for (let k = 1; k <= 31; k++) {
    const mask = 2 ** k - 1,
      subtract = k % 2 === 0,
      feedback = k % 3 === 0
    const code = `buffer delta: int[73]
      buffer out: int[73]
      state last=0
      pub fn apply(seed:int, n:int)->int {
        var phase=seed
        var check=0
        let end=clamp(n,-7,73)
        for i in 0..end {
          phase=(phase ${subtract ? '-' : '+'} (delta[i] ^ ${feedback ? 'phase' : 'seed'})) & ${mask}
          check += phase
          out[i]=phase
        }
        last=phase
        return check
      }`
    const { current: vm, reference: historical, compare } = pair(code)
    assert.ok(planned(historical, 'masked-sum'))
    assert.equal(planned(vm, 'masked-sum'), !feedback, code)
    assert.ok(planned(vm, 'proved-bounds'))
    for (const n of [-7, 0, 1, 2, 11, 16, 31, 32, 63, 73]) {
      const seed = limits[n % limits.length] ?? next()
      const { delta, out } = vm.arrays
      out.fill(-91)
      let phase = seed,
        check = 0
      for (let i = 0; i < n; i++) {
        delta[i] = i < limits.length ? limits[i] : next()
        const amount = delta[i] ^ (feedback ? phase : seed)
        phase = (phase + (subtract ? -amount : amount)) & mask
        check = (check + phase) | 0
      }
      assert.equal(compare('apply', seed, n), check)
      assert.equal(vm.exports.last.value, phase)
      let value = seed
      for (let i = 0; i < out.length; i++) {
        if (i < n) {
          const step = delta[i] ^ (feedback ? value : seed)
          value = (value + (subtract ? -step : step)) & mask
        }
        assert.equal(out[i], i < n ? value : -91)
      }
    }
  }
})

test('ineligible masks, multiple assignments, shadowed locals and early exits stay unchanged', () => {
  const update = 'phase = (phase + delta[i]) & 255'
  const programs = [
    update.replace('255', '245'),
    update.replace('255', '-2'),
    'phase = (phase ^ delta[i]) & 255',
    update + ' phase += i',
    update + ' if phase == 0 { break }',
    'if i == 2 { continue } ' + update,
    'if i == 3 { return phase } ' + update,
    update + ' phase, other = other, phase',
    'var phase=i ' + update + ' other += phase',
  ]
  for (const body of programs) {
    const src = `buffer delta:int[35] pub fn run(seed:int)->int{
      var phase=seed var other=3 for i in 0..35 { ${body} } return phase+other
    }`
    const a = load(src),
      b = load(src, baseline)
    assert.ok(!planned(loadReference(src), 'masked-sum'), body)
    assert.ok(!planned(a, 'masked-sum'), body)
    const next = random(98)
    for (const seed of limits) {
      for (let j = 0; j < a.arrays.delta.length; j++) a.arrays.delta[j] = b.arrays.delta[j] = next()
      assert.equal(a.call('run', seed), b.call('run', seed))
    }
  }
})

test('a linear row index preserves the previous cell, current row and exposed index', () => {
  for (const type of ['int', 'real', 'double'])
    for (const address of ['row*39+i', 'i+39*row']) {
      const src = `buffer cells:${type}[351]
      pub fn apply()->int{
        var p=0
        for row in 0..9 {
          for i in 1..=37 {
            p=${address}
            cells[p] = ${type === 'int' ? 'cells[p-1]+cells[p+1]' : '0.5 * (cells[p-1] + cells[p+1])'}
          }
        }
        return p
      }`
      const { current: a, reference: historical, compare } = pair(src)
      const b = load(src, baseline)
      assert.ok(planned(historical, 'forward-stores'))
      assert.ok(planned(a, 'proved-bounds'))
      const next = random(79)
      for (let n = 0; n < 40; n++) {
        for (let i = 0; i < a.arrays.cells.length; i++) {
          const value = n === 0 && type !== 'int' ? -0 : type === 'int' ? next() : next() / 319097
          a.arrays.cells[i] = b.arrays.cells[i] = value
        }
        assert.equal(compare('apply'), 8 * 39 + 37)
        assert.equal(b.call('apply'), 8 * 39 + 37)
        sameMemory(a, b)
      }
    }
})

test('loop writes, an updated base, a later index definition or a branch block forwarding', () => {
  const store = 'a[p] = a[p-1] * 2 + i'
  for (const body of [
    'p = base+i ' + store + ' base = (base+1)&3',
    'p = base+i ' + store + ' p=i',
    store + ' p=base+i',
    'p = base+i ' + store + ' a[p-1]=i',
    'p = base+i if i==3 {continue} ' + store,
    'p = i+i ' + store,
    'p = base+i a[p] += a[p-1]',
  ]) {
    const source = `buffer a:int[128] pub fn run(seed:int)->int {
      var base=seed&3 var p=1 for i in 1..63 { ${body} } return a[p]
    }`
    const a = load(source),
      b = load(source, baseline)
    assert.ok(!planned(loadReference(source), 'forward-stores'), body)
    assert.ok(!planned(a, 'forward-stores'), body)
    for (const n of limits) {
      a.arrays.a.fill(n)
      b.arrays.a.fill(n)
      assert.equal(a.call('run', n), b.call('run', n))
      sameMemory(a, b)
    }
  }
})

const effects = `
buffer data:int[43]
state calls=0
fn flip(i:int, stop:int)->bool{
  calls += 1
  assert i!=stop
  data[i]=i*9
  return (i&1)==0
}
pub fn apply(stop:int)->int{
  calls=0
  for i in 0..43 {
    unless flip(i,stop) { data[i]=data[i]+calls } else { data[i]=data[i]-calls }
  }
  return calls
}
`

test('merged stores read both values after one condition, leaving the correct prefix on a trap', () => {
  for (const options of [{}, { simd: false }, baseline, { fuel: 10000 }, { debug: true }]) {
    const { current: vm, reference: historical, compare } = pair(effects, options)
    const release = !options.fuel && !options.debug && options.optimize !== false
    assert.equal(planned(vm, 'proved-bounds'), release)
    assert.equal(planned(vm, 'conditional-select'), release)
    assert.equal(
      planned(historical, 'conditional-select'),
      !options.fuel && !options.debug && options.optimize !== false,
    )
    for (const stop of [-1, 0, 1, 2, 17, 42]) {
      vm.arrays.data.fill(-87)
      if (stop < 0) assert.equal(compare('apply', stop), 43)
      else assert.throws(() => compare('apply', stop))
      assert.equal(vm.exports.calls.value, stop < 0 ? 43 : stop + 1)
      for (let i = 0; i < 43; i++)
        assert.equal(
          vm.arrays.data[i],
          stop >= 0 && i >= stop ? -87 : i * 9 + (i & 1 ? 1 : -1) * (i + 1),
        )
    }
  }
})

test('never speculate a hidden division, a checked load, an address with side effects or a call', () => {
  const cases = [
    'if i==0 { data[i]=1 } else { data[i]=1/i }',
    'if i==0 { data[i]=1 } else { data[i]=data[i-1] }',
    'if i==0 { data[mark(i)]=1 } else { data[mark(i)]=i }',
    'if i==0 { data[i]=mark(i) } else { data[i]=1 }',
    'if i==0 { data[i]=1 } else { data[0]=i }',
  ]
  for (const body of cases) {
    const source = `buffer data:int[25] state calls=0
      fn mark(i:int)->int{calls+=1 return i}
      pub fn go(){for i in 0..25 { ${body} }}`
    const a = load(source),
      b = load(source, baseline)
    assert.ok(!planned(loadReference(source), 'conditional-select'), body)
    assert.ok(!planned(a, 'conditional-select'), body)
    a.call('go')
    b.call('go')
    sameMemory(a, b)
  }
})

const indirect = `
buffer labels:int[80]
buffer bins:int[17]
state committed=0
pub fn collect(seed:int)->int{
  committed=0
  for i in 3..75 {
    let bucket=labels[i]
    let value=seed ^ i
    if (i & 1)==0 {
      let value=value+i
      bins[bucket] += value
    } else {
      let value=value-i
      bins[bucket] -= value
    }
    committed += 1
  }
  return bins[0] + committed
}
`

test('grouped indirect writes preserve collisions, shadowed locals and each failing row', () => {
  for (const opts of [{}, { simd: false }]) {
    const { current: instance, reference: historical, compare } = pair(indirect, opts)
    assert.ok(planned(historical, 'unroll-indexed'))
    assert.ok(planned(instance, 'proved-bounds'))
    const { labels, bins } = instance.arrays
    const next = random(29)
    for (const bad of [-1, 17, 2147483647, -2147483648])
      for (let stop = 3; stop <= 75; stop++) {
        const expected = new Int32Array(17)
        const seed = next()
        for (let i = 0; i < 80; i++) labels[i] = i === stop ? bad : next() & 7
        for (let i = 3; i < stop; i++) {
          const value = seed ^ i
          expected[labels[i]] += i & 1 ? i - value : i + value
        }
        bins.fill(0)
        if (stop < 75) assert.throws(() => compare('collect', seed), WebAssembly.RuntimeError)
        else assert.equal(compare('collect', seed), (expected[0] + 72) | 0)
        assert.equal(instance.exports.committed.value, stop - 3)
        assert.deepEqual(bins, expected)
      }
  }
})

test('a later row observes earlier writes and an index near INT_MAX keeps its original value', () => {
  const source = `buffer data:int[64] pub fn scan(seed:int)->int{
    var total=seed
    for i in 2147483583..2147483647 {
      let j=i-2147483583
      let k=data[j]&63
      data[k] += i
      total += data[k]
    }
    return total
  }`
  const { current: vm, reference: historical, compare } = pair(source)
  assert.ok(planned(historical, 'unroll-indexed'))
  assert.ok(planned(vm, 'proved-bounds'))
  const next = random(5143)
  for (let n = 0; n < 200; n++) {
    const expected = Int32Array.from({ length: 64 }, (_, i) => (n === 0 ? i + 1 : next()))
    vm.arrays.data.set(expected)
    const seed = next()
    let total = seed
    for (let i = 0; i < 64; i++) {
      const k = expected[i] & 63
      expected[k] += i + 2147483583
      total = (total + expected[k]) | 0
    }
    assert.equal(compare('scan', seed), total)
    assert.deepEqual(vm.arrays.data, expected)
  }
})

test('grouping leaves exits, calls, uneven spans, traces and budget accounting alone', () => {
  for (const source of [
    indirect.replace('3..75', '3..74'),
    indirect.replace('3..75', '3..=74'),
    indirect.replace('3..75', '3..seed'),
    ...['break', 'continue', 'return committed'].map(exit =>
      indirect.replace('let bucket', 'if i == 17 { ' + exit + ' } let bucket'),
    ),
    indirect.replace('labels[i]', 'fetch(i)') + ' fn fetch(i:int)->int=labels[i]',
  ]) {
    const fast = load(source),
      reference = load(source, baseline)
    assert.ok(!planned(loadReference(source), 'unroll-indexed'))
    assert.ok(!planned(fast, 'unroll-indexed'))
    assert.equal(fast.call('collect', 75), reference.call('collect', 75))
    sameMemory(fast, reference)
  }
  for (const options of [{ debug: true }, { fuel: 22 }]) {
    const vm = load(indirect, options)
    assert.ok(!planned(loadReference(indirect, options), 'unroll-indexed'))
    assert.ok(!planned(vm, 'unroll-indexed'))
    if (options.fuel) {
      assert.throws(() => vm.call('collect', 42))
      assert.equal(vm.exports.committed.value, 21)
    }
  }
})

// Run this file directly with --sanitize /path/to/clang for ASan and UBSan.
const sanitizer = process.argv.indexOf('--sanitize')
const cc = sanitizer === -1 ? 'cc' : process.argv[sanitizer + 1]
test(
  'C11 keeps accepted updates, each prior cell and the last committed write on a trap',
  { skip: sanitizer === -1 && !!spawnSync('cc', ['--version']).error },
  () => {
    const source =
      effects +
      indirect +
      `
  buffer samples:int[140]
  pub fn scan(seed:int)->int{
    var total=seed
    var prev=seed
    for i in 0..140 {
      prev=(prev+samples[i])&65535
      total+=prev
    }
    for row in 0..7 {
      for i in 1..20 {
        let p=row*20+i
        samples[p]=samples[p-1]+samples[p]
      }
    }
    return total
  }`
    const { code } = compileC(source, { library: true })
    const { manifest } = referenceC(source, { library: true })
    for (const kind of ['masked-sum', 'conditional-select', 'forward-stores', 'unroll-indexed'])
      assert.ok(
        manifest.optimizations.some(o => o.kind === kind),
        kind,
      )
    const harness = `
  int main(void) {
    vy_state *s=vy_new();
    if(!s)return 1;
    int32_t *a=vy_buffer(s,"samples",NULL),*b=vy_buffer(s,"data",NULL),out;
    uint32_t seed=8531;
    for(int n=0;n<100;n++){
      uint32_t arg=seed, sum=seed, last=seed, want[140];
      for(int i=0;i<140;i++){
        seed=seed*1664525u+1013904223u;
        a[i]=(int32_t)seed;
        want[i]=(i%20?want[i-1]:0u)+seed;
        last=(last+seed)&65535u;
        sum+=last;
      }
      if(vy_call_scan(s,(int32_t)arg,&out)||(uint32_t)out!=sum)return 2;
      for(int i=0;i<140;i++)if((uint32_t)a[i]!=want[i])return 3;
    }
    for(int stop=-1;stop<43;stop++){
      for(int i=0;i<43;i++)b[i]=-87;
      if(vy_call_apply(s,stop,&out)!=(stop<0?0:5))return 4;
      for(int i=0;i<43;i++){
        int value=stop>=0&&i>=stop?-87:i*9+((i&1)?1:-1)*(i+1);
        if(b[i]!=value)return 5;
      }
    }
    int32_t *labels=vy_buffer(s,"labels",NULL),*bins=vy_buffer(s,"bins",NULL);
    for(int stop=3;stop<=75;stop++){
      uint32_t expected[17]={0};
      memset(bins,0,sizeof(expected));
      for(int i=3;i<75;i++){
        labels[i]=i==stop?-1:i%7;
        if(i>=stop)continue;
        uint32_t value=seed^(uint32_t)i;
        expected[labels[i]]+=(i&1)?i-value:i+value;
      }
      if(vy_call_collect(s,(int32_t)seed,&out)!=(stop<75?1:0))return 6;
      if(*(int32_t*)vy_global(s,"committed")!=stop-3)return 7;
      if(memcmp(expected,bins,sizeof(expected))!=0)return 8;
      seed=seed*1664525u+1013904223u;
    }
    vy_free(s);
    return 0;
  }
  `
    const folder = mkdtempSync(join(tmpdir(), 'veyra-check-updates-'))
    try {
      const input = join(folder, 'run.c'),
        output = join(folder, 'run')
      writeFileSync(input, code + harness)
      const flags =
        sanitizer === -1
          ? ['-O3']
          : [
              '-O1',
              '-g',
              '-fno-omit-frame-pointer',
              '-fsanitize=address,undefined',
              '-fno-sanitize-recover=all',
            ]
      execFileSync(cc, [
        ...flags,
        '-std=c11',
        '-ffp-contract=off',
        '-fno-math-errno',
        input,
        '-o',
        output,
        '-lm',
      ])
      execFileSync(output, [], { timeout: 10000 })
    } finally {
      rmSync(folder, { recursive: true, force: true })
    }
  },
)
