// Check measurements rather than just the number shown in the hero.
// This also exercises veyrac without the JavaScript compiler as a fallback.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { compile, instantiate, load } from '../src/index.mjs'
import { createCompiler } from '../compiler/browser.mjs'
import { recordTrace } from '../src/trace.mjs'
import { displaySource } from '../tools/style.mjs'
const source = read('examples/pilot.vey', 'utf8')
const art = read('web/site/pilot-art.vey', 'utf8')
const standalone = createCompiler(read('compiler/veyrac.wasm'))
const direct = text => instantiate(standalone.compile(text, { metadata: true }).bytes)
const make = () => load(source)
const pressed = 1073741823
const held = Array(6).fill(pressed)
const idle = Array(6).fill(0)
const ordinary = [770684591, 514682288, 162978815, 605032704, 705725440, 78292319]
const race = [264177663, 1007649264, 545001345, 132185103, 0, 0]
const observe = vm =>
  Object.fromEntries(
    [
      'completed',
      'replayScore',
      'pilotScore',
      'winner',
      'updates',
      'captured',
      'lifted',
      'pilotGap',
      'humanGap',
      'missing',
    ].map(k => [k, vm.exports[k].value]),
  )
const columns = [
  'flight.manual',
  'flight.repeated',
  'flight.pilot',
  'flight.testWind',
  'flight.lessonWind',
  'gate.y',
  'gate.manual',
  'gate.trained',
  'gate.repeatMove',
  'error',
  'Pilot_weights',
  'Pilot_bias',
]
const snapshot = vm => Object.fromEntries(columns.map(k => [k, vm.arrays[k].slice()]))

test('pilot, independent compiler, unoptimised Wasm and browser lesson agree', () => {
  const builds = [
    make(),
    instantiate(compile(source, { optimize: false })),
    direct(source),
    load(displaySource(source)),
  ]
  for (const vm of builds) {
    assert.equal(vm.manifest.views.length, 6)
    assert.equal(vm.manifest.footprint.pages, 1)
  }
  for (const [entry, args] of [
    ['main', []],
    ['main', [1, 2, 35, 0]],
    ['main', [1, 1, 0, 0]],
    ['main', [1, 1, 35, 1, ...ordinary]],
    ['main', [999, 999, 70, 2, ...ordinary, ...idle]],
    ['duel', [1, 1, 35, 0, ...race]],
    ['duel', [76, 12, 10, 2, ...race, ...held, ...idle]],
  ]) {
    const [a, ...others] = builds
    const expected = a.call(entry, ...args)
    for (const vm of others) {
      assert.equal(vm.call(entry, ...args), expected)
      assert.deepEqual(observe(vm), observe(a))
      assert.deepEqual(snapshot(vm), snapshot(a))
    }
  }
})
test('actual controls train a response model and unseen weather never changes its weights', () => {
  const vm = make()
  assert.equal(vm.call('main'), 6)
  assert.equal(vm.exports.replayScore.value, 2)
  const base = snapshot(vm)
  const tape = vm.arrays.tape.slice(0, 6)
  assert.equal(vm.call('main', 1, 1, 35, 1, ...tape), 6)
  assert.deepEqual(snapshot(vm), base)
  assert.equal(vm.exports.tutor.value, 0)
  const learned = vm.arrays.Pilot_weights.slice()
  const scores = new Set()
  for (let trial = 1; trial <= 16; trial++) {
    scores.add(vm.call('main', 1, trial, 35, 1, ...tape))
    assert.deepEqual(vm.arrays.Pilot_weights, learned)
    assert.deepEqual(vm.arrays['flight.lessonWind'], base['flight.lessonWind'])
    assert.notDeepEqual(vm.arrays['flight.testWind'], base['flight.lessonWind'])
    assert.ok(vm.arrays.error[12] < vm.arrays.error[0] / 10)
  }
  assert.ok(scores.size > 1)
  assert.equal(vm.call('main', 1, 1, 0, 1, ...tape), 0)
  assert.notDeepEqual(vm.arrays.Pilot_weights, learned)
  assert.equal(vm.arrays.error[12], vm.arrays.error[0])
  assert.deepEqual(vm.arrays['flight.repeated'], base['flight.repeated'])
  assert.notDeepEqual(vm.arrays['flight.pilot'], base['flight.pilot'])
})
function until(vm, phase, hold = () => false) {
  const e = vm.exports
  let frames = 0
  while (e.phase.value !== phase && frames < 2000) {
    const dt = [1 / 30, 1 / 60, 1 / 120, 0.03][frames % 4]
    e.advance(dt, hold(e.tick.value))
    frames++
  }
  assert.equal(e.phase.value, phase)
}
function practice(vm, shouldLift) {
  vm.exports.fly(false)
  until(vm, 2, shouldLift)
  return Array.from(vm.arrays.current)
}
test('distinct attempts stay separate and the third drops only the oldest', () => {
  const vm = make(),
    e = vm.exports
  e.reset(3)
  assert.deepEqual(
    practice(vm, () => true),
    held,
  )
  e.train()
  until(vm, 5)
  assert.equal(e.pilotScore.value, 0)
  assert.equal(e.missing.value, -1)
  assert.deepEqual(
    practice(vm, () => false),
    idle,
  )
  assert.equal(e.missing.value, 0)
  e.train()
  until(vm, 5)
  assert.equal(e.updates.value, 4320)
  assert.deepEqual(Array.from(vm.arrays.tape), [...held, ...idle])
  const final = practice(vm, t => t % 22 < 11)
  e.train()
  until(vm, 5)
  assert.deepEqual(Array.from(vm.arrays.tape), [...idle, ...final])
  assert.equal(e.captured.value, 360)
  const restored = make()
  restored.call('main', 3, 1, 35, 2, ...idle, ...final)
  assert.deepEqual(observe(restored), observe(vm))
  assert.deepEqual(snapshot(restored), snapshot(vm))
})
test('pause, button taps, cancelling and replaying a race preserve its original training samples', () => {
  const vm = make(),
    e = vm.exports
  e.reset(17)
  e.fly(true)
  until(vm, 5)
  const model = vm.arrays.Pilot_weights.slice()
  const pilot = vm.arrays['flight.pilot'].slice()
  const baseline = snapshot(vm)
  e.lineUp()
  assert.ok(e.waiting.value)
  e.advance(0.125, true)
  assert.equal(e.tick.value, 0)
  e.cancelRace()
  assert.deepEqual(snapshot(vm), baseline)
  e.lineUp()
  e.press()
  e.advance(1 / 24, false)
  assert.equal(vm.arrays.raceButtons[0], 1)
  e.pause(true)
  e.advance(1.0, true)
  assert.equal(e.tick.value, 1)
  e.pause(false)
  until(vm, 5, t => t % 29 > 13)
  const finished = snapshot(vm)
  const score = observe(vm)
  assert.deepEqual(vm.arrays.Pilot_weights, model)
  assert.deepEqual(vm.arrays['flight.pilot'], pilot)
  assert.notDeepEqual(vm.arrays['flight.repeated'], baseline['flight.repeated'])
  e.lineUp()
  e.cancelRace()
  assert.deepEqual(snapshot(vm), finished)
  e.retest(false)
  until(vm, 5, () => true)
  assert.deepEqual(snapshot(vm), finished)
  const again = make()
  const args = [17, 1, 35, 0, ...vm.arrays.raceButtons]
  assert.equal(again.call('duel', ...args), score.replayScore)
  assert.deepEqual(snapshot(again), finished)
  assert.deepEqual(observe(again), score)
  const trace = recordTrace(source, {
    entry: 'duel',
    args: args.map(String),
    maxBytes: 16 * 1024 * 1024,
  })
  assert.ok(trace.ok)
  assert.equal(trace.result, score.replayScore)
})
test('roles switch in a race, and the camera and both landscape caches stay bounded', () => {
  const vm = make()
  const render = direct(art),
    reference = load(art)
  assert.equal(render.call('main'), reference.call('main'))
  assert.ok(render.manifest.footprint.pages <= 8)
  for (let course = 1; course <= 999; course += 17) {
    for (const layer of [0, 1]) {
      const n = render.call('landscape', course, layer)
      assert.equal(n, reference.call('landscape', course, layer))
      assert.ok(n > 0 && n < 8192)
      assert.equal(render.exports.clipped.value, 0)
    }
  }
  for (const mode of [0, 1, 2, 3, 4, 5]) {
    vm.call('main', 1, 2)
    for (const field of Object.keys(render.arrays).filter(
      k => k.startsWith('gate.') || k.startsWith('flight.'),
    )) {
      render.arrays[field].set(vm.arrays[field])
    }
    for (const [w, pixels] of [
      [540, 268],
      [858, 307],
      [950, 650],
      [1150, 1440],
    ]) {
      for (const tick of [0, 0.9, 1, 29.3, 30.01, 123, 179.75, 180]) {
        for (const duel of [false, true]) {
          const n = render.call('paint', w, mode, tick, 1.3, 0.7, false, duel, pixels)
          assert.ok(n > 0 && n < 8192)
          assert.equal(render.exports.clipped.value, 0)
          for (const axis of ['ax', 'ay', 'bx', 'by', 'cx', 'cy', 'dx', 'dy']) {
            const values = render.arrays['ink.' + axis].subarray(0, n)
            assert.ok(values.every(Number.isFinite))
          }
        }
      }
    }
  }
})
