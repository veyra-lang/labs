import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { compile, instantiate } from '../src/index.mjs'

const source = read(new URL('../gallery/deep/sim.vey', import.meta.url), 'utf8')
const module = compile(source)
function dive(aspect = 1.8) {
  const { exports: e, arrays: a } = instantiate(module)
  e.init()
  const step = dt => e.step(dt, aspect, aspect < 1 ? 1.3764 : 1.9626)
  const get = key => e[key].value
  step(0)
  function aim(i) {
    for (let n = 0; n < 12 && e.bearing(i); n++) {
      e.pan(e.bearing(i))
      step(0.07)
    }
    step(1.34)
  }
  return { e, a, get, step, aim }
}
test('Below the Blue: improving 69 to 74 adds five points and a weaker shot adds nothing', () => {
  const { e, get, step } = dive()
  for (const [rating, expected, total] of [
    [69, 69, 69],
    [74, 5, 74],
    [62, 0, 74],
  ]) {
    step(0.62)
    e.quality.value = rating / 100
    assert.equal(e.shoot(), rating)
    assert.equal(get('gain'), expected)
    assert.equal(get('score'), total)
    assert.equal(get('found'), 1)
  }
})
test('Below the Blue: a short pulse has propagation delay and a wave photo is a separate exposure', () => {
  for (const aspect of [0.52, 0.77, 1.8]) {
    const { e, a, get, step, aim } = dive(aspect)
    assert.equal(e.strobe(0.1), -1)
    for (const i of [0, 1, 2]) {
      if (i === 2) {
        e.switchLight()
        step(2.4)
      }
      aim(i)
      assert.ok(e.shoot() >= 55)
      assert.equal(get('saved'), i)
    }
    const total = get('score')
    assert.equal(get('complete'), 0)
    assert.ok(e.strobe(0.12) >= 2)
    assert.equal(get('illuminated'), 0)
    step(0.12)
    assert.equal(get('illuminated'), 1)
    for (let i = 0; i < 9; i++) {
      const origin = a['bell.source'][i]
      if (origin >= 0) assert.ok(a['bell.arrival'][origin] < a['bell.arrival'][i])
    }
    for (let i = 0; i < 200 && (get('illuminated') < 2 || get('cooldown') > 0); i++) step(0.02)
    assert.ok(e.shoot() >= 2)
    assert.equal(get('complete'), 1)
    assert.equal(get('saved'), 3)
    assert.equal(get('found'), 3)
    assert.equal(get('score'), total)
    assert.equal(get('gain'), 0)
    step(7)
    assert.equal(get('illuminated'), 0)
    assert.ok(a['bell.glow'].every(x => x === 0))
  }
})
test('Below the Blue: a long pulse disperses the group temporarily and a reset clears the album', () => {
  const { e, a, get, step } = dive()
  e.switchLight()
  step(3)
  assert.equal(e.strobe(0.85), -3)
  step(1.9)
  assert.ok(Math.hypot(a['bell.x'][0], a['bell.z'][0]) > 9)
  assert.equal(e.shoot(), -4)
  step(2.4)
  assert.equal(get('scattering'), 0)
  e.init()
  assert.equal(get('shots'), 0)
  assert.ok(a['album.best'].every(n => n === 0))
})
