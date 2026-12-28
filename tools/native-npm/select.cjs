// npm runs preinstall before it creates command links. No runtime launcher.
const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')
const { version, optionalDependencies } = require('./package.json')
const id = process.platform + '-' + process.arch
const name = '@veyra-lang/cli-' + id
const digest = data => createHash('sha256').update(data).digest('hex')
const expected = require('./targets.json')[id]
if (!expected || optionalDependencies[name] !== version)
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
const bytes = fs.readFileSync(path.join(path.dirname(manifest), 'bin', file))
if (digest(bytes) !== expected) throw Error('Unexpected compiler checksum for ' + name)

// Replace only the packed diagnostic file. A subsequent npm rebuild may
// already have the correct binary. Never open an existing file for writing.
if (!fs.lstatSync(target).isFile()) throw Error('Invalid Veyra installation')
const current = digest(fs.readFileSync(target))
if (current !== expected) {
  if (current !== require('./targets.json').skipped) throw Error('Unexpected Veyra executable')
  const temp = fs.mkdtempSync(path.join(__dirname, '.install-'))
  const staged = path.join(temp, 'veyra.exe')
  try {
    fs.writeFileSync(staged, bytes, { flag: 'wx', mode: 0o755 })
    fs.renameSync(staged, target)
  } finally {
    fs.rmSync(temp, { recursive: true, force: true })
  }
}
