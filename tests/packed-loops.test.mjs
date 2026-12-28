import test from 'node:test'
import assert from 'node:assert/strict'
import { load } from '../src/index.mjs'
import { pair } from './reference/pair.mjs'

const has = (vm, kind) => vm.manifest.optimizations.some(v => v.kind === kind)
function random() {
  let seed = 48
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) | 0)
}
function runSource(bit = 1, inverted = false, best = 0, run = 0, start = 0, n = 128) {
  return `buffer tags:int[${start + n}]
state suffix = 0
pub fn main()->int {
 var high=${best}
 var length=${run}
 for i in ${start}..${start + n} {
   if (tags[i] & ${bit}) ${inverted ? '==' : '!='} 0 {
     length+=1
     high=max(high,length)
   }else{length=0}
 }
 suffix=length
 return high
}`
}
test('a first miss does not promote an incoming streak above the best value', () => {
  const source = runSource(1, false, 0, 8)
  const vm = load(source)
  assert(!has(vm, 'i32x4-bit-runs'))
  assert.equal(vm.call('main'), 0)
  vm.arrays.tags[0] = 1
  assert.equal(vm.call('main'), 9)
  assert.equal(vm.exports.suffix.value, 0)
})
test('runs spanning multiple 32-element groups keep both peak and suffix', () => {
  const next = random()
  for (const bit of [1, 2, 128, 32768, 1 << 30, -2147483648])
    for (const inverted of [true, false]) {
      const source = runSource(bit, inverted, 7, 5, 11, 160)
      const { current: vm, reference, compare } = pair(source)
      const ref = load(source, { optimize: false }),
        scalar = load(source, { simd: false })
      assert(has(reference, 'i32x4-bit-runs'), source)
      assert(has(vm, 'i32x4-bit-runs'), source)
      assert(!has(scalar, 'i32x4-bit-runs'))
      for (let n = 0; n < 160; n++) {
        const a = vm.arrays.tags
        if (n === 0) a.fill(0)
        else if (n === 1) a.fill(-1)
        else if (n < 100) {
          a.fill(inverted ? -1 : 0)
          a.fill(inverted ? 0 : -1, 11 + Math.min(n, 31), 11 + n + 61)
        } else {
          for (let j = 0; j < a.length; j++) a[j] = next()
        }
        ref.arrays.tags.set(a)
        scalar.arrays.tags.set(a)
        const result = ref.call('main')
        assert.equal(compare('main'), result)
        assert.equal(vm.exports.suffix.value, ref.exports.suffix.value)
        assert.equal(scalar.call('main'), result)
        assert.equal(scalar.exports.suffix.value, ref.exports.suffix.value)
      }
    }
})
test('multi-bit masks, reverse ranges, saturation risks and partial groups bypass packed runs', () => {
  for (const s of [
    runSource(0),
    runSource(3),
    runSource(7),
    runSource(1, true, 0, 0, 1, 127),
    runSource(1, true, 2147483647, 2147483630),
    runSource(1, true, -1, 0),
    runSource().replace('0..128', '128..0'),
    runSource().replace('length+=1', 'length+=2'),
    runSource().replace('0..128', '0..129'),
  ]) {
    const a = load(s),
      b = load(s, { optimize: false })
    assert(!has(a, 'i32x4-bit-runs'))
    if (s.includes('0..129')) assert.throws(() => a.call('main'), WebAssembly.RuntimeError)
    else assert.equal(a.call('main'), b.call('main'))
  }
  for (const opt of [{ debug: true }, { fuel: 400 }, { optimize: 'size' }]) {
    const vm = load(runSource(), opt)
    assert(!has(vm, 'i32x4-bit-runs'))
    assert(!has(vm, 'select-peak'))
  }
})
test('identity writes preserve nonzero slice origins, odd vector counts, neighbouring data and final elements', () => {
  for (const n of [64, 68, 124, 128, 256])
    for (const start of [0, 3, 259]) {
      const s = `buffer before:int[27] buffer ids:int[${start + n + 1}] buffer after:int[7]
  pub fn main(){ for i in ${start}..${start + n} { ids[i]=i } }`
      const { current: vm, reference, compare } = pair(s)
      assert(has(reference, 'i32x4-index-fill'))
      assert(has(vm, 'i32x4-index-fill'))
      for (const a of Object.values(vm.arrays)) a.fill(-1)
      compare('main')
      for (const [name, a] of Object.entries(vm.arrays)) {
        for (let i = 0; i < a.length; i++)
          assert.equal(a[i], name === 'ids' && i >= start && i < start + n ? i : -1)
      }
    }
})
test('checked key pairs fall back to the first failing lookup after invalid writes', () => {
  const base = `buffer ids:int[128] buffer data:int[128]
 pub fn main(arg:int)->int{
  for i in 0..128 {ids[i]=i}
  var a=0
  var b=0
  for i in 0..64 {
    a=ids[2*i]
    b=ids[2*i+1]
    ids[i]=data[a]>data[b]?a:b
  }
  return data[ids[0]]
 }`
  const { current: good, reference, compare } = pair(base)
  assert(has(reference, 'index-set'))
  assert(has(good, 'checked-pairs'))
  good.arrays.ids.fill(-17)
  good.arrays.data[1] = 7
  assert.equal(compare('main', 0), 7)
  for (const s of [
    base.replace('0..128', '1..128'),
    base.replace('var a=0', 'ids[0]=arg var a=0'),
    base.replace('a=ids[2*i]', 'a=arg'),
    base.replace('ids[i]=i', 'ids[i]=i+1'),
    base.replace('ids[i]=data[a]>data[b]?a:b', 'ids[i]=arg'),
    base.replace('return data', 'scribble(arg) return data') + ' fn scribble(id:int){ids[0]=id}',
    base.replace('return data', 'for j in 128..129 {ids[0]=j} return data'),
  ]) {
    const { current: vm, reference: old, compare: check } = pair(s)
    vm.arrays.ids.fill(-17)
    assert(!has(old, 'index-set'), s)
    assert(!has(vm, 'index-set'), s)
    assert.throws(() => check('main', -1), WebAssembly.RuntimeError, s)
  }
})

function search(op, adjust = ' + delta') {
  return `buffer bins:int[129]
 pub fn main(n:int,delta:int,limit:int)->int{
    let end=clamp(n,0,129)
    var j=0
    while j<end && (bins[j]${adjust}) ${op} limit {j+=1}
    return j
 }`
}
test('the first failed signed comparison can land on any lane, including the scalar tail', () => {
  const next = random()
  for (const op of ['>', '>=', '<', '<=', '==', '!='])
    for (const adjust of [' + delta', ' - delta', ' & delta', ' | delta', ' ^ delta', '']) {
      const source = search(op, adjust)
      const { current: vm, reference, compare } = pair(source)
      const ref = load(source, { optimize: false })
      assert(has(reference, 'i32x4-search'), source)
      assert(has(vm, 'i32x4-scan'), source)
      for (let i = 0; i < 130; i++) {
        vm.arrays.bins.fill(op[0] === '>' ? 5 : op[0] === '<' ? -5 : op === '==' ? 0 : -1)
        if (i < 129)
          vm.arrays.bins[i] = op[0] === '>' ? -1 : op[0] === '<' ? 1 : op === '==' ? 5 : 0
        ref.arrays.bins.set(vm.arrays.bins)
        for (const args of [
          [129, 0, 0],
          [i, 0, 0],
          [i, next(), next()],
          [i, -2147483648, 2147483647],
        ]) {
          assert.equal(compare('main', ...args), ref.call('main', ...args))
        }
      }
    }
})
test('bounded append counters retain capacity checks, including multiple writes in one iteration', () => {
  const src = `buffer slots:int[67]
 pub fn main(space:int)->int {
    var used=0
    for i in 0..67 {
      var cursor=0
      while cursor<used && slots[cursor]+space>0 {cursor+=1}
      if cursor==used {slots[cursor]=i used+=1}
    }
    return used
 }`
  const { current: vm, reference, compare } = pair(src)
  assert(has(reference, 'i32x4-search'))
  assert(has(vm, 'i32x4-scan'))
  assert.equal(compare('main', 4), 67)
  assert.equal(compare('main', -1), 1)
  for (const change of ['used+=1 used+=1', 'repeat 2 {used+=1}', 'used+=2']) {
    const invalid = pair(src.replace('used+=1', change))
    invalid.current.arrays.slots.fill(2)
    assert.throws(() => invalid.compare('main', 7), WebAssembly.RuntimeError)
  }
})
test('masked tails exclude overlap in every integer reduction and keep last scratch values', () => {
  const next = random()
  for (const n of [61, 62, 63, 129, 130, 131])
    for (const op of ['+', '^', '|', '&', 'min', 'max']) {
      const update =
        op.length === 1 ? 'total = total ' + op + ' final' : 'total = ' + op + '(total,final)'
      const s = `buffer input:int[${n + 3}]
  state observed=0
  pub fn main()->int{
    var total=93
    var extra=2
    for i in 1..${n + 1}{
      let a=input[i]
      let b=input[i+1]
      let c=a+b
      let d=a-b
      let e=c*3
      let g=(e & d)+i
      let h=g ^ (c>>2)
      let final=min(h,b)
      extra=max(c+d,g)
      ${update}
    }
    observed=extra
    return total
  }`
      const vm = load(s),
        ref = load(s, { optimize: false })
      assert(has(vm, 'i32x4-last'), op)
      for (let i = 0; i < 25; i++) {
        const a = vm.arrays.input
        for (let j = 0; j < a.length; j++) a[j] = next()
        ref.arrays.input.set(a)
        assert.equal(vm.call('main'), ref.call('main'))
        assert.equal(vm.exports.observed.value, ref.exports.observed.value)
      }
    }
})

test('row windows reuse equal addresses without conflating columns, signs or edge values', () => {
  const next = random()
  for (const width of [19, 20, 21, 22, 47, 50, 51, 52, 53, 62, 63, 64, 65, 66, 98, 99, 100, 101]) {
    const source = `buffer img: int[${width} * 5]
state last = 0
state brightest = 0
state shared = 0
pub fn main(seed: int) -> int {
    var high = seed
    var acc = seed
    var both = seed
    var temp = 0
    var rises = 0
    for row in 1..4 {
        for col in 1..${width - 1} {
            let at = row * ${width} + col
            let a = img[at - ${width + 1}]
            let b = img[at + ${width + 1}]
            temp = a + b - img[at + 1] + img[at - 1]
            high = max(high, temp)
            both &= temp
            acc ^= (img[at] | temp)
            rises += int(img[at] > img[at + 1])
        }
    }
    last = temp
    brightest = high
    shared = both
    return acc + rises
}`
    const vm = load(source),
      scalar = load(source, { optimize: false })
    assert(has(vm, 'i32x4-taps'), 'width ' + width)
    for (let n = 0; n < 27; n++) {
      const input = vm.arrays.img
      for (let j = 0; j < input.length; j++) input[j] = n === 0 ? j : next()
      scalar.arrays.img.set(input)
      const seed = n === 1 ? -1 : next()
      assert.equal(vm.call('main', seed), scalar.call('main', seed))
      for (const field of ['last', 'shared', 'brightest'])
        assert.equal(vm.exports[field].value, scalar.exports[field].value)
    }
  }
})

test('row windows share only matching addresses and reject an aliasing store or invalid tap', () => {
  const source = expr => `buffer img: int[512]
  pub fn main() -> int {
      var total = 0
      for j in 1..4 {
          for i in 1..62 {
              let left = img[64 * j + i - 1]
              let right = img[64 * j + i + 1]
              ${expr}
          }
      }
      return total
  }`
  for (const [body, shared] of [
    ['total += left + right + img[63 * j + i]', true],
    ['total += left + right + img[64 * j - i]', true],
    ['total += left + right + img[i] img[i] = left', false],
  ]) {
    const src = source(body)
    const { current: fast, reference, compare } = pair(src)
    const scalar = load(src, { optimize: false })
    assert(!has(reference, 'i32x4-taps'))
    // The left and right taps can still share their address calculation.
    // The third load must retain its distinct factor or direction.
    assert.equal(has(fast, 'i32x4-taps'), shared)
    fast.arrays.img.set(Array.from({ length: 512 }, (_, i) => i * i))
    scalar.arrays.img.set(fast.arrays.img)
    assert.equal(compare('main'), scalar.call('main'))
    assert.deepEqual(fast.arrays.img, scalar.arrays.img)
  }
  const bad = pair(source('total += left + right + img[64 * j + i + 300]'))
  assert(!has(bad.reference, 'i32x4-taps'))
  assert(!has(bad.current, 'i32x4-taps'))
  assert.throws(() => bad.compare('main'), WebAssembly.RuntimeError)
})
