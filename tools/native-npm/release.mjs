#!/usr/bin/env node
// Every operation is local. No publishing, credentials or automatic downloads.
import assert from 'node:assert/strict'
import { execFileSync as exec } from 'node:child_process'
import {
  mkdirSync,
  lstatSync,
  readFileSync as read,
  realpathSync,
  writeFileSync as write,
} from 'node:fs'
import { basename, dirname, delimiter, join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { fileURLToPath } from 'node:url'
import { hash, root, save, sourceLock, targets, version, readFile, publicBytes } from './kit.mjs'
import { bytes, collect, records, replicated, receiptFiles, nextVersion } from './receipts.mjs'
import { compare, changelog } from './comparison.mjs'

const help = `Native release readiness
  doctor   [--core REPO] [--zig PATH]
  next     [--bump patch|minor|major]
  build    --work NEW --core REPO --zig PATH [--second-npm PATH]
  rehearse --out NEW --core REPO --zig PATH
  test     --work DIR --trial PRIVATE_FIXTURE [--npm PATH]
  host     --work DIR [--target OS-CPU] [--command FILE] [--cc PATH]
  measure  --work DIR [--npm PATH]
  assemble --work DIR --out NEW
  verify   [--records DIR] [--work DIR] [--core REPO]
  compare  [--records DIR] --out NEW
  stage    --work DIR [--records DIR] --out NEW
  copy-core --work DIR [--records DIR] --core REPO
  check-source --work DIR [--records DIR] --out NEW

The two-build workspace and the test prefixes must be disposable.
Commands that create files require fresh destinations. No network
operation is needed except the temporary loopback registry in test.`
const fields = [
  'core',
  'zig',
  'work',
  'out',
  'trial',
  'target',
  'command',
  'cc',
  'npm',
  'second-npm',
  'records',
  'bump',
]
const { values: v, positionals } = parseArgs({
  allowPositionals: true,
  strict: true,
  options: {
    ...Object.fromEntries(fields.map(name => [name, { type: 'string' }])),
    help: { type: 'boolean', short: 'h' },
  },
})
const [task] = positionals
if (!task || v.help) {
  console.log(help)
  process.exit(0)
}
assert.equal(positionals.length, 1, help)
const dir = fileURLToPath(new URL('.', import.meta.url))
const sourceFiles = [
  'README.md',
  'RELEASE.md',
  'build.sh',
  'bench.mjs',
  'check-host.mjs',
  'kit.mjs',
  'loopback.mjs',
  'npm.mjs',
  'pack.mjs',
  'rehearse.mjs',
  'select.cjs',
  'skipped.cjs',
  'test.mjs',
  'upgrade.mjs',
  'verify.mjs',
  'release.mjs',
  'receipts.mjs',
  'comparison.mjs',
  'release.test.mjs',
  'prefreeze.json',
]
const arg = name => {
  assert.ok(v[name]?.trim(), 'Pass --' + name)
  return resolve(v[name])
}
const work = () => arg('work')
const output = () => arg('out')
const current = () => (v.records ? arg('records') : join(dir, 'releases', version))
const need = (name, fallback) => v[name] ?? fallback
const get = (cmd, args = []) => exec(cmd, args, { encoding: 'utf8', timeout: 30000 }).trim()
function client(path) {
  if (!path) return process.env.PATH
  const file = resolve(path)
  assert.equal(basename(file), 'npm', 'Give the path to an npm executable named npm')
  return dirname(file) + delimiter + process.env.PATH
}
function run(file, args = [], npm) {
  const command = file.endsWith('.mjs') ? process.execPath : 'sh'
  const invoked = join(dir, file)
  const child = { PATH: client(npm) }
  // Retain the operating system's temporary folder and toolchain choice.
  for (const key of ['TMPDIR', 'TMP', 'TEMP', 'HOME', 'DEVELOPER_DIR', 'SDKROOT'])
    if (process.env[key]) child[key] = process.env[key]
  exec(command, [invoked, ...args], { cwd: root, env: child, stdio: 'inherit' })
}
function npmVersion() {
  const value = exec('npm', ['--version'], {
    cwd: dir,
    env: { PATH: client(v.npm) },
    encoding: 'utf8',
  }).trim()
  assert.match(value, /^\d+\.\d+\.\d+$/)
  return value
}
function doctor() {
  const lock = sourceLock()
  const core = v.core ? arg('core') : null
  if (core)
    assert.equal(
      get('git', ['-C', core, 'rev-parse', 'HEAD']),
      lock.revision,
      'Use the pinned core commit',
    )
  exec('python3', [join(root, 'tools/language.py'), ...(core ? ['--from', core] : [])], {
    stdio: 'inherit',
  })
  const instructions = readFile(dir, 'README.md').toString('utf8')
  for (const t of targets)
    assert.ok(
      instructions.includes(t.name + '@' + version + '`'),
      'Update the installation commands for ' + version,
    )
  const generated = readFile(root, 'src/gen/compiler.mjs')
    .toString('utf8')
    .match(/export default ["']([^"']+)["']/)
  assert.ok(
    generated && hash(Buffer.from(generated[1], 'base64')) === lock.wasmSha256,
    'Refresh the bundled compiler',
  )
  console.log('Verified', version, lock.revision, Object.keys(lock.files).length, 'source files')
  return lock
}
function toolchain() {
  const zig = arg('zig')
  const apple = get('cc', ['--version']).match(/^Apple clang version (\d+(?:\.\d+)+)/)
  assert.ok(apple, 'Use the Apple C compiler for the six-target build.')
  const result = {
    appleClang: apple[1],
    macSDK: get('xcrun', ['--show-sdk-version']),
    zig: get(zig, ['version']),
    zigSHA256: hash(read(zig)),
  }
  for (const file of ['LICENSE', 'lib/libc/musl/COPYRIGHT', 'lib/libc/mingw/COPYING'])
    readFile(dirname(zig), file)
  return result
}
function fresh(name) {
  mkdirSync(name)
  return name
}
function writeFiles(folder, files) {
  for (const [name, data] of Object.entries(files)) {
    assert.match(name, /^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/)
    write(join(folder, name), data, { flag: 'wx', mode: name.endsWith('.sh') ? 0o755 : 0o644 })
  }
}
function verified(includeWork = false) {
  doctor()
  const checked = records(current())
  if (includeWork) {
    assert.deepEqual(
      checked,
      collect(work()),
      'Receipts do not match the two builds and their test evidence',
    )
    checkSource(checked.kit)
  }
  return checked
}
function writeReport(folder, value) {
  const comparison = compare(value)
  const data = {
    'comparison.json': bytes(comparison),
    'CHANGELOG.md': changelog(value, comparison),
  }
  for (const [name, file] of Object.entries(data)) publicBytes(file, name)
  writeFiles(folder, data)
}
function writeLabs(path, value) {
  const folder = join(path, 'tools/native-npm')
  mkdirSync(folder, { recursive: true })
  writeFiles(folder, Object.fromEntries(sourceFiles.map(name => [name, readFile(dir, name)])))
  const release = join(folder, 'releases', version)
  mkdirSync(release, { recursive: true })
  writeFiles(release, receiptFiles(value))
  writeReport(folder, value)
}
function writeCore(path, value) {
  let folder = realpathSync(path)
  for (const name of ['releases', 'native']) {
    folder = join(folder, name)
    const status = lstatSync(folder, { throwIfNoEntry: false })
    if (status) assert.ok(status.isDirectory(), 'Expected an ordinary release directory.')
    else mkdirSync(folder)
  }
  const release = join(folder, version)
  if (lstatSync(release, { throwIfNoEntry: false })) {
    assert.ok(lstatSync(release).isDirectory(), 'Refusing a linked release directory')
    assert.deepEqual(records(release), value, 'This version already has different records')
    console.log('Matching native receipts already exist.')
    return
  }
  fresh(release)
  writeFiles(release, receiptFiles(value))
  assert.deepEqual(records(release), value)
}
function checkSource(kit) {
  const language = sourceLock()
  for (const name of ['build-a', 'build-b']) {
    const assembly = join(work(), name, 'source')
    for (const [name, digest] of Object.entries(language.files)) {
      const source = readFile(assembly, name).toString('utf8').replaceAll('\r\n', '\n')
      assert.equal(hash(Buffer.from(source)), digest, 'Changed source ' + name)
    }
    for (const [name, digest] of Object.entries(kit.sources))
      assert.equal(hash(readFile(assembly, name)), digest, name)
  }
}

switch (task) {
  case 'doctor':
    doctor()
    if (v.zig) console.log(toolchain())
    break
  case 'next':
    console.log(
      JSON.stringify(
        {
          version,
          proposed: nextVersion(version, need('bump', 'patch')),
          review: [
            'compiler/host/abi.h',
            'compiler/engine/manifest.vey',
            'package.json',
            'package-lock.json',
            'src/index.mjs',
            'language.lock.json',
            'compiler/veyrac.wasm',
            'src/gen/compiler.mjs',
          ],
        },
        null,
        2,
      ),
    )
    break
  case 'build': {
    arg('core')
    doctor()
    const kit = toolchain()
    fresh(work())
    save(join(work(), 'toolchain.json'), kit)
    for (const name of ['a', 'b']) {
      const build = join(work(), 'build-' + name)
      run('build.sh', [arg('core'), build, arg('zig')])
      run(
        'pack.mjs',
        [join(build, 'out'), join(work(), 'packages-' + name)],
        name === 'a' ? v.npm : (v['second-npm'] ?? v.npm),
      )
    }
    replicated(work())
    console.log('Two clean builds matched byte for byte.')
    break
  }
  case 'rehearse':
    doctor()
    run('rehearse.mjs', [arg('core'), output(), arg('zig')], v.npm)
    break
  case 'test': {
    replicated(work())
    const trial = arg('trial')
    const root = join(work(), 'clients')
    mkdirSync(root, { recursive: true })
    const client = fresh(join(root, npmVersion()))
    const common = [join(work(), 'build-a/out'), join(work(), 'packages-a')]
    run('test.mjs', [...common, join(client, 'install')], v.npm)
    run('upgrade.mjs', [...common, trial, join(client, 'upgrade')], v.npm)
    break
  }
  case 'host': {
    const id = need('target', process.platform + '-' + process.arch)
    assert.ok(targets.some(t => t.id === id))
    const host = join(work(), 'hosts')
    mkdirSync(host, { recursive: true })
    run('check-host.mjs', [
      join(work(), 'build-a'),
      join(host, id),
      '--target',
      id,
      ...(v.command ? ['--command', arg('command')] : []),
      ...(v.cc ? ['--cc', arg('cc')] : []),
    ])
    break
  }
  case 'measure':
    run(
      'bench.mjs',
      [join(work(), 'clients', npmVersion(), 'install'), join(work(), 'benchmark')],
      v.npm,
    )
    break
  case 'assemble': {
    const value = collect(work())
    checkSource(value.kit)
    writeFiles(fresh(output()), receiptFiles(value))
    assert.deepEqual(records(output()), value)
    console.log('Created checksummed receipts for', value.kit.revision)
    break
  }
  case 'verify': {
    const { kit, evidence, timings } = verified(Boolean(v.work))
    console.log(
      'Verified',
      kit.revision,
      kit.files.length,
      'targets,',
      evidence.checks.length,
      'npm clients,',
      timings.cases.length,
      'timed cases.',
    )
    break
  }
  case 'compare':
    writeReport(fresh(output()), verified(Boolean(v.work)))
    break
  case 'stage': {
    const value = verified(true)
    fresh(output())
    writeLabs(fresh(join(output(), 'labs')), value)
    writeCore(fresh(join(output(), 'core')), value)
    break
  }
  case 'copy-core': {
    const core = arg('core')
    const value = verified(true)
    writeCore(core, value)
    break
  }
  case 'check-source':
    writeLabs(fresh(output()), verified(true))
    break
  default:
    throw Error(help)
}
