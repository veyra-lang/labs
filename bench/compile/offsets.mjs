// Compare all bit patterns, including the sign of zero. Input samples are
// finite. Each reference rounds after both the product and the sum.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'node:fs'
import { endianness } from 'node:os'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { compileC } from '../../src/native.mjs'
import { load } from '../../src/index.mjs'
import { offsetCases, foldedCases, supply } from './offset-cases.mjs'
import { prepareLoopTargets } from './loop-targets.mjs'

const option = key => process.argv.find(a => a.startsWith('--' + key + '='))?.slice(key.length + 3)
const cross = option('cross'),
  sanitize = process.argv.includes('--sanitize'),
  quick = process.argv.includes('--quick')
const historical = process.argv.includes('--reference')
const previous = historical ? await import('../../tests/reference/index.mjs') : null
const previousC = historical ? await import('../../tests/reference/native.mjs') : null
const cc = option('cc') ?? (sanitize ? 'clang' : 'cc')
if (cross && sanitize) throw Error('Use separate runs for cross compilation and sanitizers.')
if (endianness() !== 'LE') throw Error('These transcripts require a little-endian host.')
const dir = fileURLToPath(new URL('../../.tmp/', import.meta.url))
mkdirSync(dir, { recursive: true })
const cases = process.argv.includes('--folds') ? foldedCases(quick) : offsetCases(quick)
const lengths = { real: 0, double: 0 }
const bodies = [],
  checks = [],
  input = [],
  output = []
const count = quick ? 8 : 24
function bytes(view) {
  return Buffer.from(new Uint8Array(view.buffer, view.byteOffset, view.byteLength))
}
for (const [i, c] of cases.entries()) {
  const { source, reference, T, ty, kind } = c
  const vm = load(source)
  assert.ok(
    vm.manifest.optimizations.some(o => o.kind === kind),
    source,
  )
  assert.ok(vm.manifest.optimizations.some(o => o.kind === 'proved-bounds'))
  if (historical) assert.ok(previous.load(source).manifest.optimizations.some(o => o.kind === kind))
  const prefix = ty === 'real' ? 'r' : 'd'
  const { a, b, out } = vm.arrays
  lengths[ty] = Math.max(lengths[ty], a.length, b.length, out.length)
  const fn = source
    .slice(source.indexOf('pub fn'))
    .replace('run()', `sample${i}()`)
    .replace(/\b(a|b|out)\[/g, `${prefix}$1[`)
  bodies.push(fn)
  for (let n = 0; n < count; n++) {
    supply(a, n, 43 + i)
    supply(b, n, 37 - i)
    out.fill(-99)
    input.push(bytes(a), bytes(b), bytes(out))
    const sample = { a: a.slice(), b: b.slice(), out: out.slice() }
    const want = new T([reference(sample)])
    const got = new T([vm.call('run')])
    assert.deepEqual(bytes(got), bytes(want))
    for (const key of ['a', 'b', 'out']) assert.deepEqual(bytes(vm.arrays[key]), bytes(sample[key]))
    output.push(bytes(want), bytes(sample.a), bytes(sample.b), bytes(sample.out))
  }
  const transfer = method =>
    Object.entries(vm.arrays)
      .map(
        ([k, arr]) =>
          `        if(${method}(${prefix}${k},1,${arr.byteLength},${method === 'fread' ? 'stdin' : 'stdout'})!=${arr.byteLength}) return 2;`,
      )
      .join('\n')
  checks.push(`    for(int n=0;n<${count};n++){
        ${ty === 'real' ? 'float' : 'double'} value;
${transfer('fread')}
        if(vy_call_sample${i}(vm,&value)) return 3;
        if(fwrite(&value,sizeof value,1,stdout)!=1) return 4;
${transfer('fwrite')}
    }`)
}
const decl = [],
  link = []
for (const [prefix, ty] of [
  ['r', 'real'],
  ['d', 'double'],
]) {
  for (const name of ['a', 'b', 'out']) {
    const key = prefix + name
    decl.push(`buffer ${key}: ${ty}[${lengths[ty]}]`)
    link.push(`    void *${key} = vy_buffer(vm,"${key}",NULL);
    if(!${key})return 5;`)
  }
}
const source = [...decl, ...bodies].join('\n')
const native = compileC(source, { library: true })
const old = historical ? previousC.compileC(source, { library: true }) : null
for (const [i, c] of cases.entries()) {
  assert(
    native.manifest.optimizations.some(o => o.kind === c.kind && o.fn === 'sample' + i),
    'sample' + i,
  )
  assert(
    native.manifest.optimizations.some(o => o.kind === 'proved-bounds' && o.fn === 'sample' + i),
    'sample' + i,
  )
  if (historical)
    assert(
      old.manifest.optimizations.some(o => o.kind === c.kind && o.fn === 'sample' + i),
      'historical sample' + i,
    )
}
const c =
  native.code +
  `
#ifdef _WIN32
#include <io.h>
#include <fcntl.h>
#endif
int main(void) {
#ifdef _WIN32
    _setmode(_fileno(stdin), _O_BINARY);
    _setmode(_fileno(stdout), _O_BINARY);
#endif
    vy_state *vm=vy_new();
    if(!vm) return 1;
${link.join('\n')}
${checks.join('\n')}
    vy_free(vm);
    return fflush(stdout)!=0;
}
`
const fixture = { input: Buffer.concat(input), reference: Buffer.concat(output) }
const summary = { functions: cases.length, inputs: count, traps: 0 }
if (cross) prepareLoopTargets(dir, cross, source, c, fixture, summary)
else {
  const path = mkdtempSync(join(dir, 'offsets-'))
  try {
    const src = join(path, 'check.c'),
      bin = join(path, 'check')
    writeFileSync(src, c)
    const flags = sanitize
      ? [
          '-O2',
          '-g',
          '-fno-omit-frame-pointer',
          '-fsanitize=address,undefined,float-cast-overflow',
          '-fno-sanitize-recover=all',
        ]
      : ['-O3']
    execFileSync(
      cc,
      [...flags, '-std=c11', '-ffp-contract=off', '-fno-math-errno', src, '-lm', '-o', bin],
      { stdio: 'inherit', timeout: 120000 },
    )
    const actual = execFileSync(bin, [], {
      input: fixture.input,
      timeout: 45000,
      maxBuffer: fixture.reference.length * 2,
    })
    assert.equal(actual.length, fixture.reference.length)
    const at = actual.findIndex((byte, i) => fixture.reference[i] !== byte)
    assert.equal(at, -1, 'Unexpected byte at ' + at)
    console.log(JSON.stringify({ ...summary, sanitize, bytes: actual.length }))
  } finally {
    rmSync(path, { recursive: true, force: true })
  }
}
