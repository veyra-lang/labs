import assert from 'node:assert/strict'
import test from 'node:test'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { load } from '../src/index.mjs'
import { pair } from './reference/pair.mjs'
import { compileC } from '../src/native.mjs'
import { compileC as referenceC } from './reference/native.mjs'

const source = `buffer signals:int[32]
state calls=0
fn consume(v:int)->bool{
  calls+=1
  return v<3
}
pub fn apply(seed:int)->int{
  var level=4
  var checksum=seed
  for i in 0..32{
    let code=signals[i]
    if code<2{
      level+=5
    }else if code<5{
      level=max(3,level-7)
    }
    checksum=checksum*31+level
  }
  return checksum
}`

const clipped = vm => vm.manifest.optimizations.some(o => o.kind === 'clipped-counter')
const baseline = { optimize: false, simd: false }

test('counter clamp covers either direction only when the interval is proved', () => {
  for (const reversed of [false, true]) {
    const src = reversed
      ? source
          .replace('level=4', 'level=-4')
          .replace('level+=5', 'level-=5')
          .replace('max(3,level-7)', 'min(-3,level+7)')
      : source
    const { current: vm, reference: historical, compare } = pair(src)
    assert.ok(!clipped(historical))
    assert.ok(!clipped(vm))
    assert.ok(clipped(referenceC(src, { library: true })))
    assert.ok(clipped(compileC(src, { library: true })))
    const braces = src
      .replace('else if', 'else { if')
      .replace('checksum=checksum', '} checksum=checksum')
    assert.ok(clipped(compileC(braces, { library: true })))
    for (const options of [baseline, { optimize: 'size' }, { budget: 1000 }])
      for (const emit of [referenceC, compileC])
        assert.ok(!clipped(emit(src, { library: true, ...options })))
    let state = 43
    for (let n = 0; n < 128; n++) {
      const sign = reversed ? -1 : 1
      let level = 4,
        checksum = state
      for (let j = 0; j < 32; j++) {
        state = (Math.imul(state, 1664525) + 1013904223) | 0
        vm.arrays.signals[j] = n < 3 ? 3 * n : state >>> 29
      }
      const seed = checksum
      for (const value of vm.arrays.signals) {
        if (value < 2) level += 5
        else if (value < 5) level = Math.max(3, level - 7)
        checksum = (Math.imul(checksum, 31) + sign * level) | 0
      }
      assert.equal(compare('apply', seed), checksum)
    }
  }
})

test('no extra condition runs on a skipped path, including a call or a division by zero', () => {
  for (const condition of ['consume(code)', '41/code>2', 'signals[code]>2']) {
    const src = source.replace('code<5', condition)
    const { current: vm, reference: historical, compare } = pair(src)
    assert.ok(!clipped(historical))
    for (const emit of [referenceC, compileC]) assert.ok(!clipped(emit(src, { library: true })))
    vm.arrays.signals.fill(condition.startsWith('signals') ? -1 : 0)
    compare('apply', 1)
    assert.equal(vm.exports.calls.value, 0)
    if (condition === 'consume(code)') {
      vm.arrays.signals[5] = 3
      compare('apply', 1)
      assert.equal(vm.exports.calls.value, 1)
    }
  }
})

test('reject unknown starts, other assignments and possible i32 wrap on either side', () => {
  const changed = [
    source.replace('level=4', 'level=seed'),
    source.replace('level=4', 'level=2'),
    source.replace('level=4', 'level=2147483640'),
    source.replace('level=4', 'level=-2147483646').replace('max(3,', 'max(-2147483647,'),
    source.replace('level+=5', 'level+=1000000000'),
    source.replace('level+=5', 'level-=5'),
    source.replace('level+=5', 'level+=5 level+=1'),
    source.replace('let code=', 'level-=2 let code='),
    source.replace('let code=', 'level, checksum=checksum, level let code='),
    source.replace('let code=', 'if i==5 {break} let code='),
    source
      .replace('if code<2', 'if seed>=0 { if code<2')
      .replace('checksum=checksum', '} level=seed checksum=checksum'),
    source
      .replace('else if', 'else { if')
      .replace('checksum=checksum', 'level=seed } checksum=checksum'),
    source
      .replace('else if', 'else { if')
      .replace('checksum=checksum', '} level=seed checksum=checksum'),
    source.replace('checksum=checksum', 'level,checksum=checksum,level checksum=checksum'),
    source.replace('level-7', 'level+7'),
    source.replace('level-7', 'level-seed'),
  ]
  for (const src of changed) {
    const orig = load(src, baseline),
      opt = load(src)
    for (const emit of [referenceC, compileC])
      assert.ok(!clipped(emit(src, { library: true })), src)
    for (const seed of [-2147483648, 2147483647, 0, 1, -1, 5, 11]) {
      for (const sample of [0, 3, 7]) {
        opt.arrays.signals.fill(sample)
        orig.arrays.signals.fill(sample)
        assert.equal(opt.call('apply', seed), orig.call('apply', seed), src)
      }
    }
  }
})

const sanitizer = process.argv.indexOf('--sanitize')
const compiler = sanitizer === -1 ? 'cc' : process.argv[sanitizer + 1]
test(
  'native code applies the proved floor and ceiling after every step and skips unsafe alternatives',
  {
    skip: sanitizer === -1 && !!spawnSync(compiler, ['--version']).error,
  },
  () => {
    const variant = name =>
      source.slice(source.indexOf('pub fn apply')).replace('fn apply', 'fn ' + name)
    const program = [
      source,
      variant('upper')
        .replace('level=4', 'level=-4')
        .replace('level+=5', 'level-=5')
        .replace('max(3,level-7)', 'min(-3,level+7)'),
      variant('effect').replace('code<5', 'consume(code)'),
      variant('unsafe').replace('code<5', '41/code>2'),
      variant('overflow').replace('level=4', 'level=2147483640'),
    ].join('\n')
    const actual = compileC(program, { library: true })
    const { code } = actual
    for (const { manifest } of [actual, referenceC(program, { library: true })]) {
      assert.deepEqual(
        manifest.optimizations.filter(o => o.kind === 'clipped-counter').map(o => o.fn),
        ['apply', 'upper'],
      )
    }
    const harness = `
int main(void){
  vy_state *s=vy_new();
  if(!s)return 1;
  int32_t *signals=vy_buffer(s,"signals",NULL),out;
  uint32_t seed=97;
  for(int n=0;n<2048;n++){
    int32_t level=4,wrapped=2147483640;
    uint32_t a=seed,b=seed,c=seed,initial=seed;
    for(int i=0;i<32;i++){
      seed=1664525u*seed+1013904223u;
      int v=signals[i]=n<3?3*n:seed>>29;
      if(v<2){
        level+=5;
        wrapped=(int32_t)((uint32_t)wrapped+5u);
      }else if(v<5){
        level=level>10?level-7:3;
        wrapped=(int32_t)((uint32_t)wrapped-7u);
        if(wrapped<3)wrapped=3;
      }
      a=31u*a+(uint32_t)level;
      b=31u*b-(uint32_t)level;
      c=31u*c+(uint32_t)wrapped;
    }
    if(vy_call_apply(s,(int32_t)initial,&out)||(uint32_t)out!=a)return 2;
    if(vy_call_upper(s,(int32_t)initial,&out)||(uint32_t)out!=b)return 3;
    if(vy_call_overflow(s,(int32_t)initial,&out)||(uint32_t)out!=c)return 4;
  }
  memset(signals,0,sizeof(*signals)*32);
  if(vy_call_unsafe(s,0,&out))return 5;
  signals[17]=3;
  if(vy_call_effect(s,0,&out)||*(int32_t*)vy_global(s,"calls")!=1)return 6;
  vy_free(s);
  return 0;
}`
    const dir = mkdtempSync(join(tmpdir(), 'veyra-counters-'))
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
