import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { compile, instantiate } from '../src/index.mjs'

const source = read(new URL('../gallery/radio/sim.vey', import.meta.url), 'utf8')
const module = compile(source)
function coast() {
  const { exports: e, arrays: a } = instantiate(module)
  const get = key => e[key].value
  function report() {
    for (const f of a['station.khz']) {
      e.tune(f)
      for (let j = 0; j < 48; j++) e.step(1 / 60)
    }
    assert.equal(get('bearings'), 3)
    assert.equal(e.receiverOpen(), 0)
  }
  return { e, a, get, report }
}
function near(x, y, tolerance = 1e-5) {
  assert.ok(Math.abs(x - y) < tolerance, x + ' does not match ' + y)
}

test('Dead Air: lock needs uninterrupted dwell and decays outside the two-kilohertz window', () => {
  const { e, a, get } = coast()
  e.init(1)
  const f = a['station.khz'][0]
  e.tune(f - 2)
  e.step(0.6)
  assert.equal(get('active'), 0)
  near(a['station.lock'][0], 0.828)
  assert.equal(e.later(), 0)
  e.tune(f + 3)
  e.step(0.45)
  assert.equal(a['station.lock'][0], 0)
  assert.equal(get('active'), -1)
  e.tune(f)
  e.step(0.5)
  assert.equal(get('bearings'), 0)
  e.step(0.25)
  assert.equal(get('bearings'), 1)
  e.step(1)
  assert.equal(get('bearings'), 1)
  assert.equal(e.mark(0, 0), 0)
  assert.equal(get('attempts'), 0)
})

test('Dead Air: two fixes recover the drift and predict all four moving vessels', () => {
  const { e, a, get, report } = coast()
  for (let i = 0; i < 5; i++) {
    e.init(i)
    const x = get('shipX'),
      y = get('shipY'),
      vx = get('driftX'),
      vy = get('driftY')
    report()
    assert.equal(e.later(), Number(i !== 0))
    if (i === 0) {
      assert.ok(e.mark(x, y))
      continue
    }
    assert.equal(get('bearings'), 0)
    assert.equal(get('active'), -1)
    assert.ok(a['station.lock'].every(x => x === 0))
    // Hide the scripted coordinates once both angle sets have been sampled.
    // The navigator must infer them from the bearings.
    for (const key of ['shipX', 'shipY', 'driftX', 'driftY']) e[key].value = 0
    report()
    assert.equal(get('report'), 2)
    assert.equal(e.later(), 0)
    near(a['fix.x'][0], x)
    near(a['fix.y'][0], y)
    near(a['fix.x'][1], x + 6 * vx)
    near(a['fix.y'][1], y + 6 * vy)
    near(get('vx'), vx)
    near(get('vy'), vy)
    // An independent bisection checks the root of the expanding range circle.
    let lo = 0,
      hi = 14
    for (let k = 0; k < 55; k++) {
      const t = (lo + hi) / 2
      const range = Math.hypot(x + (6 + t) * vx - e.portX(), y + (6 + t) * vy - e.portY())
      if (t * 0.064 < range) lo = t
      else hi = t
    }
    near(get('meeting'), lo, 0.0001)
    for (const [key, value] of Object.entries({ shipX: x, shipY: y, driftX: vx, driftY: vy }))
      e[key].value = value
    e.predict(0)
    assert.equal(e.mark(get('aheadX'), get('aheadY')), 0)
    near(get('error'), 0)
    e.predict(lo)
    assert.ok(get('aligned'))
    assert.equal(get('forecast') * 4, Math.round(lo * 4))
    assert.equal(e.mark(0, 0), 0)
    assert.ok(e.mark(get('aheadX'), get('aheadY')))
    assert.equal(get('attempts'), 3)
    assert.ok(e.ended())
    assert.equal(get('solved'), (1 << (i + 1)) - 1)
  }
})

test('Dead Air: the dial, active carrier, chart and time stay frozen after rescue or three misses', () => {
  const { e, a, get, report } = coast()
  for (const file of [0, 2]) {
    for (const found of [false, true]) {
      e.init(file)
      report()
      if (file) {
        e.later()
        report()
        e.predict(get('meeting'))
      }
      if (found) assert.ok(e.mark(get(file ? 'aheadX' : 'shipX'), get(file ? 'aheadY' : 'shipY')))
      else for (let j = 0; j < 3; j++) assert.equal(e.mark(0.01, j / 3), 0)
      assert.ok(e.ended())
      const chart = () => [
        ...a.result,
        ...a['station.lock'],
        ...a['sweep.strength'],
        ...['active', 'khz', 'power', 'attempts', 'forecast', 'report', 'error', 'tick'].map(get),
      ]
      const before = chart()
      e.tune(400)
      e.step(1)
      e.predict(0)
      e.later()
      e.mark(0.2, 0.3)
      assert.deepEqual(chart(), before)
      e.init(file)
      assert.equal(get('bearings'), 0)
      assert.equal(get('attempts'), 0)
      assert.equal(get('forecast'), 0)
      assert.ok(a.result.every(x => x === 0))
      assert.ok(e.receiverOpen())
    }
  }
})
