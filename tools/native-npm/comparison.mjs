import assert from 'node:assert/strict'
import { hash, json, targets, scope } from './kit.mjs'
import { bytes, checkTimings } from './receipts.mjs'

// Provenance and summaries only. Old measurements are historical context,
// never treated as matched pairs or graded using a timing threshold.
export function baseline({ kit, manifest, timings }) {
  checkTimings(timings, kit)
  return {
    format: 'veyra.native-prefreeze.1',
    version: kit.version,
    revision: kit.revision,
    wasm: kit.wasm,
    indexes: {
      binaries: hash(bytes(kit)),
      packages: hash(bytes(manifest)),
      timings: hash(bytes(timings)),
    },
    executables: kit.files.map(({ path, bytes }) => ({ path, bytes })),
    archives: manifest.packages.map(({ name, bytes }) => ({ name, bytes })),
    benchmark: {
      host: timings.host,
      node: timings.node,
      npm: timings.npm,
      cases: timings.cases.map(({ source, kind, sourceSHA256, candidateMedianMs }) => ({
        source,
        kind,
        sourceSHA256,
        candidateMedianMs,
      })),
    },
  }
}
export function compare(value) {
  const before = json(new URL('./prefreeze.json', import.meta.url))
  assert.equal(before.format, 'veyra.native-prefreeze.1')
  assert.equal(before.version, '0.2.0')
  assert.match(before.revision, /^[0-9a-f]{40}$/)
  const after = baseline(value)
  function sizes(kind, key, names) {
    for (const entry of [before, after])
      assert.deepEqual(
        entry[kind].map(row => row[key]),
        names,
      )
    return names.map((name, i) => {
      const a = before[kind][i].bytes,
        b = after[kind][i].bytes
      assert.ok([a, b].every(n => Number.isSafeInteger(n) && n > 0))
      return { [key]: name, beforeBytes: a, currentBytes: b, changeBytes: b - a }
    })
  }
  const timing = after.benchmark.cases.map(row => {
    const prior = before.benchmark.cases.find(b => b.source === row.source && b.kind === row.kind)
    const matching =
      prior?.sourceSHA256 === row.sourceSHA256 &&
      before.benchmark.host === after.benchmark.host &&
      before.benchmark.node === after.benchmark.node
    return {
      source: row.source,
      kind: row.kind,
      currentMedianMs: row.candidateMedianMs,
      ...(matching
        ? { beforeMedianMs: prior.candidateMedianMs }
        : { excluded: 'Input or host changed' }),
    }
  })
  return {
    format: 'veyra.native-comparison.1',
    before: { version: before.version, revision: before.revision, indexes: before.indexes },
    current: { version: after.version, revision: after.revision, indexes: after.indexes },
    executables: sizes(
      'executables',
      'path',
      targets.map(t => t.id + '/' + t.binary),
    ),
    archives: sizes('archives', 'name', [...targets.map(t => t.name), scope]),
    timing,
  }
}
export function changelog(value, comparison) {
  const { kit, timings, evidence } = value
  const a = [
    '# Native Veyra ' + kit.version,
    '',
    'Built from [the pinned compiler](' + kit.repository + '/commit/' + kit.revision + ').',
    '',
    'The six direct packages contain only the compiler, notices and documentation. The automatic selector runs once during installation. Direct installations work when npm scripts are disabled.',
    '',
    ...(kit.version === '0.2.1'
      ? [
          'This patch fixes optimized population counts on ARM64 processors with dot-product support. The regression checks build the public scan entry directly and test zero, mixed and all-set words.',
          '',
        ]
      : []),
    '## Verification',
    '',
    '- Two empty-cache builds produced identical binaries and archives.',
    '- Tested npm ' +
      evidence.checks.map(c => c.client).join(' and ') +
      '. The private ' +
      evidence.checks[0].upgrade.next +
      ' trial exercised upgrades, rollback and recovery.',
    '- Every target regenerated the compiler’s C and WebAssembly. The sample game returned 906011, with 16 persistent and 16,448 temporary bytes. A one-byte-short limit returned V8013.',
    '',
    '| Target | Runtime | Executable size | Change from prefreeze |',
    '| --- | --- | ---: | ---: |',
  ]
  for (const [i, t] of targets.entries()) {
    const item = comparison.executables[i]
    a.push(
      '| ' +
        t.id +
        ' | ' +
        evidence.systems[i].mode +
        ' | ' +
        item.currentBytes +
        ' | ' +
        item.changeBytes +
        ' |',
    )
  }
  a.push(
    '',
    'Sizes are bytes. The local prefreeze was ' +
      comparison.before.version +
      ' at commit `' +
      comparison.before.revision +
      '`. Emulation and translation results apply to the listed configurations only.',
    '',
    '## Compilation latency',
    '',
    'The following medians cover twelve launches per command on ' +
      timings.host +
      '. The measurements include process startup, file writes and, for native programs, compilation and linking.',
    '',
    '| Input | Labs build in ms | Native command in ms | Reused object in ms |',
    '| --- | ---: | ---: | ---: |',
  )
  for (const row of timings.cases.filter(c => c.kind === 'native')) {
    const incremental = timings.cases.find(c => c.kind === 'incremental' && c.source === row.source)
    a.push(
      '| `' +
        row.source +
        '` | ' +
        row.baselineMedianMs +
        ' | ' +
        row.candidateMedianMs +
        ' | ' +
        incremental.candidateMedianMs +
        ' |',
    )
  }
  a.push(
    '',
    'The object-reuse run has its own uncached baseline in `timings.json`. Historical timing pairs in `comparison.json` exclude changed inputs, host models or Node versions. System load can differ between runs.',
    '',
    'These records describe a local release candidate. Registry availability, publisher identity and native Windows npm behaviour require separate checks.',
    '',
  )
  return Buffer.from(a.join('\n'))
}
