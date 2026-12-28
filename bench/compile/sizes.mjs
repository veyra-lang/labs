// Report file sizes independently of the timed compilation study. Nothing
// here updates a checked-in result or alters the programs being measured.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import { instantiate, version } from '../../src/index.mjs'
import { inventory, exercise } from './corpus.mjs'

const args = process.argv.slice(2)
if (args.some(k => !['--json', '--reference'].includes(k)))
  throw Error('Use node bench/compile/sizes.mjs [--json] [--reference]')
const historical = args.includes('--reference')
const engine = historical ? 'test-only historical compiler' : 'veyrac'
const { compile } = historical
  ? await import('../../tests/reference/index.mjs')
  : await import('../../src/index.mjs')
const { compileC } = historical
  ? await import('../../tests/reference/native.mjs')
  : await import('../../src/native.mjs')
const grouped = historical ? (await import('../../tests/reference/indexed.mjs')).grouped : null
const middle = historical ? 'ungrouped' : 'scalar'
const sha = bytes => createHash('sha256').update(bytes).digest('hex')

function run(entry, artifact) {
  const vm = instantiate(artifact)
  const result = entry.record ? entry.record(vm) : exercise(entry.path, vm, artifact.bytes)
  const globals = vm.manifest.globals
    .filter(g => !g.name.startsWith('$'))
    .map(g => [g.name, vm.exports[g.name].value])
  const memory = Buffer.from(vm.exports.memory?.buffer ?? [])
  return { result, globals, bytes: memory.length, sha256: sha(memory) }
}

function measure(entry) {
  const { path, source } = entry
  const expected = run(entry, compile(source, { optimize: false, simd: false, metadata: false }))
  const result = { path, source: sha(source) }
  for (const metadata of [true, false]) {
    const speed = compile(source, { metadata })
    if (historical) {
      const normal = grouped(source, metadata, true)
      assert.ok(
        Buffer.from(normal.bytes).equals(Buffer.from(speed.bytes)),
        path + ' differs from the historical compiler',
      )
    }
    const compare = historical
      ? grouped(source, metadata, false)
      : compile(source, { metadata, optimize: false, simd: false })
    const size = compile(source, { metadata, optimize: 'size' })
    if (metadata)
      result.transforms = [...new Set(speed.manifest.optimizations.map(o => o.kind))].sort()
    for (const [name, artifact] of Object.entries({ speed, [middle]: compare, size })) {
      assert.deepEqual(run(entry, artifact), expected, path + ' · ' + name)
      const row = (result[name] ??= {})
      row[metadata ? 'wasm' : 'stripped'] = artifact.bytes.length
      if (!metadata) row.gzip = gzipSync(artifact.bytes).length
    }
  }
  for (const name of ['speed', 'size']) {
    const { code } = compileC(source, { library: true, optimize: name === 'speed' ? true : 'size' })
    result[name].c = Buffer.byteLength(code)
  }
  return result
}

const entries = inventory()
const unsupported = []
const rows = []
for (const entry of entries) {
  if (historical) {
    // The test-only compiler has a frozen grammar. Record each source it
    // refuses separately. A failure in a shipping build, an inconsistent
    // emission or any execution mismatch must still fail the command.
    try {
      compile(entry.source, { metadata: false, simd: false, optimize: false })
    } catch (error) {
      if (!/^V\d{4}$/.test(error.code)) throw error
      unsupported.push({
        path: entry.path,
        code: error.code,
        line: error.line,
        column: error.column,
      })
      continue
    }
  }
  rows.push(measure(entry))
}
assert.equal(rows.length + unsupported.length, entries.length)
assert.ok(rows.some(row => row.path === 'bench/atlas/generated/suite.vey'))
const summaries = []
for (const [group, selected] of [
  ['120 algorithms', rows.filter(r => r.path === 'bench/atlas/generated/suite.vey')],
  ['Other programs', rows.filter(r => r.path !== 'bench/atlas/generated/suite.vey')],
  ['All programs', rows],
]) {
  for (const format of ['wasm', 'stripped', 'gzip', 'c']) {
    const sum = mode => selected.reduce((number, row) => number + row[mode][format], 0)
    const speed = sum('speed'),
      size = sum('size')
    const savings = selected.map(r => r.speed[format] - r.size[format])
    summaries.push({
      group,
      format,
      n: selected.length,
      speed,
      ...(format === 'c'
        ? {}
        : historical
          ? { ungrouped: sum(middle), groupingBytes: speed - sum(middle) }
          : { scalar: sum(middle) }),
      size,
      saved: speed - size,
      smaller: savings.filter(d => d > 0).length,
      larger: savings.filter(d => d < 0).length,
    })
  }
}
if (args.includes('--json'))
  console.log(
    JSON.stringify(
      { engine, version, unit: 'bytes', total: entries.length, unsupported, summaries, rows },
      null,
      2,
    ),
  )
else {
  console.log('Compiler:', engine, '·', rows.length, '/', entries.length, 'programs')
  if (unsupported.length) {
    console.log('The historical compiler rejected these sources. They are outside its size totals.')
    console.table(unsupported)
  }
  console.table(summaries)
  console.log(
    'Verified every Wasm variant against the unoptimized scalar reference. gzip compresses each stripped module separately.',
  )
  console.log(
    'C counts generated library source bytes. It excludes compilation, linking and headers.',
  )
}
