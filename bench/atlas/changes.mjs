// Keep the reference preview in the same rotating groups as the other
// languages. Its times are separate from the language standings.
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { resolve } from 'node:path'
import { currentPrograms } from './current.mjs'
import { interval } from '../../web/benchmarks/standings.mjs'
import { dir, hash, previous, snapshotHash } from './baseline.mjs'
import { nativeGlue, standaloneGlue } from './native-glue.mjs'
import { suffix } from './c-flags.mjs'

const tmp = resolve(dir, '../../.tmp/atlas')
const file = key => read(tmp + '/' + key)
export async function artifacts(source, tasks) {
  const before = await previous(source)
  const after = currentPrograms(source)
  const glue = { before: nativeGlue(tasks), after: standaloneGlue(tasks) }
  const digests = {
    source: hash(source),
    inputs: hash(read(resolve(dir, 'generated/fixtures.json'))),
    compiler: snapshotHash,
    wasm: { before: hash(before.wasm.bytes), after: hash(after.wasm.bytes) },
    native: { before: hash(before.native.code), after: hash(after.native.code) },
    backend: after.backend,
    glue: { before: hash(glue.before), after: hash(glue.after) },
  }
  return { before, after, glue, digests }
}
export const inputsHash = () =>
  Object.fromEntries(
    [
      'generated/tasks.json',
      'generated/fixtures.json',
      'generated/suite.vey',
      'generated/suite.ts',
      'generated/suite.cpp',
      'generated/suite.rs',
      'generated/suite.go',
      'cases.py',
      'generate.py',
      'python_time.py',
      'inputs.mjs',
      'wasm-run.mjs',
      'run.mjs',
      'timed.mjs',
      'native-run.c',
      'native-go.txt',
      'native-glue.mjs',
      'c-flags.mjs',
      'build.mjs',
      'changes.mjs',
      'baseline.mjs',
      'current.mjs',
      '../../compiler/browser.mjs',
      '../../compiler/veyrac.wasm',
      '../../web/benchmarks/standings.mjs',
    ].map(k => [k, hash(read(resolve(dir, k)))]),
  )
export function identify(digests) {
  const next = structuredClone(digests)
  assert.equal(next.wasm.after, hash(file('veyra.wasm')))
  assert.equal(next.wasm.before, hash(file('before.wasm')))
  for (const key of ['rust', 'cpp', 'go']) next.wasm[key] = hash(file(key + '.wasm'))
  next.libraries = Object.fromEntries(
    ['veyra', 'before', 'rust', 'cpp'].map(k => [k, hash(file(k + suffix))]),
  )
  next.controls = hash(file('data.bin'))
  next.driver = hash(file('nativebench'))
  next.goDriver = hash(file('gobench'))
  next.files = inputsHash()
  return next
}
export function splitPrevious(map) {
  const { Previous, ...results } = map
  assert(Previous && results.Veyra)
  return {
    results,
    previous: {
      ...Previous,
      ratio: Previous.median / results.Veyra.median,
      ci: interval(results.Veyra.raw, Previous.raw, true),
    },
  }
}
export function checkArtifacts(known, counts) {
  for (const key of ['compiler', 'source', 'inputs', 'native', 'backend'])
    assert.deepEqual(known[key], counts[key])
  for (const key of ['before', 'after', 'rust', 'cpp'])
    assert.equal(known.wasm[key], counts.wasm[key])
}
if (process.argv.includes('--check') && process.argv[1] === resolve(dir, 'changes.mjs')) {
  const report = JSON.parse(read(resolve(dir, '../../results/atlas.json')))
  const counts = JSON.parse(read(resolve(dir, '../../results/atlas-counts.json')))
  const source = read(resolve(dir, 'generated/suite.vey'), 'utf8')
  const tasks = JSON.parse(read(resolve(dir, 'generated/tasks.json')))
  const { digests } = await artifacts(source, tasks)
  checkArtifacts(report.artifacts, counts)
  for (const [key, value] of Object.entries(digests)) {
    if (key === 'wasm') {
      assert.equal(value.after, report.artifacts.wasm.after)
      assert.equal(value.before, report.artifacts.wasm.before)
    } else assert.deepEqual(value, report.artifacts[key])
  }
  assert.deepEqual(
    tasks.map(t => t.id),
    counts.rows.map(t => t.id),
  )
  for (const target of ['web', 'native']) {
    const rows = report.rows.map(r => r[target])
    for (const { results, previous } of rows) {
      const built = splitPrevious({ ...results, Previous: previous })
      assert.deepEqual(built.previous, previous)
    }
    const wins = rows.filter(o => o.previous.ci[0] > 1).length
    const losses = rows.filter(o => o.previous.ci[1] < 1).length
    console.log(
      target,
      'against earlier compiler,',
      wins,
      'clear gains,',
      losses,
      'clear losses,',
      tasks.length - wins - losses,
      'inconclusive',
    )
  }
}
