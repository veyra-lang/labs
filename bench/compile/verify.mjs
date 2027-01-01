import assert from 'node:assert/strict'
import { readFileSync, realpathSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { compilerSource, units, standardUnits } from '../../compiler/source.mjs'
import { buildCompilerWasm } from '../../compiler/build.mjs'
import { cases, project } from './cases.mjs'
import { compilers, phases } from './local.mjs'
import { batchSizes } from './browsers.mjs'
import { inventory } from './corpus.mjs'
import { corpusInputs } from './corpus-inputs.mjs'
import { referenceIdentity, measuredPackage } from './snapshot.mjs'
export { referenceIdentity, measuredPackage }

export const sha = bytes => createHash('sha256').update(bytes).digest('hex')
export const rounds = { wasm: 8, native: 10, browser: 8 }

export function describeInputs() {
  const result = {}
  for (const target of ['wasm', 'native'])
    for (const { id } of cases) {
      const initial = project(id, 0, target)
      const edited = project(id, 1, target)
      const entry = {}
      for (const language of ['veyra', 'rust']) {
        const changes = []
        const files = initial[language].map(({ name, source }, i) => {
          if (source !== edited[language][i].source) changes.push(name)
          return { name, bytes: Buffer.byteLength(source), sha256: sha(source) }
        })
        assert.equal(changes.length, 1)
        entry[language] = { files, changed: changes[0] }
      }
      result[target + '/' + id] = entry
    }
  return result
}

export function evidenceIdentity() {
  const read = path => readFileSync(new URL(path, import.meta.url))
  const files = [
    '../../compiler/driver.c',
    ...['abi', 'agent', 'imports', 'library', 'messages', 'snapshots'].map(
      name => '../../compiler/host/' + name + '.h',
    ),
    '../../compiler/runtime/traps.h',
    ...['stage', 'seed'].map(name => '../../compiler/boot/' + name + '.c'),
    '../../compiler/runtime/pool.h',
    '../../compiler/engine/order',
    './snapshot.mjs',
    '../../compiler/object-cache.h',
    '../../compiler/browser.mjs',
    '../../compiler/build.mjs',
    '../../compiler/source.mjs',
    ...units.map(name => '../../compiler/engine/' + name + '.vey'),
    ...standardUnits.map(name => '../../src/standard/' + name + '.vey'),
    './run.mjs',
    './local.mjs',
    './browsers.mjs',
    './cases.mjs',
    '../atlas/generated/fixtures.json',
    '../atlas/generated/tasks.json',
    '../atlas/generated/suite.rs',
    '../atlas/generated/suite.vey',
  ]
  return {
    source: sha(compilerSource()),
    sources: describeInputs(),
    files: Object.fromEntries(files.map(path => [path, sha(read(path))])),
  }
}

// Deliberately omit the independent program checks. This covers the measured
// samples, exact compiler inputs, versions, environment and collection dates.
export function timingDigest(report) {
  return sha(JSON.stringify({ ...report, corpus: undefined }))
}

export function compatibilityIdentity() {
  return {
    reference: referenceIdentity(),
    inputs: corpusInputs(),
    rows: inventory().map(({ path, group, source, tape }) => ({
      path,
      group,
      source: sha(source),
      tape,
    })),
  }
}

function verifyCurrentCorpus(report) {
  const { reference, inputs, rows } = compatibilityIdentity()
  const retry = 'Program checks are stale. Run node bench/compile/refresh.mjs.'
  assert.deepEqual(report.corpus.inputs, inputs, retry)
  const snapshot = report.corpus.reference ?? measuredPackage(report)
  assert.equal(snapshot.id, reference.id, retry)
  const previous = new Map(report.corpus.rows.map(row => [row.path, row]))
  for (const { path, group, source, tape } of rows) {
    const row = previous.get(path)
    assert.ok(
      row && row.group === group && row.source === source && row.tape === tape,
      path + ' · ' + retry,
    )
  }
  assert.equal(rows.length, previous.size, retry)
}

export function verifyMeasuredSources(report) {
  const retry = 'Measured inputs changed. Run node bench/compile/run.mjs.'
  assert.deepEqual(report.inputs, evidenceIdentity(), retry)
  const binary = buildCompilerWasm()
  assert.equal(report.compiler.files['veyrac.wasm'], sha(binary), retry)
  assert.equal(
    sha(readFileSync(new URL('../../compiler/veyrac.wasm', import.meta.url))),
    sha(binary),
    'The packaged module is stale. Run node compiler/build.mjs --write-wasm.',
  )
  return binary
}

function expectedChecks(id, target) {
  return id === 'price' ? 4 : id === 'route' ? 3 : target === 'native' ? 240 : 480
}

function verifySet(samples, target, names, n, browser) {
  assert.equal(samples.length, cases.length * phases.length * names.length * n)
  for (const { id } of cases)
    for (const phase of phases) {
      const rows = samples.filter(row => row.id === id && row.phase === phase)
      assert.equal(rows.length, names.length * n)
      for (const compiler of names) {
        const selected = rows.filter(row => row.compiler === compiler)
        assert.equal(selected.length, n)
        assert.equal(new Set(selected.map(r => r.round)).size, n)
        if (n > 1)
          for (let p = 0; p < names.length; ++p)
            assert.equal(selected.filter(r => r.position === p).length, n / names.length)
      }
      for (let i = 0; i < n; ++i) {
        const round = rows.filter(r => r.round === i)
        assert.equal(round.length, names.length)
        assert.deepEqual(
          round.map(r => r.position).sort(),
          names.map((_, j) => j),
        )
      }
      for (const row of rows) {
        const batch = browser && phase !== 'cold' ? batchSizes[id] : 1
        assert.equal(row.checks, batch * expectedChecks(id, target))
        assert.ok(Number.isInteger(row.bytes) && row.bytes > 0)
        assert.ok(Number.isFinite(row.ms) && row.ms > 0)
        if (browser) {
          assert.equal(row.batch, batch)
          assert.equal(row.elapsed / batch, row.ms)
        } else {
          assert.equal(row.revision, phase === 'edit' ? row.round + 1 : 0)
          assert.match(row.sha256, /^[a-f0-9]{64}$/)
        }
      }
    }
}

export function totals(report) {
  return {
    localArtifacts: report.local.samples.length,
    localChecks: report.local.samples.reduce((sum, row) => sum + row.checks, 0),
    browserArtifacts: report.browser.samples.reduce((sum, row) => sum + row.batch, 0),
    browserChecks: report.browser.samples.reduce((sum, row) => sum + row.checks, 0),
  }
}

export function verifyCorpus(report, quick = false) {
  const { schema, compiler, rows, summary, inputs } = report.corpus
  assert.equal(schema, 'veyra-corpus/1')
  if (report.corpus.reference) {
    const { reference, checkedAt, measurements } = report.corpus
    assert.equal(sha(JSON.stringify(reference.files)), reference.id)
    assert.ok(Number.isFinite(Date.parse(checkedAt)))
    assert.equal(
      timingDigest(report),
      measurements,
      'Measurement data changed after the program checks.',
    )
  }
  assert.equal(compiler, report.compiler.files['veyrac.wasm'])
  assert.match(inputs['bench/compile/corpus.mjs'], /^[a-f0-9]{64}$/)
  assert.equal(new Set(rows.map(r => r.path)).size, rows.length)
  for (const row of rows) {
    assert.ok(typeof row.result === 'boolean' || Number.isFinite(row.result))
    assert.ok(Number.isInteger(row.bytes) && row.bytes > 0)
    assert.ok(Number.isInteger(row.memory) && row.memory >= 0 && row.memory % 65536 === 0)
    for (const k of ['source', 'c', 'wasm', 'memoryHash', 'globals'])
      assert.match(row[k], /^[a-f0-9]{64}$/)
    if (row.tape || row.replay) {
      assert.match(row.tape, /^[a-f0-9]{64}$/)
      assert.ok(row.replay.commands === row.replay.tick && row.replay.tick > 0)
      assert.equal(row.result, row.replay.tick)
      assert.equal(row.replay.result, 'won')
      assert.ok(row.replay.shapes > 0)
      assert.match(row.replay.firstFrame, /^[a-f0-9]{64}$/)
      assert.match(row.replay.lastFrame, /^[a-f0-9]{64}$/)
    }
    if (!quick) {
      assert.ok(['executed', 'library'].includes(row.native))
      assert.ok(row.observations > 0)
    }
  }
  assert.equal(summary.standalone, rows.filter(r => r.group !== 'joined').length)
  assert.equal(summary.joined, rows.filter(r => r.group === 'joined').length)
  assert.equal(summary.entries, rows.filter(r => r.kind === 'main' || r.kind === 'gallery').length)
  assert.equal(summary.interfaces, rows.filter(r => r.kind === 'interface').length)
  assert.equal(summary.standalone, summary.entries + summary.interfaces)
  assert.equal(summary.nativeExecutables, rows.filter(r => r.native === 'executed').length)
  assert.equal(summary.nativeLibraries, rows.filter(r => r.native === 'library').length)
  assert.equal(
    summary.observations,
    rows.reduce((n, r) => n + r.observations, 0),
  )
  assert.ok(summary.curves >= 39000)
  return summary
}

export function verifyCompilation(report, { quick = false, fresh = true } = {}) {
  const legacy = report.schema === 'veyra-compilation/1'
  if (!legacy) assert.equal(report.schema, 'veyra-compilation/2')
  verifyCorpus(report, quick)
  const snapshot = legacy ? report.bootstrap : report.package
  assert.ok(snapshot)
  assert.equal(sha(JSON.stringify(snapshot.files)), snapshot.id)
  const files = legacy
    ? ['cli.mjs', 'index.mjs', 'native.mjs', 'parser.mjs', 'check.mjs']
    : [
        'src/cli.mjs',
        'src/index.mjs',
        'src/compiler-instance.mjs',
        'src/native.mjs',
        'src/gen/compiler.mjs',
        'compiler/browser.mjs',
        'compiler/veyrac.wasm',
        'package.json',
      ]
  for (const name of files) assert.match(snapshot.files[name], /^[a-f0-9]{64}$/)
  if (!legacy) {
    assert.equal(snapshot.files['compiler/veyrac.wasm'], report.compiler.files['veyrac.wasm'])
    assert.equal(
      snapshot.files['compiler/browser.mjs'],
      report.inputs.files['../../compiler/browser.mjs'],
    )
    assert.ok(report.browser.workerBytes.package > 0 && report.browser.workerBytes.veyrac > 0)
  }
  const adapter = legacy ? 'bootstrap' : 'package'
  assert.deepEqual(report.rounds, quick ? { wasm: 1, native: 1, browser: 1 } : rounds)
  if (fresh) {
    verifyMeasuredSources(report)
    verifyCurrentCorpus(report)
  }
  assert.equal(report.compiler.files['veyrac.vey'], report.inputs.source)
  assert.ok(report.compiler.workspaceBytes > 0 && report.browser.workerBytes.wasm > 0)
  assert.match(report.local.tools.rustc, /^rustc /)
  let local = 0
  for (const t of ['wasm', 'native']) {
    const rows = report.local.samples.filter(sample => sample.target === t)
    const names = compilers[t].map(x => (x === 'package' ? adapter : x))
    verifySet(rows, t, names, report.rounds[t], false)
    if (!legacy && t === 'wasm') {
      const digests = new Map()
      for (const row of rows.filter(r => r.compiler === 'veyrac' || r.compiler === adapter)) {
        const key = row.id + '/' + row.phase + '/' + row.round
        if (digests.has(key))
          assert.equal(digests.get(key), row.sha256, key + ' emitted different Wasm')
        else digests.set(key, row.sha256)
      }
    }
    local += rows.length
    for (const { id } of cases) {
      const commands = report.local.commands[t + '/' + id]
      assert.deepEqual(Object.keys(commands).sort(), names.slice().sort())
      assert.match(commands.rustc, /-Copt-level=3/)
      assert.match(commands.incremental, /-Cincremental=cache/)
      if (t === 'native') assert.match(commands.cached, /--incremental cache/)
    }
  }
  assert.equal(report.local.samples.length, local)
  let browser = 0
  for (const name of ['chromium', 'webkit', 'firefox']) {
    assert.ok(report.browser.versions[name])
    const rows = report.browser.samples.filter(row => row.browser === name)
    verifySet(rows, 'wasm', ['veyrac', adapter], report.rounds.browser, true)
    browser += rows.length
  }
  assert.equal(report.browser.samples.length, browser)
  assert.deepEqual(report.totals, totals(report))
  assert.doesNotMatch(JSON.stringify(report), /\/Users\/|\/home\/|\/private\/tmp\/|file:\/\//)
  return report.totals
}

if (
  process.argv[1] &&
  existsSync(process.argv[1]) &&
  realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const report = JSON.parse(
    readFileSync(new URL('../../results/compilation.json', import.meta.url)),
  )
  console.log(verifyCompilation(report), report.corpus.summary)
}
