import assert from 'node:assert/strict'
import { common, ld, suffix } from './c-flags.mjs'
import { artifacts, identify } from './changes.mjs'
import { readFileSync as read, writeFileSync as write, existsSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { homedir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import { version } from '../../src/index.mjs'

process.chdir(fileURLToPath(new URL('.', import.meta.url)))
const tmp = resolve('../../.tmp/atlas')
mkdirSync(tmp, { recursive: true })
const rust =
  process.env.RUSTC ||
  (existsSync(homedir() + '/.cargo/bin/rustc') ? homedir() + '/.cargo/bin/rustc' : 'rustc')
const zig = process.env.ZIG || 'zig',
  go = process.env.GO || 'go',
  cc = process.env.CC || 'cc',
  cxx = process.env.CXX || 'c++'
const python = process.env.PYTHON || 'python3'
const goenv = {
  GOCACHE: resolve('../../.tmp/go-cache'),
  GOPATH: resolve('../../.tmp/gopath'),
  GOTOOLCHAIN: 'local',
  CGO_ENABLED: '0',
}
const shell = (exe, args, env = {}) =>
  execFileSync(exe, args, {
    encoding: 'utf8',
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
const rustflags = [
  '--edition=2021',
  '-Copt-level=3',
  '-Ccodegen-units=1',
  '-Clto=fat',
  '-Cpanic=abort',
  '-Cstrip=symbols',
  '--crate-type=cdylib',
]
const options = {
  rust: {
    web: [...rustflags, '--target', 'wasm32-unknown-unknown', '-Ctarget-feature=+simd128'],
    native: [...rustflags, '-Ctarget-cpu=native'],
  },
}
const partial = process.argv.includes('--veyra-only')
const last = partial ? JSON.parse(read(tmp + '/tools.json')) : null
// A partial rebuild may replace Veyra outputs only. Reusing the other
// binaries requires their recorded toolchains, inputs, flags and hashes.
if (partial) {
  assert.deepEqual(
    identify(last.artifacts),
    last.artifacts,
    'Do a complete rebuild before reusing binaries',
  )
  assert.deepEqual(last.options, options)
  assert.deepEqual(last.common, common)
}
console.log(shell(python, ['-B', 'generate.py']))
const info = JSON.parse(read('generated/tasks.json'))
const fixtures = JSON.parse(read('generated/fixtures.json'))
const controls = Buffer.concat(
  fixtures.flatMap(f => [
    Buffer.from(f.a),
    Buffer.from(f.b),
    Buffer.from(new Float64Array(f.results).buffer),
  ]),
)
write(tmp + '/data.bin', controls)
const src = read('generated/suite.vey', 'utf8')
const { before, after, glue, digests } = await artifacts(src, info)
function buildVeyra(key, source, { wasm, native }) {
  write(tmp + '/' + key + '.wasm', wasm.bytes)
  const path = tmp + '/' + source
  write(path, native.code + (key === 'veyra' ? glue.after : glue.before))
  shell(cc, [...common, ...ld, '-std=c11', path, '-o', tmp + '/' + key + suffix, '-lm'])
}
buildVeyra('veyra', 'native.c', after)
buildVeyra('before', 'previous.c', before)
if (!partial) {
  console.log('Building Rust')
  shell(rust, [...options.rust.web, 'generated/suite.rs', '-o', tmp + '/rust.wasm'])
  shell(rust, [...options.rust.native, 'generated/suite.rs', '-o', tmp + '/rust' + suffix])
  console.log('Building C++')
  shell(
    zig,
    [
      'c++',
      '-target',
      'wasm32-freestanding',
      '-std=c++17',
      '-msimd128',
      '-O3',
      '-flto',
      '-ffp-contract=off',
      '-fno-exceptions',
      '-fno-rtti',
      '-nostdlib',
      '-Wl,--no-entry',
      '-Wl,--export-memory',
      '-Wl,--strip-all',
      '-Wl,--export=ptr',
      ...info.map((v, i) => '-Wl,--export=task' + i),
      'generated/suite.cpp',
      '-o',
      tmp + '/cpp.wasm',
    ],
    {
      ZIG_GLOBAL_CACHE_DIR: resolve('../../.tmp/zig-cache'),
      ZIG_LOCAL_CACHE_DIR: resolve('../../.tmp/zig-local'),
    },
  )
  shell(cxx, [...common, ...ld, '-std=c++17', 'generated/suite.cpp', '-o', tmp + '/cpp' + suffix])
  console.log('Building Go')
  shell(
    go,
    [
      'build',
      '-buildmode=c-shared',
      '-trimpath',
      '-ldflags=-s -w',
      '-o',
      tmp + '/go.wasm',
      'generated/suite.go',
    ],
    { ...goenv, GOOS: 'wasip1', GOARCH: 'wasm' },
  )
  const lib = read('generated/suite.go', 'utf8')
    .replace('func main(){}', '')
    .replaceAll(/\/\/go:wasmexport[^\n]+/g, '')
  const runnerGo = read('native-go.txt', 'utf8')
    .replace('__SUITE__', lib.slice(lib.indexOf('func absI')))
    .replace('__TYPES__', info.map(v => v.kind === 'double').join(','))
    .replace(
      '__CALLS__',
      info.map((v, i) => `func()float64{return float64(task${i}())}`).join(',\n'),
    )
  write(tmp + '/native.go', runnerGo)
  shell(
    go,
    ['build', '-trimpath', '-ldflags=-s -w', '-o', tmp + '/gobench', tmp + '/native.go'],
    goenv,
  )
}
const runner = read('native-run.c', 'utf8').replace(
  '__TYPES__',
  info.map(v => +(v.kind === 'double')).join(','),
)
write(tmp + '/runner.c', runner)
shell(cc, ['-O3', '-std=c11', tmp + '/runner.c', '-o', tmp + '/nativebench', '-lm', '-ldl'])
const tools = {
  veyra: version,
  rust: shell(rust, ['--version']).trim(),
  zig: shell(zig, ['version']).trim(),
  cc: shell(cc, ['--version']).split('\n')[0],
  cxx: shell(cxx, ['--version']).split('\n')[0],
  go: shell(go, ['version'], goenv).trim(),
  python: shell(python, ['--version']).trim(),
  node: process.version,
  v8: process.versions.v8,
}
const artifactsBuilt = identify(digests)
if (partial) {
  for (const k of ['goDriver', 'files', 'controls'])
    assert.deepEqual(
      artifactsBuilt[k],
      last.artifacts[k],
      'A benchmark input changed. Run a complete build.',
    )
  for (const k of ['rust', 'zig', 'cxx', 'go', 'python', 'node', 'v8'])
    assert.equal(tools[k], last.tools[k], 'Toolchain changed. Run a complete build.')
  for (const k of ['rust', 'cpp', 'go'])
    assert.equal(artifactsBuilt.wasm[k], last.artifacts.wasm[k])
  for (const k of ['rust', 'cpp'])
    assert.equal(artifactsBuilt.libraries[k], last.artifacts.libraries[k])
}
write(
  tmp + '/tools.json',
  JSON.stringify({ tools, common, rustflags, options, artifacts: artifactsBuilt }, null, 2),
)
console.log(tools)
