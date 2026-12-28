import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { load } from '../src/index.mjs'
import { compileC } from '../src/native.mjs'

const count = 1 << 20
const width = 4096
const source = `buffer precise:double[${width}]
buffer single:real[${width}]
buffer a:int[${width}]
buffer b:int[${width}]
pub fn convert(){
  for i in 0..${width}{
    a[i]=int(precise[i])
    b[i]=int(single[i])
  }
}`
const saturate = n =>
  Number.isNaN(n) ? 0 : Math.min(2147483647, Math.max(-2147483648, Math.trunc(n))) | 0
function samples(Type) {
  const values = new Type(count)
  const words = new Uint32Array(values.buffer)
  let seed = 843671
  for (let i = 0; i < words.length; i++) {
    seed ^= seed << 13
    seed ^= seed >>> 17
    seed ^= seed << 5
    words[i] = seed
  }
  // Cover adjacent representable values on both sides of each boundary,
  // both zero signs, subnormals and both NaN classes in each precision.
  const bits = Type === Float64Array ? new BigUint64Array(values.buffer) : words
  const unit = Type === Float64Array ? 1n : 1
  const special = [0, -0, Infinity, -Infinity, NaN]
  for (const n of [1, 2, 2147483646, 2147483647, 2147483648, 2147483649])
    special.push(n, -n, n + 0.5, -n - 0.5)
  for (const [i, n] of special.entries()) {
    const k = i * 3
    values[k] = n
    bits[k + 1] = bits[k] + unit
    bits[k + 2] = bits[k] - unit
  }
  return values
}

function fixture() {
  const doubles = samples(Float64Array),
    singles = samples(Float32Array)
  const input = [],
    expected = []
  for (let base = 0; base < count; base += width) {
    for (const data of [doubles, singles]) {
      const row = data.subarray(base, base + width)
      input.push(Buffer.from(row.buffer, row.byteOffset, row.byteLength))
      const results = new Int32Array(width)
      for (let i = 0; i < width; i++) results[i] = saturate(row[i])
      expected.push(Buffer.from(results.buffer))
    }
  }
  return { doubles, singles, input: Buffer.concat(input), expected: Buffer.concat(expected) }
}
const data = fixture()

test('int conversion matches saturation and truncation for a million f32 and f64 bit patterns', () => {
  for (const options of [{ optimize: false, simd: false }, {}, { optimize: 'size' }]) {
    const vm = load(source, options)
    let offset = 0
    for (let i = 0; i < count; i += width) {
      vm.arrays.precise.set(data.doubles.subarray(i, i + width))
      vm.arrays.single.set(data.singles.subarray(i, i + width))
      vm.call('convert')
      for (const row of [vm.arrays.a, vm.arrays.b]) {
        const bytes = Buffer.from(row.buffer, row.byteOffset, row.byteLength)
        assert.ok(
          bytes.equals(data.expected.subarray(offset, offset + bytes.length)),
          'batch at ' + i,
        )
        offset += bytes.length
      }
    }
    assert.equal(offset, data.expected.length)
  }
})

const sanitizer = process.argv.indexOf('--sanitize')
const compiler = sanitizer === -1 ? 'cc' : process.argv[sanitizer + 1]
test(
  'C11 saturates before the cast in optimized and unoptimized builds',
  {
    skip: sanitizer === -1 && !!spawnSync(compiler, ['--version']).error,
  },
  () => {
    const dir = mkdtempSync(join(tmpdir(), 'veyra-trunc-'))
    const harness = `
#ifdef _WIN32
#include <io.h>
#include <fcntl.h>
#endif
int main(void){
#ifdef _WIN32
  if(_setmode(_fileno(stdin),_O_BINARY)<0||_setmode(_fileno(stdout),_O_BINARY)<0)return 9;
#endif
  vy_state *s=vy_new();
  if(!s)return 1;
  double *x=vy_buffer(s,"precise",NULL);
  float *y=vy_buffer(s,"single",NULL);
  int32_t *a=vy_buffer(s,"a",NULL), *b=vy_buffer(s,"b",NULL);
  for(unsigned i=0;i<${count / width};i++){
    if(fread(x,sizeof(*x),${width},stdin)!=${width})return 2;
    if(fread(y,sizeof(*y),${width},stdin)!=${width})return 3;
    if(vy_call_convert(s))return 4;
    if(fwrite(a,sizeof(*a),${width},stdout)!=${width})return 5;
    if(fwrite(b,sizeof(*b),${width},stdout)!=${width})return 6;
  }
  vy_free(s);
  return 0;
}
`
    try {
      for (const optimize of [false, true]) {
        const { code } = compileC(source, { library: true, optimize })
        const input = join(dir, 'convert.c'),
          output = join(dir, 'convert')
        writeFileSync(input, code + harness)
        const flags = [optimize ? '-O3' : '-O0', '-std=c11', '-ffp-contract=off', '-fno-math-errno']
        if (sanitizer >= 0)
          flags.push(
            '-g',
            '-fno-omit-frame-pointer',
            '-fsanitize=address,undefined,float-cast-overflow',
            '-fno-sanitize-recover=all',
          )
        execFileSync(compiler, [...flags, input, '-o', output, '-lm'])
        const result = execFileSync(output, [], {
          input: data.input,
          maxBuffer: data.expected.length + 4096,
        })
        assert.ok(result.equals(data.expected), 'optimize ' + optimize)
      }
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  },
)
