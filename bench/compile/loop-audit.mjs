// Generated, deterministic correctness tests. No timing and no release
// artifacts. Each function starts with the same four externally filled
// buffers. Compare state after a failure as well as after a normal return.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { endianness } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { instantiate } from '../../src/index.mjs'
import { compilerInstance } from '../../src/compiler-instance.mjs'
import { compileC } from '../../src/native.mjs'
import { prepareLoopTargets } from './loop-targets.mjs'
import { loopCases, sourceFor } from './loop-cases.mjs'
import { filterCases, filterPaths, filterInput } from './filter-cases.mjs'

const args = process.argv.slice(2)
const quick = args.includes('--quick')
const filters = args.includes('--filters')
// The optional historical oracle belongs to the test suite only. Always
// generate and execute the current WebAssembly and C for the actual audit.
const referenceMode = args.includes('--reference')
const referenceC = referenceMode
  ? (await import('../../tests/reference/native.mjs')).compileC
  : null
const referenceWasm = referenceMode
  ? (await import('../../tests/reference/index.mjs')).compile
  : null
const cross = args.find(arg => arg.startsWith('--cross='))?.slice(8)
if (cross !== undefined && (!quick || !cross)) throw Error('Use --quick --cross=path-to-zig')
const cc = args.find(arg => arg.startsWith('--cc='))?.slice(5) ?? 'cc'
if (
  !cc ||
  args.some(
    arg =>
      !arg.startsWith('--cc=') &&
      !arg.startsWith('--cross=') &&
      !['--quick', '--native', '--sanitize', '--filters', '--reference'].includes(arg),
  )
)
  throw Error(
    'Use node bench/compile/loop-audit.mjs [--filters] [--quick] [--native] [--reference] [--sanitize] [--cc=compiler] [--cross=path-to-zig]',
  )
const groups = filters ? filterCases(quick) : loopCases(quick)
const edges = [0, 1, -1, 7, 8, 15, 16, 31, 32, 63, 127, 255, 256, 257, 2147483647, -2147483648]
if (!quick)
  edges.push(
    2,
    3,
    14,
    17,
    29,
    30,
    33,
    64,
    65,
    125,
    126,
    128,
    129,
    130,
    254,
    258,
    319,
    320,
    321,
    -127,
    -65536,
    65536,
    2147483646,
    -2147483647,
  )
const states = ['seen', 'last', 'high', 'visits']
const header = 4 * (states.length + 2)
const totals = {
  functions: groups.length,
  inputs: edges.length,
  comparedWasm: 0,
  comparedNative: 0,
  comparedReference: 0,
  traps: 0,
  metered: 0,
}
const wasm = new Set(),
  native = new Set(),
  historicalWasm = new Set(),
  historicalNative = new Set()
const nativeProfiles = []
if (args.includes('--native')) {
  if (!quick) nativeProfiles.push(['plain', { simd: false, optimize: false }, ['-O0']])
  nativeProfiles.push(['fast', {}, ['-O3']])
  if (!quick)
    nativeProfiles.push(
      ['size', { optimize: 'size' }, ['-Os']],
      ['scalar', { simd: false }, ['-O3']],
    )
}
if (args.includes('--sanitize'))
  nativeProfiles.push([
    'checked',
    {},
    [
      '-O1',
      '-fsanitize=address,undefined,float-cast-overflow',
      '-fno-sanitize-recover=all',
      '-fno-omit-frame-pointer',
    ],
  ])
const vectorMethods = [
  'argmin-index',
  'argmax-index',
  'i32x4-capped-runs',
  'i32x4-streak',
  'i32x4-prefix',
  'i32x4-clipped-prefix',
]
const speedMethods = ['index-set', 'checked-prefix-fill', 'grouped-indices', ...vectorMethods]

// The same length can have one long run, a change on the first or last
// lane, a full-width signed value, or a failing index in a later lane.
function makeInputs(layout, bytes) {
  let seed = 814334
  const next = () => (seed = (Math.imul(seed, 1664525) + 1013904223) | 0)
  return edges.map((q, id) => {
    const args = [q, id < 12 ? 0 : next(), next()]
    const buffer = Buffer.alloc(bytes)
    for (const [j, { offset, size, storage }] of layout.entries()) {
      for (let i = 0; i < size; i++) {
        let v
        if (id < 3) v = id === 0 ? 0 : id === 1 ? -1 : i
        else if (id < 9) v = i < id + 25 ? 0 : 64 * (j + 1)
        else if (id < 12) v = (i & 31) < id ? 127 : 0
        else if (id < 20) v = i === id + 119 ? (id & 1 ? -1 : 256) : i % 127
        else if (id < 26) v = next() & 255
        else if (id < 32) v = [0, 1, -1, 2147483647, -2147483648][i % 5]
        else v = next()
        if (filters) v = filterInput(id, j, i, v)
        if (storage === 'byte') buffer[offset + i] = v & 255
        else buffer.writeInt32LE(v, offset + 4 * i)
      }
    }
    const input = Buffer.alloc(12 + bytes)
    args.forEach((v, i) => input.writeInt32LE(v, 4 * i))
    buffer.copy(input, 12)
    return { args, buffer, input }
  })
}
function evaluate(vm, name, sample, budget) {
  const out = vm.exports
  const memory = Buffer.from(out.memory.buffer)
  sample.buffer.copy(memory)
  memory.fill(0, sample.buffer.length)
  for (const key of states) out[key].value = 0
  if (budget !== undefined) out.$fuel.value = budget
  let failed = 0,
    value = 0
  try {
    value = out[name](...sample.args)
  } catch (err) {
    if (!(err instanceof WebAssembly.RuntimeError)) throw err
    failed = 1
  }
  const result = [failed, value, ...states.map(k => out[k].value)]
  if (budget !== undefined) result.push(out.$fuel.value)
  return { memory, result }
}

function evaluateWasm(source, probes) {
  const opts = [
    { optimize: false, simd: false },
    {},
    { simd: false },
    { optimize: 'size' },
    { optimize: 'size', simd: false },
  ]
  const build = o => instantiate(compilerInstance().compile(source, { ...o, metadata: true }).bytes)
  const [baseline, ...versions] = opts.map(build)
  const oracle = referenceMode ? instantiate(referenceWasm(source, opts[0])) : null
  if (referenceMode)
    for (const o of referenceWasm(source).manifest.optimizations) historicalWasm.add(o.kind)
  const layout = baseline.manifest.arrays
  // The native transcript contains the declared cells in layout order.
  let bytes = 0
  for (const a of layout) {
    assert.equal(a.offset, bytes)
    bytes += a.bytes
  }
  const inputs = makeInputs(layout, bytes)
  const width = bytes + header
  const reference = Buffer.alloc(width * inputs.length * probes.length)
  const metered = [build({ ...opts[0], fuel: true }), build({ fuel: true })]
  for (const o of versions[0].manifest.optimizations) wasm.add(o.kind)
  function compare(ref, vm, name, sample, label, budget) {
    const got = evaluate(vm, name, sample, budget)
    assert.deepEqual(got.result, ref.result, label)
    assert.ok(got.memory.equals(ref.memory), label + ' · Wasm memory differs')
  }
  for (const [id, sample] of inputs.entries())
    for (const [i, probe] of probes.entries()) {
      const name = 'probe' + i
      const label = probe.group + ' · ' + name + ' · input ' + id + '\n' + probe.body
      const ref = evaluate(baseline, name, sample)
      if (oracle) {
        compare(ref, oracle, name, sample, label + ' · historical scalar reference')
        totals.comparedReference++
      }
      const pos = (id * probes.length + i) * width
      ref.result.forEach((v, k) => reference.writeInt32LE(v, pos + 4 * k))
      ref.memory.copy(reference, pos + header, 0, bytes)
      totals.traps += ref.result[0]
      for (const vm of versions) {
        compare(ref, vm, name, sample, label)
        totals.comparedWasm++
      }
      const budget = id < 5 ? id : (id * 47) % 271
      compare(evaluate(metered[0], name, sample, budget), metered[1], name, sample, label, budget)
      totals.metered++
    }
  return { layout, bytes, width, reference, input: Buffer.concat(inputs.map(x => x.input)) }
}

function driver(probes, { layout, bytes }) {
  const put = (name, offset, size) => `memcpy(raw+${offset},vy_buffer(vm,"${name}",NULL),${size});`
  return `
#ifdef _WIN32
#include <io.h>
#include <fcntl.h>
#endif
typedef int (*action)(vy_state *, int32_t, int32_t, int32_t, int32_t *);
static const action methods[]={${probes.map((_, i) => 'vy_call_probe' + i).join(',')}};
int main(void) {
#ifdef _WIN32
    if(_setmode(_fileno(stdin),_O_BINARY)<0||_setmode(_fileno(stdout),_O_BINARY)<0)return 5;
#endif
    vy_state *vm=vy_new();
    if (!vm) return 2;
    uint8_t input[${bytes}],raw[${bytes}];
    int32_t args[3],record[${2 + states.length}];
    for (unsigned row=0; row<${edges.length}; ++row) {
        if(fread(args,sizeof(args),1,stdin)!=1||fread(input,sizeof(input),1,stdin)!=1)return 3;
        for(unsigned j=0;j<${probes.length};++j){
            vy_reset(vm);
            ${layout.map(a => `memcpy(vy_buffer(vm,"${a.name}",NULL),input+${a.offset},${a.bytes});`).join('\n            ')}
            int status=methods[j](vm,args[0],args[1],args[2],&record[1]);
            record[0]=${filters ? 'status' : '!!status'};
            if(status)record[1]=0;
            ${states.map((n, k) => `record[${k + 2}]=*(int32_t*)vy_global(vm,"${n}");`).join('\n            ')}
            ${layout.map(a => put(a.name, a.offset, a.bytes)).join('\n            ')}
            if(fwrite(record,sizeof(record),1,stdout)!=1||fwrite(raw,sizeof(raw),1,stdout)!=1)return 4;
        }
    }
    vy_free(vm);
    return 0;
}
`
}

function evaluateNative(source, probes, fixture, dir) {
  const { input, reference, width } = fixture
  if (referenceMode)
    for (const o of referenceC(source, { library: true }).manifest.optimizations)
      historicalNative.add(o.kind)
  for (const [label, config, flags] of nativeProfiles) {
    const { code, manifest } = compileC(source, { library: true, ...config })
    for (const o of manifest.optimizations) {
      if (label === 'fast' || label === 'checked') native.add(o.kind)
      if (config.optimize === 'size' || config.optimize === false)
        assert(!speedMethods.includes(o.kind), o.kind)
      if (config.simd === false) assert(!vectorMethods.includes(o.kind), o.kind)
    }
    if (filters) {
      for (const row of manifest.optimizations) {
        if (!filterPaths.includes(row.kind)) continue
        const input = probes[Number(row.fn.slice(5))]
        assert.ok(input && input.group !== 'reject', row.kind + ' selected for ' + input?.body)
        assert.ok(
          config.simd !== false && config.optimize === undefined,
          row.kind + ' selected in ' + label,
        )
      }
    }
    const file = join(dir, 'audit.c'),
      bin = join(dir, process.platform === 'win32' ? 'audit.exe' : 'audit')
    writeFileSync(file, code + driver(probes, fixture))
    execFileSync(
      cc,
      ['-std=c11', '-ffp-contract=off', '-fno-math-errno', ...flags, file, '-lm', '-o', bin],
      { timeout: 120000, stdio: 'inherit' },
    )
    const result = execFileSync(bin, [], {
      timeout: 30000,
      input,
      maxBuffer: reference.length + 1024,
      stdio: ['pipe', 'pipe', 'inherit'],
    })
    assert.equal(result.length, reference.length)
    if (!result.equals(reference)) {
      const pos = result.findIndex((v, i) => v !== reference[i]),
        row = Math.floor(pos / width)
      const probe = probes[row % probes.length]
      throw Error(
        label +
          ' · ' +
          probe.group +
          ' · input ' +
          Math.floor(row / probes.length) +
          ' · differing byte ' +
          (pos % width) +
          '\n' +
          probe.body,
      )
    }
    totals.comparedNative += probes.length * edges.length
  }
}

const root = fileURLToPath(new URL('../../.tmp/', import.meta.url))
if (cross) {
  assert(groups.length <= 96)
  if (!args.includes('--native')) nativeProfiles.push(['fast', {}, ['-O3']])
}
let dir
if (nativeProfiles.length) {
  assert.equal(endianness(), 'LE', 'The C transcript uses little-endian 32-bit words.')
  mkdirSync(root, { recursive: true })
  dir = mkdtempSync(join(root, 'compile-loop-audit-'))
}
try {
  for (let first = 0; first < groups.length; first += 96) {
    const probes = groups.slice(first, first + 96)
    const source = sourceFor(probes)
    const fixture = evaluateWasm(source, probes)
    if (dir) evaluateNative(source, probes, fixture, dir)
    if (cross) {
      const { code } = compileC(source, { library: true })
      prepareLoopTargets(root, cross, source, code + driver(probes, fixture), fixture, totals)
    }
  }
  for (const kind of ['proved-bounds', 'i32x4-reduction', 'i32x4-last'])
    assert.ok(wasm.has(kind), 'Inactive Veyra Wasm path ' + kind)
  if (filters) assert.ok(wasm.has('paired-indices'), 'Inactive Veyra Wasm index pair')
  else assert.ok(wasm.has('i32x4-scan'), 'Inactive Veyra Wasm scan')
  if (dir) {
    assert.ok(native.has('proved-bounds'), 'Inactive Veyra C bounds proof')
    const plans = filters
      ? ['paired-indices', 'i32x4-pair-sum']
      : ['i32x4-scan', 'i32x4-streak', 'i32x4-capped-runs', 'grouped-indices']
    for (const kind of plans) assert.ok(native.has(kind), 'Inactive Veyra C path ' + kind)
  }
  if (referenceMode && !filters)
    for (const kind of [
      'i32x4-prefix',
      'i32x4-bit-runs',
      'i32x4-last',
      'index-set',
      'i32x4-index-fill',
      'i32x4-search',
      'integer-series',
    ])
      assert.ok(historicalWasm.has(kind), 'Inactive historical Wasm path ' + kind)
  if (referenceMode && dir)
    for (const kind of filters ? filterPaths : speedMethods)
      assert.ok(historicalNative.has(kind), 'Inactive historical C path ' + kind)
  console.log(
    JSON.stringify({
      ...totals,
      nativeModes: nativeProfiles.map(x => x[0]),
      wasmPlans: [...wasm],
      nativePlans: [...native],
    }),
  )
} finally {
  if (dir) rmSync(dir, { recursive: true, force: true })
}
