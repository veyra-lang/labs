// A single package snapshot for all local and browser runs. The Node CLI
// resolves the binary through the package's own exports field. A browser
// bundle embeds the same module as base64. Check both versions before timing.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  existsSync,
  lstatSync,
  readFileSync as read,
  writeFileSync as write,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  renameSync,
  rmSync,
} from 'node:fs'

const root = fileURLToPath(new URL('../..', import.meta.url))
const sha = bytes => createHash('sha256').update(bytes).digest('hex')

function packageFiles() {
  const files = ['package.json', 'compiler/browser.mjs', 'compiler/veyrac.wasm']
  for (const name of readdirSync(join(root, 'src'), { recursive: true }).sort())
    if (name.endsWith('.mjs')) files.push('src/' + name.replaceAll('\\', '/'))
  return files.map(name => [name, read(join(root, name))])
}

function identity(entries) {
  const files = Object.fromEntries(entries.map(([name, bytes]) => [name, sha(bytes)]))
  return { id: sha(JSON.stringify(files)), files }
}

export function referenceIdentity() {
  return identity(packageFiles())
}
export const measuredPackage = report => report.package ?? report.bootstrap

function snapshotPath(scratch, id) {
  assert.match(id, /^[a-f0-9]{64}$/)
  return join(scratch, 'compile-snapshot-' + id)
}
function packagePath(folder, name) {
  assert.match(
    name,
    /^(?:package\.json|compiler\/(?:browser\.mjs|veyrac\.wasm)|src\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+\.mjs)$/,
  )
  return join(folder, name)
}

export function verifySnapshot(scratch, snapshot) {
  const dir = snapshotPath(scratch, snapshot.id)
  assert.equal(sha(JSON.stringify(snapshot.files)), snapshot.id)
  assert.ok(lstatSync(dir).isDirectory(), 'A snapshot must be a regular directory.')
  for (const [name, expected] of Object.entries(snapshot.files)) {
    const path = packagePath(dir, name)
    let parent = dirname(path)
    while (parent !== dir) {
      assert.ok(lstatSync(parent).isDirectory(), 'A snapshot directory was replaced.')
      parent = dirname(parent)
    }
    assert.ok(lstatSync(path).isFile(), name)
    assert.equal(sha(read(path)), expected, name)
  }
  const binary = read(join(dir, 'compiler', 'veyrac.wasm'))
  const encoded = read(join(dir, 'src', 'gen', 'compiler.mjs'), 'utf8').match(
    /^export default ["']([A-Za-z0-9+/=]+)["'];?$/m,
  )
  assert.ok(encoded, 'Expected a generated Veyra module.')
  assert.ok(
    binary.equals(Buffer.from(encoded[1], 'base64')),
    'The package embeds another compiler. Run node tools/standard.mjs.',
  )
  return join(dir, 'src')
}

export function capturePackage(scratch) {
  const entries = packageFiles()
  const snapshot = identity(entries)
  const path = snapshotPath(scratch, snapshot.id)
  mkdirSync(scratch, { recursive: true })
  if (!existsSync(path)) {
    const staging = mkdtempSync(join(scratch, 'compile-package-'))
    try {
      for (const [name, bytes] of entries) {
        const output = packagePath(staging, name)
        mkdirSync(dirname(output), { recursive: true })
        write(output, bytes, { flag: 'wx' })
      }
      renameSync(staging, path)
    } finally {
      rmSync(staging, { recursive: true, force: true })
    }
  }
  verifySnapshot(scratch, snapshot)
  return snapshot
}
