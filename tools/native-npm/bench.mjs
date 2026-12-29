// Alternate launch order. Time one fresh process per command, including I/O.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync as read } from 'node:fs'
import { join, resolve } from 'node:path'
import { arch, cpus, platform, release } from 'node:os'
import { performance } from 'node:perf_hooks'
import embedded from '../../src/gen/compiler.mjs'
import { hash, json, root, save, version, sourceLock } from './kit.mjs'

const args = process.argv.slice(2)
assert.equal(args.length, 2, 'Usage: node tools/native-npm/bench.mjs INSTALLED_TEST NEW_OUTPUT')
const [test, dest] = args.map(dir => resolve(dir))
const lock = sourceLock()
assert.equal(
  hash(Buffer.from(embedded, 'base64')),
  lock.wasmSha256,
  'Refresh the embedded browser compiler first.',
)
const installed = json(join(test, 'installation.json'))
assert.equal(installed.version, version)
assert.equal(installed.revision, lock.revision)
const native = join(test, installed.platform, 'bin/veyra')
const compilerSHA256 = hash(read(native))
assert.ok(
  installed.runs.some(
    item => item.executed && item.ignoreScripts && item.sha256 === compilerSHA256,
  ),
)
mkdirSync(dest)

const rounds = 12
const output = {
  version,
  revision: installed.revision,
  compilerSHA256,
  wasm: hash(read(join(root, 'compiler/veyrac.wasm'))),
  host: [platform(), release(), arch(), cpus()[0].model].join(' '),
  node: process.version,
  npm: installed.npm,
  method:
    'Elapsed milliseconds from spawning a new process to its exit, alternating order in each pair. Two warm-ups per command, then 12 recorded launches. Includes file I/O and, for native builds, the system compiler and linker.',
  cases: [],
}
const median = values => {
  const sorted = [...values].sort((a, b) => a - b)
  const half = sorted.length / 2
  return (sorted[half - 1] + sorted[half]) / 2
}
const round = value => Math.round(value * 1000) / 1000
function execute(command) {
  const before = performance.now()
  const result = spawnSync(command[0], command.slice(1), {
    cwd: root,
    timeout: 60000,
    encoding: 'utf8',
  })
  const ms = performance.now() - before
  if (result.error) throw result.error
  assert.equal(result.status, 0, result.stderr)
  return { ms: round(ms), stdout: result.stdout.trim(), stderr: result.stderr }
}
const labs = [process.execPath, 'src/cli.mjs']
const direct = [native]
for (const [source, expected] of [
  ['examples/hello.vey', '385'],
  ['examples/ten/quarry.vey', '153'],
  ['examples/scratch.vey', '906011'],
]) {
  const original = hash(read(join(root, source)))
  for (const kind of ['check', 'wasm', 'c', 'native', 'incremental']) {
    const suffix = kind === 'wasm' || kind === 'c' ? '.' + kind : ''
    const out = join(dest, 'program' + suffix)
    const flags = kind === 'wasm' ? '--strip' : kind === 'c' ? '--c' : '--native'
    const options = kind === 'check' ? ['check', source] : ['build', source, flags, '-o', out]
    const cache = join(dest, 'cache-' + output.cases.length)
    const commands =
      kind === 'incremental'
        ? [
            [...direct, ...options],
            [...direct, ...options, '--incremental', cache],
          ]
        : [
            [...labs, ...options],
            [...direct, ...options],
          ]
    const times = [[], []]
    let reference
    for (let pair = -2; pair < rounds; pair++) {
      for (const index of pair % 2 ? [1, 0] : [0, 1]) {
        const { ms, stderr } = execute(commands[index])
        if (kind === 'incremental' && index)
          assert.ok(stderr.includes(pair === -2 ? 'rebuilt object' : 'reused object'), stderr)
        if (kind === 'native' || kind === 'incremental')
          assert.equal(execute([out]).stdout, expected)
        if (suffix) {
          reference ??= hash(read(out))
          assert.equal(hash(read(out)), reference, 'Different emitted bytes')
        }
        if (pair >= 0) times[index].push(ms)
      }
    }
    const [a, b] = times.map(median)
    output.cases.push({
      source,
      sourceSHA256: original,
      kind,
      baseline: kind === 'incremental' ? 'native uncached' : 'Labs Node CLI',
      candidate: kind === 'incremental' ? 'native reused object' : 'native CLI',
      baselineMs: times[0],
      candidateMs: times[1],
      baselineMedianMs: round(a),
      candidateMedianMs: round(b),
      medianRatio: round(a / b),
      ...(reference ? { generatedSHA256: reference } : {}),
      ...(['native', 'incremental'].includes(kind) ? { programOutput: expected } : {}),
    })
    console.log(source, kind, round(a), round(b), round(a / b))
  }
  assert.equal(hash(read(join(root, source))), original)
}
save(join(dest, 'timings.json'), output)
