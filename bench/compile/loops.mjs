// Check the small programs in the guide, then cross-link the same verified
// source for Linux and Windows. A second device runs each binary separately.
import assert from 'node:assert/strict'
import { execFileSync as exec } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync as read,
  writeFileSync as write,
} from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { load } from '../../src/index.mjs'
import { compileC } from '../../src/native.mjs'
import { verifyWindowsPE } from './windows.mjs'

const root = fileURLToPath(new URL('../..', import.meta.url))
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const guide = read(join(root, 'manual/compiler-loops.md'), 'utf8')
const programs = [...guide.matchAll(/^```veyra\n([\s\S]*?)^```/gm)].map(m => m[1])
assert.equal(programs.length, 7)
const extra = `
pub fn minimum(begin: int, end: int) -> int {
    let first = clamp(begin, 0, 16)
    let stop = clamp(end, 0, 16)
    var low = 2147483647
    for i in first..stop {
        low = min(low, rgb[3 * i])
    }
    return low
}
`
const source = programs.join('\n') + extra
const targets = [
  ['aarch64-linux-musl', 183, 'loops-linux-arm64'],
  ['x86_64-linux-musl', 62, 'loops-linux-x64'],
  ['aarch64-windows-gnu', 0xaa64, 'loops-arm64.exe'],
]

const history = process.argv.includes('--reference')
const previous = history ? await import('../../tests/reference/index.mjs') : null
const previousC = history ? await import('../../tests/reference/native.mjs') : null

function verifySource() {
  const profiles = [
    {},
    { optimize: false, simd: false },
    { optimize: 'size' },
    { debug: true, fuel: 100000 },
  ]
  let checked = 0
  for (const settings of profiles)
    for (const text of programs) {
      const vm = load(text, { tests: true, ...settings })
      assert.equal(vm.manifest.tests.length, 2)
      for (const t of vm.manifest.tests) {
        vm.call(t.name)
        checked++
      }
    }
  const vm = load(source)
  const native = compileC(source, { library: true })
  for (const name of ['proved-bounds', 'i32x4-reduction', 'i32x4-gather', 'i32x4-dynamic-range'])
    assert.ok(
      vm.manifest.optimizations.some(o => o.kind === name),
      name,
    )
  assert.ok(
    native.manifest.optimizations.some(o => o.kind === 'native-scalar-entry' && o.fn === 'pixels'),
  )
  if (history) {
    const baseline = previous.load(source)
    const historical = previousC.compileC(source, { library: true })
    assert.ok(historical.manifest.optimizations.some(o => o.kind === 'clipped-counter'))
    for (const name of [
      'i32x4-inputs',
      'f64x2-accumulate',
      'address-streams',
      'i32x4-reduction',
      'integer-series',
      'adjacent-loads',
      'symmetric-bounds',
    ])
      assert.ok(
        baseline.manifest.optimizations.some(o => o.kind === name),
        name,
      )
  }
  assert.equal(vm.call('redTotal', 1, 6), 30)
  assert.equal(vm.call('minimum', 2, 11), 4)
  return checked
}

// The signed limits, their immediate neighbours, both infinities and
// signalling NaNs have explicit bit patterns. No C cast sees a nonfinite
// or out-of-range value in the independent reference.
const harness = `
static int check_loops(void) {
    vy_state *s=vy_new();
    if(!s)return 1;
    int32_t out;
    int checked=0;
    for(int lo=-3;lo<=19;lo++) for(int hi=-3;hi<=19;hi++){
        int sum=0,lowest=INT32_MAX;
        for(int p=0;p<16;p++)if(p>=lo&&p<hi){
            sum+=2*p;
            if(2*p<lowest)lowest=2*p;
        }
        if(vy_call_redTotal(s,lo,hi,&out)||out!=sum)return 2;
        if(vy_call_minimum(s,lo,hi,&out)||out!=lowest)return 3;
        checked+=2;
    }
    for(int k=-8;k<=24;k++){
        if(vy_call_carry(s,k,&out)||out!=(k>3?4:3))return 4;
        if(vy_call_meter(s,k,&out)||out!=6*(1+(k>3?3:k<0?0:k)))return 5;
        if(vy_call_smoothPairs(s,k,&out)||out!=(k<=-2||k>=2?30:32))return 6;
        if(vy_call_tokens(s,k,&out)||out!=(k<=0?7:5))return 7;
        if(vy_call_lapScore(s,k,&out)||out!=(k>0?k*(k+2):0))return 8;
        checked+=5;
    }
    const uint64_t cases[]={
        0ULL,0x8000000000000000ULL,1ULL,0x8000000000000001ULL,
        0x7ff0000000000000ULL,0xfff0000000000000ULL,
        0x7ff8000000000000ULL,0xfff8000000000000ULL,
        0x7ff0000000000001ULL,0xfff0000000000001ULL,
        0x41dfffffffbfffffULL,0x41dfffffffc00000ULL,0x41dfffffffc00001ULL,
        0x41dfffffffffffffULL,0x41e0000000000000ULL,0x41e0000000000001ULL,
        0xc1dfffffffffffffULL,0xc1e0000000000000ULL,0xc1e0000000000001ULL
    };
    uint64_t seed=817;
    const unsigned n=(unsigned)(sizeof(cases)/sizeof(cases[0]));
    for(unsigned i=0;i<65536+n;i++){
        seed=seed*6364136223846793005ULL+1442695040888963407ULL;
        uint64_t word=i<n?cases[i]:seed;
        double x;
        memcpy(&x,&word,sizeof(x));
        int32_t want;
        if(isnan(x))want=0;
        else if(x>=2147483647.0)want=INT32_MAX;
        else if(x<=-2147483648.0)want=INT32_MIN;
        else want=(int32_t)trunc(x);
        if(vy_call_pixels(s,x,&out)||out!=want)return 9;
        checked++;
    }
    vy_free(s);
    printf("ok %d checks\\n",checked);
    return 0;
}
int main(void){return check_loops();}
`
function elf(bytes, machine) {
  assert.deepEqual([...bytes.subarray(0, 7)], [0x7f, 69, 76, 70, 2, 1, 1])
  assert.equal(bytes.readUInt16LE(16), 2)
  assert.equal(bytes.readUInt16LE(18), machine)
  const table = Number(bytes.readBigUInt64LE(32)),
    stride = bytes.readUInt16LE(54),
    count = bytes.readUInt16LE(56)
  let executable = false
  for (let i = 0; i < count; i++) {
    const header = table + i * stride
    const type = bytes.readUInt32LE(header)
    assert.ok(type !== 2 && type !== 3, 'Unexpected dynamic linkage')
    if (type === 1 && bytes.readUInt32LE(header + 4) & 1) executable = true
  }
  assert.ok(executable)
}

const scratch = join(root, '.tmp')
mkdirSync(scratch, { recursive: true })
const base = join(scratch, 'loop-probes')
const dir = existsSync(base) ? mkdtempSync(base + '-') : base
mkdirSync(dir, { recursive: true })
const args = process.argv.slice(2).filter(arg => arg !== '--reference')
const zig = args[0] ?? 'zig'
if (args.length > 1 || zig.startsWith('-'))
  throw Error('Use node bench/compile/loops.mjs [path-to-zig] [--reference]')
const report = {
  guideTests: verifySource(),
  source: sha(source),
  tools: exec(zig, ['version'], { encoding: 'utf8' }).trim(),
  binaries: [],
}
const common = ['-std=c11', '-ffp-contract=off', '-fno-math-errno']
const expected = 'ok 66778 checks'
const unit = join(dir, 'loops.c')
write(join(dir, 'examples.vey'), source)
for (const optimize of [false, true]) {
  const program = compileC(source, { library: true, optimize })
  const main = join(dir, optimize ? 'check-speed' : 'check-plain')
  write(unit, program.code + harness)
  exec('cc', [...common, optimize ? '-O3' : '-O0', unit, '-o', main, '-lm'], { stdio: 'inherit' })
  assert.equal(exec(main, [], { encoding: 'utf8' }).trim(), expected)
}
report.c = sha(read(unit))
report.stdout = expected
for (const [target, machine, name] of targets) {
  const output = join(dir, name)
  exec(
    zig,
    ['cc', '-target', target, '-static', '-s', '-O3', ...common, unit, '-lm', '-o', output],
    { stdio: 'inherit', timeout: 240000 },
  )
  const data = read(output)
  if (machine === 0xaa64) verifyWindowsPE(data, 'aarch64')
  else elf(data, machine)
  report.binaries.push({ name, target, bytes: data.length, sha256: sha(data) })
}
write(join(dir, 'expected.json'), JSON.stringify(report, null, 2) + '\n')
console.log('Verified local results and inspected target headers', report)
console.log('Run the three binaries on matching hosts. Each must print', expected, 'and exit 0.')
console.log('Files in', dir)
