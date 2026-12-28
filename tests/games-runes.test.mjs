import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { compile, instantiate } from '../src/index.mjs'

const source = read(new URL('../gallery/runes/sim.vey', import.meta.url), 'utf8')
const module = compile(source)
function forest() {
  const { exports: e, arrays: a } = instantiate(module)
  e.reset()
  const get = key => e[key].value
  const trace = (id, reverse = false) => {
    e.begin()
    for (let i = 0; i < 20; i++) {
      const index = 40 * id + (reverse ? 19 - i : i) * 2
      e.plot(a.runes[index], a.runes[index + 1])
    }
  }
  const glyph = (id, reverse = false) => {
    trace(id, reverse)
    assert.equal(e.cast(), id)
  }
  const settle = dt => {
    for (let i = 0; i < 300 && get('effect') && !get('result'); i++) e.step(dt)
  }
  return { e, a, get, trace, glyph, settle }
}
test('Runeweaver: dry water fails, the ridge redirects 48 droplets and a broken wet path blocks the bolt', () => {
  const { e, a, get, glyph, settle } = forest()
  glyph(1)
  settle(1 / 60)
  assert.equal(get('hearts'), 2)
  assert.equal(get('leftPool') + get('rightPool'), 0)
  assert.equal(get('roundNo'), 0)
  glyph(0)
  glyph(1)
  const remaining = get('seconds')
  e.step(0.6)
  assert.ok(a['rain.landed'].some(Boolean))
  assert.equal(get('seconds'), remaining)
  settle(0.036)
  assert.equal(get('rightPool'), 48)
  assert.ok(e.conductive())
  a['stream.wet'][30] = 0
  assert.ok(!e.conductive())
  glyph(2)
  assert.equal(get('hearts'), 1)
  assert.equal(get('lit'), 0)
  assert.equal(get('roundNo'), 2)
  a['stream.wet'][30] = 1
  glyph(2, true)
  assert.equal(get('lit'), 1)
  assert.equal(get('roundNo'), 3)
})
test('Runeweaver: nine total matches count across a mistake at multiple frame rates', () => {
  for (const dt of [1 / 120, 0.016, 0.06, 0.18]) {
    const { e, get, glyph, settle } = forest()
    for (let turn = 0; turn < 9; turn++) {
      if (turn === 4) glyph(2)
      const id = turn % 3
      glyph(id, turn % 2 === 0)
      settle(dt)
      assert.equal(get('roundNo'), turn + 1)
      if (turn === 4) assert.equal(get('leftPool'), 48)
      if (turn === 7) {
        assert.equal(get('leftPool'), 24)
        assert.equal(get('rightPool'), 24)
      }
    }
    assert.equal(get('result'), 1)
    assert.equal(get('bestStreak'), 5)
    assert.equal(get('lit'), 7)
    assert.equal(get('hearts'), 2)
    e.start()
    assert.equal(get('ritual'), 0)
    assert.equal(get('ridge'), 0)
    assert.equal(get('effect'), 0)
    assert.equal(get('lit'), 0)
  }
})
test('Runeweaver: a rejected duplicate, forward or reversed, leaves the model intact', () => {
  const { a, e, get, trace } = forest()
  const before = a.Spell_weights.slice()
  for (const reverse of [false, true]) {
    trace(1, reverse)
    assert.ok(!e.custom(0))
    assert.deepEqual(a.Spell_weights, before)
    assert.equal(get('edits'), 0)
  }
})
