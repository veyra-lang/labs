import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync as read, writeFileSync as write, mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { endianness } from 'node:os'
import { common, ld, suffix } from '../../labs/bench/atlas/c-flags.mjs'
import {
  lock,
  files,
  digest,
  gameCode,
  native,
  local,
  traces,
  tape,
  webModules,
  verifyAll,
} from './fixtures.mjs'

const [dir, zig = 'zig'] = process.argv.slice(2)
assert.ok(dir, 'Supply a new build directory')
assert.equal(endianness(), 'LE')
assert.equal(suffix, '.dylib')
const folder = resolve(dir)
mkdirSync(folder)
const run = (cmd, args, extra = {}) =>
  execFileSync(cmd, args, {
    cwd: folder,
    encoding: 'utf8',
    stdio: ['pipe', 'pipe', 'inherit'],
    timeout: 240000,
    ...extra,
  })
const version = (cmd, a = '--version') => run(cmd, [a]).split('\n')[0]
const versions = {
  cc: version('clang'),
  cpp: version('clang++'),
  rust: version('rustc'),
  zig: version(zig, 'version'),
}
const sources = files()
assert.equal(
  sources['protocol.md'],
  '71737a587a2e7bd4295e081d1b6dda02d5a9a95496d7bf3903e814b10d265f06',
)
const artifacts = {}
function stage(file, bytes) {
  write(join(folder, file), bytes, { flag: 'wx' })
  artifacts[file] = digest(bytes)
}
for (const name of ['rules.cpp', 'rules.rs', 'runner.c']) stage(name, local(name))
for (const [name, bytes] of Object.entries(gameCode())) stage(name, bytes)
const options = [
  '--edition=2021',
  '-Copt-level=3',
  '-Clto=fat',
  '-Ccodegen-units=1',
  '-Cpanic=abort',
  '-Cstrip=symbols',
  '--crate-type=cdylib',
]
const settings = {
  'cpp.wasm': [
    'zig',
    'c++',
    '-target',
    'wasm32-freestanding',
    '-std=c++20',
    '-O3',
    '-msimd128',
    '-mbulk-memory',
    '-ffp-contract=off',
    '-fno-math-errno',
    '-nostdlib',
    '-Wl,--no-entry,--export-memory,--export=restart,--export=step,--export=observe',
    'rules.cpp',
  ],
  'rust.wasm': [
    'rustc',
    ...options,
    '--target',
    'wasm32-unknown-unknown',
    '-Ctarget-feature=+simd128',
    'rules.rs',
  ],
  'cpp.dylib': ['clang++', ...common, ...ld, '-std=c++20', 'rules.cpp'],
  'rust.dylib': ['rustc', ...options, '-Ctarget-cpu=native', 'rules.rs'],
  'veyra.dylib': ['clang', ...common, ...ld, '-std=c11', 'veyra.c'],
  'checked.dylib': ['clang', ...common, ...ld, '-std=c11', 'checked.c'],
  driver: ['clang', ...common, '-std=c11', '-Wall', '-Wextra', '-Werror', 'runner.c'],
}
for (const [name, [cmd, ...flags]] of Object.entries(settings)) {
  run(cmd === 'zig' ? zig : cmd, [...flags, '-o', name])
  artifacts[name] = digest(read(join(folder, name)))
}
const items = await traces()
const modules = webModules(folder, { artifacts })
const checked = verifyAll(modules, items)
const data = tape(items)
assert.equal(
  run('./driver', ['check', ...native.map(k => './' + k + '.dylib')], { input: data }).trim(),
  'match',
)
const steps = items.reduce((a, t) => a + t.frames.length, 0)
assert.equal(checked, steps * modules.length)
const receipt = {
  format: 'veyra.play.build.1',
  compiler: lock.wasmSha256,
  revision: lock.revision,
  engine: JSON.parse(local('../../labs/engine.lock.json')).revision,
  sources,
  settings,
  versions,
  artifacts,
  tape: digest(data),
  traces: items.map(t => t.info),
  checked: { web: checked, native: steps * native.length },
}
write(join(folder, 'build.json'), JSON.stringify(receipt, null, 2) + '\n', { flag: 'wx' })
console.log('Verified', steps, 'states per program.', receipt.checked)
