import test from 'node:test'
import assert from 'node:assert/strict'
import {
  readFileSync as read,
  writeFileSync as write,
  mkdtempSync,
  rmSync as remove,
} from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync, execFileSync } from 'node:child_process'
import {
  collection,
  load,
  compile,
  instantiate,
  Timeline,
  LiveModule,
  voxelWorld,
  packetCodec,
} from '../src/index.mjs'
import { compileC } from '../src/native.mjs'

const source = `
list event: int[] limit 100000
text label[] limit 120000
list rates: double[] limit 190000
text footer[] limit 64
pub fn first() {
  event.push(19)
  label.set("Πρτυ")
  rates.push(2.5)
  footer.set("雪")
}
pub fn extend(n:int)->bool=event.reserve(n)
pub fn grow(n:int)->bool=rates.reserve(n)
pub fn add(n:int){ event.push(n) }
pub fn doubleText()->bool=label.tryAppend(label)
pub fn verify()->bool=event[0]==19 && rates.first()==2.5 && footer.equals("雪") && label.startsWith("Πρτυ")
pub fn bump()->double { event.reserve(99898) return 7.5 }
pub fn calc()->int {
  rates[0]+=bump()
  label.append(footer)
  return int(rates[0]*10.0)+label.len
}
pub fn textSize()->int=label.capacity
pub fn trap(){
  label.appendInt(2147483647)
  rates.reserve(190000)
  footer.set("broken")
  assert false
}
pub fn main()->int {
  first()
  return calc()
}
`
test('dynamic storage starts at zero and packs regions without reserving upper bounds', () => {
  const vm = load(source)
  assert.equal(vm.manifest.memory, 0)
  const mem = vm.exports.memory
  assert.equal(mem.buffer.byteLength, 0)
  const rates = collection(vm, 'rates')
  assert.equal(rates.capacity, 0)
  assert.equal(rates.limit, 190000)
  assert.ok(rates.reserve(1))
  assert.equal(rates.capacity, 8)
  assert.equal(mem.buffer.byteLength, 65536)
  assert.equal(collection(vm, 'event').capacity, 0)
  vm.call('first')
  assert.ok(vm.call('verify'))
  assert.equal(vm.call('textSize'), 8)
  assert.ok(vm.call('extend', 50000))
  assert.equal(rates.at(0), 2.5)
  assert.equal(collection(vm, 'event').at(0), 19)
  assert.equal(collection(vm, 'label').string(), 'Πρτυ')
  assert.equal(mem.buffer.byteLength, 4 * 65536)
  assert.ok(vm.call('verify'))
  assert.ok(!vm.call('extend', 100001))
  assert.ok(!vm.call('extend', -1))
  assert.ok(!rates.reserve(190001))
  assert.equal(mem.buffer.byteLength, 4 * 65536)
})
test('relocation during a compound RHS and self-appending text never use stale addresses', () => {
  for (const debug of [false, true])
    for (const optimize of [false, true]) {
      const vm = instantiate(compile(source, { debug, optimize }).bytes)
      assert.equal(vm.call('main'), 111)
      const label = collection(vm, 'label')
      const suffix = collection(vm, 'footer')
      assert.equal(label.string(), 'Πρτυ雪')
      assert.equal(suffix.string(), '雪')
      const count = label.length
      for (let i = 0; i < 13; i++) assert.equal(vm.call('doubleText'), true)
      assert.equal(label.length, count * 8192)
      assert.equal(vm.call('doubleText'), false)
      assert.equal(label.string(), 'Πρτυ雪'.repeat(8192))
      assert.equal(collection(vm, 'rates').at(0), 10)
      assert.equal(vm.call('grow', 190000), true)
      assert.equal(suffix.string(), '雪')
      assert.equal(vm.exports.memory.buffer.byteLength, vm.manifest.growth.maximumPages * 65536)
    }
})
test('collecting a fixed frame does not grow memory, with an explicit signal on overflow', () => {
  const vm = load(
    'list a:int[2] text b[4] pub fn fill()->bool { a.push(2) a.push(3) b.set("V") return !a.tryPush(4) && !b.tryAppend("EYRA") }',
  )
  const start = vm.exports.memory.buffer
  assert.equal(vm.call('fill'), true)
  assert.equal(vm.manifest.growth, undefined)
  assert.equal(vm.exports.memory.buffer, start)
  assert.equal(collection(vm, 'a').reserve(3), false)
  assert.equal(collection(vm, 'b').string(), 'V')
  assert.throws(() => vm.exports.memory.grow(1), RangeError)
})
test('a refused update preserves bytes, length, capacity and neighbouring allocations', () => {
  const src =
    'text word[] limit 12 list values: int[] limit 2 pub fn init(){ word.set("Αβγδεζ") values.push(9) values.push(8) } pub fn textFail(){ word.append("!") } pub fn push(){ values.push(1) } pub fn safe()->bool=word.tryAppendInt(9) || values.tryPush(4)'
  for (const debug of [false, true]) {
    const vm = load(src, { debug })
    vm.call('init')
    assert.equal(vm.call('safe'), false)
    for (const name of ['push', 'textFail'])
      assert.throws(
        () => vm.call(name),
        e => e.code === 'V3005',
      )
    assert.equal(collection(vm, 'values').capacity, 2)
    assert.equal(collection(vm, 'values').at(-1), 8)
    const word = collection(vm, 'word')
    assert.equal(word.string(), 'Αβγδεζ')
    assert.throws(() => word.replace('Αβγδεζ!'))
    assert.equal(word.string(), 'Αβγδεζ')
  }
  assert.throws(() => compile('ring log: int[]'))
  assert.throws(() => compile('list d: int[] limit 0'))
  assert.throws(() => compile('text t[] limit 1024', { maxBytes: 512 }))
})
test('saved frames roll back across memory growth and bounded truncation preserves the live state', () => {
  const vm = load(source)
  const h = new Timeline(vm, { steps: 9, maxBytes: 500 })
  h.save()
  vm.call('first')
  h.save()
  vm.call('calc')
  assert.throws(() => h.save(), /budget/)
  assert.equal(h.rewind(), 1)
  assert.equal(vm.call('verify'), true)
  assert.equal(h.rewind(), 1)
  assert.equal(collection(vm, 'event').length, 0)
  assert.equal(collection(vm, 'rates').capacity, 0)
  assert.equal(h.length, 0)
  assert.ok(vm.exports.memory.buffer.byteLength > 0)
  const live = new LiveModule(source, { maxBytes: 4 << 20 })
  live.call('first')
  assert.throws(() => live.call('trap'))
  assert.equal(live.call('verify'), true)
  live.replace(source.replace('return 7.5', 'return 8.5'))
  assert.equal(live.call('calc'), 121)
  assert.equal(live.undo(), true)
  assert.equal(collection(live.vm, 'rates').at(0), 11)
})
test('the public host adapters reacquire storage when Wasm moves its buffer', () => {
  const vm = load(
    'world Land[5,5,5] chunk 4 { air, rock } packet Note[7]{id:int} text log[] limit 90000 pub fn fill(){log.append("é")}',
  )
  const land = voxelWorld(vm, 'Land'),
    note = packetCodec(vm, 'Note'),
    log = collection(vm, 'log')
  land.set(1, 1, 1, 1)
  const before = land.save()
  log.replace('é'.repeat(44001))
  assert.equal(log.length, 88002)
  assert.deepEqual(land.save(), before)
  assert.equal(land.cells[land.index(1, 1, 1)], 1)
  assert.ok(land.dirtyChunks().length)
  assert.deepEqual(note.unpack(note.pack({ id: 125 })), { id: 125 })
  land.restore(before)
  assert.equal(log.string(), 'é'.repeat(44001))
})
test(
  'native allocation, growth, reset and failed append preserve owned data',
  { skip: !!spawnSync('cc', ['--version']).error },
  () => {
    const dir = mkdtempSync(join(tmpdir(), 'veyra-growing-'))
    try {
      const c = compileC(source, { library: true })
      const main = `
  int main(void) {
    vy_state *s=vy_new();
    if(!s)return 1;
    for(int i=0;i<50;i++){
      size_t bytes=123;
      if(vy_buffer(s,"_seq_rates_data",&bytes)||bytes!=0)return 2;
      int32_t result;
      if(vy_call_main(s,&result)||result!=111)return 3;
      int32_t ok;
      if(vy_call_grow(s,999999,&ok)||ok)return 4;
      double *q=vy_buffer(s,"_seq_rates_data",&bytes);
      if(!q||bytes!=8*sizeof(double)||q[0]!=10.0)return 5;
      if(vy_call_grow(s,17000,&ok)||!ok)return 6;
      if(vy_call_trap(s)!=5)return 7;
      vy_reset(s);
    }
    vy_free(s);return 0;
  }`
      write(join(dir, 'sample.c'), c.code + main)
      execFileSync('cc', [
        '-std=c11',
        '-O2',
        join(dir, 'sample.c'),
        '-lm',
        '-o',
        join(dir, 'sample'),
      ])
      execFileSync(join(dir, 'sample'))
    } finally {
      remove(dir, { recursive: true, force: true })
    }
  },
)
