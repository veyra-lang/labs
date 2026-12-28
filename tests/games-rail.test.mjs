import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { compile, instantiate } from '../src/index.mjs'

const source = read(new URL('../gallery/rail/sim.vey', import.meta.url), 'utf8')
const module = compile(source)
function shift(level, wait = true) {
  const { exports: e, arrays: a } = instantiate(module)
  e.init(level)
  if (!wait) e.hold()
  const get = k => e[k].value
  function ready() {
    for (const i of [0, 1]) {
      const next = e.nextTrain(i)
      if (next < 0) continue
      const goal = a['train.target'][next]
      if (get(i ? 'east' : 'west') !== +(goal === (i ? 2 : 0))) e.flip(i)
    }
  }
  function audit() {
    const riders = new Int32Array(18)
    const totals = [0, 0, 0, 0]
    for (let i = 0; i < get('seats'); i++) {
      const state = a['ticket.status'][i],
        ride = a['ticket.ride'][i]
      totals[state]++
      if (!state) {
        assert.ok(ride >= 0 && ride < 18)
        riders[ride]++
      } else assert.equal(ride, -1)
    }
    assert.deepEqual(riders, a['train.riders'])
    assert.equal(totals[1], get('waiting'))
    assert.equal(totals[2], get('home'))
    assert.equal(totals[3], get('lost'))
    assert.equal(
      totals.reduce((a, b) => a + b),
      get('seats'),
    )
    assert.equal(
      a['train.stopped'].reduce((a, b) => a + b),
      +(get('platform') !== -1),
    )
    for (let i = 1; i < 18; i++) {
      if (a['train.s'][i] >= 9 || !a['train.active'][i]) continue
      assert.ok(a['train.s'][i - 1] - a['train.s'][i] > 4.09)
    }
  }
  function run(guide = true) {
    e.start()
    for (let i = 0; i < 9000 && get('phase') === 1; i++) {
      if (guide) ready()
      e.tick(1 / 60)
      if (i % 30 === 0) audit()
      if (get('busyA')) assert.equal(e.flip(0), 0)
      if (get('busyB')) assert.equal(e.flip(1), 0)
    }
    audit()
  }
  return { e, a, get, run }
}
test('Last Train Home: all three shifts route the same ticket through its connecting service', () => {
  for (const [level, seats] of [192, 195, 193].entries()) {
    const s = shift(level)
    s.run()
    assert.equal(s.get('phase'), 2)
    assert.equal(s.get('home'), seats)
    assert.equal(s.get('delivered'), 18)
    assert.equal(s.get('waiting'), 0)
    assert.equal(s.get('connected'), 50)
    assert.equal(s.get('transfers'), 50)
    assert.ok(s.get('waitTime') > 0)
    if (level > 0) assert.ok(s.get('peakQueue') > 0)
    assert.equal(s.e.flip(0), 0)
    assert.equal(s.e.flip(1), 0)
    assert.equal(s.e.nextTrain(0), -1)
  }
})
test('Last Train Home: earlier departure saves time but leaves travellers behind', () => {
  const a = shift(2),
    b = shift(2, false)
  a.run()
  b.run()
  assert.ok(a.get('elapsed') > b.get('elapsed'))
  assert.ok(a.get('home') > b.get('home'))
  assert.ok(b.get('waiting') > 0)
  assert.equal(b.get('home') + b.get('waiting'), b.get('seats'))
  assert.equal(b.get('connected') + b.get('waiting'), b.get('transfers'))
})
test('Last Train Home: third wrong route freezes both switches and the platform', () => {
  const { e, get, run } = shift(0)
  run(false)
  const elapsed = get('elapsed')
  assert.equal(get('phase'), -1)
  assert.equal(get('misses'), 3)
  assert.ok(get('lost') > 0)
  assert.equal(e.flip(0), 0)
  assert.equal(e.flip(1), 0)
  e.hold()
  e.brake()
  e.start()
  e.tick(1)
  assert.equal(get('waitForAll'), 1)
  assert.equal(get('rescue'), 2)
  assert.equal(get('elapsed'), elapsed)
})
