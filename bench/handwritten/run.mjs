// One update rule, written once in Veyra and by hand for each processor.
//   node bench/handwritten/run.mjs --veyra=../veyra/build/veyra [--rounds=300] [--out=results/handwritten.json]
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { cpus, tmpdir } from 'node:os'
import { join } from 'node:path'
import { compile, instantiate } from '../../src/index.mjs'
import { arrays, objects, race } from './javascript.mjs'

const option = (name, value) =>
  process.argv.find(a => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? value
const veyra = option('veyra', 'veyra')
const rounds = Number(option('rounds', 300))
const out = option('out')
const here = import.meta.dirname
const source = readFileSync(join(here, '../../web/site/grains.vey'), 'utf8')
const tmp = mkdtempSync(join(tmpdir(), 'handwritten-'))
const N = 131072
const place = i => [
  Math.sin(i * 12.9) * 0.5 + 0.5,
  Math.sin(i * 78.2) * 0.5 + 0.5,
  (i % 512) / 512,
  (i >> 9) / 256,
]
const names = ['x', 'y', 'hx', 'hy']

const vm = instantiate(new WebAssembly.Module(compile(source, { metadata: true }).bytes))
const own = names.map(n => vm.arrays['grain.' + n])
const flags = ['--target=wasm32', '-O3', '-msimd128', '-nostdlib', '-ffp-contract=off']
const exported = names.map(n => '-Wl,--export=' + n)
const wasm = join(tmp, 'simd.wasm')
execFileSync('clang', [...flags, '-Wl,--no-entry', ...exported, join(here, 'simd.c'), '-o', wasm])
const simd = new WebAssembly.Instance(new WebAssembly.Module(readFileSync(wasm))).exports
const hand = names.map(n => new Float32Array(simd.memory.buffer, simd[n].value, N))
const js = { objects: objects(N), arrays: arrays(N) }
for (let i = 0; i < N; i++) {
  const row = place(i)
  row.forEach((v, k) => (own[k][i] = hand[k][i] = v))
  js.objects.set(i, ...row)
  js.arrays.set(i, ...row)
}
const browser = race(
  { veyra: vm.exports.step, simd: simd.step, arrays: js.arrays.step, objects: js.objects.step },
  rounds,
)
let sameBits = true
for (let i = 0; i < N; i++)
  if (own[0][i] !== hand[0][i] || own[1][i] !== hand[1][i]) sameBits = false

// Native: whole programs of 10,000 steps, in turn.
const programs = {}
for (const n of [1, 4]) {
  programs[n === 1 ? 'veyra' : 'veyra4'] = join(tmp, 'v' + n)
  const target = ['--native', '--entry', 'main', '--threads', String(n)]
  execFileSync(veyra, ['build', join(here, 'bench.vey'), ...target, '-o', join(tmp, 'v' + n)])
}
programs.pthreads4 = join(tmp, 'c4')
const main = join(here, 'threads-main.c')
execFileSync('cc', ['-O3', '-ffp-contract=off', main, '-lpthread', '-o', programs.pthreads4])
const runs = Object.fromEntries(Object.keys(programs).map(k => [k, []]))
const answers = new Set()
for (let r = 0; r < 9; r++)
  for (const k in programs) {
    const t = performance.now()
    answers.add(execFileSync(programs[k]).toString().trim())
    runs[k].push((performance.now() - t) / 10_000)
  }
if (answers.size !== 1) throw Error('The native versions disagree: ' + [...answers])
const round = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, +v.toFixed(4)]))
const middle = v => v.sort((a, b) => a - b)[v.length >> 1]
const lines = s => s.split('\n').filter(l => l.trim()).length
const count = f => lines(readFileSync(join(here, f), 'utf8'))
const result = {
  about: 'Median milliseconds for one step of 131,072 grains',
  veyra: execFileSync(veyra, ['--version']).toString().trim(),
  node: process.version,
  cpu: cpus()[0].model,
  cores: cpus().length,
  rounds,
  lines: {
    veyra: lines(source),
    simd: count('simd.c'),
    threads: count('threads.c'),
    gpu: count('gpu.mjs'),
  },
  browser: round(browser),
  sameBits,
  native: round(Object.fromEntries(Object.entries(runs).map(([k, v]) => [k, middle(v)]))),
  runs: Object.fromEntries(Object.entries(runs).map(([k, v]) => [k, v.map(t => +t.toFixed(4))])),
}
rmSync(tmp, { recursive: true })
if (out) writeFileSync(out, JSON.stringify(result, null, 2) + '\n')
else console.log(result)
