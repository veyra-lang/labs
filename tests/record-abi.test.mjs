import { test } from 'node:test'
import assert from 'node:assert/strict'
import { compile, instantiate, LiveModule } from '../src/index.mjs'
import { compileC } from '../src/native.mjs'
import { declarations } from '../packages/typescript/bridge.mjs'

const source = `struct XY { x: real, y: double }
struct Ball { pos: XY, active: bool, hp: int }
struct Toggle { enabled: bool }
pub fn step(b: Ball, hits: int = 1) -> Ball =
    Ball(..b, pos: XY(..b.pos, x: b.pos.x + 0.5), hp: b.hp - hits)
pub fn echo(t: Toggle) -> Toggle = t
pub fn through(a: int, b: Ball, c: Ball, d: int = 0) -> int =
    a + b.hp + c.hp + d`

test('record exports preserve physical order, named leaves, defaults and bool normalization', () => {
  for (const options of [{}, { debug: true }, { checked: true }, { optimize: false }]) {
    const vm = instantiate(compile(source, options))
    const [step] = vm.manifest.functions
    assert.deepEqual(
      step.params.map(x => x.name),
      ['b.pos.x', 'b.pos.y', 'b.active', 'b.hp', 'hits'],
    )
    assert.equal(step.result, 'record')
    assert.deepEqual(
      step.results.map(x => x.name),
      ['pos.x', 'pos.y', 'active', 'hp'],
    )
    assert.deepEqual(vm.call('step', 1, 2, 55, 9), [1.5, 2, true, 8])
    assert.deepEqual(vm.call('echo', -9), [true])
    assert.deepEqual(vm.call('echo', 0), [false])
    assert.equal(vm.call('through', 10, 1, 2, 0, 9, 1, 2, 1, 8), 27)
    assert.throws(() => vm.call('step', 1, 2), /b\.active/)
    assert.deepEqual(vm.exports.step(1, 2, 4, 9, 1), [1.5, 2, 1, 8])
  }
  const { manifest, header } = compileC(source, { library: true })
  assert.equal(manifest.library.abi, 2)
  assert.match(header, /float \*out0, double \*out1, int32_t \*out2, int32_t \*out3/)
  assert.equal(compileC('pub fn f(x:int)->int=x', { library: true }).manifest.library.abi, 1)
  const types = declarations(manifest)
  assert.ok(types.includes('b$pos$x: number'))
  assert.ok(types.includes('=> [number, number, boolean, number]'))
  assert.ok(types.includes('=> [boolean]'))
})

test('live replacement rejects reordered result slots even with identical scalar types', () => {
  const before = 'struct P{x:int,y:int} pub fn f()->P=P(x:1,y:2)'
  const live = new LiveModule(before)
  live.replace(before.replace('x:1', 'x:7'))
  assert.deepEqual(live.call('f'), [7, 2])
  assert.throws(
    () => live.replace(before.replace('x:int,y:int', 'y:int,x:int')),
    /Incompatible function/,
  )
  assert.deepEqual(live.call('f'), [7, 2])
})

test('live transfers and automated reviews keep the meaning of saved case tags', async () => {
  const { review } = await import('../src/review.mjs')
  const code = `enum Phase { Ready, Done(points:int) }
state current = Phase.Ready
buffer history: Phase[2]
pub fn finish(n:int) { current=Phase.Done(n) history[0]=current }
pub fn score()->int=match current{.Done(n)=>n,.Ready=>0}`
  const live = new LiveModule(code)
  live.call('finish', 37)
  live.replace(code.replace('history[0]', 'history[1]'))
  assert.equal(live.call('score'), 37)
  const wrong = code.replace('Ready, Done(points:int)', 'Done(points:int), Ready')
  assert.throws(() => live.replace(wrong), /Incompatible enum Phase/)
  assert.equal(live.call('score'), 37)
  const report = review(code, wrong)
  assert.equal(report.phase, 'public interface')
  assert.ok(report.changes.some(c => c.kind === 'enums' && c.name === 'Phase'))
  const hidden = compile(
    'enum Private { Off, On } fn f()->Private=.Off pub fn main()->bool=f()==.Off',
  )
  assert.equal(hidden.manifest.enums, undefined)
})

test('a checked live edit restores state after integer overflow', () => {
  const live = new LiveModule('state n = 10 pub fn add(i:int)->int { n+=i return n }', {
    checked: true,
  })
  assert.equal(live.call('add', 2), 12)
  assert.throws(
    () => live.call('add', 2147483647),
    error => error.cause?.code === 'V3009',
  )
  assert.equal(live.call('add', 0), 12)
})

test('nested enum labels guard live reload even when all columns still have the same size', () => {
  const nested = `struct Place {x:int,y:int}
enum Gift {Empty, Parcel(place:Place)}
enum Event {Skip, Accept(gift:Gift)}
buffer history: Event[1]
pub fn give(x:int) { history[0]=.Accept(.Parcel(Place(x:x,y:10))) }
pub fn total()->int = match history[0] {
  .Accept(item) => match item { .Parcel(pos) => pos.x + pos.y, .Empty => 0 },
  .Skip => 0
}`
  const live = new LiveModule(nested)
  live.call('give', 7)
  live.replace(nested.replace('pos.x + pos.y', 'pos.x * pos.y'))
  assert.equal(live.call('total'), 70)
  const wrong = nested.replace('Empty, Parcel(place:Place)', 'Parcel(place:Place), Empty')
  assert.throws(() => live.replace(wrong), /Incompatible enum Gift/)
  assert.equal(live.call('total'), 70)
  for (const options of [{}, { debug: true }, { checked: true }, { optimize: false }]) {
    const vm = instantiate(compile(nested, options))
    const desc = vm.manifest.enums.find(e => e.name === 'Event').cases[1]
    assert.deepEqual(
      desc.payload.map(v => v.column),
      ['gift.tag', 'gift.place.x', 'gift.place.y'],
    )
    assert.equal(desc.payload[0].enum, 'Gift')
    vm.arrays['history.gift.tag'][0] = 100
    assert.equal(vm.call('total'), 0)
    vm.arrays['history.tag'][0] = 1
    if (options.debug || options.checked) {
      assert.throws(() => vm.call('total'), {
        code: 'V3001',
        buffer: 'history.gift.tag',
        tag: 100,
        caseCount: 2,
        message: 'Invalid enum tag 100 for history.gift.tag (2 cases).',
      })
    } else {
      assert.throws(() => vm.call('total'), WebAssembly.RuntimeError)
    }
    vm.call('give', 7)
    assert.equal(vm.call('total'), 17)
  }
})
