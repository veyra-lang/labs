import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
// These tag assertions specify the historical emitter's decisions.
// The separate loop audit checks the Veyra-generated C against actual state.
import { compileC } from './reference/native.mjs'
import { filterCases, filterPaths } from '../bench/compile/filter-cases.mjs'
import { sourceFor } from '../bench/compile/loop-cases.mjs'

const examples = filterCases(true)
const source = sourceFor(examples)
const selected = (text, opts = {}) =>
  compileC(text, { library: true, ...opts }).manifest.optimizations.filter(entry =>
    filterPaths.includes(entry.kind),
  )

test('native stream plans require the ordinary fast mode and keep all ambiguous cases scalar', () => {
  const plans = selected(source)
  assert.deepEqual(new Set(plans.map(entry => entry.kind)), new Set(filterPaths))
  for (const { fn, kind, size } of plans) {
    const row = examples[Number(fn.slice('probe'.length))]
    assert.notEqual(row.group, 'reject', kind + ' on ' + row.body)
    assert.ok(size > 0)
  }
  for (const config of [
    { simd: false },
    { optimize: false },
    { optimize: 'size' },
    { budget: 1 },
    { budget: 5000 },
  ]) {
    assert.deepEqual(selected(source, config), [], JSON.stringify(config))
  }
})

test('cross-lane feedback, incomplete checks and visible side effects block the relevant plan', () => {
  const sample = name => examples.find(entry => entry.group === name).body
  const source = sample('balanced differences')
  const counts = sample('guarded counts')
  const paired = sample('mixed indirect writes')
  const pair = sample('pair')
  const stripe = sample('displaced prefix')
  const candidates = [
    // An additional term breaks one balance. Use two different scales so
    // neither difference is eligible for the mirrored rewrite.
    source.replace('2*b[i-2]', '3*b[i-2]').replace('b[i-1]*2', 'b[i-1]*3'),
    counts.replace('a[i-1]<33', 'a[i-delta]<33'),
    counts.replace('a[i]>=7', 'touch(i)'),
    pair.replace('k+1<32', 'k+2<32'),
    pair.replace('a[k+1]', 'b[k+1]'),
    pair.replace('k+=1 }', 'k+=2 }'),
    pair.replace('==0', '==3'),
    stripe.replace('q+i', 'sum+i'),
    stripe.replace('k-4', 'k-2'),
    stripe.replace('k-4', 'k-0'),
    stripe.replace('q>0', 'sum>0'),
    stripe.replace('b[k]=sum', 'b[k]=sum+delta'),
    paired.replace('ids[b[i]]', 'ids[ids[i]]'),
    paired.replace('ids[a[i]]+=3', 'ids[a[i]]+=q'),
  ]
  for (const body of candidates) {
    assert.ok(
      !examples.some(e => e.body === body && e.group !== 'reject'),
      'unchanged case ' + body,
    )
    assert.deepEqual(selected(sourceFor([{ body }])), [], body)
  }
})

test('the filter audit checks every buffer and observed local, including after a failing access', () => {
  const cc = spawnSync('cc', ['--version']).status === 0
  const audit = fileURLToPath(new URL('../bench/compile/loop-audit.mjs', import.meta.url))
  const result = JSON.parse(
    execFileSync(
      process.execPath,
      [audit, '--filters', '--quick', '--reference', ...(cc ? ['--native'] : [])],
      {
        encoding: 'utf8',
        timeout: 90000,
      },
    ),
  )
  const checks = result.functions * result.inputs
  assert.equal(result.functions, examples.length)
  assert.ok(result.traps > 0)
  assert.equal(result.metered, checks)
  assert.equal(result.comparedWasm, checks * 4)
  assert.equal(result.comparedReference, checks)
  assert.ok(result.wasmPlans.includes('i32x4-reduction'))
  if (cc) assert.ok(result.nativePlans.includes('proved-bounds'))
  assert.equal(result.comparedNative, cc ? checks : 0)
})
