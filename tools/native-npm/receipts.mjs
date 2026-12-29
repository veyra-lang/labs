// Release data validation is independent of build and install. The review
// can be repeated from the checked-in records without re-running a benchmark.
import assert from 'node:assert/strict'
import { execFileSync as exec } from 'node:child_process'
import { join } from 'node:path'
import { readdirSync } from 'node:fs'
import {
  hash,
  json,
  root,
  sourceLock,
  scope,
  targets,
  version,
  publicBytes,
  readFile,
  checkDirectory,
} from './kit.mjs'
import { inspectRelease } from './verify.mjs'

const semver = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/
const sha = /^[a-f0-9]{64}$/
export const bytes = value => Buffer.from(JSON.stringify(value, null, 2) + '\n')
const same = (a, b, message) => assert.deepEqual(a, b, message)
const keys = (value, list) =>
  same(Object.keys(value).sort(), list.split(' ').sort(), 'Unexpected receipt fields')

const round = value => Math.round(value * 1000) / 1000
const projects = new Map([
  ['examples/hello.vey', '385'],
  ['examples/ten/quarry.vey', '153'],
  ['examples/scratch.vey', '906011'],
])
const kinds = ['check', 'wasm', 'c', 'native', 'incremental']
const cases = [...projects].flatMap(([source]) => kinds.map(kind => source + ':' + kind))
const expectedRecovery = [
  'offline-rebuild',
  'wrong-version',
  'checksum-mismatch',
  'unexpected-file',
  'symlink',
  'execute-permissions',
  'missing-optional-then-direct',
  'damaged-archive-rejected',
]
const methods = [
  'native',
  'rosetta',
  'linux-arm64-vm',
  'linux-x64-qemu',
  'win32-arm64-wine',
  'win32-x64-wine-qemu',
]

export function nextVersion(from, kind = 'patch') {
  assert.match(from, semver)
  const index = ['major', 'minor', 'patch'].indexOf(kind)
  assert.ok(index >= 0, 'Choose major, minor or patch')
  const fields = from.split('.').map(Number)
  assert.ok(fields.every(Number.isSafeInteger) && Number.isSafeInteger(fields[index] + 1))
  fields[index]++
  return fields.map((value, i) => (i > index ? 0 : value)).join('.')
}

function median(values) {
  assert.ok(Array.isArray(values) && values.length === 12)
  assert.ok(values.every(n => Number.isFinite(n) && n > 0 && n <= 60000 && round(n) === n))
  const sorted = [...values].sort((a, b) => a - b)
  return (sorted[5] + sorted[6]) / 2
}
export function checkTimings(report, kit) {
  keys(report, 'version revision compilerSHA256 wasm host node npm method cases')
  same(
    report.method,
    'Elapsed milliseconds from spawning a new process to its exit, alternating order in each pair. Two warm-ups per command, then 12 recorded launches. Includes file I/O and, for native builds, the system compiler and linker.',
  )
  same(report.version, kit.version)
  same(report.revision, kit.revision)
  same(report.wasm, kit.wasm)
  assert.match(
    report.host,
    /^(darwin|linux) [A-Za-z0-9.+_-]+ (arm64|x64) [A-Za-z0-9 @()+.,_-]{1,92}$/,
  )
  assert.match(report.node, /^v\d+\.\d+\.\d+$/)
  assert.match(report.npm, semver)
  const [os, , cpu] = report.host.split(' ')
  same(
    report.compilerSHA256,
    kit.files.find(file => file.path === os + '-' + cpu + '/veyra')?.sha256,
  )
  same(
    report.cases.map(c => c.source + ':' + c.kind),
    cases,
  )
  for (const c of report.cases) {
    const before = median(c.baselineMs),
      after = median(c.candidateMs)
    const reused = c.kind === 'incremental'
    const extra = ['wasm', 'c'].includes(c.kind)
      ? ' generatedSHA256'
      : ['native', 'incremental'].includes(c.kind)
        ? ' programOutput'
        : ''
    keys(
      c,
      'source sourceSHA256 kind baseline candidate baselineMs candidateMs baselineMedianMs candidateMedianMs medianRatio' +
        extra,
    )
    same(c.baseline, reused ? 'native uncached' : 'Labs Node CLI')
    same(c.candidate, reused ? 'native reused object' : 'native CLI')
    same(c.baselineMedianMs, round(before))
    same(c.candidateMedianMs, round(after))
    same(c.medianRatio, round(before / after))
    same(c.sourceSHA256, hash(readFile(root, c.source)), 'Changed timing input ' + c.source)
    if (['wasm', 'c'].includes(c.kind)) assert.match(c.generatedSHA256, sha)
    if (['native', 'incremental'].includes(c.kind)) same(c.programOutput, projects.get(c.source))
  }
}

export function checkEvidence(proof, kit, packages) {
  keys(
    proof,
    'format version revision sourceCount wasm binaryIndex packageIndex replication toolchain checks systems',
  )
  keys(proof.toolchain, 'appleClang macSDK zig zigSHA256')
  same(proof.format, 'veyra.native-verification.2')
  for (const field of ['version', 'revision', 'sourceCount', 'wasm']) same(proof[field], kit[field])
  same(proof.binaryIndex, hash(bytes(kit)))
  same(proof.packageIndex, hash(bytes(packages)))
  same(proof.replication, { independentBuilds: 2, identicalExecutables: 6, identicalArchives: 7 })
  assert.match(proof.toolchain.appleClang, /^\d+(?:\.\d+){1,4}$/)
  assert.match(proof.toolchain.macSDK, /^\d+(?:\.\d+){1,3}$/)
  assert.match(proof.toolchain.zig, semver)
  assert.match(proof.toolchain.zigSHA256, sha)
  const checked = proof.checks.map(entry => entry.client)
  assert.ok(checked.length > 0 && new Set(checked).size === checked.length)
  for (const check of proof.checks) {
    const { client, prefixPlatform, install, upgrade } = check
    keys(check, 'client prefixPlatform install upgrade')
    keys(install, 'version revision npm platform runs')
    keys(
      upgrade,
      'version next platform revision compilerSHA256 fixtureCompilerSHA256 fixturePrivate global project recovery npm optionalFlag',
    )
    assert.match(client, semver)
    const native = targets.find(t => t.id === prefixPlatform)
    assert.ok(native)
    const current = kit.files.find(f => f.path === native.id + '/' + native.binary).sha256
    same(install.version, kit.version)
    same(install.npm, client)
    same(install.revision, kit.revision)
    same(install.platform, prefixPlatform)
    same(
      install.runs,
      [...targets, null].map((t, index) => {
        const selected = t ?? native
        const here = selected.id === prefixPlatform
        return {
          name: t?.name ?? scope,
          sha256: t ? kit.files[index].sha256 : current,
          ignoreScripts: !!t,
          forcedForeignPlatform: !here,
          installed: true,
          executed: here,
        }
      }),
    )
    same(upgrade.version, kit.version)
    same(upgrade.next, nextVersion(kit.version))
    same(upgrade.revision, kit.revision)
    same(upgrade.platform, prefixPlatform)
    same(upgrade.npm, client)
    same(upgrade.compilerSHA256, kit.wasm)
    same(upgrade.fixturePrivate, true)
    assert.match(upgrade.fixtureCompilerSHA256, sha)
    assert.notEqual(upgrade.fixtureCompilerSHA256, kit.wasm)
    assert.ok(
      ['matching-package-installed', 'missing-package-refused'].includes(upgrade.optionalFlag),
    )
    const candidate = upgrade.global[0].runs[1].sha256
    assert.match(candidate, sha)
    assert.notEqual(candidate, current)
    const runs = [current, candidate, current].map((sha256, n) => ({
      version: n === 1 ? upgrade.next : kit.version,
      sha256,
      scratchBytes: 32,
      answers: [42, 63],
    }))
    same(
      upgrade.global,
      [native.name, scope].map((name, i) => ({ name, runs, rebuild: i === 1, cleanRemoval: true })),
    )
    same(
      upgrade.project,
      runs.map(run => ({ ...run, offlineCi: true, pinnedIntegrity: true })),
    )
    same(upgrade.recovery, expectedRecovery)
  }
  same(
    proof.systems.map(s => s.target),
    targets.map(t => t.id),
  )
  const emitted = proof.systems[0].emitted
  same(Object.keys(emitted).sort(), ['round-tests.wasm', 'round.c', 'round.wasm'])
  for (const digest of Object.values(emitted)) assert.match(digest, sha)
  for (const [index, s] of proof.systems.entries()) {
    const id = targets[index].id
    assert.ok(methods.includes(s.mode))
    if (s.mode === 'rosetta') same(id, 'darwin-x64')
    else if (s.mode !== 'native') assert.ok(s.mode.startsWith(id + '-'))
    same(
      s,
      {
        target: id,
        mode: s.mode,
        version: kit.version,
        revision: kit.revision,
        executableSHA256: kit.files[index].sha256,
        fixedPoints: { 'veyra.c': kit.sources['build/veyra.c'], 'veyra.wasm': kit.wasm },
        scratch: 16448,
        persistent: 16,
        capAccepted: 16464,
        capRejected: 16463,
        diagnostic: 'V8013',
        emitted,
        wasmAndNative: 906011,
        ...(s.mode.includes('wine') ? { bootstrap: true, cmdShim: true } : {}),
        ...(s.mode.startsWith('linux-') ? { crossCompiledGame: true } : {}),
      },
      'Check the execution report for ' + id,
    )
  }
}
export function checkRecords({ kit, manifest, evidence, timings }) {
  const lock = sourceLock()
  exec('python3', [join(root, 'tools/language.py')], { cwd: root, timeout: 30000 })
  keys(
    kit,
    'format version repository revision wasm sourceCount sourceIndex sources files licenses',
  )
  keys(kit.sources, 'build/compiler.vey build/veyra.c build/veyra.wasm')
  for (const digest of Object.values(kit.sources)) assert.match(digest, sha)
  for (const digest of Object.values(kit.licenses)) assert.match(digest, sha)
  same(Object.keys(kit.licenses).sort(), [...new Set(targets.flatMap(t => t.notices))].sort())
  same(kit.licenses.LICENSE, lock.files.LICENSE)
  same(kit.licenses['UNICODE-LICENSE.txt'], lock.files['compiler/UNICODE-LICENSE.txt'])
  same(kit.format, 'veyra.native-binaries.2')
  same(kit.rehearsal, undefined)
  same(kit.repository, lock.repository)
  same(kit.version, version)
  same(kit.revision, lock.revision)
  same(kit.wasm, lock.wasmSha256)
  same(kit.sources['build/veyra.wasm'], kit.wasm)
  same(kit.sourceCount, Object.keys(lock.files).length)
  same(
    kit.sourceIndex,
    hash(
      JSON.stringify(
        Object.keys(lock.files)
          .sort()
          .map(key => [key, lock.files[key]]),
      ),
    ),
  )
  same(
    kit.files.map(t => t.path),
    targets.map(t => t.id + '/' + t.binary),
  )
  for (const item of kit.files) {
    keys(item, 'path sha256 bytes')
    assert.match(item.sha256, sha)
    assert.ok(Number.isInteger(item.bytes) && item.bytes > 4096)
  }
  keys(manifest, 'format version binaryIndex revision wasm packages')
  same(manifest.format, 'veyra.native-packages.2')
  same(manifest.rehearsal, undefined)
  same(manifest.binaryIndex, hash(bytes(kit)))
  for (const field of ['version', 'revision', 'wasm']) same(manifest[field], kit[field])
  same(
    manifest.packages.map(p => p.name),
    [...targets.map(t => t.name), scope],
  )
  for (const [index, item] of manifest.packages.entries()) {
    const platform = targets[index]
    keys(
      item,
      'name version archive bytes sha256 integrity files' +
        (platform ? ' os cpu executableSHA256' : ''),
    )
    same(
      item.files,
      [
        'LICENSE',
        'README.md',
        'UNICODE-LICENSE.txt',
        'package.json',
        ...(platform
          ? [...platform.notices.slice(2), 'bin/' + platform.binary]
          : [
              'MINGW-COPYING.txt',
              'MUSL-COPYRIGHT.txt',
              'ZIG-LICENSE.txt',
              'select.cjs',
              'targets.json',
              'veyra.exe',
            ]),
      ].sort(),
    )
    same(item.version, version)
    same(item.archive, item.name.replace('@', '').replace('/', '-') + '-' + version + '.tgz')
    assert.match(item.integrity, /^sha512-[A-Za-z0-9+/]{86}==$/)
    assert.match(item.sha256, sha)
    assert.ok(Number.isSafeInteger(item.bytes) && item.bytes > 0)
    if (index < targets.length) {
      same(item.executableSHA256, kit.files[index].sha256)
      same(item.os, targets[index].os)
      same(item.cpu, targets[index].cpu)
    }
  }
  checkTimings(timings, kit)
  checkEvidence(evidence, kit, manifest)
  assert.ok(
    evidence.checks.some(c => c.client === timings.npm),
    'Missing installation report for the benchmark client',
  )
  for (const [name, data] of Object.entries({ kit, manifest, evidence, timings }))
    publicBytes(bytes(data), name)
}

export function replicated(work) {
  const a = inspectRelease(join(work, 'build-a/out'), join(work, 'packages-a'))
  const b = inspectRelease(join(work, 'build-b/out'), join(work, 'packages-b'))
  same(a.manifest, b.manifest, 'Independent packages differ')
  same(a.kit, b.kit, 'Independent binary builds differ')
  for (const { records } of [a, b])
    for (const entry of records) assert.equal(entry.pkg.private, undefined)
  return a
}
export function collect(work) {
  const { kit, manifest } = replicated(work)
  const checks = readdirSync(join(work, 'clients'))
    .sort()
    .map(client => {
      assert.match(client, semver)
      const site = join(work, 'clients', client)
      const install = json(join(site, 'install/installation.json'))
      return {
        client,
        prefixPlatform: install.platform,
        install,
        upgrade: json(join(site, 'upgrade/upgrade.json')),
      }
    })
  const systems = targets.map(t => json(join(work, 'hosts', t.id, 'execution.json')))
  const evidence = {
    format: 'veyra.native-verification.2',
    version,
    revision: kit.revision,
    sourceCount: kit.sourceCount,
    wasm: kit.wasm,
    binaryIndex: hash(bytes(kit)),
    packageIndex: hash(bytes(manifest)),
    replication: { independentBuilds: 2, identicalExecutables: 6, identicalArchives: 7 },
    toolchain: json(join(work, 'toolchain.json')),
    checks,
    systems,
  }
  const value = { kit, manifest, evidence, timings: json(join(work, 'benchmark/timings.json')) }
  checkRecords(value)
  return value
}
export const files = {
  kit: 'binaries.json',
  manifest: 'packages.json',
  evidence: 'verification.json',
  timings: 'timings.json',
}
export function receiptFiles(value) {
  const output = Object.fromEntries(
    Object.entries(files).map(([field, name]) => [name, bytes(value[field])]),
  )
  output['SHA256SUMS'] = Buffer.from(
    Object.keys(output)
      .sort()
      .map(name => hash(output[name]) + '  ' + name + '\n')
      .join(''),
  )
  return output
}
export function records(folder) {
  checkDirectory(folder, [...Object.values(files), 'SHA256SUMS'])
  const value = Object.fromEntries(
    Object.entries(files).map(([field, name]) => [field, JSON.parse(readFile(folder, name))]),
  )
  checkRecords(value)
  for (const [name, data] of Object.entries(receiptFiles(value)))
    assert.ok(readFile(folder, name).equals(data), 'Changed receipt ' + name)
  return value
}
