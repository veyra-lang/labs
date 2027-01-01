import { createCompiler } from '../../compiler/browser.mjs'
import { readFileSync as read, writeFileSync as write } from 'node:fs'
import { moduleBodies, tasks } from './atlas_identity.mjs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
const digest = data => createHash('sha256').update(data).digest('hex')
const records = JSON.parse(read('.tmp/compare-releases/prior.json', 'utf8'))
const input = read('bench/atlas/generated/suite.vey', 'utf8')
function split(binary) {
  const sections = []
  const bytes = Buffer.from(binary)
  let pos = 8
  function uint() {
    let n = 0,
      factor = 1
    for (let i = 0; i < 5; i++) {
      const c = bytes.readUInt8(pos++)
      n += (c & 127) * factor
      if (!(c & 128)) return n
      factor *= 128
    }
    throw Error('Oversized ULEB128')
  }
  while (pos < bytes.length) {
    const from = pos
    const code = bytes.readUInt8(pos++)
    const size = uint()
    const end = pos + size
    assert(end <= bytes.length)
    let name = 'standard ' + code
    if (code === 0) {
      const len = uint()
      name = bytes.subarray(pos, pos + len).toString('utf8')
    }
    sections.push({ code, name, digest: digest(bytes.subarray(from, end)), bytes: end - from })
    pos = end
  }
  return sections
}
function build(record, path, compiler) {
  const bytes = read(path)
  assert.equal(digest(bytes), record.backend.compiler)
  assert.equal(digest(input), record.source)
  const cc = compiler(bytes)
  const wasm = cc.compile(input, { metadata: true }).bytes
  assert.equal(digest(wasm), record.wasm.after)
  const sections = split(wasm)
  const metadata = JSON.parse(
    new TextDecoder().decode(
      WebAssembly.Module.customSections(new WebAssembly.Module(wasm), 'veyra')[0],
    ),
  )
  const code = cc.emitC(input, { module: true })
  assert.equal(digest(code), record.native.after)
  return {
    sections,
    metadata,
    bodies: moduleBodies(wasm),
    cBytes: Buffer.byteLength(code),
    compiler: record.backend.compiler,
    source: record.source,
    measuredNativeLibrary: record.libraries.veyra,
    emittedNativeText: digest(code),
    wasm: record.wasm.after,
  }
}
// The adapter is self-contained. Verify the exact snapshot before loading it.
const directory = '.tmp/compare-releases/'
const priorAdapter = read(directory + 'browser.mjs')
const hash = digest(priorAdapter)
assert.equal(hash, 'f71d08d0282ddd886fe356681e528499236c62c85a641e437591bf3aa4a2091d')
assert.equal(hash, records.old.files['../../compiler/browser.mjs'])
const { createCompiler: previousCompiler } = await import('../../.tmp/compare-releases/browser.mjs')
const old = build(records.old, directory + 'veyrac.wasm', previousCompiler)
const current = build(records.current, 'compiler/veyrac.wasm', createCompiler)

assert.equal(old.metadata.version, '0.2.1')
assert.equal(current.metadata.version, '0.4.0')
assert.equal(old.bodies.length, 120)
assert.equal(current.bodies.length, tasks.length)
assert.equal(tasks.length, 120)
const changedFields = [
  ...new Set([...Object.keys(old.metadata), ...Object.keys(current.metadata)]),
].filter(k => JSON.stringify(old.metadata[k]) !== JSON.stringify(current.metadata[k]))
const changes = tasks.flatMap(({ id }, i) => (old.bodies[i] === current.bodies[i] ? [] : [id]))
const differentLibraries = Object.keys(records.old.libraries).filter(
  name => records.old.libraries[name] !== records.current.libraries[name],
)
for (const item of [old, current]) {
  item.version = item.metadata.version
  delete item.metadata
  delete item.bodies
}
const result = {
  archive: records.archive,
  old,
  current,
  changedFields,
  changedBodies: changes,
  differentLibraries,
  python: records.python,
  note: 'Function bodies are compared as bytes. Native library hashes also changed for the comparator builds. These records alone do not establish a speed change.',
}
const output = 'results/atlas-comparison/release.json'
const content = JSON.stringify(result, null, 2) + '\n'
if (process.argv.length === 3 && process.argv[2] === '--write') write(output, content)
else {
  assert.equal(process.argv.length, 2, 'Use --write to regenerate or no flag to verify.')
  assert.equal(read(output, 'utf8'), content)
}
console.log(changes.length, 'of', tasks.length, 'Wasm bodies differ in 0.2.1 and 0.4.0.')
