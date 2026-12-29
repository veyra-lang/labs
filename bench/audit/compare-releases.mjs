import { createCompiler } from '../../compiler/browser.mjs'
import { readFileSync as read } from 'node:fs'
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
function build(record, path) {
  const bytes = read(path)
  assert.equal(digest(bytes), record.backend.compiler)
  assert.equal(digest(input), record.source)
  const cc = createCompiler(bytes)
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
    code,
    compiler: record.backend.compiler,
    source: record.source,
    measuredNativeLibrary: record.libraries.veyra,
    emittedNativeText: digest(code),
    wasm: record.wasm.after,
  }
}
const old = build(records.old, '.tmp/compare-releases/prior.wasm')
const current = build(records.current, 'compiler/veyrac.wasm')
const modules = x => x.sections.filter(s => s.code !== 0)
assert.deepEqual(modules(old), modules(current))
const changes = current.sections.filter((v, i) => v.digest !== old.sections[i].digest)
assert.equal(old.sections.length, current.sections.length)
assert.deepEqual(
  changes.map(s => s.name),
  ['veyra'],
)
const changedFields = [
  ...new Set([...Object.keys(old.metadata), ...Object.keys(current.metadata)]),
].filter(k => JSON.stringify(old.metadata[k]) !== JSON.stringify(current.metadata[k]))
assert.deepEqual(changedFields, ['version'])
assert.equal(old.metadata.version, '0.2.0')
assert.equal(current.metadata.version, '0.2.1')
old.version = old.metadata.version
current.version = current.metadata.version
console.log('Custom metadata fields', changedFields)
delete old.metadata
delete current.metadata
const lhs = old.code.split('\n'),
  rhs = current.code.split('\n')
assert.equal(lhs.length, rhs.length)
const sourceLineChanges = lhs.flatMap((line, i) =>
  line === rhs[i] ? [] : [{ line: i + 1, before: line.slice(0, 120), after: rhs[i].slice(0, 120) }],
)
assert.equal(sourceLineChanges.length, 6)
for (const [i, t] of lhs.entries()) if (t !== rhs[i]) assert.equal(t, rhs[i].replace('={0}', ''))
delete current.code
delete old.code
const result = {
  changedFields,
  archive: records.archive,
  old,
  current,
  unchangedStandardSections: modules(current).length,
  changedCustomSections: changes.map(s => s.name),
  sourceLineChanges,
}
assert.equal(
  read('results/atlas-comparison/release.json', 'utf8'),
  JSON.stringify(result, null, 2) + '\n',
)
console.log(
  'Different custom sections',
  result.changedCustomSections,
  'Same standard sections',
  result.unchangedStandardSections,
)
console.log('Generated C changes', sourceLineChanges.length, 'zero initializers')
