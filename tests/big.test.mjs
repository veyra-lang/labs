import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read, mkdtempSync, rmSync as remove } from 'node:fs'
import { spawnSync, execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import {
  load,
  compile,
  instantiate,
  bigInteger,
  collection,
  Timeline,
  LiveModule,
  format,
} from '../src/index.mjs'
import { buildNative } from '../src/native-build.mjs'
const source = `
big a[400]
big b[400]
big target[800]
text caption[] limit 801
pub fn sum() { target = a + b }
pub fn sub() { target = a - b }
pub fn times() { target = a * b }
pub fn divide() { target = a / b }
pub fn rest() { target = a % b }
pub fn compare() -> int = a.compare(b)
pub fn negative() -> bool = target.negative
pub fn copy() -> bool = target.writeTo(caption)
pub fn reverse() { target = -a }
pub fn square() { a *= a }
pub fn digit(i:int) -> int = target.digit(i)
pub fn scaled(k:int) { target = k * a }
pub fn cycle() { a *= b a /= b }
`
let s = 8101
function sample(n) {
  let a = ''
  for (let i = 0; i < n; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) | 0
    a += (s >>> 8) % 10
  }
  return BigInt(a) * (s < 0 ? -1n : 1n)
}
test('signed arithmetic on decimal arrays agrees digit-for-digit with the host for mixed magnitudes', () => {
  const v = load(source)
  const a = bigInteger(v, 'a'),
    b = bigInteger(v, 'b'),
    z = bigInteger(v, 'target')
  const operations = {
    sum: (x, y) => x + y,
    sub: (x, y) => x - y,
    times: (x, y) => x * y,
    divide: (x, y) => x / y,
    rest: (x, y) => x % y,
  }
  const values = [0n, 1n, 10n, 10000n, -1n, 9999n, -2147483648n, 4294967295n, 99999999999999999n]
  let count = 0
  function check(x, y) {
    a.replace(x)
    b.replace(y)
    for (const [op, calc] of Object.entries(operations)) {
      if (!y && ['rest', 'divide'].includes(op)) continue
      v.call(op)
      const expected = calc(x, y)
      assert.equal(z.value(), expected, op + ' on ' + x + ' and ' + y)
      assert.equal(v.call('negative'), expected < 0n)
      assert.equal(v.call('digit', 0), Number((expected < 0n ? -expected : expected) % 10n))
      assert.equal(v.call('digit', 900), -1)
      count++
    }
    assert.equal(v.call('compare'), x < y ? -1 : x === y ? 0 : 1)
    assert.equal(v.call('copy'), true)
    assert.equal(collection(v, 'caption').string(), z.string())
    v.call('reverse')
    assert.equal(z.value(), -x)
    v.call('scaled', -2147483648)
    assert.equal(z.value(), -2147483648n * x)
    assert.equal(b.value(), y)
  }
  for (const x of values) for (const y of values) check(x, y)
  for (let i = 0; i < 512; i++) check(sample(1 + ((i * 37) % 400)), sample(1 + ((i * 13) % 399)))
  assert.ok(count > 2900)
})
test('input, output and in-place operations are independent of floating point precision', () => {
  const input = `big netWorth[65] = -9_007_199_254_740_993n
 big value[65] = 45n
 pub fn main()->bool {
   value = netWorth
   netWorth.negate()
   netWorth += value
   value *= value
   return netWorth == 0 && value > 0 && value != 243
 }`
  const v = instantiate(compile(input).bytes)
  assert.equal(bigInteger(v, 'netWorth').value(), -9007199254740993n)
  assert.equal(v.call('main'), true)
  assert.equal(bigInteger(v, 'value').value(), 9007199254740993n ** 2n)
  assert.equal(bigInteger(v, 'netWorth').string(), '0')
  assert.equal(format(format(input)), format(input))
  const x = bigInteger(v, 'netWorth')
  assert.throws(() => x.replace(42))
  assert.throws(() => x.replace('1'.repeat(66)))
  x.replace('-00000')
  assert.equal(x.value(), 0n)
})
test('a failed store or a zero divisor never commits a partial result', () => {
  for (const debug of [false, true]) {
    const vm = load(
      'big x[4]=9999n text msg[3] pub fn a(){x+=1} pub fn b(){x%=0} pub fn c()->bool= x.tryMul(2) || x.tryDiv(0) || x.trySet("12345") || x.writeTo(msg)',
      { debug },
    )
    const value = bigInteger(vm, 'x')
    for (const fn of ['a', 'b'])
      assert.throws(
        () => vm.call(fn),
        e => e.code === 'V3007' && e.big === 'x',
      )
    assert.equal(vm.call('c'), false)
    assert.equal(value.value(), 9999n)
    assert.equal(collection(vm, 'msg').length, 0)
  }
  for (const input of [
    'big a[0]',
    'big a[6]=1000000n',
    'big a[5] = 3.2',
    'big a[6] = 3.4n',
    'big b[5] pub fn f(){b = "---1"}',
    'big a[22] pub fn main()->int=a',
    'big a[30] pub fn f(){_wide_data[0] = 1}',
  ])
    assert.throws(() => compile(input), input)
})
test('metering, rewind and code replacement preserve the active digit bank', () => {
  const src = 'big count[70] = 101n pub fn main() {count*=123456789123456789n}'
  const vm = load(src, { fuel: 10000 }),
    history = new Timeline(vm)
  const n = bigInteger(vm, 'count')
  history.save()
  vm.call('main')
  assert.equal(n.value(), 101n * 123456789123456789n)
  assert.equal(history.rewind(), 1)
  assert.equal(n.value(), 101n)
  for (let budget = 1; budget < 95; budget++) {
    n.replace(101n)
    vm.exports.$fuel.value = budget
    try {
      vm.call('main')
      assert.equal(n.value(), 101n * 123456789123456789n)
    } catch (error) {
      assert.ok(error instanceof WebAssembly.RuntimeError)
      assert.equal(n.value(), 101n)
    }
  }
  const live = new LiveModule(src)
  live.call('main')
  live.replace(src.replace('123456789123456789n', '2n'))
  live.call('main')
  assert.equal(bigInteger(live.vm, 'count').value(), 202n * 123456789123456789n)
  assert.throws(() => live.replace(src.replace('[70]', '[71]')), /big integer|buffer/)
})
test('1,000 factorial contains exactly 2,568 digits including 249 terminal zeroes', () => {
  const src = read('examples/factorial.vey', 'utf8')
  let expected = 1n
  for (let i = 2n; i <= 1000n; i++) expected *= i
  const v = load(src)
  assert.equal(v.call('main'), 2568)
  const result = bigInteger(v, 'product').string()
  assert.equal(result, expected.toString())
  assert.equal(result.match(/0+$/)[0].length, 249)
  const cli = execFileSync(
    process.execPath,
    ['src/cli.mjs', 'run', 'examples/factorial.vey', '--show', 'product', '--json'],
    { encoding: 'utf8' },
  )
  assert.equal(JSON.parse(cli).result, result)
})
test(
  'native C11 prints complete signed integers with correct rounding and status codes',
  { skip: !!spawnSync('cc', ['--version']).error },
  () => {
    const dir = mkdtempSync(join(tmpdir(), 'veyra-decimal-'))
    try {
      const program = `big total[120]= -3141592653589793238462643383279502884197169n
 big factor[61]=1125874529371n
 pub fn main(n:int=1){ total *= factor total %= 100000000000000000003n total /= n }`
      const path = join(dir, 'native')
      buildNative(program, path, { show: 'total' })
      for (const k of [-12, 1, 7, -2147483648]) {
        const result = execFileSync(path, [String(k)], { encoding: 'utf8' })
        const expected =
          ((-3141592653589793238462643383279502884197169n * 1125874529371n) %
            100000000000000000003n) /
          BigInt(k)
        assert.equal(result.trim(), expected.toString())
      }
      const fail = spawnSync(path, ['0'], { encoding: 'utf8' })
      assert.equal(fail.status, 1)
      assert.match(fail.stderr, /V3007/)
    } finally {
      remove(dir, { recursive: true, force: true })
    }
  },
)
