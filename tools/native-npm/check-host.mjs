// Run the exact archived executable on a matching machine. The same check
// can use Rosetta on Apple Silicon. No npm installation is required here.
import assert from 'node:assert/strict'
import { execFileSync as execute, spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync as read, copyFileSync as copy } from 'node:fs'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { hash, json, save, targets } from './kit.mjs'

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    target: { type: 'string', default: process.platform + '-' + process.arch },
    cc: { type: 'string' },
    command: { type: 'string' },
  },
})
assert.equal(
  positionals.length,
  2,
  'Usage: node tools/native-npm/check-host.mjs BUILD NEW_OUTPUT [--target OS-CPU] [--cc PATH] [--command PATH]',
)
const [build, out] = positionals.map(p => resolve(p))
const selected = targets.find(t => t.id === values.target)
assert.ok(selected && selected.os === process.platform, 'Select a matching operating system.')
const kit = json(join(build, 'out/manifest.json'))
const executable = values.command
  ? resolve(values.command)
  : join(build, 'out', selected.id, selected.binary)
const digest = hash(read(executable))
assert.equal(digest, kit.files.find(f => f.path === selected.id + '/' + selected.binary).sha256)
const source = join(build, 'source')
const flags = values.cc ? ['--cc', resolve(values.cc)] : []
mkdirSync(out)
const run = (...args) =>
  execute(executable, args, { cwd: out, encoding: 'utf8', timeout: 120000 }).trim()
assert.equal(run('--version'), kit.version)
const fixedPoints = {}
for (const [flag, file] of [
  ['--module-c', 'veyra.c'],
  ['--strip', 'veyra.wasm'],
]) {
  const reference = join(source, 'build', file)
  const generated = 'again-' + file
  run('build', join(source, 'build/compiler.vey'), flag, '-o', generated)
  const bytes = read(join(out, generated))
  assert.ok(bytes.equals(read(reference)))
  assert.equal(hash(bytes), kit.sources['build/' + file])
  fixedPoints[file] = hash(bytes)
}
const main = 'Round \u2727.vey'
copy(join(source, 'examples/scratch.vey'), join(out, main))
const api = JSON.parse(run('inspect', main))
assert.equal(api.version, kit.version)
assert.equal(api.footprint.scratch, 16448)
assert.equal(api.footprint.payload, 16)
assert.equal(JSON.parse(run('check', main, '--max-bytes', '16464', '--json')).ok, true)
const tooSmall = spawnSync(executable, ['check', main, '--max-bytes', '16463', '--json'], {
  cwd: out,
  encoding: 'utf8',
  timeout: 30000,
})
assert.equal(tooSmall.status, 1)
const diagnostic = JSON.parse(tooSmall.stdout.trim() || tooSmall.stderr.trim()).diagnostics[0]
assert.equal(diagnostic.sourceCode, 'V8013')
run('build', main, '--metadata', '-o', 'round.wasm')
run('build', main, '--c', '-o', 'round.c')
run('test', main, '--wasm', '-o', 'round-tests.wasm')
const module = new WebAssembly.Module(read(join(out, 'round.wasm')))
const game = new WebAssembly.Instance(module, { math: Math })
const answer = game.exports.main(17)
assert.equal(answer, 906011)
assert.notEqual(game.exports.main(18), answer)
assert.equal(game.exports.main(17), answer)
assert.equal(run('run', main, ...flags), String(answer))
run('test', main, ...flags)
const reports = {
  target: selected.id,
  mode:
    process.platform === 'darwin' && selected.cpu === 'x64' && process.arch === 'arm64'
      ? 'rosetta'
      : 'native',
  version: kit.version,
  revision: kit.revision,
  executableSHA256: digest,
  fixedPoints,
  scratch: api.footprint.scratch,
  persistent: api.footprint.payload,
  capAccepted: 16464,
  capRejected: 16463,
  diagnostic: diagnostic.sourceCode,
  emitted: Object.fromEntries(
    ['round.c', 'round.wasm', 'round-tests.wasm'].map(name => [name, hash(read(join(out, name)))]),
  ),
  wasmAndNative: answer,
}
save(join(out, 'execution.json'), reports)
console.log(
  selected.id,
  kit.version,
  'reproduced both compiler files, scratch cap and native output',
  answer,
)
