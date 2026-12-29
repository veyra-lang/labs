// Exercise the real npm client against only the freshly packed archives.
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync as read, realpathSync, writeFileSync as write } from 'node:fs'
import { join, resolve } from 'node:path'
import { hash, save, scope, targets, version } from './kit.mjs'
import { inspectRelease } from './verify.mjs'
import { loopback } from './loopback.mjs'
import { isolatedNpm } from './npm.mjs'

const args = process.argv.slice(2)
assert.equal(args.length, 3, 'Usage: node tools/native-npm/test.mjs BUILD/out PACKAGES NEW_SCRATCH')
const [input, output, scratch] = args.map(dir => resolve(dir))
const release = inspectRelease(input, output)
const { kit } = release
const host = targets.find(t => t.os === process.platform && t.cpu === process.arch)
assert.ok(host && process.platform !== 'win32', 'Run this release check on a supported POSIX host')
const runs = []
const { requested, registryURL, tarball, close } = await loopback(release)
try {
  mkdirSync(scratch)
  const program = 'pub fn main(n:int=6)->int=n*7\n'
  write(join(scratch, 'main.vey'), program)
  function exercise(executable) {
    const command = (...args) =>
      execFileSync(executable, args, {
        cwd: scratch,
        env: { PATH: '' },
        encoding: 'utf8',
        timeout: 15000,
      }).trim()
    assert.equal(command('--version'), version)
    command('check', 'main.vey')
    command('build', 'main.vey', '--strip', '-o', 'main.wasm')
    const module = new WebAssembly.Module(read(join(scratch, 'main.wasm')))
    assert.equal(new WebAssembly.Instance(module).exports.main(6), 42)
    assert.equal(
      execFileSync(executable, ['run', 'main.vey'], {
        cwd: scratch,
        encoding: 'utf8',
        timeout: 30000,
      }).trim(),
      '42',
    )
  }
  async function install(t, selector = false) {
    const name = selector ? scope : t.name
    const prefix = join(scratch, selector ? 'automatic' : t.id)
    const npm = isolatedNpm(join(prefix, 'home'), registryURL)
    const before = requested.length
    // npm validates global installs against the actual host, even with --os and --cpu.
    // Override that check only for foreign archives in this disposable prefix.
    const foreign = t.id !== host.id
    const flags = selector ? [] : ['--ignore-scripts', ...(foreign ? ['--force'] : [])]
    await npm(prefix, 'install', '-g', '--prefix', prefix, ...flags, name + '@' + version)
    const actual = requested.slice(before).sort()
    const expected = [tarball(t.name, version)]
    if (selector) expected.push(tarball(scope, version))
    assert.deepEqual(actual, expected.sort(), 'Only the chosen platform should be downloaded')
    const executable = join(prefix, 'bin/veyra')
    const installed = join(
      prefix,
      'lib/node_modules',
      name,
      selector ? 'veyra.exe' : 'bin/' + t.binary,
    )
    assert.equal(realpathSync(executable), realpathSync(installed), name)
    const bytes = read(executable)
    assert.ok(bytes.equals(read(join(input, t.id, t.binary))), name)
    if (t.id === host.id) exercise(executable)
    runs.push({
      name,
      sha256: hash(bytes),
      ignoreScripts: !selector,
      forcedForeignPlatform: foreign,
      installed: true,
      executed: t.id === host.id,
    })
    console.log(
      name,
      t.id === host.id ? 'installed and executed' : 'installed and compared byte for byte',
    )
  }
  for (const target of targets) await install(target)
  await install(host, true)
  // The disabled selector must never pretend to be a working compiler.
  const disabled = join(scratch, 'disabled')
  const noScriptNpm = isolatedNpm(join(disabled, 'home'), registryURL)
  await noScriptNpm(disabled, 'install', '-g', '--prefix', disabled, '--ignore-scripts', scope)
  const skipped = spawnSync(join(disabled, 'bin/veyra'), ['--version'], {
    cwd: disabled,
    encoding: 'utf8',
  })
  assert.equal(skipped.status, 1)
  assert.equal(skipped.stdout, '')
  assert.ok(
    skipped.stderr.includes('npm install -g --ignore-scripts ' + host.name + '@' + version),
    skipped.stderr,
  )
  console.log('Disabled selector explains the direct installation')
  await noScriptNpm(disabled, 'uninstall', '-g', '--prefix', disabled, '--ignore-scripts', scope)
  await noScriptNpm(
    disabled,
    'install',
    '-g',
    '--prefix',
    disabled,
    '--ignore-scripts',
    host.name + '@' + version,
  )
  exercise(join(disabled, 'bin/veyra'))
  console.log('Direct installation after disabled setup works')
  const other = targets.find(t => t.os !== host.os)
  const negative = join(scratch, 'negative')
  const npm = isolatedNpm(join(negative, 'home'), registryURL)
  await assert.rejects(
    npm(negative, 'install', '-g', '--prefix', negative, '--ignore-scripts', other.name),
    e => e.stderr.includes('EBADPLATFORM'),
  )
  console.log('Wrong platform rejected')
  save(join(scratch, 'installation.json'), {
    version,
    revision: kit.revision,
    npm: await npm(negative, '--version'),
    platform: host.id,
    runs,
  })
} finally {
  close()
}
