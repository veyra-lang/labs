import assert from 'node:assert/strict'
import { test } from 'node:test'
import { gzipSync } from 'node:zlib'
import { fileURLToPath } from 'node:url'
import { hash, version } from './kit.mjs'
import { contents } from './verify.mjs'
import { baseline, compare, changelog } from './comparison.mjs'
import { records, nextVersion, checkTimings, checkEvidence, receiptFiles } from './receipts.mjs'
const release = fileURLToPath(new URL('./releases/' + version + '/', import.meta.url))
const current = records(release)

test('Only explicit release versions and well-defined bumps are accepted', () => {
  assert.equal(nextVersion('0.2.0'), '0.2.1')
  assert.equal(nextVersion('0.2.9', 'minor'), '0.3.0')
  assert.equal(nextVersion('1.9.9', 'major'), '2.0.0')
  for (const bad of ['0.2', 'latest', '0.2.01', '1.2.3-beta', '../0.2.0', '1.2.3.4'])
    assert.throws(() => nextVersion(bad))
  assert.throws(() => nextVersion('1.2.3', 'beta'))
})

test('Corrupt npm headers, symlinks, missing terminators and executable permissions fail closed', () => {
  function sample({
    path = 'package/bin/veyra',
    type = '0',
    mode = '000755',
    owner = '',
    tamper = false,
    end = 1024,
  } = {}) {
    const archive = Buffer.alloc(1024 + end)
    archive.write(path)
    archive.write(mode, 100)
    archive.write('00000000001', 124)
    archive.fill(32, 148, 156)
    archive.write(type, 156)
    archive.write('ustar', 257)
    archive.write(owner, 265)
    archive.write(
      archive
        .subarray(0, 512)
        .reduce((a, b) => a + b)
        .toString(8)
        .padStart(6, '0') + '\0 ',
      148,
    )
    if (tamper) archive[100] ^= 1
    archive[512] = 65
    return gzipSync(archive)
  }
  assert.equal(contents(sample(), 'bin/veyra').get('bin/veyra').toString(), 'A')
  for (const options of [
    { path: 'package/../bin' },
    { type: '2' },
    { mode: '000644' },
    { owner: 'owner' },
    { tamper: true },
    { end: 512 },
  ])
    assert.throws(() => contents(sample(options), 'bin/veyra'))
})

test('Receipts agree with benchmark medians, recorded inputs and binary digests', () => {
  const { kit, timings } = current
  for (const change of [
    r => r.cases.pop(),
    r => r.cases[0].candidateMs.pop(),
    r => (r.cases[0].candidateMs[1] = 0),
    r => (r.cases[1].sourceSHA256 = '0'.repeat(64)),
    r => (r.cases[0].medianRatio *= 2),
    r => r.cases[2].baselineMedianMs++,
    r => (r.cases[3].programOutput = '0'),
    r => (r.compilerSHA256 = '0'.repeat(64)),
    r => (r.revision = '0'.repeat(40)),
  ]) {
    const altered = structuredClone(timings)
    change(altered)
    assert.throws(() => checkTimings(altered, kit))
  }
})

test('Incomplete platform coverage, skipped rollback or old version evidence blocks staging', () => {
  const { kit, manifest, evidence } = current
  for (const change of [
    r => r.systems.pop(),
    r => (r.systems[1].executableSHA256 = '0'.repeat(64)),
    r => (r.systems[0].mode = 'win32-x64-wine-qemu'),
    r => (r.systems[3].wasmAndNative = 0),
    r => (r.systems[5].capRejected = 16464),
    r => r.checks[0].upgrade.global[0].runs.pop(),
    r => r.checks[0].upgrade.recovery.pop(),
    r => (r.checks[0].install.runs[1].installed = false),
    r => (r.checks[0].upgrade.fixturePrivate = false),
    r => (r.checks[0].upgrade.version = '0.0.1'),
    r => (r.replication.identicalArchives = 6),
  ]) {
    const altered = structuredClone(evidence)
    change(altered)
    assert.throws(() => checkEvidence(altered, kit, manifest))
  }
})

test('Core copy contains only current checksummed data. Changes compare against the prefreeze.', () => {
  const files = receiptFiles(current)
  assert.deepEqual(Object.keys(files).sort(), [
    'SHA256SUMS',
    'binaries.json',
    'packages.json',
    'timings.json',
    'verification.json',
  ])
  for (const [name, file] of Object.entries(files))
    if (name !== 'SHA256SUMS') assert.ok(files.SHA256SUMS.includes(hash(file) + '  ' + name + '\n'))
  const report = compare(current)
  assert.equal(report.before.version, '0.2.0')
  assert.equal(report.current.revision, current.kit.revision)
  assert.equal(report.executables.length, 6)
  assert.equal(report.archives.length, 7)
  assert.deepEqual(report.current.indexes, baseline(current).indexes)
  assert.ok(changelog(current, report).includes(current.kit.revision))
})

test('Patch-specific release notes follow the selected version', () => {
  const report = compare(current)
  const title = 'This patch fixes optimized population counts'
  for (const version of ['0.2.0', '0.2.1', '0.2.2']) {
    const value = { ...current, kit: { ...current.kit, version } }
    assert.equal(changelog(value, report).includes(title), version === '0.2.1')
  }
})
