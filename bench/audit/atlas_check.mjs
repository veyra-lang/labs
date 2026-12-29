// Companion to check_atlas.py. This path does not invoke a timing runner.
import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { readFileSync as read, writeFileSync as write } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { WASI } from 'node:wasi'
import { inflateSync } from 'node:zlib'
import { instantiate } from '../../src/index.mjs'
import { inputsHash } from '../atlas/changes.mjs'
import { common, ld, suffix } from '../atlas/c-flags.mjs'
import { standaloneGlue } from '../atlas/native-glue.mjs'
import { candidate, wasmCandidate } from '../atlas/wasm-run.mjs'
import { atlas, compiler, controls, digest, names, padding, tasks } from './atlas_identity.mjs'

const [directory, build, reportDir, cc = 'cc'] = process.argv.slice(2)
assert(directory && build && reportDir, 'Use python3 -B bench/audit/check_atlas.py')
const input = JSON.parse(read(join(directory, 'inputs.json')))
const release = JSON.parse(read(join(reportDir, 'atlas.json')))
const { artifacts } = release
assert.deepEqual(artifacts.files, inputsHash())
assert.equal(artifacts.backend.compiler, digest(read(join(compiler, 'veyrac.wasm'))))
assert.deepEqual(release.common, common)
const { identity, variant, original, unoptimized, renamed, permuted, padded } = controls(input.seed)
assert.equal(artifacts.wasm.after, identity.wasm)
assert.equal(artifacts.native.after, identity.native)
assert.equal(artifacts.source, identity.sources.original)
assert.deepEqual(identity.scalarLabels, [0, 0])
const failures = []
if (!identity.wasmCodeEqual) failures.push('WebAssembly body changed on renaming')
if (!identity.nativeTextEqual) failures.push('C program changed on renaming')
if (!identity.permutedCodeEqual) failures.push('WebAssembly body changed on reordering')
if (identity.labelDifferences.length) failures.push('Optimization labels changed')
if (identity.literalHits.length) failures.push('Compiler literal hits require review')

function checked(name, checksum) {
  const bytes = read(resolve(build, name))
  assert.equal(digest(bytes), checksum, name)
  return bytes
}
function asBuffer(view) {
  return Buffer.from(view.buffer, view.byteOffset, view.byteLength)
}
function decode(text) {
  return inflateSync(Buffer.from(text, 'base64'))
}
function deserialize(map) {
  return Object.fromEntries(Object.entries(map).map(([k, data]) => [k, decode(data)]))
}
function snapshot(s) {
  const start = deserialize(s.start)
  return {
    id: s.id,
    start,
    rows: s.rows.map(
      row =>
        row && {
          expected: row.expected,
          state: { ...start, ...deserialize(row.scratch) },
        },
    ),
  }
}

function veyra(label, bytes, aliases, extra = 0) {
  const vm = instantiate(bytes)
  const lookup = key => aliases?.get(key) ?? key
  const arrays = Object.fromEntries([...names].map(key => [key, vm.arrays[lookup(key)]]))
  const code = Object.fromEntries(tasks.map((_, i) => ['task' + i, vm.exports[lookup('task' + i)]]))
  return { name: label, code, arrays, strict: true, extra }
}

function check(engine, fixtures) {
  const arrays = {},
    tails = {}
  for (const [k, v] of Object.entries(engine.arrays)) {
    if (!names.includes(k)) continue
    assert.equal(v.length, 4096 + (engine.extra ?? 0))
    assert(v instanceof ('abrt'.includes(k) ? Int32Array : Float64Array))
    arrays[k] = asBuffer(v.subarray(0, 4096))
    if (engine.extra) tails[k] = asBuffer(v.subarray(4096))
  }
  assert.equal(Object.keys(arrays).length, 8)
  const affected = new Set()
  const guards = Object.fromEntries(
    Object.entries(tails).map(([k, v]) => [k, Buffer.alloc(v.length, 0xa5)]),
  )
  const counts = {
    calls: 0,
    arrays: 0,
    guardChecks: 0,
    scalarRounding: 0,
    scratchRounding: 0,
    maxAbsoluteDelta: 0,
    failures: [],
  }
  const bad = (tag, field) => {
    if (counts.failures.length < 32) counts.failures.push(tag + ' ' + field)
  }
  const compare = (tag, value, wanted, field) => {
    counts[field]++
    affected.add(tag)
    const delta = Math.abs(value - wanted)
    if (Number.isFinite(delta)) counts.maxAbsoluteDelta = Math.max(counts.maxAbsoluteDelta, delta)
    if (
      engine.strict ||
      !Number.isFinite(value) ||
      delta > 1e-8 * Math.max(1, Math.abs(wanted)) ||
      (value === 0 && wanted === 0)
    )
      bad(tag, field)
  }
  for (const { id, start, rows } of fixtures) {
    for (const [i, row] of rows.entries()) {
      if (!row) continue
      const tag = id + '/' + tasks[i].id
      for (const field of names) {
        assert.equal(start[field].length, arrays[field].length)
        start[field].copy(arrays[field])
        if (tails[field]) guards[field].copy(tails[field])
      }
      const run = engine.code['task' + i]
      assert.equal(typeof run, 'function')
      for (let repeat = 0; repeat < 2; repeat++) {
        let result
        try {
          result = run()
        } catch (error) {
          bad(tag, 'trap ' + error.name)
          break
        }
        counts.calls++
        if (!Object.is(result, row.expected)) {
          if (tasks[i].kind === 'double') compare(tag, result, row.expected, 'scalarRounding')
          else bad(tag, 'integer')
        }
        for (const key of names) {
          counts.arrays++
          if (tails[key]) {
            counts.guardChecks++
            if (!tails[key].equals(guards[key])) bad(tag, 'guard tail ' + key)
          }
          const wanted = row.state[key],
            actual = arrays[key]
          if (actual.equals(wanted)) continue
          if (!'zw'.includes(key) || wanted === start[key] || actual.length !== wanted.length) {
            bad(tag, 'buffer ' + key)
            continue
          }
          for (let index = 0; index < wanted.length; index += 8) {
            const x = actual.readDoubleLE(index),
              y = wanted.readDoubleLE(index)
            if (Object.is(x, y)) continue
            if (Object.is(y, start[key].readDoubleLE(index))) {
              bad(tag, 'outside writes ' + key)
              break
            }
            compare(tag, x, y, 'scratchRounding')
          }
        }
      }
    }
  }
  counts.affected = [...affected]
  return counts
}

const fixtures = input.fixtures.map(snapshot)
const engines = [
  veyra('Veyra', checked('veyra.wasm', artifacts.wasm.after)),
  veyra('Previous', checked('before.wasm', artifacts.wasm.before)),
  veyra('Scalar', unoptimized.module),
  veyra('Renamed', renamed.module, variant.aliases),
  veyra('Permuted', permuted.module, variant.aliases),
  veyra('Padded', padded.module, variant.aliases, padding),
]
for (const [id, label] of [
  ['rust', 'Rust'],
  ['cpp', 'C++'],
  ['go', 'Go'],
]) {
  const program = new WebAssembly.Module(checked(id + '.wasm', artifacts.wasm[id]))
  const wasi =
    id === 'go' ? new WASI({ version: 'preview1', args: [], env: {}, preopens: {} }) : null
  const vm = new WebAssembly.Instance(program, wasi?.getImportObject() ?? {})
  if (wasi) wasi.initialize(vm)
  engines.push(wasmCandidate(label, vm.exports))
}
engines.push(
  candidate('TypeScript', await import(pathToFileURL(join(atlas, 'generated/suite.ts')).href)),
)
const web = Object.fromEntries(engines.map(engine => [engine.name, check(engine, fixtures)]))

// Recompile only untimed controls. The measured native binaries are loaded
// from the read-only local build by the Python checker.
const generated = {}
for (const [name, program, glue] of [
  ['Scalar', unoptimized, standaloneGlue(tasks)],
  ['Renamed', renamed, variant.glue],
  ['Permuted', permuted, variant.glue],
  ['Padded', padded, variant.glue],
]) {
  const file = join(directory, name + '.c')
  write(file, program.code + glue)
  execFileSync(
    cc,
    [...common, ...ld, '-std=c11', file, '-o', join(directory, name + suffix), '-lm'],
    { stdio: 'pipe' },
  )
  generated[name] = digest(program.code + glue)
}
write(
  join(directory, 'checked.json'),
  JSON.stringify({
    identity,
    web,
    failures,
    nativeControlSources: generated,
    nativeFlags: [...common, ...ld, '-std=c11', '-lm'],
    node: process.version,
  }),
)
