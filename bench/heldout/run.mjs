// Builds the same programs with Veyra, Rust and Clang and times them in Node,
// next to a JavaScript version.
//   node bench/heldout/run.mjs --veyra=../veyra/build/veyra [--rounds=60] [--out=results/heldout.json]
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { cpus, tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { suite } from './suite.mjs'

const option = (name, value) =>
  process.argv.find(a => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? value
const veyra = option('veyra', 'veyra')
const rounds = Number(option('rounds', 60))
const out = option('out')
const here = import.meta.dirname
const names = [
  'Spread light',
  'Blur a picture',
  'Touching discs',
  'Rays and boxes',
  'Relax a rope',
  'Game of Life',
  'Value noise',
  'Terrain normals',
  'Shortest way',
  'Blend two bones',
  'Pack runs',
  'Checksum',
]
const folder = mkdtempSync(join(tmpdir(), 'heldout-'))
const version = (command, ...args) =>
  execFileSync(command, args, { encoding: 'utf8' }).split('\n')[0]
const file = name => join(folder, name + '.wasm')
const flags = {
  veyra: ['build', join(here, 'suite.vey'), '--metadata', '-o', file('veyra')],
  rust: [
    '--edition=2021',
    '-Copt-level=3',
    '-Cpanic=abort',
    '-Cstrip=symbols',
    '-Ctarget-feature=+simd128',
    '--target',
    'wasm32-unknown-unknown',
    '--crate-type=cdylib',
    join(here, 'suite.rs'),
    '-o',
    file('rust'),
  ],
  cpp: [
    '--target=wasm32',
    '-O3',
    '-msimd128',
    '-mbulk-memory',
    '-ffp-contract=off',
    '-fno-math-errno',
    '-std=c++17',
    '-nostdlib',
    '-Wl,--no-entry,--export-all',
    join(here, 'suite.cpp'),
    '-o',
    file('cpp'),
  ],
}
execFileSync(veyra, flags.veyra)
execFileSync('rustc', flags.rust, { stdio: ['ignore', 'ignore', 'pipe'] })
execFileSync('clang++', flags.cpp, { stdio: ['ignore', 'ignore', 'pipe'] })

let seed = 1
const roll = () => (seed = (Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) + 0x9e3779b9) | 0) >>> 8
const ints = Int32Array.from({ length: 16384 }, roll)
const reals = () => Float32Array.from({ length: 16384 }, () => (roll() & 65535) / 2048)
const [x, y] = [reals(), reals()]
const bytes = new Uint8Array(16384)
for (let i = 0; i < bytes.length;)
  for (let v = roll() & 15, n = 1 + (roll() % 12); n-- && i < bytes.length;) bytes[i++] = v

const engines = Object.keys(flags).map(id => {
  const module = new WebAssembly.Module(readFileSync(file(id)))
  const instance = new WebAssembly.Instance(module)
  const section = WebAssembly.Module.customSections(module, 'veyra')[0]
  const info = section && JSON.parse(new TextDecoder().decode(section))
  const at = (name, k) =>
    info ? info.arrays.find(v => v.name === name).offset : instance.exports.place(k)
  const memory = instance.exports.memory.buffer
  new Int32Array(memory, at('a', 0), 16384).set(ints)
  new Float32Array(memory, at('x', 1), 16384).set(x)
  new Float32Array(memory, at('y', 2), 16384).set(y)
  new Uint8Array(memory, at('t', 3), 16384).set(bytes)
  return {
    id,
    exports: instance.exports,
    bytes: statSync(file(id)).size,
    gzip: gzipSync(readFileSync(file(id))).length,
  }
})

const script = suite()
script.arrays.a.set(ints)
script.arrays.x.set(x)
script.arrays.y.set(y)
script.arrays.t.set(bytes)
const text = readFileSync(join(here, 'suite.mjs'))
engines.push({ id: 'js', exports: script, bytes: text.length, gzip: gzipSync(text).length })

const median = list => [...list].sort((a, b) => a - b)[list.length >> 1]
const tasks = names.map((name, k) => {
  const runs = engines.map(e => e.exports['task' + k])
  const expected = runs[0]()
  runs.forEach((run, i) => {
    const got = run()
    const near = engines[i].id === 'js' && Math.abs(got - expected) <= Math.abs(expected) * 1e-3
    if (got !== expected && !near)
      throw Error(`${name}: ${engines[i].id} returns ${got}, Veyra ${expected}`)
  })
  // Enough calls for a sample of about 2 ms, then rounds in rotating order.
  const calls = runs.map(run => {
    for (let n = 1; ; n = Math.ceil(n * 2)) {
      const t = performance.now()
      for (let i = 0; i < n; i++) run()
      if (performance.now() - t > 2) return n
    }
  })
  const samples = runs.map(() => [])
  for (let r = 0; r < rounds; r++)
    for (let j = 0; j < runs.length; j++) {
      const i = (j + r) % runs.length
      const t = performance.now()
      for (let n = calls[i]; n--;) runs[i]()
      samples[i].push(((performance.now() - t) / calls[i]) * 1000)
    }
  const row = { name, result: expected }
  engines.forEach((e, i) => (row[e.id] = Number(median(samples[i]).toFixed(3))))
  row.samples = Object.fromEntries(
    engines.map((e, i) => [e.id, samples[i].map(v => Number(v.toFixed(3)))]),
  )
  console.log(
    name.padEnd(17),
    engines.map(e => `${e.id} ${row[e.id].toFixed(2)}`).join('  '),
    ` ${(row.rust / row.veyra).toFixed(2)}× Rust  ${(row.cpp / row.veyra).toFixed(2)}× C++  ${(row.js / row.veyra).toFixed(2)}× JavaScript`,
  )
  return row
})
const mean = (a, b) => Math.exp(tasks.reduce((n, t) => n + Math.log(t[b] / t[a]), 0) / tasks.length)
console.log(
  `Geometric mean: ${mean('veyra', 'rust').toFixed(3)}× Rust, ${mean('veyra', 'cpp').toFixed(3)}× C++, ${mean('veyra', 'js').toFixed(3)}× JavaScript`,
)
if (out)
  writeFileSync(
    out,
    JSON.stringify(
      {
        note: 'Median microseconds of one call. Written after the compiler was frozen.',
        date: new Date().toISOString().slice(0, 10),
        machine: { cpu: cpus()[0].model, node: process.version },
        compilers: {
          veyra: version(veyra, '--version'),
          rust: version('rustc', '--version'),
          cpp: version('clang++', '--version'),
        },
        flags: Object.fromEntries(
          Object.entries(flags).map(([k, v]) => [
            k,
            v.filter(a => !a.startsWith('/') && a !== '-o').join(' '),
          ]),
        ),
        size: Object.fromEntries(engines.map(e => [e.id, { bytes: e.bytes, gzip: e.gzip }])),
        rounds,
        tasks,
      },
      null,
      1,
    ) + '\n',
  )
rmSync(folder, { recursive: true })
