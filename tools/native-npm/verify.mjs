// Read the small, fixed npm pack layout without extracting anything to disk.
// Publishable archives may only contain short regular file names and no links.
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gunzipSync } from 'node:zlib'
import {
  readFile,
  checkDirectory,
  checksumList,
  hash,
  integrity,
  notices,
  publicBytes,
  repository,
  scope,
  targets,
  verify,
} from './kit.mjs'

const field = (header, start, size) =>
  header
    .subarray(start, start + size)
    .toString('utf8')
    .replace(/[\0 ]+$/, '')
    .trim()
const number = (header, start, size) => {
  const raw = field(header, start, size)
  assert.match(raw, /^[0-7]+$/)
  return Number.parseInt(raw, 8)
}
const empty = data => data.every(n => n === 0)
export function contents(bytes, command) {
  const archive = gunzipSync(bytes, { maxOutputLength: 24 * 1024 * 1024 })
  const files = new Map()
  assert.equal(archive.length % 512, 0)
  let offset = 0
  while (offset + 1024 <= archive.length) {
    const header = archive.subarray(offset, offset + 512)
    if (empty(header)) break
    assert.equal(header[156], 48, 'Expected regular files')
    assert.ok(
      empty(header.subarray(157, 257)) && empty(header.subarray(345)),
      'Unexpected path header',
    )
    assert.equal(field(header, 257, 6), 'ustar')
    assert.ok(empty(header.subarray(265, 329)), 'Unexpected owner metadata')
    const checksum = header.reduce((sum, n, i) => sum + (i >= 148 && i < 156 ? 32 : n), 0)
    assert.equal(checksum, number(header, 148, 8), 'Bad archive header')
    const path = field(header, 0, 100)
    assert.match(path, /^package\/(?:bin\/)?[A-Za-z0-9_-][A-Za-z0-9_.-]*$/)
    const name = path.slice(8)
    assert.ok(!files.has(name), 'Duplicate package file')
    const size = number(header, 124, 12)
    assert.ok(size > 0 && size <= 16 * 1024 * 1024, 'Invalid package file length')
    assert.equal(
      number(header, 100, 8),
      name === command ? 0o755 : 0o644,
      'Unexpected mode for ' + name,
    )
    offset += 512
    const end = offset + Math.ceil(size / 512) * 512
    assert.ok(end + 1024 <= archive.length && empty(archive.subarray(offset + size, end)))
    const file = archive.subarray(offset, offset + size)
    publicBytes(file, name)
    files.set(name, file)
    offset = end
  }
  assert.ok(
    offset + 1024 <= archive.length && empty(archive.subarray(offset)),
    'Bad archive ending',
  )
  return files
}

export function inspectRelease(input, output, kit = verify(input)) {
  const manifest = JSON.parse(readFile(output, 'manifest.json'))
  const { version, revision, wasm } = kit
  const digestById = Object.fromEntries(
    targets.map((target, i) => [target.id, kit.files[i].sha256]),
  )
  const diagnostic = read(new URL('./skipped.cjs', import.meta.url))
  const installer = read(new URL('./select.cjs', import.meta.url))
  const expected = []
  const records = []
  for (const t of [...targets, null]) {
    const name = t?.name ?? scope
    const archive = name.replace('@', '').replace('/', '-') + '-' + version + '.tgz'
    const bytes = readFile(output, archive)
    const bin = t ? 'bin/' + t.binary : 'veyra.exe'
    const files = contents(bytes, bin)
    const names = [
      'package.json',
      'README.md',
      ...(t?.notices ?? notices),
      bin,
      ...(t ? [] : ['targets.json', 'select.cjs']),
    ].sort()
    assert.deepEqual([...files.keys()].sort(), names, name)
    const readme = files.get('README.md').toString('utf8')
    assert.ok(
      readme.includes(name + '@' + version) &&
        readme.includes(
          kit.rehearsal
            ? 'Private upgrade rehearsal at ' + revision
            : repository + '/tree/' + revision + '/',
        ),
    )
    const pkg = JSON.parse(files.get('package.json'))
    assert.equal(pkg.name, name)
    assert.equal(pkg.version, version)
    assert.deepEqual(pkg.veyra, { revision, compilerSHA256: wasm })
    assert.deepEqual(pkg.bin, { veyra: bin })
    assert.equal(pkg.dependencies, undefined)
    assert.equal(pkg.devDependencies, undefined)
    assert.equal(pkg.peerDependencies, undefined)
    assert.deepEqual(pkg.repository, { type: 'git', url: 'git+' + repository + '.git' })
    assert.equal(pkg.private, kit.rehearsal ? true : undefined)
    assert.deepEqual(pkg.publishConfig, kit.rehearsal ? undefined : { access: 'public' })
    assert.deepEqual([...pkg.files, 'package.json'].sort(), names)
    for (const file of t?.notices ?? notices)
      assert.equal(hash(files.get(file)), kit.licenses[file], file)
    if (t) {
      assert.deepEqual(pkg.os, [t.os])
      assert.deepEqual(pkg.cpu, [t.cpu])
      assert.equal(pkg.scripts, undefined)
      assert.equal(pkg.optionalDependencies, undefined)
      assert.equal(hash(files.get(bin)), digestById[t.id])
      assert.ok(files.get(bin).equals(readFile(input, t.id + '/' + t.binary)), name)
      assert.ok(readme.includes(digestById[t.id]), 'Missing documented binary digest')
    } else {
      assert.deepEqual(pkg.os, [...new Set(targets.map(t => t.os))])
      assert.deepEqual(pkg.cpu, [...new Set(targets.map(t => t.cpu))])
      assert.deepEqual(
        pkg.optionalDependencies,
        Object.fromEntries(targets.map(t => [t.name, version])),
      )
      assert.deepEqual(pkg.scripts, { preinstall: 'node select.cjs' })
      assert.deepEqual(JSON.parse(files.get('targets.json')), {
        ...digestById,
        skipped: hash(diagnostic),
      })
      assert.ok(files.get(bin).equals(diagnostic))
      assert.ok(files.get('select.cjs').equals(installer))
    }
    const item = {
      name,
      version,
      archive,
      bytes: bytes.length,
      sha256: hash(bytes),
      integrity: integrity(bytes),
      ...(t ? { os: t.os, cpu: t.cpu, executableSHA256: digestById[t.id] } : {}),
      files: names,
    }
    records.push({ item, pkg, bytes })
    expected.push(item)
  }
  checkDirectory(output, ['manifest.json', 'SHA256SUMS', ...expected.map(item => item.archive)])
  assert.deepEqual(manifest, {
    format: 'veyra.native-packages.2',
    version,
    ...(kit.rehearsal ? { rehearsal: true } : {}),
    binaryIndex: hash(readFile(input, 'manifest.json')),
    revision,
    wasm,
    packages: expected,
  })
  assert.equal(readFile(output, 'SHA256SUMS').toString('utf8'), checksumList(expected, 'archive'))
  return { kit, manifest, records }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [input, output, frozen, ...extra] = process.argv.slice(2)
  assert.ok(
    input && output && !extra.length && (!frozen || frozen === '--frozen'),
    'Usage: node tools/native-npm/verify.mjs BUILD/out PACKAGES [--frozen]',
  )
  const { kit, manifest } = inspectRelease(input, output)
  if (frozen) {
    const release = fileURLToPath(new URL('./releases/' + kit.version + '/', import.meta.url))
    for (const [name, folder] of [
      ['binaries.json', input],
      ['packages.json', output],
    ])
      assert.ok(
        readFile(release, name).equals(readFile(folder, 'manifest.json')),
        'The rebuilt ' + name + ' differs from the release index',
      )
  }
  console.log(
    kit.version,
    kit.revision,
    kit.sourceCount,
    'sources,',
    kit.files.length,
    'binaries,',
    manifest.packages.length,
    'verified packages',
  )
}
