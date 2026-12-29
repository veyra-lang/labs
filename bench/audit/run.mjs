// Differential judge. Programs and inputs are generated, never read from a leaderboard.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { load } from '../../src/index.mjs'
import embedded from '../../src/gen/compiler.mjs'
import { compileC } from '../../src/native.mjs'
import { fill, modes as regularModes, geometry, program } from './programs.mjs'

const { values: options } = parseArgs({
  options: {
    seed: { type: 'string', default: '914011' },
    out: { type: 'string' },
    quick: { type: 'boolean' },
    payloads: { type: 'boolean' },
    'wasm-only': { type: 'boolean' },
  },
})
const modes = options.payloads ? [...regularModes, 'payload', 'canonical'] : regularModes
const seed = Number(options.seed)
assert(
  Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff,
  'Expected an unsigned 32-bit seed',
)
const plain = { optimize: false, simd: false }
const hash = v => createHash('sha256').update(v).digest('hex')
const bytes = a => Buffer.from(a.buffer, a.byteOffset, a.byteLength)
const nativeFlags = ['-O3', '-std=c11', '-ffp-contract=off', '-fno-math-errno']
const native = !options['wasm-only']
const report = {
  seed,
  modes,
  generator: hash(readFileSync(new URL('./programs.mjs', import.meta.url))),
  runner: hash(readFileSync(new URL(import.meta.url))),
  node: process.version,
  machine: process.platform + '-' + process.arch,
  compiler: hash(readFileSync(new URL('../../compiler/veyrac.wasm', import.meta.url))),
  native: native
    ? {
        flags: nativeFlags,
        compiler: execFileSync('cc', ['--version'], { encoding: 'utf8' }).split('\n')[0],
      }
    : null,
  shapes: [],
  differences: [],
  checks: { wasm: 0, native: 0, traps: 0 },
}
assert.equal(
  hash(Buffer.from(embedded, 'base64')),
  report.compiler,
  'The Node host and standalone compiler differ. Run node tools/standard.mjs first.',
)
const directory = mkdtempSync(join(tmpdir(), 'veyra-audit-'))

// Compare every byte, including padding. A signed NaN or changed payload
// is still a failure of byte reproducibility. Record the full comparison
// and distinguish it from a changed finite value, trap or copied input.
function differences(actual, expected, description, fields) {
  assert.equal(actual.length, expected.length, description)
  if (actual.equals(expected)) return
  const visit = { description, changes: 0, nanEncodings: 0, examples: [] }
  let col = 0
  for (let i = 0; i < actual.length;) {
    if (actual[i] === expected[i]) {
      i++
      continue
    }
    while (col < fields.length && fields[col].end <= i) col++
    const f = fields[col]
    const inside = f && i >= f.start
    const width = inside ? f.width : 1
    const start = inside ? i - ((i - f.start) % width) : i
    const a = actual.subarray(start, start + width),
      b = expected.subarray(start, start + width)
    const bothNan =
      inside &&
      f.float &&
      (width === 4
        ? Number.isNaN(a.readFloatLE()) && Number.isNaN(b.readFloatLE())
        : Number.isNaN(a.readDoubleLE()) && Number.isNaN(b.readDoubleLE()))
    visit.changes++
    if (bothNan) visit.nanEncodings++
    const witness = {
      byte: i,
      field: inside ? f.name : null,
      expectedLE: b.toString('hex'),
      actualLE: a.toString('hex'),
      bothNan: !!bothNan,
    }
    if (visit.examples.length < 4) visit.examples.push(witness)
    if (!bothNan && !visit.firstOther) visit.firstOther = witness
    i = start + width
  }
  report.differences.push(visit)
}

function layout(vm, native) {
  let offset = 8 // native driver writes status and result first
  return Object.entries(vm.arrays)
    .map(([name, value]) => {
      let row = {
        name,
        width: value.BYTES_PER_ELEMENT,
        start: native ? offset : value.byteOffset,
        float: value instanceof Float32Array || value instanceof Float64Array,
      }
      row.end = row.start + value.byteLength
      offset += value.byteLength
      return row
    })
    .sort((a, b) => a.start - b.start)
}

function invoke(vm, name, arg) {
  try {
    return vm.exports[name](arg)
  } catch (error) {
    if (error instanceof WebAssembly.RuntimeError) return 'trap'
    throw error
  }
}

function labels(manifest, name) {
  return manifest.optimizations
    .filter(entry => entry.fn === name)
    .map(entry => entry.kind)
    .sort()
}

function driver(arrays, names) {
  return `
int main(void){
 vy_state *s=vy_new();
 int32_t seed;
 if(!s)return 1;
 ${arrays.map(([k, n]) => 'static unsigned char raw_' + k.replaceAll('.', '_') + '[' + n + '];').join('\n')}
 while(fread(&seed,4,1,stdin)==1){
   ${arrays.map(([k, n]) => 'if(fread(raw_' + k.replaceAll('.', '_') + ',' + n + ',1,stdin)!=1)return 2;').join('\n')}
   ${names
     .map(
       name => `{
     vy_reset(s);
     ${arrays.map(([k, n]) => 'memcpy(vy_buffer(s,"' + k + '",NULL),raw_' + k.replaceAll('.', '_') + ',' + n + ');').join('\n')}
     int32_t answer=0;
     int32_t trap=vy_call_${name}(s,seed,&answer);
     fwrite(&trap,4,1,stdout);
     fwrite(&answer,4,1,stdout);
     ${arrays.map(([k, n]) => 'fwrite(vy_buffer(s,"' + k + '",NULL),' + n + ',1,stdout);').join('\n')}
   }`,
     )
     .join('\n')}
 }
 vy_free(s);return ferror(stdin)||ferror(stdout);
}`
}

function checkNative(source, row, input, arrays, names, fields) {
  const wrapper = driver(arrays, names)
  const size = 8 + arrays.reduce((total, [, n]) => total + n, 0)
  const expectedBytes = size * names.length * modes.length
  function build(settings) {
    const path = join(directory, 'program.c'),
      bin = join(directory, 'program')
    const { code, manifest } = compileC(source, { library: true, ...settings })
    writeFileSync(path, code + wrapper)
    execFileSync('cc', [...nativeFlags, path, '-o', bin, '-lm'])
    const output = execFileSync(bin, [], { input, maxBuffer: expectedBytes + 1024 })
    assert.equal(output.length, expectedBytes)
    return { output, manifest }
  }
  const expected = build(plain),
    actual = build({})
  for (const [i, name] of names.entries()) {
    row.functions[name].native = labels(actual.manifest, name)
    for (const [j, mode] of modes.entries()) {
      const start = (j * names.length + i) * size
      differences(
        actual.output.subarray(start, start + size),
        expected.output.subarray(start, start + size),
        ['native', row.index, name, mode].join(' '),
        fields,
      )
      report.checks.native++
    }
  }
}

function check(index) {
  const shape = geometry(seed, index)
  const source = program(shape)
  const ref = load(source, plain),
    fast = load(source)
  const names = ref.manifest.functions.map(o => o.name)
  const replacements = Object.fromEntries(
    names.map((name, i) => [name, 'probe' + ((seed ^ Math.imul(i + 1, 0x9e3779b1)) >>> 0)]),
  )
  const renamed = load(source.replace(/pub fn (\w+)/g, (_, name) => 'pub fn ' + replacements[name]))
  const arrays = Object.entries(ref.arrays).map(([k, a]) => [k, a.byteLength])
  const row = { index, shape, source: hash(source), functions: {}, inputs: [] }
  const wasmLayout = layout(ref, false)
  const input = []
  for (const name of names) {
    const wasm = labels(fast.manifest, name)
    row.functions[name] = { wasm, traps: [] }
    assert.deepEqual(
      labels(renamed.manifest, replacements[name]),
      wasm,
      'labels after renaming ' + name,
    )
  }
  for (const [j, mode] of modes.entries()) {
    // Match every other input in the two NaN-sign cases, including arg.
    const turn = mode === 'canonical' ? modes.indexOf('special') : j
    const arg = (seed ^ Math.imul(index + 1, 65537) ^ Math.imul(turn + 1, 1234567)) | 0
    fill(ref, arg, shape, mode)
    const raw = arrays.map(([k]) => Buffer.from(bytes(ref.arrays[k])))
    const batch = Buffer.concat([bytes(Int32Array.of(arg)), ...raw])
    input.push(batch)
    row.inputs.push({ mode, arg, bytes: hash(batch) })
    for (const name of names) {
      for (const vm of [ref, fast, renamed])
        for (const [i, [k]] of arrays.entries()) raw[i].copy(bytes(vm.arrays[k]))
      const expected = invoke(ref, name, arg)
      if (expected === 'trap') {
        row.functions[name].traps.push(mode)
        report.checks.traps++
      }
      for (const vm of [fast, renamed]) {
        const actual = invoke(vm, vm === fast ? name : replacements[name], arg)
        const description = ['wasm', index, name, mode, vm === fast ? 'default' : 'renamed'].join(
          ' ',
        )
        assert.equal(actual, expected, description)
        differences(
          Buffer.from(vm.exports.memory.buffer),
          Buffer.from(ref.exports.memory.buffer),
          description,
          wasmLayout,
        )
        report.checks.wasm++
      }
    }
  }
  if (native) checkNative(source, row, Buffer.concat(input), arrays, names, layout(ref, true))
  report.shapes.push(row)
  console.log('checked', index, shape.n, shape.slots, hash(source))
}

try {
  for (let i = 0; i < (options.quick ? 2 : 6); i++) check(i)
  report.byteExact = report.differences.length === 0
  if (options.out)
    writeFileSync(options.out, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' })
  console.log(report.checks)
  if (!report.byteExact) {
    console.error(
      report.differences.length,
      'byte comparisons failed. First case',
      report.differences[0],
    )
    process.exitCode = 1
  }
} finally {
  rmSync(directory, { recursive: true, force: true })
}
