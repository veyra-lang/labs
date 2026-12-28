// Use npm itself without registry access and exercise the compiler from the
// target kit. The 0.1.2 kit intentionally uses the 0.1.1 compiler.
import {
  readFileSync as read,
  writeFileSync as write,
  mkdtempSync,
  mkdirSync,
  existsSync,
  rmSync as remove,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { execFileSync, spawnSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { packageKit, offlineInstall } from './npm/clean-test.mjs'

const kit = packageKit()
const target = kit.get('veyra').version
const cached = process.argv.includes('--cached')
const dependencies = JSON.parse(read('package.json')).devDependencies
const entry = 'node_modules/@veyra-lang/veyra/src/cli.mjs'
const cli = './upgrade-tools/package/src/cli.mjs'
const flags = [cli, 'upgrade', '--kit', './kit', '--offline', '--json']

function verify(edition) {
  const prior = packageKit(edition)
  const names = cached ? prior.ids : ['veyra', 'tools']
  const peerNames = cached ? ['react', 'react-dom', 'typescript', 'vite'] : []
  const section = id =>
    ['veyra', 'typescript', 'vite'].includes(id) ? 'devDependencies' : 'dependencies'
  const root = mkdtempSync(join(tmpdir(), 'veyra-upgrade-real-'))
  const file = name => join(root, name)
  const settings = { cwd: root, timeout: 85000, encoding: 'utf8' }
  const run = (...args) =>
    execFileSync(process.execPath, args, { ...settings, stdio: 'pipe' }).trim()
  const upgrade = (...extra) => JSON.parse(run(...flags, ...extra))
  const fail = (...extra) => {
    const result = spawnSync(process.execPath, [...flags, ...extra], settings)
    assert.equal(result.status, 1)
    return JSON.parse(result.stderr).error
  }
  function installed(bundle) {
    const lock = JSON.parse(read(file('package-lock.json'))).packages
    for (const id of names) {
      const expected = bundle.get(id)
      const dir = 'node_modules/' + expected.name
      assert.equal(lock[dir].version, expected.version)
      assert.equal(lock[dir].integrity, expected.integrity)
      assert.equal(JSON.parse(read(file(dir + '/package.json'))).version, expected.version)
    }
    assert.equal(run(entry, '--version'), bundle.get('veyra').version)
    assert.ok(!existsSync(file('.veyra-upgrade-lock')))
  }
  const snapshot = () =>
    ['main.vey', 'package.json', 'package-lock.json'].map(name => read(file(name)))
  try {
    prior.place(file('old'))
    kit.place(file('kit'))
    mkdirSync(file('upgrade-tools'))
    execFileSync(
      'tar',
      ['-xzf', './kit/' + kit.get('veyra').archive, '-C', 'upgrade-tools'],
      settings,
    )
    assert.equal(run(cli, '--version'), target)
    if (edition === '0.1.3') {
      // Simulate moving a project to a device without its third-party cache.
      // Both the target and the previous net module depend on ws.
      write(
        file('.npmrc'),
        'cache=./empty-cache\noffline=true\nupdate-notifier=false\nregistry=https://cache.example.invalid/\n',
      )
      const untouched = JSON.stringify({
        name: 'uncached-example',
        private: true,
        dependencies: {
          '@veyra-lang/veyra': 'file:old/' + prior.get('veyra').archive,
          '@veyra-lang/net': 'file:old/' + prior.get('net').archive,
        },
      })
      const input = 'state rng = 38\npub fn main()->int = rng + 4\n'
      write(file('package.json'), untouched)
      write(file('main.vey'), input)
      const programs = [resolve('src/cli.mjs'), cli]
      for (const program of programs) {
        const missed = spawnSync(
          process.execPath,
          [program, ...flags.slice(1), '--apply', '--migrate'],
          settings,
        )
        assert.equal(missed.status, 1)
        const { error } = JSON.parse(missed.stderr)
        assert.ok(
          /ENOTCACHED.*Restored.*--offline/.test(error),
          'Expected the offline recovery message.',
        )
        assert.ok(!error.includes(root) && !/empty-cache|cache\.example\.invalid/.test(error))
        assert.equal(read(file('package.json'), 'utf8'), untouched)
        assert.equal(read(file('main.vey'), 'utf8'), input)
        assert.ok(!existsSync(file('package-lock.json')))
        assert.ok(!existsSync(file('.veyra-upgrade-lock')))
      }
      console.log('Missing external cache · private diagnostic and clean project rollback')
    }
    // Keep recovery offline too. Only --cached may use existing third-party packages.
    write(
      file('.npmrc'),
      (cached ? '' : 'cache=./isolated-cache\n') +
        'offline=true\nupdate-notifier=false\nregistry=https://registry.npmjs.org/\n',
    )
    const initial = {
      name: 'upgrade-test',
      private: true,
      dependencies: {},
      devDependencies: {},
      scripts: { postinstall: 'node -e "process.exit(8)"' },
    }
    for (const id of names)
      initial[section(id)][prior.get(id).name] = 'file:old/' + prior.get(id).archive
    for (const id of peerNames) initial.dependencies[id] = dependencies[id]
    write(file('package.json'), JSON.stringify(initial))
    offlineInstall(root, [], { cached })
    installed(prior)
    write(file('main.vey'), 'state rng = 38\npub fn main()->int = rng + missingName\n')
    const original = snapshot()
    assert.match(fail('--apply', '--migrate'), /missingName.*Restored/)
    assert.deepEqual(snapshot(), original)
    installed(prior)
    write(file('main.vey'), 'state rng = 38\r\npub fn main() -> int = rng + 4\r\n')
    const valid = snapshot()
    const result = upgrade()
    assert.equal(result.target, target)
    assert.equal(result.action, 'preview')
    assert.equal(result.packages.length, names.length)
    assert.equal(result.edits[0].replacements.length, 2)
    assert.deepEqual(snapshot(), valid)
    assert.match(fail('--apply'), /--migrate/)
    assert.deepEqual(snapshot(), valid)
    installed(prior)
    assert.equal(upgrade('--apply', '--migrate').action, 'updated')
    installed(kit)
    const pkg = JSON.parse(read(file('package.json')))
    for (const id of names)
      assert.equal(pkg[section(id)][kit.get(id).name], 'file:kit/' + kit.get(id).archive)
    for (const id of peerNames) assert.equal(pkg.dependencies[id], dependencies[id])
    assert.equal(
      read(file('main.vey'), 'utf8'),
      'state legacyRng = 38\r\npub fn main() -> int = legacyRng + 4\r\n',
    )
    assert.equal(run(entry, 'run', 'main.vey'), '42')
    const saved = snapshot()
    assert.equal(upgrade('--apply').action, 'current')
    assert.deepEqual(snapshot(), saved)
    console.log(
      'Offline upgrade',
      edition,
      '→',
      target,
      '·',
      names.length,
      'packages, rollback, migration, no further edits',
    )
  } finally {
    remove(root, { recursive: true, force: true })
  }
}
for (const edition of ['0.1.1', '0.1.2', '0.1.3']) verify(edition)
