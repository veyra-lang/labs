import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync as read } from 'node:fs'
import { compile } from '../src/index.mjs'
import {
  demoMethod,
  demoRounds,
  prepareDemo,
  verifyDemo,
  verifyDemoEvidence,
} from '../tools/demo-evidence.mjs'

const hash = data => createHash('sha256').update(data).digest('hex')

// Synthetic timings stay in memory. A slower optimized build is a valid result.
function fixture(id) {
  return {
    ...prepareDemo(id).evidence,
    batch: 2,
    value: 0,
    samples: Array(demoRounds).fill(3),
    scalarSamples: Array(demoRounds).fill(2),
    optimized: 3,
    scalar: 2,
  }
}

test('the flight trial binds every source in compiler order and both Wasm modules', () => {
  const record = fixture('play')
  const files = ['profile', 'flight', 'bridge', 'bot'].map(key => ({
    name: key + '.vey',
    source: read('game/' + key + '.vey', 'utf8'),
  }))
  assert.deepEqual(
    record.paths,
    files.map(f => 'game/' + f.name),
  )
  assert.deepEqual(
    record.sourceHashes,
    files.map(f => hash(f.source)),
  )
  assert.equal(record.moduleHash, hash(compile(files).bytes))
  assert.equal(
    record.scalarModuleHash,
    hash(compile(files, { simd: false, optimize: false }).bytes),
  )
  verifyDemo('play', JSON.parse(JSON.stringify(record)))
  record.sourceHashes[2] = hash(files[2].source + '\n')
  assert.throws(() => verifyDemo('play', record), /play .*sourceHashes.*bench:demos/)
})

test('the checker uses the catalogue paths and rejects either substituted module', () => {
  const record = fixture('cards')
  assert.deepEqual(record.paths, ['gallery/cards/sim.vey'])
  const patch = fields => verifyDemo('cards', { ...record, ...fields })
  assert.throws(() => patch({ paths: ['other.vey'] }), /cards .*paths/)
  assert.throws(() => prepareDemo('../cards'), /Unknown demo/)
  assert.throws(() => patch({ moduleHash: hash('other') }), /cards .*moduleHash/)
  assert.throws(() => patch({ scalarModuleHash: hash('other') }), /cards .*scalarModuleHash/)
  assert.throws(() => patch({ scalarModuleHash: undefined }), /cards .*scalarModuleHash/)
  assert.throws(() => patch({ memory: record.memory + 65536 }), /cards .*memory/)
})

test('reported medians must match both complete series of positive measurements', () => {
  const record = fixture('cards')
  verifyDemo('cards', record)
  const patch = fields => verifyDemo('cards', { ...record, ...fields })
  assert.throws(() => patch({ scalar: 4 }), /Invalid scalar timings/)
  assert.throws(() => patch({ samples: record.samples.slice(1) }), /Invalid optimized timings/)
  assert.throws(() => patch({ scalarSamples: record.scalarSamples.with(0, 0) }), /Invalid scalar/)
  assert.throws(() => patch({ batch: 0 }), /Invalid demo result/)
})

test('a different measurement driver, workload or demo list requires a fresh recording', () => {
  const method = demoMethod()
  assert.equal(method.driverHash, hash(read('tools/evidence.mjs')))
  assert.equal(method.workloadHash, hash(read('tools/lib/demo-work.mjs')))
  for (const field of ['driverHash', 'workloadHash', 'version', 'rounds', 'unit']) {
    const report = { _meta: { ...method, [field]: 'changed' } }
    assert.throws(() => verifyDemoEvidence(report), new RegExp(field + '.*bench:demos'))
  }
  assert.throws(() => verifyDemoEvidence({ _meta: method }), /catalogue changed/)
})
