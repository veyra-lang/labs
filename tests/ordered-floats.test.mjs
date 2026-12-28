import assert from 'node:assert/strict'
import { test } from 'node:test'
import { load } from '../src/index.mjs'

const patterns = [0, -0, 1, 1.25, 2 ** 42, -(2 ** 42), 1e-36, -1e-33, 2 ** 24, 3.14159265, -0.25]
function compare(source, type, vector = true) {
  const fast = load(source)
  const plain = load(source, { simd: false, optimize: false })
  const marker = type === 'real' ? 'f32x4-rows' : 'f64x2-rows'
  const plans = fast.manifest.optimizations
  assert.equal(
    plans.some(p => p.kind === marker),
    vector,
    JSON.stringify(plans),
  )
  for (let i = 0; i < patterns.length; i++) {
    for (const [j, key] of Object.keys(plain.arrays).entries()) {
      const array = plain.arrays[key]
      for (let k = 0; k < array.length; k++)
        array[k] = patterns[(i + j * 3 + k * 7) % patterns.length]
      fast.arrays[key].set(array)
    }
    assert.equal(fast.call('main', i), plain.call('main', i))
    assert.deepEqual(
      new Uint8Array(fast.exports.memory.buffer),
      new Uint8Array(plain.exports.memory.buffer),
    )
    for (const g of fast.manifest.globals)
      assert.equal(fast.exports[g.name].value, plain.exports[g.name].value)
  }
}
for (const type of ['double', 'real']) {
  test(type + ' mapping, indexed leading and trailing terms, ordered sums and last locals', () => {
    for (const n of [16, 17, 18, 19, 23, 32, 63, 64, 69, 127, 263]) {
      const src = `buffer x: ${type}[${n + 25}] buffer y: ${type}[${n + 25}]
     state address=0 state last: ${type} = 0.0
     pub fn main(c:int)->${type} {
       var p=0
       var energy: ${type} = 0.0
       var balance: ${type} = 0.0
       var delta: ${type} = 0.0
       let off=c&15
       for i in 2..${n + 2}{
          p=i+off
          delta=(x[p-1]+x[p+1]) - 2.0*x[p]
          y[p]=x[p]+(x[p]-y[p])*.98+delta*.007
          energy+= abs(y[p])
          balance-= y[p]
       }
       address=p
       last=delta
       return energy - balance
     }`
      compare(src, type)
      compare(src.replace('y[p]=x', 'y[i]=x'), type, false)
      compare(src.replace('x[p-1]+x[p+1]', 'y[p-1]+x[p+1]'), type, false)
    }
  })
  test(
    type + ' profiles of mixed operations, in-place maps and odd tails match plain output',
    () => {
      const p = `buffer d: ${type}[120]
     pub fn main(i:int)->${type} {
         var out: ${type}=0.0
         let weight=d[0]
         for j in 3..109 {
             let n= -d[j] + weight
             d[j]=min(max(n / 2.0,-4.0),5.0)
             out+=sqrt(abs(d[j]))+abs(n)
         }
         return out
     }`
      compare(p, type)
      compare(p.replace('n / 2.0', 'd[0] / 2.0'), type, false)
      compare(p.replace('let n= -d[j]', 'let n=out -d[j]'), type, false)
    },
  )
  test(
    type + ' conditional writes and unproved input ranges stay scalar and retain original traps',
    () => {
      const text = `buffer d: ${type}[100] pub fn main(index:int){
        for i in 0..100 {d[i]=d[i]*2.0 + d[index]}
      }`
      for (const opts of [{}, { optimize: false, simd: false }]) {
        const vm = load(text, opts)
        vm.arrays.d.fill(10)
        assert.throws(() => vm.call('main', -1), WebAssembly.RuntimeError)
        assert.equal(vm.arrays.d[0], 10)
      }
    },
  )
}
