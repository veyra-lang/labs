import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { lstatSync, readFileSync as read, writeFileSync as write } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const root = fileURLToPath(new URL('../../', import.meta.url))
export const json = file => JSON.parse(read(file, 'utf8'))
export const save = (file, data) => write(file, JSON.stringify(data, null, 2) + '\n')
export const hash = data => createHash('sha256').update(data).digest('hex')
export const integrity = data => 'sha512-' + createHash('sha512').update(data).digest('base64')
export const version = json(join(root, 'package.json')).version
export const scope = '@veyra-lang/cli'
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

function verifyImage({ os, cpu, id }, data) {
  const arm = cpu === 'arm64'
  const u32 = offset => data.readUInt32LE(offset)
  const u16 = offset => data.readUInt16LE(offset)
  if (os === 'darwin') {
    assert.equal(u32(0), 0xfeedfacf, id)
    assert.equal(u32(4), arm ? 0x100000c : 0x1000007, id)
    assert.equal(u32(12), 2, id)
  } else if (os === 'linux') {
    assert.equal(data.subarray(0, 6).toString('hex'), '7f454c460201', id)
    assert.equal(u16(18), arm ? 183 : 62, id)
    const start = Number(data.readBigUInt64LE(32))
    for (let i = 0; i < u16(56); i++)
      assert.ok(![2, 3].includes(u32(start + u16(54) * i)), 'Expected static ELF for ' + id)
  } else {
    assert.equal(u16(0), 0x5a4d, id)
    const offset = u32(60)
    assert.equal(u32(offset), 0x4550, id)
    assert.equal(u16(offset + 4), arm ? 0xaa64 : 0x8664, id)
    assert.equal(u16(offset + 24), 0x20b, id)
    assert.equal(u16(offset + 24 + 68), 3, id)
  }
}

export function inspect(folder) {
  const entries = targets.map(target => {
    const path = target.id + '/' + target.binary
    const file = join(folder, path)
    assert.ok(lstatSync(file).isFile(), path)
    const data = read(file)
    verifyImage(target, data)
    return { path, sha256: hash(data), bytes: data.length }
  })
  const expected = entries.map(file => file.sha256 + '  ' + file.path + '\n').join('')
  assert.equal(read(join(folder, 'SHA256SUMS'), 'utf8'), expected, 'Unexpected binary digest')
  return entries
}

// Read only files produced by the isolated source build. Never serialize host paths.
export function index(folder, source, revision, cliVersion) {
  assert.match(revision, /^[0-9a-f]{40}$/)
  assert.equal(cliVersion, version, 'Update the Labs package version and core together')
  const sources = Object.fromEntries(
    [
      'build/compiler.vey',
      'build/veyra.c',
      'build/veyra.wasm',
      'compiler/driver.c',
      'compiler/win32.c',
    ].map(path => [path, hash(read(join(source, path)))]),
  )
  const files = inspect(folder)
  const notices = [...new Set(targets.flatMap(t => t.notices))]
  const licenses = Object.fromEntries(
    notices.map(file => [file, hash(read(join(folder, 'notices', file)))]),
  )
  save(join(folder, 'manifest.json'), { version, revision, sources, files, licenses })
}

export function verify(folder) {
  const kit = json(join(folder, 'manifest.json'))
  assert.match(kit.revision, /^[0-9a-f]{40}$/)
  assert.equal(kit.version, version)
  assert.deepEqual(inspect(folder), kit.files)
  for (const [source, file] of [
    ['build/veyra.wasm', 'compiler/veyrac.wasm'],
    ['compiler/driver.c', 'compiler/driver.c'],
    ['compiler/win32.c', 'compiler/win32.c'],
  ])
    assert.equal(kit.sources[source], hash(read(join(root, file))), 'Rebuild the kit for ' + file)
  for (const name of new Set(targets.flatMap(t => t.notices)))
    assert.equal(hash(read(join(folder, 'notices', name))), kit.licenses[name], name)
  return kit
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  assert.equal(process.argv.length, 6, 'Pass the binary directory, source, commit and version')
  index(...process.argv.slice(2))
}
