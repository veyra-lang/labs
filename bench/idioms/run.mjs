import { execFileSync } from 'node:child_process'
import { readFileSync as read, writeFileSync as write, existsSync, mkdirSync } from 'node:fs'
import { homedir, cpus } from 'node:os'
import { createHash } from 'node:crypto'
import { compile, version } from '../../src/index.mjs'
import { run, fixtures } from './measure.mjs'
const compiler =
  process.env.RUSTC ||
  (existsSync(homedir() + '/.cargo/bin/rustc') ? homedir() + '/.cargo/bin/rustc' : 'rustc')
const flags = [
  '--target',
  'wasm32-unknown-unknown',
  '--edition=2021',
  '-Copt-level=3',
  '-Clto=fat',
  '-Ctarget-feature=+simd128',
  '-Cpanic=abort',
  '-Ccodegen-units=1',
  '-Cstrip=symbols',
  '--crate-type=cdylib',
]
const input = 'bench/idioms/ones.rs'
mkdirSync('.tmp', { recursive: true })
const output = '.tmp/ones-rust.wasm'
execFileSync(compiler, [...flags, input, '-o', output])
const rust = read(output)
const program = read('bench/idioms/ones.vey', 'utf8')
const artifact = compile(program, { simd: true, metadata: false })
const veyra = artifact.bytes
const hash = data => createHash('sha256').update(data).digest('hex')
const data = JSON.parse(read('bench/atlas/generated/fixtures.json'))
const m = run(veyra, rust, fixtures(data), { rounds: 35, ms: 7 })
const report = {
  ...m,
  seed: data.at(-1).seed,
  when: new Date().toISOString(),
  cpu: cpus()[0].model,
  node: process.version,
  version,
  compiler: execFileSync(compiler, ['--version'], { encoding: 'utf8' }).trim(),
  flags,
  veyraHash: hash(veyra),
  rustHash: hash(rust),
  sourceHash: hash(read(input)),
  driverHash: hash(read('bench/idioms/measure.mjs')),
  rust: rust.toString('base64'),
}
if (!process.argv.includes('--trial'))
  write('results/idioms.json', JSON.stringify(report, null, 2) + '\n')
console.table(m.rows.map(({ name, calls, median, q1, q3 }) => ({ name, calls, median, q1, q3 })))
