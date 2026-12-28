import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import {
  LiveModule,
  LiveCallError,
  compile,
  instantiate,
  bigInteger,
  collection,
  Timeline,
} from '../src/index.mjs'
import { TickLoop } from '../packages/engine/runtime.mjs'

// A zero-initialised slot can be in use. No data-based scan can tell us
// whether a non-negative counter, a cursor or a stored ID names that slot.
function fleet(size) {
  return `state used=0
state tick=0
state speed=-0.0f64
state stopped=false
field ship[${size}] { x:real, id:int }
buffer tone: byte[${size}]
mask alive[${size}]
rng spawn = 71
big points[40] = 123n
ring last:int[2]
text label[] limit 1000
list track:int[] limit 50000
pub fn add(value:int) {
  ship[used].x = real(value)
  ship[used].id = value
  tone[used] = value
  alive[used] = value !=0
  used+=1
  tick+=1
  stopped=value==0
  if stopped { speed=10.0f64 }
  points+=7n
  last.push(spawn.next())
  label.append("雪")
  track.push(value)
}
pub fn read()->int=ship[used-1].id
pub fn fail() {
  tick+=1
  points+=71n
  label.set("error")
  track.reserve(50000)
  track.push(-99)
  last.push(spawn.next())
  tone[0]=255
  assert false
}`
}
function snapshot(vm) {
  const ring = collection(vm, 'last')
  const track = collection(vm, 'track')
  const label = collection(vm, 'label')
  return {
    globals: vm.manifest.globals
      .filter(g => g.name !== '$fuel')
      .map(g => [g.name, vm.exports[g.name].value]),
    columns: vm.manifest.arrays.map(a => [a.name, Array.from(vm.arrays[a.name])]),
    points: bigInteger(vm, 'points').value(),
    ring: [ring.length, ring.at(0), ring.at(-1)],
    label: [label.capacity, label.string()],
    track: [track.capacity, track.length, track.at(0), track.at(-1)],
  }
}
test('undo and a failed call restore all state together when a shared column grew', () => {
  for (const trigger of ['call', 'undo']) {
    const l = new LiveModule(fleet(1))
    assert.equal(l.undoInfo, null)
    assert.equal(l.lastRollback, null)
    l.call('add', 14)
    const retired = l.vm,
      expected = snapshot(l.vm)
    assert.equal(l.vm.exports.speed.value, -0)
    l.replace(fleet(3))
    assert.equal(l.undoInfo.state, 'before-edit')
    assert.deepEqual(
      l.undoInfo.resized.map(r => r.name),
      ['ship.x', 'ship.id', 'tone', 'alive'],
    )
    assert(Object.isFrozen(l.undoInfo.resized[0]))
    // An obsolete host handle must not corrupt the saved generation.
    retired.arrays['ship.id'][0] = -22
    retired.exports.tick.value = 99
    collection(retired, 'label').replace('from an old editor tab')
    l.call('add', 0)
    l.call('add', 0)
    assert.equal(l.vm.exports.used.value, 3)
    assert.equal(l.vm.arrays['ship.id'][2], 0)
    assert.equal(collection(l.vm, 'label').string(), '雪雪雪')
    assert.equal(collection(l.vm, 'label').capacity, 16)
    if (trigger === 'undo') assert.equal(l.undo(), true)
    else
      assert.throws(
        () => l.call('fail'),
        e => {
          assert(e instanceof LiveCallError)
          assert(e.cause instanceof WebAssembly.RuntimeError)
          assert(e.reverted && e.progressReverted)
          assert.equal(e.rollback, l.lastRollback)
          assert.match(e.message, /before the edit/)
          return true
        },
      )
    const event = l.lastRollback
    assert.deepEqual(JSON.parse(JSON.stringify(event)), event)
    assert.equal(event.trigger, trigger)
    assert.equal(event.state, 'before-edit')
    assert.equal(event.discardedCalls, 2)
    assert.equal(l.canUndo, false)
    assert.equal(l.undoInfo, null)
    assert.deepEqual(snapshot(l.vm), expected)
    assert.equal(l.call('read'), 14)
    assert.equal(l.undo(), false)
    assert.equal(l.lastRollback, event)
    l.replace(fleet(2))
    assert.equal(l.lastRollback, null)
  }
})
test('reordering and pure additions preserve compatible counters, storage capacity and progress', () => {
  for (const trigger of ['call', 'undo']) {
    const old = fleet(3)
    const l = new LiveModule(old)
    l.call('add', 14)
    const next = old
      .replace('state used=0', 'state extra=40 state used=0')
      .replace(
        'text label[] limit 1000\nlist track:int[] limit 50000',
        'list track:int[] limit 50000 text another[] limit 100 text label[] limit 1000',
      )
      .replace(
        'ring last:int[2]',
        'big second[300] = 1n buffer separate:double[2] ring last:int[2]',
      )
      .replace('points+=7n', 'points+=9n another.append("x")')
    l.replace(next)
    assert.deepEqual(l.undoInfo, { state: 'current', resized: [] })
    l.call('add', 31)
    l.call('add', 27)
    assert.equal(collection(l.vm, 'track').reserve(32771), true)
    assert.equal(collection(l.vm, 'another').string(), 'xx')
    const random = l.vm.exports.spawn.value
    if (trigger === 'undo') assert(l.undo())
    else
      assert.throws(
        () => l.call('fail'),
        e => e.reverted && !e.progressReverted,
      )
    assert.equal(l.lastRollback.trigger, trigger)
    assert.equal(l.lastRollback.discardedCalls, 0)
    assert.equal(l.lastRollback.state, 'current')
    assert.equal(l.vm.exports.spawn.value, random)
    assert.equal(l.vm.exports.used.value, 3)
    assert.equal(l.vm.exports.tick.value, 3)
    assert.equal(bigInteger(l.vm, 'points').value(), 148n)
    assert.equal(l.vm.exports.extra, undefined)
    assert.equal(l.vm.arrays.separate, undefined)
    assert.equal(collection(l.vm, 'label').string(), '雪雪雪')
    assert.equal(collection(l.vm, 'label').capacity, 16)
    assert.equal(collection(l.vm, 'track').capacity, 32771)
    const track = collection(l.vm, 'track')
    assert.deepEqual([track.length, track.at(0), track.at(1), track.at(2)], [3, 14, 31, 27])
    assert.equal(l.call('read'), 27)
  }
})
test('failed calls without a previous version restore the last valid dynamic layout', () => {
  const l = new LiveModule(fleet(1))
  l.call('add', 14)
  const before = snapshot(l.vm)
  assert.throws(
    () => l.call('fail'),
    e =>
      e instanceof LiveCallError &&
      !e.reverted &&
      !e.progressReverted &&
      e.rollback.state === 'before-call',
  )
  assert.deepEqual(snapshot(l.vm), before)
  assert.equal(l.call('read'), 14)
})
test('a mutable editor document list cannot rewrite the source of the active or saved module', () => {
  const units = [
    { name: 'values.vey', source: 'const N = 5' },
    { name: 'f.vey', source: 'pub fn f()->int=N' },
  ]
  const l = new LiveModule(units)
  units[0].source = 'const N = bad'
  assert.throws(() => l.replace(units))
  assert.equal(l.call('f'), 5)
  assert.equal(l.source[0].source, 'const N = 5')
  assert.throws(() => (l.source[0].source = 'changed'), TypeError)
  units[0].source = 'const N = 10'
  l.replace(units)
  units.reverse()
  assert.equal(l.call('f'), 10)
  assert.equal(l.source[0].source, 'const N = 10')
  l.undo()
  assert.equal(l.source[0].source, 'const N = 5')
  assert.equal(l.call('f'), 5)
})
test('a mistaken host call never rejects working code, but a failed validator does', () => {
  const src = 'state n=0 pub fn move(dx:int,v:int=1)->int{n+=dx*v return n}'
  const l = new LiveModule(src, {
    validate(vm) {
      if (vm.exports.n.value === 13) vm.call('move')
    },
  })
  l.replace(src.replace('=1', '=2'))
  for (const call of [
    () => l.call('unknown'),
    () => l.call('move'),
    () => l.call('move', undefined),
    () => l.call('move', 1, 2, 3),
    () => l.call('move', 1n),
  ]) {
    assert.throws(call, TypeError)
    assert(l.canUndo)
    assert.equal(l.lastRollback, null)
  }
  assert.equal(l.call('move', 5, undefined), 10)
  assert.throws(
    () => l.call('move', 3, 1),
    e => e.reverted && e.cause instanceof TypeError,
  )
  assert.equal(l.vm.exports.n.value, 10)
  assert.equal(l.call('move', 1), 11)
})
test('live hooks finish synchronously, including a rejected promise returned from an ordinary function', async () => {
  const source = 'state n=0 pub fn step(){n+=1}'
  for (const key of ['probe', 'validate'])
    assert.throws(() => new LiveModule(source, { [key]: async () => {} }), /synchronous/)
  assert.throws(
    () => new LiveModule(source, { probe: () => Promise.reject(Error('later')) }),
    /synchronous/,
  )
  assert.throws(
    () =>
      new LiveModule(source, {
        validate: function* () {
          throw Error('not a validator')
        },
      }),
    /synchronous/,
  )
  assert.throws(() => new LiveModule(source, { probe: async function* () {} }), /synchronous/)
  const l = new LiveModule(source, { validate: () => Promise.reject(Error('later')) })
  assert.throws(() => l.call('step'), /synchronous/)
  assert.equal(l.vm.exports.n.value, 0)
  await new Promise(resolve => setImmediate(resolve))
})
test('live interfaces retain kernels, charts, curve names and optional parameters', () => {
  const compute = read('examples/compute.vey', 'utf8')
  const chart = 'buffer x:real[6] view "Heat" = heatmap(x,2,3)'
  for (const [a, b] of [
    [compute, compute.replace('pub kernel fn', 'pub fn')],
    ['pub fn f(n:int=1){}', 'pub fn f(n:int){}'],
    [chart, chart.replace('2,3', '3,2')],
    [chart, chart.split('view')[0]],
    [chart, chart.replace('Heat', 'New')],
    [chart, chart.replace('heatmap(x,2,3)', 'plot(x)')],
    ['curve Lift {0s:0,1s:1}', ''],
  ]) {
    const l = new LiveModule(a, { maxBytes: 2 << 20 })
    assert.throws(() => l.replace(b), /Incompatible/)
    assert.equal(l.source, a)
  }
})
test('the JavaScript loader checks arity with or without the metadata section', () => {
  const source = 'pub fn main(units:int=3)->int=14*units pub fn ready()->bool=true'
  const stripped = instantiate(compile(source, { metadata: false }).bytes)
  for (const args of [[], [undefined], [2, 4]]) {
    assert.throws(() => stripped.call('main', ...args), /--metadata.*--strip/)
  }
  assert.throws(() => stripped.call('ready', 1), /Expected 0/)
  assert.equal(stripped.call('ready'), 1)
  assert.equal(stripped.call('main', 4), 56)
  const full = instantiate(compile(source).bytes)
  assert.equal(full.call('main'), 42)
  assert.equal(full.call('main', undefined), 42)
  assert.throws(() => full.call('main', 2, 3), /Too many/)
})
test('history reports changing snapshot widths and retained bytes across eviction, resize and rewind', () => {
  const vm = instantiate(compile('list q:int[] limit 1000'))
  const capacity = collection(vm, 'q')
  const h = new Timeline(vm, { steps: 10, maxBytes: 256 })
  const first = h.width
  assert.equal(h.effectiveCapacity, Math.min(h.capacity, Math.floor(h.maxBytes / first)))
  h.save()
  assert(capacity.reserve(8))
  assert.equal(h.width, first + 32)
  h.save()
  assert.equal(h.bytes, 2 * first + 32)
  assert.equal(h.effectiveCapacity, Math.floor(256 / (first + 32)))
  capacity.reserve(256)
  assert.equal(h.width, first + 1024)
  assert.equal(h.effectiveCapacity, 0)
  assert.throws(() => h.save(), /budget/)
  assert.equal(h.bytes, 2 * first + 32)
  assert.equal(h.rewind(), 1)
  assert.equal(h.bytes, first)
  assert.equal(h.width, first + 32)
  assert.equal(capacity.capacity, 8)
  for (let i = 0; i < 10; i++) h.save()
  assert.equal(h.bytes, h.width * h.length)
  assert.equal(h.length, h.effectiveCapacity)
  h.clear()
  assert.equal(h.bytes, 0)
  const fixed = new Timeline(instantiate(compile('state t=0')), { steps: 5 })
  fixed.save()
  fixed.save()
  assert.equal(fixed.width, 8)
  assert.equal(fixed.bytes, 16)
  assert.equal(fixed.effectiveCapacity, 5)
})
const rules = size => `state tick=0 state used=0 buffer slots:int[${size}]
pub fn advance(input:int)->int{
 tick+=1
 if input>=0 {slots[used]=input used+=1}
 if input==-2 {assert false}
 return slots[used-1]
}`
test('a simulation clock follows either the restored edit tick or the latest compatible state', () => {
  for (const trigger of ['call', 'undo'])
    for (const resized of [false, true]) {
      const loop = new TickLoop(rules(1), { init: null, interval: 2, historyTicks: 6 })
      assert.equal(loop.step(14), 14)
      loop.replace(rules(resized ? 2 : 1))
      assert.equal(loop.undoInfo.state, resized ? 'before-edit' : 'current')
      loop.step(resized ? 0 : -1)
      loop.step(-1)
      assert.equal(loop.tick, 3)
      if (trigger === 'call')
        assert.throws(
          () => loop.step(-2),
          e => e.reverted && e.progressReverted === resized,
        )
      else assert(loop.undo())
      assert.equal(loop.lastRollback.trigger, trigger)
      assert.equal(loop.lastRollback.discardedCalls, resized ? 2 : 0)
      const tick = resized ? 1 : 3
      assert.deepEqual(
        [loop.tick, loop.earliest, loop.latest, loop.vm.exports.tick.value],
        [tick, tick, tick, tick],
      )
      assert.equal(loop.replayable, false)
      assert.equal(loop.frameBytes, 20)
      assert.equal(loop.step(-1), 14)
      assert.equal(loop.tick, tick + 1)
      loop.reset()
      assert.equal(loop.lastRollback, null)
      assert.equal(loop.tick, 0)
      loop.dispose()
      assert.throws(() => loop.lastRollback, /disposed/)
    }
})
test('a failed replay validation can trigger rollback while seeking across a resized layout', () => {
  let refuse = false
  const loop = new TickLoop(rules(1), {
    init: null,
    interval: 3,
    historyTicks: 12,
    validate() {
      if (refuse) throw Error('replay rejected')
    },
  })
  loop.step(6)
  loop.replace(rules(3))
  loop.step(7)
  loop.step(8)
  refuse = true
  assert.throws(
    () => loop.seek(2),
    e => e.progressReverted && e.cause.message === 'replay rejected',
  )
  assert.deepEqual([loop.tick, loop.earliest, loop.latest], [1, 1, 1])
  refuse = false
  assert.equal(loop.step(-1), 6)
  loop.dispose()
  assert.throws(() => new TickLoop(rules(1), { init: null, probe: async () => {} }), /synchronous/)
})

test('a failed second reservation cannot leave an older generation partially migrated', () => {
  const text =
    'list first:int[] limit 50000 list second:int[] limit 50000 pub fn start(){first.push(12) second.push(13)}'
  const l = new LiveModule(text)
  l.call('start')
  l.replace(text)
  l.call('start')
  const second = l.vm.manifest.collections.find(c => c.name === 'second')
  assert.equal(collection(l.vm, 'first').reserve(20000), true)
  // Simulate a host breaking a private capacity. The first reserve has
  // already relocated its neighbouring region by the time the next fails.
  l.vm.exports[second.room].value = 50001
  assert(l.undo())
  assert.equal(l.lastRollback.state, 'before-edit')
  assert.match(l.lastRollback.transferError, /second/)
  assert.equal(l.lastRollback.discardedCalls, 1)
  for (const [name, value] of [
    ['first', 12],
    ['second', 13],
  ]) {
    const view = collection(l.vm, name)
    assert.deepEqual([view.length, view.capacity, view.at(0)], [1, 8, value])
  }
})
