// Validate release inputs before publication by installing packed copies.
// No registry queries. Only previous releases use archived copies. --cached
// checks all twelve packages against the operator's existing npm cache.
// Add --sources to compare installed bytes with the current source checkout.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import {
  mkdtempSync,
  mkdirSync,
  lstatSync,
  readdirSync,
  rmSync,
  readFileSync as read,
  writeFileSync as write,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { unzipSync } from 'fflate'
import { installationInfo } from './choices.mjs'
import { plan } from '../../web/site/selection.mjs'
import { configs, manifest as packageManifest, release } from './manifests.mjs'

const digest = (data, hash = 'sha256', encoding = 'hex') =>
  createHash(hash).update(data).digest(encoding)

// Read the release as ordinary bytes before executing any archived code.
export function packageKit(edition = release.kit) {
  const current = edition === release.kit
  const packaged = !current
  const root = packaged ? 'web/static/downloads' : 'dist/npm'
  const prefix = 'veyra-' + edition + '-'
  const manifest = read(join(root, packaged ? prefix + 'manifest.json' : 'manifest.json'))
  const list = JSON.parse(manifest)
  const archives = new Map()
  let zip, sums
  if (packaged) {
    const name = prefix + 'packages.zip'
    const raw = read(join(root, name))
    sums = read(join(root, prefix + 'SHA256SUMS.txt'), 'utf8')
      .trim()
      .split('\n')
    assert.ok(sums.includes(digest(raw) + '  ' + name))
    zip = unzipSync(raw)
    assert.ok(manifest.equals(zip['manifest.json']))
  }
  const modules = installationInfo().items
  const expected = current
    ? release.members
    : ['veyra', 'typescript', 'tools', 'net', 'react', 'vite']
  assert.equal(list.length, expected.length)
  for (const item of list) {
    const id = item.name.replace(/^@veyra-lang\//, '')
    assert.ok(expected.includes(id) && !archives.has(id))
    assert.equal(item.name, '@veyra-lang/' + id)
    assert.match(item.version, /^\d+\.\d+\.\d+$/)
    if (current) assert.equal(item.version, modules[id].version)
    assert.equal(item.archive, 'veyra-lang-' + id + '-' + item.version + '.tgz')
    const bytes = read(join(root, item.archive))
    assert.equal(item.integrity, 'sha512-' + digest(bytes, 'sha512', 'base64'))
    if (zip) {
      assert.ok(sums.includes(digest(bytes) + '  ' + item.archive))
      assert.ok(bytes.equals(zip[item.archive]))
    }
    archives.set(id, { ...item, bytes })
  }
  return {
    get: id => archives.get(id),
    ids: [...archives.keys()],
    place(folder) {
      mkdirSync(folder)
      write(join(folder, 'manifest.json'), manifest)
      for (const { archive, bytes } of archives.values()) write(join(folder, archive), bytes)
    },
  }
}

// Check the actual consumer installation before publication by name.
// Only report the package and relative path if source bytes differ.
function checkSources(root, kit, key) {
  const cfg = configs.find(c => c.id === key)
  const item = kit.get(key)
  const dest = join(root, 'node_modules', item.name)
  const source = cfg.source ?? join('packages', key)
  const pkg = JSON.parse(read(join(dest, 'package.json')))
  const expected = JSON.parse(JSON.stringify(packageManifest(cfg)))
  assert.deepEqual(pkg, expected, 'Unexpected package metadata in ' + item.name)
  const listed = new Set(item.files)
  const files = new Set(['package.json'])
  function verify(file) {
    assert.ok(
      !file.split('/').some(part => !part || part.startsWith('.') || part === 'node_modules'),
    )
    const path = file === 'LICENSE' ? file : join(source, file)
    const generated = cfg.generate?.[file]
    if (generated === undefined) {
      const stat = lstatSync(path)
      if (stat.isDirectory()) {
        for (const name of readdirSync(path)) verify(file + '/' + name)
        return
      }
      assert.ok(stat.isFile(), 'Unexpected release input ' + file)
    }
    assert.ok(listed.has(file), 'Missing release input ' + item.name + '/' + file)
    files.add(file)
    const data = generated === undefined ? read(path) : Buffer.from(generated)
    assert.ok(read(join(dest, file)).equals(data), 'Repack ' + item.name + '/' + file)
  }
  for (const path of expected.files) {
    if (path === 'examples/*.vey') {
      for (const name of readdirSync('examples'))
        if (name.endsWith('.vey')) verify('examples/' + name)
    } else verify(path)
  }
  assert.deepEqual(listed, files)
}

export function offlineInstall(root, args, { cached = false, expectMiss = false } = {}) {
  const windows = process.platform === 'win32'
  const cmd = windows ? process.execPath : 'npm'
  const cli = windows ? [join(dirname(cmd), 'node_modules/npm/bin/npm-cli.js')] : []
  const cache = cached ? [] : ['--cache', join(root, 'isolated-cache')]
  const result = spawnSync(
    cmd,
    [
      ...cli,
      'install',
      '--offline',
      '--ignore-scripts',
      '--no-audit',
      '--no-fund',
      '--registry=https://registry.npmjs.org/',
      ...cache,
      ...args,
    ],
    { cwd: root, timeout: 90000, encoding: 'utf8' },
  )
  if (result.error) throw result.error
  if (expectMiss) {
    assert.notEqual(result.status, 0)
    assert.ok(/ENOTCACHED/.test(result.stderr), 'Expected a missing npm cache entry')
  } else if (result.status !== 0) {
    const code = /npm (?:error|ERR!) code ([A-Z0-9]+)/.exec(result.stderr)?.[1]
    throw Error(
      'Offline installation failed (' + (code ?? result.status) + '). Check the kit and cache.',
    )
  }
}

function install(kit, keys, options = {}) {
  const root = mkdtempSync(join(tmpdir(), 'veyra-offline-'))
  const at = file => join(root, file)
  const run = (...args) => {
    const result = spawnSync(process.execPath, args, {
      cwd: root,
      encoding: 'utf8',
      timeout: 30000,
    })
    assert.equal(result.status, 0, 'Failed to run ' + args[0])
    return result.stdout.trim()
  }
  try {
    kit.place(at('kit'))
    const consumer = { name: 'local-example', private: true, type: 'module' }
    const before = JSON.stringify(consumer)
    write(at('package.json'), before)
    const info = installationInfo()
    const selection = plan(info, keys, { dev: options.dev })
    const versions = Object.assign({}, ...selection.packages.map(key => info.items[key].peers))
    const args = [
      '--save-exact',
      ...(options.dev ? ['--save-dev'] : []),
      ...selection.packages.map(key => './kit/' + kit.get(key).archive),
      ...selection.extras.map(key => key + '@' + versions[key]),
    ]
    offlineInstall(root, args, options)
    if (options.expectMiss) {
      assert.equal(read(at('package.json'), 'utf8'), before)
      console.log(
        'Missing external package in an empty cache was reported without changing package.json.',
      )
      return
    }
    const lock = JSON.parse(read(at('package-lock.json'))).packages
    const manifest = JSON.parse(read(at('package.json')))
    for (const key of selection.packages) {
      const { name, version, archive, integrity } = kit.get(key)
      const entry = lock['node_modules/' + name]
      assert.equal(entry.version, version)
      assert.equal(entry.integrity, integrity)
      const section = options.dev ? 'devDependencies' : 'dependencies'
      assert.equal(manifest[section][name], 'file:kit/' + archive)
      assert.equal(JSON.parse(read(at('node_modules/' + name + '/package.json'))).version, version)
      if (options.sources) checkSources(root, kit, key)
    }
    const cli = 'node_modules/@veyra-lang/veyra/src/cli.mjs'
    assert.equal(run(cli, '--version'), kit.get('veyra').version)
    write(at('main.vey'), 'pub fn main() -> int = 42\n')
    assert.equal(run(cli, 'run', 'main.vey'), '42')
    if (keys.includes('mcp'))
      assert.match(
        run('node_modules/@veyra-lang/mcp/cli.mjs', '--self-test'),
        /first changed score at input 3/,
      )
    write(
      at('imports.mjs'),
      selection.packages.map(key => "import '@veyra-lang/" + key + "'").join('\n'),
    )
    run('imports.mjs')
    console.log(
      options.cached ? 'Existing cache' : 'Empty cache',
      '· installed and imported',
      selection.packages.join(', '),
    )
  } finally {
    rmSync(root, { force: true, recursive: true })
  }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const sources = process.argv.includes('--sources')
  if (sources && !process.argv.includes('--cached'))
    throw Error('Use --sources with --cached to verify every installed package.')
  const kit = packageKit()
  for (const edition of ['0.1.1', '0.1.2', '0.1.3']) {
    const old = packageKit(edition)
    assert.equal(old.get('veyra').version, edition === '0.1.2' ? '0.1.1' : edition)
    assert.equal(old.get('react').version, edition)
  }
  console.log('Verified current package digests and three historical kits.')
  install(kit, ['veyra'])
  install(kit, ['mcp'])
  install(kit, ['tools', 'shader'], { dev: true })
  install(kit, ['relay'], { expectMiss: true })
  if (process.argv.includes('--cached')) install(kit, release.members, { cached: true, sources })
  if (sources) console.log('All installed Veyra files matched the checkout.')
}
