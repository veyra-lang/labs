// Independent numerical checks for actual application sources and scalar arithmetic.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync as read, writeFileSync as write, rmSync } from 'node:fs'
import { tmpdir, endianness } from 'node:os'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { createCompiler } from '../../compiler/browser.mjs'
import { instantiate } from '../../src/index.mjs'

const { values: options } = parseArgs({
  options: {
    compiler: { type: 'string' },
    out: { type: 'string' },
    'all-bits': { type: 'boolean' },
  },
})
assert(options.out, 'Pass --out=report.json')
assert.equal(endianness(), 'LE', 'The C byte transport currently expects a little-endian host')
const binary = read(options.compiler ?? new URL('../../compiler/veyrac.wasm', import.meta.url))
const tool = createCompiler(binary)
const digest = v => createHash('sha256').update(v).digest('hex')
const bytes = a => Buffer.from(a.buffer, a.byteOffset, a.byteLength)
const i32 = n => bytes(Int32Array.of(n))
const flags = ['-O3', '-std=c11', '-ffp-contract=off', '-fno-math-errno']
const codes = [
  'finiteBits',
  'zeroSign',
  'infinity',
  'nanClass',
  'copyBits',
  'otherBytes',
  'trap',
  'result',
  'nanOperand',
]
const counts = () =>
  Object.fromEntries(
    [
      'comparisons',
      'comparedBytes',
      'positiveZeroValues',
      'negativeZeroValues',
      'positiveInfinityValues',
      'negativeInfinityValues',
      'nanValues',
      'finiteNonzeroValues',
      'nanSign',
      'nanPayload',
      ...codes,
    ].map(k => [k, 0]),
  )
const report = {
  version: 'numeric-observations-v1',
  contract: {
    status: 'Operational audit criteria. This file does not revise the language specification.',
    required: [
      'Exact finite result bits within a target',
      'Sign of zero and infinity',
      'NaN propagation',
      'Integer results, traps and observed writes',
      'Unchanged input and copied bits including NaN representation',
    ],
    diagnostic: [
      'Sign and payload selection among arithmetic NaNs, recorded even when both outputs are NaN',
    ],
    strict: !!options['all-bits'],
    reference:
      'The scalar build disables Veyra optimization and SIMD. The native C compiler remains optimized. A separate arithmetic oracle checks both builds.',
    evidence: [
      'tests/packed-rows.test.mjs',
      'tests/float-vectors.test.mjs',
      'tests/checked-scans.test.mjs',
    ],
  },
  compiler: digest(binary),
  host: {
    node: process.version,
    platform: process.platform,
    arch: process.arch,
    cc: execFileSync('cc', ['--version'], { encoding: 'utf8' }).split('\n')[0],
    flags,
  },
  driver: digest(read(new URL('./numeric-contract.mjs', import.meta.url))),
  programs: [],
  summary: counts(),
  invocations: 0,
  byComparison: {},
}
const variants = [{ optimize: false, simd: false }, {}]
const raw32 = [
  0, 0x80000000, 1, 0x80000001, 0x00800000, 0x80800000, 0x3f800000, 0xbf800000, 0x7f7fffff,
  0xff7fffff, 0x3f000000, 0xbf000000, 0x7f800000, 0xff800000, 0x7fc00000, 0xffc00000, 0x7fc00411,
  0xffc047ab, 0x7f800007, 0xff80000b,
]
const raw64 = [
  0n,
  0x8000000000000000n,
  1n,
  0x8000000000000001n,
  0x0010000000000000n,
  0x8010000000000000n,
  0x3ff0000000000000n,
  0xbff0000000000000n,
  0x7fefffffffffffffn,
  0xffefffffffffffffn,
  0x3fe0000000000000n,
  0xbfe0000000000000n,
  0x7ff0000000000000n,
  0xfff0000000000000n,
  0x7ff8000000000000n,
  0xfff8000000000000n,
  0x7ff8000000000411n,
  0xfff80000000047abn,
  0x7ff0000000000007n,
  0xfff000000000000bn,
]
const arithmetic = {
  plus: ['x + y', (x, y) => x + y],
  minus: ['x - y', (x, y) => x - y],
  product: ['x * y', (x, y) => x * y],
  quotient: ['x / y', (x, y) => x / y],
  smaller: ['min(x,y)', Math.min],
  larger: ['max(x,y)', Math.max],
  magnitude: ['abs(x)', Math.abs],
  radical: ['sqrt(x)', Math.sqrt],
}
function primitive(type) {
  return {
    id: 'arithmetic-' + type,
    fn: 'run',
    returns: true,
    oracle: true,
    readOnly: ['a', 'b', 'saved'],
    modes: ['cartesian'],
    source: [
      ...['a', 'b', 'saved', ...Object.keys(arithmetic)].map(
        k => 'buffer ' + k + ': ' + type + '[400]',
      ),
      'pub fn run() -> int {',
      '    for i in 0..400 {',
      '        let x = a[i]',
      '        let y = b[i]',
      '        saved[i] = x',
      ...Object.entries(arithmetic).map(([k, [expr]]) => '        ' + k + '[i] = ' + expr),
      '    }',
      '    return 400',
      '}',
    ].join('\n'),
  }
}
const normal = [
  'finite',
  'zeros',
  'subnormal',
  'extreme',
  'infinities',
  'quiet',
  'mixed',
  'signalling',
]
const real = (id, fn, config) => ({
  id,
  fn,
  file: 'examples/' + id + '.vey',
  modes: normal,
  ...config,
})
const cases = [
  primitive('real'),
  primitive('double'),
  real('stars', 'step', { args: [0.016] }),
  real('compute', 'advance', { args: [0.016] }),
  real('offsets', 'align', { returns: true, readOnly: ['axle', 'cabin'] }),
  real('prediction', 'step', {
    states: ['x', 'y', 'vx', 'vy'],
    args: [-0.25, 0.5],
    modes: [...normal, 'bad-infinity', 'bad-nan'],
  }),
]
function wordsOf(a) {
  const Wide = a instanceof Float64Array
  return new (Wide ? BigUint64Array : Uint32Array)(a.buffer, a.byteOffset, a.length)
}
const choices = {
  finite: [6, 7, 10, 11],
  zeros: [0, 1],
  subnormal: [0, 1, 2, 3, 4, 5],
  extreme: [8, 9, 10, 11, 6, 7],
  infinities: [0, 1, 6, 7, 12, 13],
  quiet: [0, 1, 6, 7, 14, 15],
  mixed: [6, 7, 14, 15, 16, 17],
  signalling: [0, 1, 14, 15, 18, 19],
}
function initialize(spec, descriptors, mode) {
  const arrays = {}
  for (const [j, { name, C, length, state }] of descriptors.entries()) {
    const a = (arrays[name] = new C(length))
    if (C !== Float32Array && C !== Float64Array) continue
    if (spec.oracle && name !== 'a' && name !== 'b') continue
    const w = wordsOf(a)
    const source = C === Float32Array ? raw32 : raw64
    const sample = choices[mode] ?? choices.finite
    for (let i = 0; i < length; i++) {
      const k = spec.oracle
        ? name === 'a'
          ? i % 20
          : Math.floor(i / 20)
        : sample[(i + j * 3) % sample.length]
      w[i] = source[k]
    }
    if (state && mode.startsWith('bad-')) a[0] = -0
  }
  const args =
    mode === 'bad-infinity' ? [Infinity, 0] : mode === 'bad-nan' ? [NaN, 0] : (spec.args ?? [])
  return { mode, arrays, args, expectedTrap: mode.startsWith('bad-') }
}
function descriptor(vm, spec) {
  return [
    ...Object.entries(vm.arrays).map(([name, a]) => ({ name, C: a.constructor, length: a.length })),
    ...(spec.states ?? []).map(name => ({ name, C: Float32Array, length: 1, state: true })),
  ]
}
function oracle(row) {
  const { a, b } = row.arrays,
    arrays = { a, b, saved: a.slice() }
  for (const [key, [, action]] of Object.entries(arithmetic)) {
    arrays[key] = new a.constructor(a.length)
    for (let i = 0; i < a.length; i++) arrays[key][i] = action(a[i], b[i])
  }
  return { status: 0, answer: 400, arrays }
}
function wasmCall(vm, spec, desc, row) {
  for (const { name, state } of desc) {
    if (state) vm.exports[name].value = row.arrays[name][0]
    else vm.arrays[name].set(row.arrays[name])
  }
  let answer = 0,
    status = 0
  try {
    answer = vm.exports[spec.fn](...row.args) ?? 0
  } catch (e) {
    if (!(e instanceof WebAssembly.RuntimeError)) throw e
    status = 1
  }
  const arrays = Object.fromEntries(
    desc.map(({ name, state }) => [
      name,
      state ? Float32Array.of(vm.exports[name].value) : vm.arrays[name].slice(),
    ]),
  )
  return { status, answer, arrays }
}
function cDriver(spec, desc) {
  const args = (spec.args ?? []).map((_, i) => 'arg' + i)
  const block = desc
    .map(({ name, state, C, length }, i) => {
      const n = length * C.BYTES_PER_ELEMENT
      return (
        'void *host_' +
        i +
        '=' +
        (state ? 'vy_global(ctx,"' + name + '")' : 'vy_buffer(ctx,"' + name + '",&size)') +
        ';if(!host_' +
        i +
        (state ? '' : '||size!=' + n) +
        '||fread(host_' +
        i +
        ',' +
        n +
        ',1,stdin)!=1)return 3;'
      )
    })
    .join('\n')
  const params = ['ctx', ...args, ...(spec.returns ? ['&answer'] : [])]
  return `
int main(void){
 vy_state *ctx=vy_new();
 if(!ctx)return 1;
 int32_t sequence;
 while(fread(&sequence,4,1,stdin)==1){
  vy_reset(ctx);
  size_t size=0;
  ${block}
  ${args.map(x => 'float ' + x + ';if(fread(&' + x + ',4,1,stdin)!=1)return 2;').join('\n')}
  int32_t answer=0;
  int32_t status=vy_call_${spec.fn}(${params.join(',')});
  if(fwrite(&status,4,1,stdout)!=1||fwrite(&answer,4,1,stdout)!=1)return 4;
  ${desc.map(({ length, C }, i) => 'if(fwrite(host_' + i + ',' + length * C.BYTES_PER_ELEMENT + ',1,stdout)!=1)return 5;').join('\n')}
 }
 vy_free(ctx);
 return ferror(stdin)||ferror(stdout);
}`
}
function native(path, spec, desc, rows, code) {
  const input = Buffer.concat(
    rows.flatMap(({ arrays, args }, j) => [
      i32(j),
      ...desc.map(({ name }) => bytes(arrays[name])),
      bytes(Float32Array.from(args)),
    ]),
  )
  const size = 8 + desc.reduce((s, d) => s + d.C.BYTES_PER_ELEMENT * d.length, 0)
  write(path + '.c', code + cDriver(spec, desc))
  execFileSync('cc', [...flags, path + '.c', '-o', path, '-lm'], { timeout: 60000 })
  const output = execFileSync(path, [], {
    input,
    maxBuffer: size * rows.length + 1024,
    timeout: 60000,
  })
  assert.equal(output.length, size * rows.length)
  return rows.map((row, j) => {
    let p = j * size
    const status = output.readInt32LE(p),
      answer = output.readInt32LE(p + 4)
    p += 8
    const arrays = {}
    for (const { name, C, length } of desc) {
      const value = (arrays[name] = new C(length))
      output.copy(bytes(value), 0, p, p + value.byteLength)
      p += value.byteLength
    }
    return { status, answer, arrays }
  })
}
function compare(spec, target, description, row, actual, expected) {
  const tally = counts(),
    examples = []
  tally.comparisons = 1
  const event = (kind, field, index, want, got) => {
    tally[kind]++
    if (!examples.some(e => e.kind === kind && e.field === field))
      examples.push({ kind, field, index, expected: want, observed: got })
  }
  if (actual.status !== expected.status || Boolean(actual.status) !== row.expectedTrap)
    event('trap', 'status', 0, expected.status, actual.status)
  if (!actual.status && actual.answer !== expected.answer)
    event('result', 'return', 0, expected.answer, actual.answer)
  for (const [name, wanted] of Object.entries(expected.arrays)) {
    const got = actual.arrays[name],
      a = bytes(got),
      b = bytes(wanted)
    assert.equal(a.length, b.length)
    tally.comparedBytes += a.length
    if (wanted instanceof Float32Array || wanted instanceof Float64Array) {
      for (let j = 0; j < wanted.length; j++) {
        const value = wanted[j]
        if (value === 0) {
          if (Object.is(value, -0)) tally.negativeZeroValues++
          else tally.positiveZeroValues++
        } else if (Number.isNaN(value)) tally.nanValues++
        else if (value === Infinity) tally.positiveInfinityValues++
        else if (value === -Infinity) tally.negativeInfinityValues++
        else tally.finiteNonzeroValues++
      }
    }
    if (a.equals(b)) continue
    if (!(wanted instanceof Float32Array || wanted instanceof Float64Array)) {
      for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) event('otherBytes', name, i, b[i], a[i])
      continue
    }
    const left = wordsOf(wanted),
      right = wordsOf(got)
    const width = wanted.BYTES_PER_ELEMENT * 2
    for (let i = 0; i < left.length; i++) {
      if (left[i] === right[i]) continue
      const x = wanted[i],
        y = got[i]
      const lb = BigInt(left[i]),
        rb = BigInt(right[i])
      const signedMask = 1n << BigInt(4 * width - 1)
      const hex = n => '0x' + n.toString(16).padStart(width, '0')
      let k
      if (spec.readOnly?.includes(name)) k = 'copyBits'
      else if (Number.isNaN(x) && Number.isNaN(y)) {
        k = 'nanOperand'
        const changed = lb ^ rb
        if (changed & signedMask) tally.nanSign++
        if (changed & (signedMask - 1n)) tally.nanPayload++
      } else if (Number.isNaN(x) || Number.isNaN(y)) k = 'nanClass'
      else if (!Number.isFinite(x) || !Number.isFinite(y)) k = 'infinity'
      else if (x === 0 && y === 0) k = 'zeroSign'
      else k = 'finiteBits'
      event(k, name, i, hex(lb), hex(rb))
    }
  }
  const bucket = (report.byComparison[target + '/' + description] ??= counts())
  for (const key of Object.keys(tally)) {
    report.summary[key] += tally[key]
    bucket[key] += tally[key]
  }
  return {
    target,
    comparison: description,
    mode: row.mode,
    expectedTrap: row.expectedTrap,
    actualStatus: actual.status,
    tally,
    examples,
  }
}

function evaluate(spec, dir) {
  const text = spec.file
    ? read(new URL('../../' + spec.file, import.meta.url), 'utf8')
    : spec.source
  const module = {
    id: spec.id,
    file: spec.file ?? null,
    sourceSHA256: digest(text),
    fn: spec.fn,
    checks: [],
    labels: {},
  }
  const code = variants.map(settings => tool.compile(text, { ...settings, metadata: true }).bytes)
  const info = descriptor(instantiate(code[0]), spec)
  const rows = spec.modes.map(mode => initialize(spec, info, mode))
  module.visible = info.map(({ name, length, C }) => ({ name, length, type: C.name }))
  module.inputs = rows.map(({ mode, arrays, args }) => ({
    mode,
    bytes: digest(
      Buffer.concat([...info.map(d => bytes(arrays[d.name])), bytes(Float32Array.from(args))]),
    ),
  }))
  const nativeRows = variants.map((settings, j) => {
    const emitted = tool.emitLibrary(text, settings)
    if (j === 1)
      module.labels.native = tool
        .copyManifest()
        .optimizations.filter(o => o.fn === spec.fn)
        .map(o => o.kind)
    return native(join(dir, spec.id + '-' + j), spec, info, rows, emitted.code)
  })
  module.labels.wasm = instantiate(code[1])
    .manifest.optimizations.filter(o => o.fn === spec.fn)
    .map(o => o.kind)
  for (const [i, row] of rows.entries()) {
    const wasm = code.map(bytes => wasmCall(instantiate(bytes), spec, info, row))
    const pair = nativeRows.map(r => r[i])
    for (const [target, versions] of [
      ['wasm', wasm],
      ['native', pair],
    ]) {
      module.checks.push(
        compare(spec, target, 'optimized-vs-scalar', row, versions[1], versions[0]),
      )
      if (spec.oracle) {
        const expected = oracle(row)
        module.checks.push(
          compare(spec, target, 'scalar-vs-arithmetic', row, versions[0], expected),
        )
        module.checks.push(
          compare(spec, target, 'optimized-vs-arithmetic', row, versions[1], expected),
        )
      } else if (spec.readOnly) {
        const expected = {
          ...versions[0],
          arrays: Object.fromEntries(spec.readOnly.map(name => [name, row.arrays[name]])),
        }
        module.checks.push(compare(spec, target, 'read-only-input', row, versions[1], expected))
      }
    }
    if (row.expectedTrap) {
      assert.equal(wasm[0].status, 1, 'Expected a WebAssembly trap')
      assert.equal(pair[0].status, 5, 'Expected assertion error 5')
      for (const [target, r] of [
        ['wasm', wasm],
        ['native', pair],
      ]) {
        const expected = { ...r[0], arrays: row.arrays }
        module.checks.push(compare(spec, target, 'trap-prefix', row, r[1], expected))
      }
    }
  }
  report.invocations += rows.length * 4
  report.programs.push(module)
  console.log(
    spec.id,
    module.checks.length,
    'comparisons',
    module.checks.filter(row => row.examples.length).length,
    'with differing bytes',
  )
}
const directory = mkdtempSync(join(tmpdir(), 'veyra-numeric-check-'))
try {
  for (const spec of cases) evaluate(spec, directory)
  const required = codes
    .filter(k => k !== 'nanOperand' || options['all-bits'])
    .reduce((n, k) => n + report.summary[k], 0)
  report.result = required
    ? 'failure'
    : report.summary.nanOperand
      ? 'numeric-pass-with-nan-bit-differences'
      : 'byte-exact-on-tested-cases'
  report.requiredDifferences = required
  write(options.out, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' })
  console.log(report.result, report.summary)
  if (required) process.exitCode = 1
} finally {
  rmSync(directory, { recursive: true, force: true })
}
