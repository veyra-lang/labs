import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { readFileSync as read } from 'node:fs'
import { fileURLToPath } from 'node:url'
// These tag assertions specify the historical emitter's decisions.
// The separate loop audit checks the Veyra-generated C against actual state.
import { compileC } from './reference/native.mjs'
import { load } from '../src/index.mjs'

const template = body => `buffer a:int[256] buffer b:int[256]
state stamp=0
fn effect(i:int)->int{stamp+=1 return a[i]}
pub fn main(q:int)->int{
 var sum=q var last=0 var high=0 var span=0 var previous=0 var sample=0
 ${body}
 return high+sum+last+span+previous+sample
}`
function tags(source, options = {}) {
  return compileC(source, { library: true, ...options }).manifest.optimizations.map(o => o.kind)
}
const scan = 'i32x4-prefix'
const clipped = 'i32x4-clipped-prefix'
const runs = 'i32x4-capped-runs'
const streak = 'i32x4-streak'
const fill = 'checked-prefix-fill'
const grouped = 'grouped-indices'
const max = 'argmax-index'
const windows = `for i in 0..127{sum+=a[i] if i>=17{sum-=a[i-17]}high+=sum>>5}`
const repeated = `for i in 1..131{
  sample=a[i]&15
  if previous!=sample || span==17 {high+=3 span=0}
  span+=1
  previous=sample
}`
const water = `for i in 0..127{
  sample=a[i]>>>4
  sum=max(0,sum+(sample<10?2:-3))
  high=max(sum,high)
}`

test('native integer scans keep a checked scalar path for unsupported states and sizes', () => {
  for (const [body, kind] of [
    [windows, scan],
    ['for i in 0..127{if a[i]==10{high=max(last,high) last=0}else{last+=1}}', streak],
    ['for i in 0..127{if a[i]!=10{last+=1 high=max(last,high)}else{last=0}}', streak],
    [repeated, runs],
    [water, clipped],
    ['for i in 0..q{b[i]=1}', fill],
    ['for i in 0..256{b[a[i]]+=1}', grouped],
    ['for i in 1..256{if a[last]<a[i]{last=i}}', max],
    ['for i in 0..256{sum+=a[i] b[i]=sum high+=int(sum>q)}', scan],
  ]) {
    const code = template(body)
    assert(tags(code).includes(kind), body)
    for (const options of [{ optimize: 'size' }, { optimize: false }, { budget: 100 }])
      assert(!tags(code, options).includes(kind), body)
    if (kind !== fill && kind !== grouped) assert(!tags(code, { simd: false }).includes(kind), body)
  }
})

test('cross-iteration writes, unproved offsets, changing limits and side effects keep their order', () => {
  for (const [body, kind] of [
    [windows.replace('i-17', 'i-18'), scan],
    ['for i in 0..127{if effect(i)==10{high=max(last,high) last=0}else{last+=1}}', streak],
    ['for i in 0..127{if a[i]==10{high=max(last,high) last=1}else{last+=1}}', streak],
    [windows.replace('sum+=a[i]', 'sum+=effect(i)'), scan],
    [windows.replace('sum+=a[i]', 'sum+=a[i] a[i]=sum'), scan],
    [windows.replace('sum+=a[i]', 'sum+=a[i] if i==q {break}'), scan],
    [water.replace('2:-3', '2:sum'), clipped],
    [water.replace('2:-3', '2147483647:-3'), clipped],
    [water.replace('sample=a[i]', 'sample=effect(i)'), clipped],
    [repeated.replace('span==17', 'span==q'), runs],
    [repeated.replace('span+=1', 'span+=2'), runs],
    [repeated.replace('span=0', 'span=1'), runs],
    [repeated.replace('sample=a[i]', 'sample=effect(i)'), runs],
    ['for i in 0..q{b[i]=effect(i)}', fill],
    ['for i in 0..q{b[i]+=1}', fill],
    ['for i in 0..256{b[b[i]]+=1}', grouped],
    ['for i in 0..256{b[a[i]]+=effect(i)}', grouped],
    ['for i in 1..256{if a[last]<=a[i]{last=i}}', max],
    ['for i in 1..256{if a[last]<b[i]{last=i}}', max],
  ])
    assert(!tags(template(body)).includes(kind), body)
})

test('the traffic example retains a separate leading interval before the oldest sample leaves', () => {
  const source = read(new URL('../examples/traffic.vey', import.meta.url), 'utf8')
  assert(tags(source).includes(scan))
  const a = load(source)
  const b = load(source, { simd: false, optimize: false })
  for (const [threshold, ticks] of [
    [120, 38],
    [150, 23],
    [192, 4],
    [224, 0],
  ]) {
    assert.equal(a.call('main', threshold, 731), ticks)
    assert.equal(b.call('main', threshold, 731), ticks)
    for (const key of ['incoming', 'recent', 'excess'])
      assert.deepEqual(a.arrays[key], b.arrays[key])
  }
})

test('the short loop audit compares results, traps, globals and every buffer byte', () => {
  const hasCC = spawnSync('cc', ['--version']).status === 0
  const tool = fileURLToPath(new URL('../bench/compile/loop-audit.mjs', import.meta.url))
  const text = execFileSync(
    process.execPath,
    [tool, '--quick', '--reference', ...(hasCC ? ['--native'] : [])],
    {
      encoding: 'utf8',
      timeout: 90000,
    },
  )
  const report = JSON.parse(text)
  const invocations = report.functions * report.inputs
  assert(report.functions >= 60)
  assert(report.traps > 0)
  assert.equal(report.comparedWasm, 4 * invocations)
  assert.equal(report.comparedReference, invocations)
  assert.ok(report.wasmPlans.includes('i32x4-scan'))
  if (hasCC) assert.ok(report.nativePlans.includes('i32x4-scan'))
  assert.equal(report.metered, invocations)
  assert.equal(report.comparedNative, hasCC ? invocations : 0)
})
