import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtempSync, rmSync, readFileSync as read } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { compile, format, load } from '../src/index.mjs'
import { buildNative } from '../src/native-build.mjs'
import { references } from '../src/reference.mjs'
import { documentInfo } from '../src/language-service.mjs'

const lift = read('examples/lift.vey', 'utf8')
test('curves have no cursor and agree on exact keys and on the way back', () => {
  for (const options of [{}, { debug: true }, { simd: false, optimize: false }, { fuel: 400 }]) {
    const vm = load(lift, options)
    assert.equal(vm.manifest.memory, 0)
    assert.equal(vm.manifest.curves[0].period, 2)
    for (const [t, h, v] of [
      [1, 2, 0],
      [0.25, 1, 6],
      [-0.25, 1, -6],
      [2, 0, 0],
      [2.25, 1, 6],
      [1.75, 1, -6],
      [0.5, 2, 0],
      [0.375, 1.6875, 4.5],
    ]) {
      assert.equal(vm.call('main', t), h)
      assert.equal(vm.call('Lift_velocity', t), v)
    }
  }
})
test('smooth, held and linear segments use their destination easing', () => {
  const text = `const span=2s
    curve Gap {0s:1, span:3 easeIn, 4s:5 easeOut, 6s:7 hold, 8s:9, 10s:11 smoother}
    pub fn main()->bool=Gap.duration==10s && Gap.period==10s && Gap.keys==6`
  const vm = load(text)
  assert.equal(vm.call('main'), true)
  for (const [at, value, speed] of [
    [-5, 1, 0],
    [0, 1, 0],
    [1, 1.5, 1],
    [2, 3, 2],
    [3, 4.5, 1],
    [4, 5, 0],
    [5.5, 5, 0],
    [6, 7, 1],
    [7, 8, 1],
    [9, 10, 1.875],
    [10, 11, 0],
    [11, 11, 0],
  ]) {
    assert.equal(vm.call('Gap_at', at), value)
    assert.equal(vm.call('Gap_velocity', at), speed)
  }
  assert.equal(format(text), format(format(text)))
})
test('curves reject malformed, unknown, nonconstant and rounded duplicate keys at the source', () => {
  for (const fragment of [
    'once {0s:1}',
    'loop {1s:2,2s:3}',
    'once {0s:5,1s:3,1.00000001s:2}',
    'once {0s:1 smooth,1s:2}',
    'loop {0s:0,1s:1 bad}',
    'automatic {0s:3,1s:4}',
    'loop {0s:1,r:2}',
    'once {0s:1,1s:true}',
    '{0s:1,1s:2} pub fn main()->int=A.unknown()',
    '{0s:1,1s:2} pub fn main(){ A.keys=4 }',
    '{0s:1,1s:2} pub fn main(A:real){}',
    '{0s:1,1s:2} pub fn A_at(x:int){}',
  ]) {
    assert.throws(() => compile('state r=1.0 curve A ' + fragment), SyntaxError, fragment)
  }
  const keys = n => Array.from({ length: n }, (_, i) => i + 's:' + i).join(',')
  const vm = load('curve Many loop {' + keys(256) + '}')
  assert.equal(vm.call('Many_at', -1), 254)
  assert.equal(vm.call('Many_at', 255), 0)
  assert.throws(() => compile('curve Many {' + keys(257) + '}'), /256/)
})
test('motion help is scoped to the curve declaration and methods', () => {
  const help = references(lift)
  for (const [term, key] of [
    ['curve', 'curve'],
    ['pingpong', 'curve.mode.pingpong'],
    ['smooth', 'curve.ease.smooth'],
    ['.at', 'curve.at'],
    ['.velocity', 'curve.velocity'],
  ]) {
    assert.equal(help.get(lift.indexOf(term) + Number(term.startsWith('.')))?.key, key)
  }
  const other = 'pub fn main()->int { let curve = 4 return curve }'
  assert.equal(load(other).call('main'), 4)
  assert.equal(references(other).has(other.indexOf('curve')), false)
  assert.equal(documentInfo(lift).diagnostics.length, 0)
})
test('one program samples signed times and repeated cycles on the native target', () => {
  const source =
    lift +
    `
    curve Sunset loop {0s:0,1s:1 smoother,2s:0 smoother}
    pub fn run(t:real)->real=Lift.at(t)+Lift.velocity(t)+Sunset.at(t)`
  const out = mkdtempSync(join(tmpdir(), 'veyra-motion-'))
  try {
    const path = join(out, 'motion')
    buildNative(source, path, { entry: 'run' })
    const vm = load(source)
    for (const t of [-5, -0.5, -0.25, 0, 0.25, 0.5, 1, 1.75, 2, 13.0625]) {
      const n = Number(execFileSync(path, [String(t)], { encoding: 'utf8' }))
      assert.ok(Math.abs(vm.call('run', t) - n) < 1e-6, String(t))
    }
  } finally {
    rmSync(out, { force: true, recursive: true })
  }
})
