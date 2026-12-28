import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync as read, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { compile, instantiate, load, format, LiveModule, Timeline } from '../src/index.mjs'
import { buildNative } from '../src/native-build.mjs'
import { references } from '../src/reference.mjs'
import { documentInfo } from '../src/language-service.mjs'

const source = `
rng loot = 42
rng wind = xorshift32(8333)
pub fn next() -> int = loot.next()
pub fn breeze() -> real = wind.real()
pub fn f() -> real = loot.real()
pub fn signed() -> real = loot.signed()
pub fn pick(lo: int, hi: int) -> int = loot.int(lo, hi)
pub fn die(n: int) -> int = loot.roll(n)
pub fn yes(p: real) -> bool = loot.chance(p)
pub fn stateOf() -> int = loot.state
pub fn restart(k: int) { loot.seed(k) }
`
// Deliberately use unsigned BigInt, not the compiler's signed i32 arithmetic.
function oracle(key) {
  let state = BigInt.asUintN(32, BigInt(key))
  return () => {
    state = BigInt.asUintN(32, state * 747796405n + 2891336453n)
    const word = BigInt.asUintN(32, (state ^ (state >> ((state >> 28n) + 4n))) * 277803737n)
    return Number(BigInt.asIntN(32, word ^ (word >> 22n)))
  }
}
test('PCG words, signed and unsigned real draws and independent streams replay exactly', () => {
  const v = load(source)
  assert.deepEqual(v.manifest.streams, [
    { name: 'loot', algorithm: 'pcg32', seed: 42 },
    { name: 'wind', algorithm: 'xorshift32', seed: 8333 },
  ])
  assert.equal(v.manifest.footprint.payload, 0)
  const small = compile('rng roll = 0 pub fn main()->int=roll.next()')
  assert.equal(small.manifest.footprint.globals, 4)
  assert.equal(small.manifest.memory, 0)
  for (const key of [0, 42, -1, 2147483647, -2147483648, 117]) {
    v.call('restart', key)
    const next = oracle(key)
    for (let i = 0; i < 512; i++) {
      assert.equal(v.call('next'), next())
      v.call('breeze')
      assert.equal(v.call('f'), (next() >>> 8) / 16777216)
      assert.equal(v.call('signed'), (next() >>> 8) / 8388608 - 1)
      assert.equal(v.call('yes', 0.125), (next() >>> 8) / 16777216 < 0.125)
    }
    const saved = v.call('stateOf')
    const following = v.call('next')
    v.call('restart', saved)
    assert.equal(v.call('next'), following)
  }
  let old = 8333
  const replay = load(source)
  for (let i = 0; i < 4096; i++) {
    old ^= old << 13
    old ^= old >>> 17
    old ^= old << 5
    assert.equal(replay.call('breeze'), (old >>> 8) / 16777216)
  }
})
test('integer sampling agrees with a separate reference across signed endpoints and retries', () => {
  const v = load(source)
  const next = oracle(42)
  for (const [lo, hi] of [
    [0, 1],
    [0, 6],
    [-6, -2],
    [-7, 1],
    [-2147483648, 2147483647],
    [-2147483648, 0],
    [-2147483648, 1],
    [3, 1073741830],
    [2147483646, 2147483647],
    [-2147483648, -2147483647],
  ]) {
    const w = hi - lo
    for (let i = 0; i < 800; i++) {
      let expected
      if (w >= 2147483648) {
        do expected = next()
        while (expected < lo || expected >= hi)
      } else {
        let r
        do r = next() >>> 1
        while (r < 2147483648 % w)
        expected = lo + (r % w)
      }
      assert.equal(v.call('pick', lo, hi), expected)
    }
  }
  assert.equal(v.call('die', 1), 1)
  for (let i = 0; i < 512; i++) assert.ok(v.call('die', 2147483647) > 0)
})
test('range diagnostics use the original call and preserve the stream in both modes', () => {
  for (const debug of [false, true]) {
    const artifact = compile(source, { debug, file: 'roller.vey' })
    const vm = instantiate(artifact.bytes)
    for (const args of [
      ['pick', 3, 3],
      ['die', 0],
      ['pick', 1, -2],
    ]) {
      assert.throws(
        () => vm.call(...args),
        err =>
          err.file === 'roller.vey' &&
          err.line === (args[0] === 'die' ? 9 : 8) &&
          err.stream === 'loot' &&
          err.code === 'V3006',
      )
      assert.equal(vm.call('stateOf'), 42)
    }
    assert.equal(vm.call('next'), oracle(42)())
  }
})
test('shuffle preserves every element and pick never changes a fixed buffer', () => {
  for (const kind of ['byte', 'int', 'bool', 'real', 'double']) {
    const vm = load(
      'rng bag = 37 buffer items:' +
        kind +
        '[81] pub fn shuffle() { bag.shuffle(items) } pub fn single()->' +
        (kind === 'byte' ? 'int' : kind) +
        '=bag.pick(items)',
    )
    const a = vm.arrays.items
    for (let i = 0; i < a.length; i++) a[i] = kind === 'bool' ? i % 2 : i
    const before = a.slice()
    vm.call('shuffle')
    const after = a.slice()
    assert.notDeepEqual(before, after)
    assert.deepEqual(before.sort(), after.slice().sort())
    for (let i = 0; i < 30; i++) assert.ok(after.includes(+vm.call('single')))
    assert.deepEqual(a, after)
  }
})
test('recorded streams can rewind and survive compatible live edits', () => {
  const vm = load(source)
  const history = new Timeline(vm, { steps: 5 })
  history.save()
  const values = [vm.call('next'), vm.call('breeze'), vm.call('pick', 1, 21)]
  history.rewind()
  assert.deepEqual([vm.call('next'), vm.call('breeze'), vm.call('pick', 1, 21)], values)
  const session = new LiveModule(source)
  const next = oracle(42)
  assert.equal(session.call('next'), next())
  session.replace(source.replace('loot = 42', 'loot = 0'))
  assert.equal(session.call('next'), next())
  assert.throws(
    () => session.replace(source.replace('loot = 42', 'loot = xorshift32(42)')),
    /random stream/,
  )
})
test('reject accidental state writes, local shadowing, seed errors, and private helper calls', () => {
  for (const code of [
    'rng t = 4.5',
    'rng t = xorshift32()',
    'rng t = xorshift32(true)',
    'rng t = 4 rng t = 6',
    'rng t = 1 pub fn bad(){ t.state=2 }',
    'rng t = 0 pub fn bad(){ t=3 }',
    'rng t = 2 pub fn bad(){ let t=1 }',
    'rng t = 2 pub fn bad()->int=t',
    'rng t = 2 pub fn bad(){ t.seed() }',
    'rng t = 2 pub fn bad(){ t.shuffle(2) }',
    'rng t = 2 pub fn bad(){ t.fake() }',
    'rng t = 2 pub fn bad(){ t.real() _rnd_op_0() }',
    'rng t = 2 buffer b:int[1] pub fn bad(){ let b=1 t.pick(b) }',
  ])
    assert.throws(
      () => compile(code),
      error => error.name === 'VeyraError',
      code,
    )
  const example = read('examples/dice.vey', 'utf8')
  const info = documentInfo(example)
  assert.equal(info.diagnostics.length, 0)
  const keys = [...references(example).values()].map(t => t.key)
  for (const k of [
    'rng',
    'rng.seed',
    'rng.roll',
    'rng.shuffle',
    'rng.chance',
    'rng.int',
    'rng.state',
  ])
    assert.ok(keys.includes(k), k)
  assert.equal(format(format(example)), format(example))
})
test(
  'C11 and WebAssembly produce the same deck and fail before invalid draws',
  { skip: !!spawnSync('cc', ['--version']).error },
  () => {
    const dir = mkdtempSync(tmpdir() + '/veyra-dice-')
    try {
      const path = dir + '/deck'
      const code = read('examples/dice.vey', 'utf8')
      buildNative(code, path)
      const vm = load(code)
      for (const key of [0, 1, -1, 92, 127, 254, 2147483647, -2147483648]) {
        const run = spawnSync(path, [String(key)], { encoding: 'utf8' })
        assert.equal(run.status, 0, run.stderr)
        assert.equal(Number(run.stdout), vm.call('main', key))
      }
      buildNative('rng deck = 0 pub fn main(n:int = 0)->int=deck.roll(n)', dir + '/bad')
      const run = spawnSync(dir + '/bad', [], { encoding: 'utf8' })
      assert.notEqual(run.status, 0)
      assert.match(run.stderr, /V3006 at line 1/)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  },
)
