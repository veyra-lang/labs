// Exercise the real npm client against only the freshly packed archives.
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync, readFileSync as read, realpathSync, writeFileSync as write } from 'node:fs'
import { createServer } from 'node:http'
import { join, resolve } from 'node:path'
import { hash, integrity, json, save, scope, targets, verify, version } from './kit.mjs'
import { isolatedNpm } from './npm.mjs'

const args = process.argv.slice(2)
assert.equal(args.length, 3, 'Usage: node tools/native-npm/test.mjs BUILD/out PACKAGES NEW_SCRATCH')
const [input, output, scratch] = args.map(dir => resolve(dir))
const kit = verify(input)
const manifest = json(join(output, 'manifest.json'))
assert.equal(manifest.revision, kit.revision)
assert.equal(manifest.version, version)
assert.equal(manifest.wasm, kit.sources['build/veyra.wasm'])
assert.deepEqual(
  manifest.packages.map(p => p.name),
  [...targets.map(t => t.name), scope],
)
const registry = new Map()
const archives = new Map()
for (const item of manifest.packages) {
  assert.equal(item.version, version)
  assert.equal(item.archive, item.name.replace('@', '').replace('/', '-') + '-' + version + '.tgz')
  const archive = join(output, item.archive)
  const data = read(archive)
  assert.equal(hash(data), item.sha256)
  assert.equal(integrity(data), item.integrity)
  assert.equal(item.bytes, data.length)
  const contents = file =>
    execFileSync('tar', ['-xOf', archive, 'package/' + file], { maxBuffer: 8 << 20 })
  const paths = execFileSync('tar', ['-tf', archive], { encoding: 'utf8' })
    .trim()
    .split('\n')
    .sort()
  assert.deepEqual(paths, item.files.map(file => 'package/' + file).sort())
  for (const file of item.files) {
    const bytes = contents(file)
    for (const pattern of [
      '/Users/',
      '/private/tmp/',
      '/home/',
      '.tmp/diag25',
      'node_modules/.cache/',
    ])
      assert.ok(!bytes.includes(pattern), 'Local path in ' + item.name + '/' + file)
    if (Object.hasOwn(kit.licenses, file)) assert.equal(hash(bytes), kit.licenses[file])
  }
  const pkg = JSON.parse(contents('package.json'))
  assert.equal(pkg.name, item.name)
  assert.equal(pkg.version, version)
  assert.equal(pkg.dependencies, undefined)
  if (pkg.name === scope) {
    assert.deepEqual(
      pkg.optionalDependencies,
      Object.fromEntries(targets.map(t => [t.name, version])),
    )
    assert.deepEqual(pkg.scripts, { preinstall: 'node select.cjs' })
    assert.deepEqual(pkg.bin, { veyra: 'veyra.exe' })
    assert.ok(contents('veyra.exe').equals(read(new URL('./skipped.cjs', import.meta.url))))
    assert.ok(contents('select.cjs').equals(read(new URL('./select.cjs', import.meta.url))))
  } else {
    const t = targets.find(t => t.name === pkg.name)
    assert.deepEqual(pkg.bin, { veyra: 'bin/' + t.binary })
    assert.deepEqual(pkg.os, [t.os])
    assert.deepEqual(pkg.cpu, [t.cpu])
    assert.equal(pkg.scripts, undefined)
    assert.equal(pkg.optionalDependencies, undefined)
    assert.deepEqual(item.files, ['package.json', 'README.md', pkg.bin.veyra, ...t.notices].sort())
    const binary = contents(pkg.bin.veyra)
    assert.ok(binary.equals(read(join(input, t.id, t.binary))))
    assert.equal(item.executableSHA256, hash(binary))
  }
  archives.set('/tarballs/' + item.archive, data)
  registry.set('/' + item.name, {
    ...pkg,
    dist: { integrity: item.integrity, tarball: '/tarballs/' + item.archive },
  })
}

const requested = []
const server = createServer((req, res) => {
  const name = decodeURIComponent(new URL(req.url, 'http://127.0.0.1/').pathname)
  if (req.method === 'GET' && registry.has(name)) {
    const pkg = registry.get(name)
    const release = { ...pkg, dist: { ...pkg.dist, tarball: base + pkg.dist.tarball } }
    res.setHeader('content-type', 'application/json')
    res.end(
      JSON.stringify({
        name: pkg.name,
        'dist-tags': { latest: version },
        versions: { [version]: release },
      }),
    )
  } else if (req.method === 'GET' && archives.has(name)) {
    requested.push(name)
    res.setHeader('content-type', 'application/octet-stream')
    res.end(archives.get(name))
  } else {
    res.writeHead(404)
    res.end('not found')
  }
})
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const base = 'http://127.0.0.1:' + server.address().port
const host = targets.find(t => t.os === process.platform && t.cpu === process.arch)
assert.ok(host && process.platform !== 'win32', 'Run this release check on a supported POSIX host')
const runs = []
try {
  mkdirSync(scratch)
  const registryURL = base + '/'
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
    const expected = [registry.get('/' + t.name).dist.tarball]
    if (selector) expected.push(registry.get('/' + scope).dist.tarball)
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
  server.close()
}
