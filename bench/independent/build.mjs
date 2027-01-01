import assert from 'node:assert/strict'
import { execFileSync as run } from 'node:child_process'
import { writeFileSync as save, mkdirSync, readFileSync as read } from 'node:fs'
import { join, resolve } from 'node:path'
import { bytes, check, digest, engines, ids, sources } from './fixtures.mjs'
import { names } from './suite.mjs'
import { createCompiler } from '../../compiler/browser.mjs'

const [out, core, zig = 'zig'] = process.argv.slice(2)
if (!out || !core)
  throw Error(
    'Pass a new output directory, a Veyra source checkout and optionally the Zig executable.',
  )
const path = resolve(out),
  root = resolve(core)
mkdirSync(path)
const bin = join(root, 'build', 'veyra')
const compiler = read(join(root, 'build', 'veyra.wasm'))
const version = (cmd, ...args) => run(cmd, args, { encoding: 'utf8' }).split('\n')[0]
const revision = version('git', '-C', root, 'rev-parse', 'HEAD')
assert.equal(version('git', '-C', root, 'status', '--porcelain', '--', 'compiler', 'library'), '')
const api = createCompiler(compiler)
const unit = read(join(root, 'build', 'compiler.vey'), 'utf8')
assert.ok(Buffer.from(api.compile(unit).bytes).equals(compiler))
const source = bytes('suite.vey').toString('utf8')
const flags = {
  veyra: ['build', '--metadata'],
  checked: ['build', '--metadata', '--checked'],
  cpp: [
    'c++',
    '-target',
    'wasm32-freestanding',
    '-O3',
    '-std=c++17',
    '-msimd128',
    '-mbulk-memory',
    '-fno-math-errno',
    '-ffp-contract=off',
    '-nostdlib',
    '-Wl,--no-entry,--export-memory,--export=place',
    ...names.map((_, k) => '-Wl,--export=task' + k),
  ],
  rust: [
    '--edition=2021',
    '-Copt-level=3',
    '-Ctarget-feature=+simd128',
    '-Ccodegen-units=1',
    '-Clto=fat',
    '-Cstrip=symbols',
    '-Cpanic=abort',
    '--target',
    'wasm32-unknown-unknown',
    '--crate-type=cdylib',
  ],
}
const artifacts = {}
for (const id of ids) {
  let data
  if (id === 'js') data = bytes('suite.mjs')
  else {
    const file = join(path, id + '.wasm')
    const cmd = id === 'cpp' ? zig : id === 'rust' ? 'rustc' : bin
    const text = id === 'cpp' ? 'suite.cpp' : id === 'rust' ? 'suite.rs' : 'suite.vey'
    run(cmd, [...flags[id], text, '-o', file], {
      cwd: import.meta.dirname,
      stdio: ['ignore', 'inherit', 'inherit'],
    })
    data = read(file)
    if (cmd === bin)
      assert.ok(
        data.equals(
          api.compile(source, { metadata: true, file: 'suite.vey', checked: id === 'checked' })
            .bytes,
        ),
        'Native and Wasm compiler disagree',
      )
  }
  artifacts[id] = { bytes: data.length, sha256: digest(data) }
}
const all = engines(path, artifacts)
const checks = check(all)
const receipt = {
  format: 'veyra.independent.build.1',
  revision,
  compiler: digest(compiler),
  unit: digest(unit),
  versions: {
    veyra: version(bin, '--version'),
    rust: version('rustc', '--version'),
    zig: version(zig, 'version'),
  },
  flags,
  sources: sources(),
  artifacts,
  checks,
}
save(join(path, 'build.json'), JSON.stringify(receipt, null, 2) + '\n')
console.log(
  revision,
  artifacts,
  checks.length * names.length * 2,
  'checked calls per implementation',
)
