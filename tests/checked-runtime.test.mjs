import { test } from 'node:test'
import assert from 'node:assert/strict'
import { compile, instantiate, RuntimeFault } from '../src/index.mjs'
import { compileC } from '../src/native.mjs'
import { spawnSync } from 'node:child_process'

const from = source => [
  { name: 'helper.vey', source: source.split('// entry')[0] },
  { name: 'play.vey', source: source.split('// entry')[1] },
]
const program = from(`buffer values: int[4]
fn get(i: int) -> int = values[i]
// entrypub fn bump(i: int) -> int = i + 1
pub fn fetch(i: int) -> int = get(i)
pub fn cut(i: int) -> int = 42 / i
pub fn hash(i: int) -> int = i *% 16777619
pub fn fillAll(n: int) { values.fill(7, 0, n) }
pub fn ensure(i: int) { assert i > 0 }
pub fn decimal() -> bool = double(0.1) == 0.1f64`)

test('checked Wasm reports live operands in optimized, scalar and trace builds', () => {
  const original = compile(program).bytes
  for (const opts of [{}, { simd: false }, { optimize: false }, { debug: true }]) {
    const vm = instantiate(compile(program, { checked: true, ...opts }))
    const fault = (entry, arg, code, where) => {
      assert.throws(
        () => vm.call(entry, arg),
        error => {
          assert.ok(error instanceof RuntimeFault, String(error))
          assert.equal(error.code, code)
          for (const [key, value] of Object.entries(where)) assert.equal(error[key], value, key)
          return true
        },
      )
    }
    fault('bump', 2147483647, 'V3009', {
      file: 'play.vey',
      line: 1,
      left: 2147483647,
      right: 1,
      operation: 'add',
    })
    fault('fetch', -1, 'V3001', {
      file: 'helper.vey',
      line: 2,
      buffer: 'values',
      index: -1,
      length: 4,
    })
    fault('fetch', 4, 'V3001', { index: 4, length: 4 })
    fault('cut', 0, 'V3002', { left: 42, right: 0, line: 3 })
    fault('fillAll', 5, 'V3001', { length: 4, start: 0, end: 5 })
    fault('ensure', 0, 'V3003', { line: 6 })
    assert.equal(vm.call('fetch', 3), 0)
    assert.equal(vm.call('decimal'), true)
    assert.equal(vm.call('hash', 2147483647), Math.imul(2147483647, 16777619))
    assert.deepEqual(compile(program).bytes, original)
  }
  assert.throws(() => compile(program, { checked: 1 }), /boolean/)
  assert.equal(instantiate(compile(program)).call('bump', 2147483647), -2147483648)
  assert.match(compileC(program, { checked: true, entry: 'fetch' }).code, /vy_index/)
})

test('speculative forward inlining cannot leak an invalid fault ID', () => {
  const vm = instantiate(
    compile(
      `pub fn main(x: int) -> int = late(x)
fn late(x: int) -> int = x * 2`,
      { checked: true },
    ),
  )
  assert.throws(() => vm.call('main', 2000000000), { code: 'V3009', line: 2, operation: 'mul' })
})

test('compiler diagnostics survive reuse, two identical file names and CRLF', () => {
  const inputs = [0, 1].map(id => ({
    name: 'same.vey',
    source: '//🌿\r\nfn f' + id + '() -> int = bad' + id,
  }))
  assert.throws(
    () => compile(inputs),
    e => {
      assert.equal(e.related.length, 1)
      const issues = [e, ...e.related]
      assert.deepEqual(
        issues.map(x => x.line),
        [2, 2],
      )
      assert.deepEqual(
        issues.map(x => x.column),
        [18, 18],
      )
      assert.ok(issues[1].excerpt.endsWith('bad1'))
      assert.equal(issues[0].offset, issues[1].offset)
      return true
    },
  )
  assert.doesNotThrow(() => compile(program))
})

test('CLI run and test enable checks while keeping native builds opt-in', () => {
  function invoke(input, ...args) {
    const r = spawnSync(process.execPath, ['src/cli.mjs', ...args, '--json'], {
      encoding: 'utf8',
      input,
    })
    assert.equal(r.status, 1, r.stdout + r.stderr)
    return JSON.parse(r.stdout || r.stderr)
  }
  const add = 'pub fn main(i: int = 2147483647) -> int = i + 1'
  assert.equal(invoke(add, 'run', '-').code, 'V3009')
  const t = invoke(add + '\ntest "fails" { assert main() < 0 }', 'test', '-', '--both')
  assert.equal(t.records[0].code, 'V3009')
  const five = Array.from({ length: 5 }, (_, i) => 'fn f' + i + '() -> int = missing' + i).join(
    '\n',
  )
  assert.equal(invoke(five, 'check', '-').diagnostics.length, 5)
})

test('word buffers and debugger locals keep exact integers through the last bit', () => {
  const src = `buffer values: u64[2] = [9007199254740993, 18446744073709551615]
buffer signed: i64[1] = [-9223372036854775808]
buffer bits: u32[1] = [4294967295]
pub fn sum(n: int) -> int {
    let x = values[1]
    let y = signed[0]
    return int(x + u64(n))
}
pub fn divide(n: int) -> int = int(signed[0] / i64(n))`
  for (const debug of [false, true]) {
    const vm = instantiate(compile(src, { checked: true, debug }))
    assert.deepEqual([...vm.arrays.values], [9007199254740993n, 18446744073709551615n])
    assert.deepEqual([...vm.arrays.signed], [-9223372036854775808n])
    assert.equal(vm.arrays.bits[0], 4294967295)
    assert.throws(
      () => vm.call('sum', 1),
      error => {
        assert.equal(error.code, 'V3009')
        assert.equal(error.left, '18446744073709551615')
        assert.equal(error.right, '1')
        if (debug) assert.equal(error.locals.y, '-9223372036854775808')
        return true
      },
    )
    assert.throws(() => vm.call('divide', -1), {
      code: 'V3002',
      left: '-9223372036854775808',
      right: '-1',
    })
    assert.equal(vm.call('sum', 0), -1)
  }
})

test('the tests option checks integers unless a release comparison is explicit', () => {
  const text = 'pub fn plus(n:int) -> int = n + 1\ntest "overflow" { assert plus(2147483647) < 0 }'
  const checked = instantiate(compile(text, { tests: true }))
  assert.throws(() => checked.call('$test0'), { code: 'V3009', left: 2147483647, right: 1 })
  assert.doesNotThrow(() =>
    instantiate(compile(text, { tests: true, checked: false })).call('$test0'),
  )
  assert.equal(instantiate(compile(text)).call('plus', 2147483647), -2147483648)
})

test('field paths, tensor axes and damaged global tags survive checked and debug lowering', () => {
  const code = `field tiles[2] { x:int, y:int }
field cells[3] { x:int, y:int }
tensor board[4,5]
enum Phase {Idle, Play}
state current = Phase.Idle
pub fn fetch(n:int)->int = cells[n].y + tiles[n].x
pub fn read(n:int)->real = board[0,n]
pub fn ready()->bool = current == .Play`
  for (const options of [{ checked: true }, { debug: true }, { checked: true, optimize: false }]) {
    const vm = instantiate(compile(code, options))
    assert.throws(() => vm.call('fetch', 7), {
      code: 'V3001',
      buffer: 'cells.y',
      index: 7,
      length: 3,
    })
    assert.throws(() => vm.call('fetch', 2), {
      code: 'V3001',
      buffer: 'tiles.x',
      index: 2,
      length: 2,
    })
    assert.throws(() => vm.call('read', -1), {
      code: 'V3001',
      buffer: 'board axis 1',
      index: -1,
      length: 5,
    })
    vm.exports['current.tag'].value = -1
    assert.throws(() => vm.call('ready'), {
      code: 'V3001',
      buffer: 'current.tag',
      tag: -1,
      caseCount: 2,
    })
    vm.exports['current.tag'].value = 0
    assert.equal(vm.call('ready'), false)
    const simple = instantiate(compile('buffer y:int[1] pub fn read(i:int)->int = y[i]', options))
    assert.throws(() => simple.call('read', 9), { code: 'V3001', buffer: 'y', length: 1 })
  }
})
