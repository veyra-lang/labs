import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { lstatSync, readFileSync as read, writeFileSync as write, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const root = fileURLToPath(new URL('../../', import.meta.url))
export const json = file => JSON.parse(read(file, 'utf8'))
export const save = (file, data) =>
  write(file, JSON.stringify(data, null, 2) + '\n', { flag: 'wx' })
export const hash = data => createHash('sha256').update(data).digest('hex')
export const integrity = data => 'sha512-' + createHash('sha512').update(data).digest('base64')
const metadata = json(join(root, 'package.json'))
export const version = metadata.version
const rehearsal = metadata.nativeRehearsal === true
export const scope = '@veyra-lang/cli'
export const repository = 'https://github.com/veyra-lang/veyra'
export const targets = ['darwin', 'linux', 'win32'].flatMap(os =>
  ['arm64', 'x64'].map(cpu => {
    const id = os + '-' + cpu
    const binary = os === 'win32' ? 'veyra.exe' : 'veyra'
    const notices = ['LICENSE', 'UNICODE-LICENSE.txt']
    if (os !== 'darwin') notices.push('ZIG-LICENSE.txt')
    if (os === 'linux') notices.push('MUSL-COPYRIGHT.txt')
    if (os === 'win32') notices.push('MINGW-COPYING.txt')
    return { os, cpu, id, binary, name: scope + '-' + id, notices }
  }),
)
export const notices = [...new Set(targets.flatMap(t => t.notices))]
export const checksumList = (entries, property) =>
  entries.map(f => f.sha256 + '  ' + f[property] + '\n').join('')

export function readFile(folder, path) {
  assert.match(path, /^(?:[A-Za-z0-9_@-]+\/)*[A-Za-z0-9_@-][A-Za-z0-9_.-]*$/)
  const file = join(folder, path)
  assert.ok(lstatSync(file).isFile(), 'Expected a regular file at ' + path)
  return read(file)
}
export function checkDirectory(folder, names) {
  assert.ok(lstatSync(folder).isDirectory(), 'Expected a regular directory')
  assert.deepEqual(readdirSync(folder).sort(), [...names].sort(), 'Unexpected release files')
}

export function publicBytes(bytes, label) {
  for (const marker of [
    '/Users/',
    '/private/',
    '/home/',
    '/var/folders/',
    '\\Users\\',
    '.tmp/',
    'node_modules/.cache/',
    ...['', 'OPENSSH ', 'RSA ', 'EC ', 'DSA '].map(
      kind => '-----BEGIN ' + kind + 'PRIVATE KEY-----',
    ),
    ['_authToken', ''].join('='),
  ]) {
    assert.ok(
      !bytes.includes(marker) && !bytes.includes(Buffer.from(marker, 'utf16le')),
      'Unexpected private data in ' + label,
    )
  }
}

function verifyImage({ os, cpu, id }, data) {
  const arm = cpu === 'arm64'
  const u32 = offset => data.readUInt32LE(offset)
  const u16 = offset => data.readUInt16LE(offset)
  assert.ok(
    data.length >= 4096 && data.length <= 16 * 1024 * 1024,
    'Unexpected executable size for ' + id,
  )
  publicBytes(data, id)
  if (os === 'darwin') {
    assert.equal(u32(0), 0xfeedfacf, id)
    assert.equal(u32(4), arm ? 0x100000c : 0x1000007, id)
    assert.equal(u32(12), 2, id)
    let command = 32,
      minimum = false
    for (let i = 0; i < u32(16); i++) {
      const n = u32(command + 4)
      assert.ok(n >= 8 && command + n <= data.length, id)
      if (u32(command) === 0x32) {
        assert.equal(u32(command + 8), 1, 'Expected macOS')
        assert.equal(u32(command + 12), 0x000b0000, 'Expected a macOS 11 deployment target')
        minimum = true
      }
      command += n
    }
    assert.ok(minimum, 'Missing macOS build metadata')
  } else if (os === 'linux') {
    assert.equal(data.subarray(0, 6).toString('hex'), '7f454c460201', id)
    assert.equal(u16(16), 2, id)
    assert.equal(u16(18), arm ? 183 : 62, id)
    const start = Number(data.readBigUInt64LE(32))
    assert.ok(u16(54) >= 56 && u16(56) > 0 && start + u16(54) * u16(56) <= data.length, id)
    for (let i = 0; i < u16(56); i++)
      assert.ok(![2, 3].includes(u32(start + u16(54) * i)), 'Expected static ELF for ' + id)
  } else {
    assert.equal(u16(0), 0x5a4d, id)
    const offset = u32(60)
    assert.equal(u32(offset), 0x4550, id)
    assert.equal(u16(offset + 4), arm ? 0xaa64 : 0x8664, id)
    assert.equal(u16(offset + 24), 0x20b, id)
    assert.equal(u16(offset + 24 + 68), 3, id)
    // The distributed PE is unsigned. No certificate table may be present.
    assert.equal(u32(offset + 24 + 112 + 8 * 4), 0, id)
    assert.equal(u32(offset + 24 + 116 + 8 * 4), 0, id)
  }
}

export function inspect(folder) {
  const entries = targets.map(target => {
    const path = target.id + '/' + target.binary
    checkDirectory(join(folder, target.id), [target.binary])
    const data = readFile(folder, path)
    verifyImage(target, data)
    return { path, sha256: hash(data), bytes: data.length }
  })
  assert.equal(
    readFile(folder, 'SHA256SUMS').toString('utf8'),
    checksumList(entries, 'path'),
    'Unexpected binary digest',
  )
  return entries
}

// language.py owns the reviewed source list and its two path normalizations.
// Hash that full list here so a new host header cannot bypass the release gate.
export function sourceLock() {
  const lock = json(join(root, 'language.lock.json'))
  assert.match(
    version,
    /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/,
    'Use an exact release version',
  )
  assert.equal(lock.repository, repository)
  assert.match(lock.revision, /^[0-9a-f]{40}$/)
  assert.match(lock.wasmSha256, /^[0-9a-f]{64}$/)
  assert.equal(
    hash(readFile(root, 'compiler/veyrac.wasm')),
    lock.wasmSha256,
    'Rebuild the Labs compiler',
  )
  for (const name of [
    'compiler/driver.c',
    'compiler/win32.c',
    'compiler/host/abi.h',
    'compiler/object-cache.h',
    'compiler/boot/seed.c',
    'compiler/engine/manifest.vey',
    'LICENSE',
    'compiler/UNICODE-LICENSE.txt',
  ]) {
    assert.match(lock.files[name], /^[0-9a-f]{64}$/)
  }
  const abi = readFile(root, 'compiler/host/abi.h').toString('utf8')
  assert.equal(
    abi.match(/^#define VEYRA_VERSION "([^"]+)"/m)?.[1],
    version,
    'Update compiler/host/abi.h',
  )
  const manifest = readFile(root, 'compiler/engine/manifest.vey').toString('utf8')
  assert.ok(
    manifest.includes('\\"version\\":\\"' + version + '\\"'),
    'Update the Veyra metadata version',
  )
  const host = readFile(root, 'src/index.mjs').toString('utf8')
  assert.equal(
    host.match(/^export const version = ['"]([^'"]+)/m)?.[1],
    version,
    'Update src/index.mjs',
  )
  return lock
}

const normalize = data => Buffer.from(data.toString('utf8').replaceAll('\r\n', '\n'))
const digestMap = files =>
  hash(
    JSON.stringify(
      Object.keys(files)
        .sort()
        .map(key => [key, files[key]]),
    ),
  )
const outputs = ['build/compiler.vey', 'build/veyra.c', 'build/veyra.wasm']
function inputs(lock) {
  return {
    repository: lock.repository,
    revision: lock.revision,
    wasm: lock.wasmSha256,
    sourceCount: Object.keys(lock.files).length,
    sourceIndex: digestMap(lock.files),
    ...(rehearsal ? { rehearsal: true } : {}),
  }
}
function licenses(folder, lock) {
  checkDirectory(join(folder, 'notices'), notices)
  const files = Object.fromEntries(
    notices.map(file => {
      const data = readFile(folder, 'notices/' + file)
      publicBytes(data, file)
      return [file, hash(data)]
    }),
  )
  assert.equal(files.LICENSE, lock.files.LICENSE)
  assert.equal(files['UNICODE-LICENSE.txt'], lock.files['compiler/UNICODE-LICENSE.txt'])
  return files
}

export function index(folder, source, revision, cliVersion) {
  const lock = sourceLock()
  assert.equal(revision, lock.revision, 'Use the core revision pinned in language.lock.json')
  assert.equal(cliVersion, version, 'Update the Labs package version and core together')
  for (const [path, digest] of Object.entries(lock.files))
    assert.equal(
      hash(normalize(readFile(source, path))),
      digest,
      'Archive source mismatch in ' + path,
    )
  const sources = Object.fromEntries(outputs.map(path => [path, hash(readFile(source, path))]))
  assert.equal(
    sources['build/veyra.wasm'],
    lock.wasmSha256,
    'Rebuilt compiler differs from the language lock',
  )
  const files = inspect(folder)
  save(join(folder, 'manifest.json'), {
    format: 'veyra.native-binaries.2',
    version,
    ...inputs(lock),
    sources,
    files,
    licenses: licenses(folder, lock),
  })
}

export function verify(folder) {
  checkDirectory(folder, ['manifest.json', 'SHA256SUMS', 'notices', ...targets.map(t => t.id)])
  const kit = JSON.parse(readFile(folder, 'manifest.json'))
  const lock = sourceLock()
  execFileSync('python3', [join(root, 'tools/language.py')], { cwd: root, timeout: 30000 })
  assert.deepEqual(Object.keys(kit.sources).sort(), [...outputs].sort())
  for (const value of Object.values(kit.sources)) assert.match(value, /^[0-9a-f]{64}$/)
  assert.equal(kit.sources['build/veyra.wasm'], lock.wasmSha256)
  assert.deepEqual(kit, {
    format: 'veyra.native-binaries.2',
    version,
    ...inputs(lock),
    sources: kit.sources,
    files: inspect(folder),
    licenses: licenses(folder, lock),
  })
  return kit
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.length === 3 && process.argv[2] === '--check') sourceLock()
  else {
    assert.equal(process.argv.length, 6, 'Pass the binary directory, source, commit and version')
    index(...process.argv.slice(2))
  }
}
