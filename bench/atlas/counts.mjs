// Count dynamic Wasm operations on the exact benchmark fixtures. Instrument
// separate copies. No counter is present in any of the timed modules.
import { readFileSync as read, writeFileSync as write } from 'node:fs'
import assert from 'node:assert/strict'
import wabtLoader from 'wabt'
import { candidate, wasmCandidate, prime, verify } from './wasm-run.mjs'
import { instantiate } from '../../src/index.mjs'
import { currentPrograms } from './current.mjs'
import { dir, previous, hash, snapshotHash } from './baseline.mjs'
process.chdir(dir)

const wabt = await wabtLoader()
const keys = ['loads', 'stores', 'conditions', 'selects', 'vectors', 'bulk']
function originalWat(bytes) {
  const mod = wabt.readWasm(bytes, { readDebugNames: true })
  try {
    mod.generateNames()
    mod.applyNames()
    return mod.toText({ foldExprs: false, inlineExport: false })
  } finally {
    mod.destroy()
  }
}
function track(bytes) {
  const wat = originalWat(bytes)
  const counters = keys.map(
    k => '(global $count_' + k + ' (export "count_' + k + '") (mut i32) (i32.const 0))',
  )
  const lines = wat.trimEnd().slice(0, -1).split('\n')
  const out = []
  for (const line of lines) {
    const op = line.match(/^ {4,}([a-z][a-z0-9_.]*)/)?.[1]
    if (op) {
      const add = k =>
        out.push('    global.get $count_' + k + ' i32.const 1 i32.add global.set $count_' + k)
      if (/\.load/.test(op)) add('loads')
      if (/\.store/.test(op)) add('stores')
      if (op === 'if' || op === 'br_if' || op === 'br_table') add('conditions')
      if (op === 'select') add('selects')
      if (/^(?:[if]\d+x\d+|v128)\./.test(op)) add('vectors')
      if (op === 'memory.fill' || op === 'memory.copy') add('bulk')
    }
    out.push(line)
  }
  const mod = wabt.parseWat('instrumented.wat', out.concat(counters, ')').join('\n'))
  try {
    mod.resolveNames()
    mod.validate()
    return mod.toBinary({}).buffer
  } finally {
    mod.destroy()
  }
}
function activity(key, artifact) {
  const bytes = track(artifact.bytes)
  const c = artifact.manifest
    ? candidate(key, instantiate({ bytes, manifest: artifact.manifest }))
    : wasmCandidate(key, new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports)
  const counts = keys.map(k => c.code['count_' + k])
  return {
    c,
    run(i, m, input) {
      for (const g of counts) g.value = 0
      const value = c.code['task' + i]()
      verify(m, i, c, input, value)
      const result = Object.fromEntries(keys.map((k, j) => [k, counts[j].value]))
      assert(Object.values(result).every(v => v >= 0))
      return result
    },
  }
}
const source = read('generated/suite.vey', 'utf8')
const tasks = JSON.parse(read('generated/tasks.json'))
const fixtures = JSON.parse(read('generated/fixtures.json'))
const earlier = await previous(source)
const current = currentPrograms(source)
const raw = key => read('../../.tmp/atlas/' + key + '.wasm')
const variants = {
  before: earlier.wasm,
  after: current.wasm,
  rust: { bytes: raw('rust') },
  cpp: { bytes: raw('cpp') },
}
const builds = Object.entries(variants).map(([key, artifact]) => activity(key, artifact))
const names = Object.keys(variants)
function steps(list, i) {
  return [...new Set(list.manifest.optimizations.filter(p => p.fn === 'task' + i).map(p => p.kind))]
}
const report = {
  source: hash(source),
  inputs: hash(read('generated/fixtures.json')),
  compiler: snapshotHash,
  backend: current.backend,
  wasm: Object.fromEntries(names.map(k => [k, hash(variants[k].bytes)])),
  native: { before: hash(earlier.native.code), after: hash(current.native.code) },
  fields: keys,
  rows: tasks.map((m, i) => ({
    id: m.id,
    web: steps(current.wasm, i),
    native: steps(current.native, i),
    fixtures: [],
  })),
}
for (const input of fixtures) {
  for (const entry of builds) prime(entry.c, input)
  for (const [i, m] of tasks.entries()) {
    const data = { seed: input.seed }
    for (const [j, test] of builds.entries()) data[names[j]] = test.run(i, m, input)
    for (const k of ['r', 't', 'z', 'w']) {
      const state = j => {
        const a = builds[j].c.arrays[k]
        return Buffer.from(a.buffer, a.byteOffset, a.byteLength)
      }
      if (!state(0).equals(state(1)))
        throw Error(m.id + ' scratch array ' + k + ' differs on ' + input.seed)
    }
    report.rows[i].fixtures.push(data)
  }
}
const total = report.rows.find(x => x.id === 'total').fixtures.at(-1)
assert.equal(total.before.loads, 1024)
assert.equal(total.after.loads, 1024)
const path = process.argv.includes('--quick')
  ? '../../.tmp/atlas/quick-counts.json'
  : '../../results/atlas-counts.json'
if (process.argv.includes('--check')) assert.deepEqual(report, JSON.parse(read(path)))
else write(path, JSON.stringify(report, null, 2) + '\n')
console.log(
  'All',
  report.rows.length * fixtures.length * builds.length,
  'instrumented calls agreed with their reference, four scratch arrays match.',
)
for (const row of report.rows
  .slice(0, 1)
  .concat(
    report.rows.filter(v =>
      [
        'counting',
        'impulses',
        'knockout',
        'bitrun',
        'floyd',
        'crossmedian',
        'chain',
        'luma',
        'sand',
        'linearattention',
        'editdistance',
        'bins',
      ].includes(v.id),
    ),
  )) {
  const fixture = row.fixtures.at(-1)
  console.log(row.id, names.map(k => k + '=' + keys.map(p => fixture[k][p]).join('/')).join(' '))
}
