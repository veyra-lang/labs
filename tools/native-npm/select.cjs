// npm preinstall replaces the diagnostic before linking the native command.
// Only the exact optional package already on disk is eligible.
const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')
const { version, optionalDependencies } = require('./package.json')
const id = process.platform + '-' + process.arch
const name = '@veyra-lang/cli-' + id
const digest = data => createHash('sha256').update(data).digest('hex')
const targets = require('./targets.json')
const expected = targets[id]
if (
  !Object.hasOwn(targets, id) ||
  !/^[a-f0-9]{64}$/.test(expected) ||
  optionalDependencies?.[name] !== version
)
  throw Error('Unsupported Veyra platform ' + id)

let manifest
try {
  manifest = require.resolve(name + '/package.json')
} catch {
  throw Error('Missing native package. Run npm install -g --ignore-scripts ' + name + '@' + version)
}
const selected = JSON.parse(fs.readFileSync(manifest, 'utf8'))
if (selected.name !== name || selected.version !== version) throw Error('Wrong version of ' + name)
const target = path.join(__dirname, 'veyra.exe')
const file = process.platform === 'win32' ? 'veyra.exe' : 'veyra'
if (
  selected.bin?.veyra !== 'bin/' + file ||
  selected.os?.length !== 1 ||
  selected.os[0] !== process.platform ||
  selected.cpu?.length !== 1 ||
  selected.cpu[0] !== process.arch ||
  selected.scripts ||
  selected.dependencies
)
  throw Error('Unexpected package metadata for ' + name)
const source = path.join(path.dirname(manifest), 'bin', file)
if (!fs.lstatSync(source).isFile()) throw Error('Invalid native file for ' + name)
const bytes = fs.readFileSync(source)
if (digest(bytes) !== expected) throw Error('Unexpected compiler checksum for ' + name)

// Never overwrite an unknown file. A rebuild with the same verified binary
// is a no-op unless a restrictive umask left the file non-executable.
const stat = fs.lstatSync(target)
if (!stat.isFile()) throw Error('Invalid Veyra installation')
const current = digest(fs.readFileSync(target))
if (current !== expected || (process.platform !== 'win32' && (stat.mode & 0o111) !== 0o111)) {
  if (current !== expected && current !== targets.skipped)
    throw Error('Unexpected Veyra executable')
  const temp = fs.mkdtempSync(path.join(__dirname, '.install-'))
  const staged = path.join(temp, 'veyra.exe')
  try {
    fs.writeFileSync(staged, bytes, { flag: 'wx', mode: 0o755 })
    fs.chmodSync(staged, 0o755)
    fs.renameSync(staged, target)
  } finally {
    fs.rmSync(temp, { recursive: true, force: true })
  }
}
