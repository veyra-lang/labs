// Real registry upgrades, downgrades and clean recovery. Every install is
// jailed to a fresh prefix or project under NEW_SCRATCH.
import assert from 'node:assert/strict'
import { execFileSync as exec, spawnSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  readFileSync as read,
  realpathSync,
  writeFileSync as write,
  chmodSync,
  lstatSync,
  renameSync,
  symlinkSync,
  unlinkSync,
} from 'node:fs'
import { join, resolve } from 'node:path'
import { hash, inspect, json, save, scope, targets, version } from './kit.mjs'
import { inspectRelease } from './verify.mjs'
import { loopback } from './loopback.mjs'
import { isolatedNpm } from './npm.mjs'

const args = process.argv.slice(2)
assert.equal(
  args.length,
  4,
  'Usage: node tools/native-npm/upgrade.mjs BUILD/out PACKAGES PRIVATE_FIXTURE NEW_SCRATCH',
)
const [input, packages, future, scratch] = args.map(a => resolve(a))
const current = inspectRelease(input, packages)
const binaries = join(future, 'build/out')
const kit = json(join(binaries, 'manifest.json'))
const [major, minor, patch] = version.split('.')
const next = major + '.' + minor + '.' + (Number(patch) + 1)
assert.equal(kit.version, next)
assert.equal(kit.rehearsal, true, 'Only a private fixture is allowed for the rehearsed version')
assert.notEqual(kit.wasm, current.kit.wasm)
assert.notEqual(kit.revision, current.kit.revision)
assert.deepEqual(inspect(binaries), kit.files)
const pending = inspectRelease(binaries, join(future, 'packages'), kit)
const host = targets.find(t => t.os === process.platform && t.cpu === process.arch)
assert.ok(host && process.platform !== 'win32', 'Use a supported POSIX test host')
const binaryHash = release =>
  release.manifest.packages.find(p => p.name === host.name).executableSHA256
assert.notEqual(binaryHash(current), binaryHash(pending))
mkdirSync(scratch)
const report = {
  version,
  next,
  platform: host.id,
  revision: current.kit.revision,
  compilerSHA256: current.kit.wasm,
  fixtureCompilerSHA256: pending.kit.wasm,
  fixturePrivate: true,
  global: [],
  project: [],
  recovery: [],
}
const fixture = 'main \u2726 \u{1f30e}.vey'
const declaration = read(join(input, '..', 'source', 'examples', 'scratch.vey'), 'utf8').match(
  /\b(buffer|scratch) heat:/,
)?.[1]
assert.ok(declaration)
const program = `pub fn main(n: int = 6) -> int {
    ${declaration} weights: int[8]
    weights[1] = n * 7
    return weights[0] + weights[1]
}
`
function prefix(name) {
  const cwd = join(scratch, name)
  mkdirSync(cwd)
  write(join(cwd, fixture), program)
  return cwd
}
function exercise(cwd, release, global = true) {
  const expected = release.kit.version
  const command = join(cwd, global ? 'bin/veyra' : 'node_modules/.bin/veyra')
  const real = realpathSync(command)
  assert.ok(real.startsWith(realpathSync(cwd) + '/'))
  assert.equal(hash(read(command)), binaryHash(release))
  const run = (...commandArgs) =>
    exec(command, commandArgs, {
      cwd,
      env: { PATH: '', HOME: cwd, TMPDIR: cwd },
      encoding: 'utf8',
      timeout: 15000,
    }).trim()
  assert.equal(run('--version'), expected)
  run('check', fixture)
  const api = JSON.parse(run('inspect', fixture))
  assert.equal(api.version, expected)
  assert.equal(api.footprint.scratch, 32)
  const wasm = 'sample-' + expected + '.wasm'
  run('build', fixture, '--strip', '-o', wasm)
  const compiled = new WebAssembly.Module(read(join(cwd, wasm)))
  const instance = new WebAssembly.Instance(compiled)
  assert.equal(instance.exports.main(6), 42)
  assert.equal(instance.exports.main(9), 63)
  assert.equal(read(join(cwd, fixture), 'utf8'), program)
  return {
    version: expected,
    sha256: binaryHash(release),
    scratchBytes: api.footprint.scratch,
    answers: [42, 63],
  }
}
const globalArgs = cwd => ['-g', '--prefix', cwd]
const appName = (name, release) => name + '@' + release.kit.version
const { registryURL, close } = await loopback(current, pending)
try {
  report.npm = await isolatedNpm(join(scratch, 'npm'), registryURL)(scratch, '--version')
  for (const name of [host.name, scope]) {
    const auto = name === scope
    const cwd = prefix(auto ? 'automatic installation' : 'direct installation')
    const npm = isolatedNpm(join(cwd, 'home'), registryURL)
    const runs = []
    for (const release of [current, pending, current]) {
      await npm(
        cwd,
        'install',
        ...globalArgs(cwd),
        ...(auto ? [] : ['--ignore-scripts']),
        appName(name, release),
      )
      const stat = exercise(cwd, release)
      const parent = join(cwd, 'lib/node_modules', name)
      if (auto) {
        assert.equal(
          json(join(parent, 'node_modules', host.name, 'package.json')).version,
          stat.version,
        )
        await npm(cwd, 'rebuild', ...globalArgs(cwd), '--offline', scope)
        assert.deepEqual(exercise(cwd, release), stat)
      }
      runs.push(stat)
    }
    await npm(cwd, 'uninstall', ...globalArgs(cwd), '--ignore-scripts', name)
    assert.equal(existsSync(join(cwd, 'lib/node_modules', name)), false)
    assert.equal(lstatSync(join(cwd, 'bin/veyra'), { throwIfNoEntry: false }), undefined)
    report.global.push({ name, runs, rebuild: auto, cleanRemoval: true })
    console.log(name, version, 'to', next, 'and back, clean removal')
  }
  const project = prefix('local project')
  save(join(project, 'package.json'), {
    name: 'native-upgrade-project',
    version: '1.0.0',
    private: true,
  })
  const local = isolatedNpm(join(project, 'home'), registryURL)
  for (const release of [current, pending, current]) {
    await local(
      project,
      'install',
      '--save-dev',
      '--save-exact',
      '--ignore-scripts',
      appName(host.name, release),
    )
    const lock = json(join(project, 'package-lock.json'))
    const saved = lock.packages['node_modules/' + host.name]
    const item = release.manifest.packages.find(item => item.name === host.name)
    assert.equal(saved.version, item.version)
    assert.equal(saved.integrity, item.integrity)
    assert.equal(json(join(project, 'package.json')).devDependencies[host.name], item.version)
    const command = exercise(project, release, false)
    await local(project, 'ci', '--offline', '--ignore-scripts')
    assert.deepEqual(exercise(project, release, false), command)
    report.project.push({ ...command, offlineCi: true, pinnedIntegrity: true })
  }
  console.log('Exact project pins, lock integrity and offline npm ci passed')
  const disabled = prefix('repair')
  const npm = isolatedNpm(join(disabled, 'home'), registryURL)
  const location = join(disabled, 'lib/node_modules', scope)
  const install = () =>
    npm(disabled, 'install', ...globalArgs(disabled), '--ignore-scripts', appName(scope, current))
  await install()
  const command = join(disabled, 'bin/veyra')
  const skip = spawnSync(command, ['--version'], { cwd: disabled, encoding: 'utf8' })
  assert.equal(skip.status, 1)
  assert.equal(skip.stdout, '')
  assert.ok(skip.stderr.includes(host.name + '@' + version))
  await npm(disabled, 'rebuild', ...globalArgs(disabled), '--offline', scope)
  exercise(disabled, current)
  report.recovery.push('offline-rebuild')
  const platform = join(location, 'node_modules', host.name)
  const source = join(platform, 'bin', host.binary)
  const metadata = join(platform, 'package.json')
  const installed = join(location, 'veyra.exe')
  const successful = read(installed)
  const original = read(metadata)
  const runInstaller = (expected, error) => {
    const task = spawnSync(process.execPath, ['select.cjs'], {
      cwd: location,
      encoding: 'utf8',
      env: { HOME: disabled, PATH: '' },
    })
    assert.equal(task.status, expected, task.stderr)
    if (error) assert.match(task.stderr, error)
  }
  try {
    write(metadata, JSON.stringify({ ...JSON.parse(original), version: next }))
    runInstaller(1, /Wrong version/)
    write(metadata, original)
    write(source, 'incomplete binary')
    runInstaller(1, /checksum/)
    assert.ok(read(installed).equals(successful))
    write(source, successful)
    write(installed, 'unrelated file')
    runInstaller(1, /Unexpected Veyra executable/)
    assert.equal(read(installed, 'utf8'), 'unrelated file')
    renameSync(installed, join(location, 'protected'))
    symlinkSync('protected', installed)
    runInstaller(1, /Invalid Veyra installation/)
    assert.equal(read(join(location, 'protected'), 'utf8'), 'unrelated file')
    unlinkSync(installed)
    write(installed, successful)
    chmodSync(installed, 0o600)
    runInstaller(0)
    exercise(disabled, current)
  } finally {
    write(metadata, original)
    write(source, successful)
  }
  report.recovery.push(
    'wrong-version',
    'checksum-mismatch',
    'unexpected-file',
    'symlink',
    'execute-permissions',
  )
  // npm releases differ in whether global installs honour --omit=optional.
  // Require either a complete verified compiler or an explicit refusal.
  const option = prefix('optional flag')
  const flagged = isolatedNpm(join(option, 'home'), registryURL)
  try {
    await flagged(
      option,
      'install',
      ...globalArgs(option),
      '--omit=optional',
      appName(scope, current),
    )
    exercise(option, current)
    report.optionalFlag = 'matching-package-installed'
  } catch (error) {
    assert.match(error.stderr ?? '', /Missing native package/)
    assert.equal(lstatSync(join(option, 'bin/veyra'), { throwIfNoEntry: false }), undefined)
    report.optionalFlag = 'missing-package-refused'
  }
  // Withhold the host package at the registry to force the failure independently.
  const empty = prefix('missing package')
  const without = await loopback({
    records: current.records.filter(r => r.item.name !== host.name),
  })
  try {
    const omit = isolatedNpm(join(empty, 'home'), without.registryURL)
    await assert.rejects(
      omit(empty, 'install', ...globalArgs(empty), appName(scope, current)),
      error => error.stderr.includes('Missing native package'),
    )
    assert.equal(lstatSync(join(empty, 'bin/veyra'), { throwIfNoEntry: false }), undefined)
  } finally {
    without.close()
  }
  await isolatedNpm(join(empty, 'direct'), registryURL)(
    empty,
    'install',
    ...globalArgs(empty),
    '--ignore-scripts',
    appName(host.name, current),
  )
  exercise(empty, current)
  report.recovery.push('missing-optional-then-direct')
  const damaged = prefix('damaged archive')
  const altered = await loopback({
    records: current.records.map(entry => {
      if (entry.item.name !== host.name) return entry
      const bytes = Buffer.from(entry.bytes)
      bytes[bytes.length - 1] ^= 1
      return { ...entry, bytes }
    }),
  })
  try {
    const install = isolatedNpm(join(damaged, 'home'), altered.registryURL)
    await assert.rejects(
      install(
        damaged,
        'install',
        ...globalArgs(damaged),
        '--ignore-scripts',
        appName(host.name, current),
      ),
      error => /EINTEGRITY|TAR_BAD_ARCHIVE|Z_DATA_ERROR/.test(error.stderr),
    )
    assert.equal(lstatSync(join(damaged, 'bin/veyra'), { throwIfNoEntry: false }), undefined)
    report.recovery.push('damaged-archive-rejected')
  } finally {
    altered.close()
  }
  save(join(scratch, 'upgrade.json'), report)
  console.log('Verified', report.recovery.length, 'recovery paths with npm', report.npm)
} finally {
  close()
}
