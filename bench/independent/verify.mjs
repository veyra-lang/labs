// Recompute the raw medians, paired intervals and cross-language memory checks.
// The first compiler, benchmark sources, work and all opponents are fixed.
import assert from 'node:assert/strict'
import { readFileSync as read, readdirSync as list } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createCompiler } from '../../compiler/browser.mjs'
import { bytes, check, digest, engines, ids, inputs, rounds, sources, warmup } from './fixtures.mjs'
import { names } from './suite.mjs'
import { median, summarize } from './stats.mjs'

const here = import.meta.dirname
export const first = '0d039baf016b963460314ee006b108fc76c7d52a'
export const files = [
  ...ids.filter(k => k !== 'js').map(k => k + '.wasm'),
  'build.json',
  ...[22, 25].flatMap(k => inputs.map(input => k + '-' + input + '.json')),
]
const hashJSON = data => digest(JSON.stringify(data))
// The C++ debug string table is the only section with a local source path.
// Preserve every timing receipt and verify the distributed copy separately.
const publicCpp = '072f984231665415432ec436cdc7071524e54bb0d1d0be21319542b44556df52'
function valuesEqual(found, expected) {
  if (typeof expected === 'number') {
    assert.ok(
      typeof found === 'number' &&
        Number.isFinite(found) &&
        Math.abs(found - expected) <= 1e-12 * Math.max(1, Math.abs(expected)),
      String([found, expected]),
    )
  } else if (expected && typeof expected === 'object') {
    assert.deepEqual(Object.keys(found), Object.keys(expected))
    for (const k of Object.keys(expected)) valuesEqual(found[k], expected[k])
  } else assert.equal(found, expected)
}

export function verifyRecord(r, input, major, receipt, d) {
  assert.equal(r.format, 'veyra.independent.timing.1')
  assert.equal(r.revision, receipt.revision)
  assert.equal(r.receipt, d)
  assert.equal(r.input, input)
  assert.equal(r.node, major === 22 ? 'v22.22.0' : 'v25.9.0')
  assert.equal(r.cpu, 'Apple M3 Pro')
  assert.equal(r.arch, 'arm64')
  assert.equal(r.os, 'darwin')
  assert.ok(Number.isFinite(r.loadBefore) && Number.isFinite(r.loadAfter))
  assert.ok(Date.parse(r.done) > Date.parse(r.at))
  assert.equal(r.unit, 'nanoseconds per batch')
  assert.equal(r.summaryUnit, 'microseconds per call')
  assert.equal(r.rounds, rounds)
  assert.equal(r.warmup, warmup)
  assert.equal(r.threshold, 2000000)
  assert.equal(r.phases.length, rounds + warmup)
  const valid = t => Number.isSafeInteger(t) && t > 0
  assert.ok(r.phases.every(valid))
  assert.deepEqual(
    r.tasks.map(t => t.name),
    names,
  )
  const sums = new Array(rounds).fill(0)
  for (const task of r.tasks) {
    for (const key of ['calls', 'probes', 'samples'])
      assert.deepEqual(Object.keys(task[key]).sort(), [...ids].sort())
    for (const id of ids) {
      const p = task.probes[id]
      assert.ok(p.length >= 1 && p.length <= 21)
      assert.equal(task.calls[id], 2 ** (p.length - 1))
      for (const [i, s] of p.entries()) {
        assert.equal(s.length, 3)
        assert.ok(s.every(valid))
        assert.equal(median(s) >= r.threshold, i === p.length - 1)
      }
      const samples = task.samples[id]
      assert.equal(samples.length, rounds)
      assert.ok(samples.every(valid))
      for (let j = 0; j < rounds; j++) sums[j] += samples[j]
    }
  }
  for (let i = 0; i < rounds; i++) assert.ok(sums[i] <= r.phases[i + warmup])
  const rebuilt = summarize(r.tasks)
  assert.deepEqual(r.medians, rebuilt.medians)
  valuesEqual(r.stats, rebuilt.stats)
}

export function verifyBuild(dir, compiler) {
  const raw = read(join(dir, 'build.json'))
  const receipt = JSON.parse(raw)
  assert.equal(receipt.format, 'veyra.independent.build.1')
  assert.match(receipt.revision, /^[a-f0-9]{40}$/)
  assert.equal(digest(compiler), receipt.compiler)
  if (receipt.revision === first)
    assert.equal(digest(raw), 'd2e5d45679f7b6265ba43bef463ec93667ae075f6a441e5841df03daa51a0222')
  assert.deepEqual(receipt.sources, sources())
  assert.equal(
    hashJSON(receipt.sources),
    'e7fdaec310b5d5c1ef9e49537a4f5d93148f3bda30ccee658918037fb16718f0',
  )
  assert.equal(
    hashJSON(receipt.flags),
    '00e79b84d9af55def9a4e390ed900d43fb6d7bb36a51606bcc9d311e2c9335e6',
  )
  assert.equal(
    hashJSON(receipt.checks),
    '116277841edaa6f27e151e1f8831f0cb2f490f8ee2f223236095fbd8469603e9',
  )
  assert.equal(
    receipt.artifacts.cpp.sha256,
    'ecded48a14336b016c513a74a6375b23150e087e6892e181a3d794cdd17428fd',
  )
  assert.equal(
    receipt.artifacts.rust.sha256,
    'a979dea40700735cc807ba06a233ca3d707937582e835bd04475ef17e2d0eb78',
  )
  const cc = createCompiler(compiler)
  for (const id of ['veyra', 'checked']) {
    const repeated = cc.compile(bytes('suite.vey').toString('utf8'), {
      metadata: true,
      checked: id === 'checked',
      file: 'suite.vey',
    })
    assert.equal(digest(repeated.bytes), receipt.artifacts[id].sha256)
  }
  const artifacts = structuredClone(receipt.artifacts)
  const cpp = digest(read(join(dir, 'cpp.wasm')))
  if (cpp === publicCpp) artifacts.cpp.sha256 = publicCpp
  assert.deepEqual(check(engines(dir, artifacts)), receipt.checks)
  const records = []
  for (const major of [22, 25])
    for (const input of inputs) {
      const row = JSON.parse(read(join(dir, major + '-' + input + '.json')))
      verifyRecord(row, input, major, receipt, digest(raw))
      records.push(row)
    }
  assert.equal(new Set(records.map(r => hashJSON(r.tasks))).size, records.length)
  return { receipt, records }
}

export function verifySeries(entries) {
  const lock = JSON.parse(bytes('../../language.lock.json'))
  assert.equal(entries[0].revision, first)
  const active = entries.at(-1)
  assert.equal(active.revision, lock.revision)
  for (const entry of entries) {
    assert.match(entry.id, /^[a-z0-9-]+$/)
    const path = join(here, 'series', entry.id)
    const hashes = Object.fromEntries(files.map(f => [f, digest(read(join(path, f)))]))
    if (entry.publishedHash) {
      assert.equal(hashJSON(hashes), entry.publishedHash)
      assert.equal(hashes['cpp.wasm'], publicCpp)
      hashes['cpp.wasm'] = JSON.parse(read(join(path, 'build.json'))).artifacts.cpp.sha256
    }
    assert.equal(hashJSON(hashes), entry.hash)
    const compiler =
      entry === active ? bytes('../../compiler/veyrac.wasm') : read(join(path, 'veyrac.wasm'))
    const { receipt, records } = verifyBuild(path, compiler)
    assert.equal(receipt.revision, entry.revision)
    if (entry === active) assert.equal(receipt.compiler, lock.wasmSha256)
    console.log(
      entry.id,
      records.length * names.length * ids.length * rounds,
      'batches verified on',
      receipt.revision.slice(0, 7),
    )
  }
  assert.deepEqual(list(join(here, 'series')).sort(), entries.map(e => e.id).sort())
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  verifySeries(JSON.parse(bytes('series.json')))
