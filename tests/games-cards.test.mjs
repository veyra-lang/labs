import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { compile, instantiate, Timeline } from '../src/index.mjs'

const source = read(new URL('../gallery/cards/sim.vey', import.meta.url), 'utf8')
const module = compile(source)
function court() {
  const vm = instantiate(module),
    e = vm.exports,
    a = vm.arrays
  const get = key => e[key].value
  e.reset()
  function play(card, law = 0) {
    const i = a.hand.indexOf(card)
    assert.ok(i >= 0)
    const before = get('foe'),
      damage = e.damage(card)
    assert.ok(e.enact(i, law))
    assert.equal(before - get('foe'), damage)
  }
  return { e, a, get, play, vm }
}
test('Borrowed Crown: shown healing, armour and damage equal the actual change', () => {
  const { e, get } = court()
  for (const [intent, field, at, expected] of [
    [2, 'foe', 23, 0],
    [2, 'foe', 21, 2],
    [2, 'foe', 10, 5],
    [1, 'armour', 18, 1],
    [1, 'armour', 19, 0],
    [0, 'hp', 2, -2],
  ]) {
    e.reset()
    e.intent.value = intent
    e.power.value = 5
    e[field].value = at
    assert.equal(e.incoming(), Math.abs(expected))
    e.finish()
    assert.equal(get(field), at + expected)
  }
})
test('Borrowed Crown: the three laws work for both parties and cannot be overwritten after sealing', () => {
  for (const law of [1, 2, 3]) {
    const { e, a, get, play } = court()
    play(5, law)
    assert.ok(e.applies(law))
    e.foe.value = 12
    e.hp.value = 11
    if (law === 1) {
      e.intent.value = 2
      assert.equal(e.incoming(), 0)
      assert.equal(e.preview(2), 0)
    }
    if (law === 2) {
      e.intent.value = 1
      assert.equal(e.reason(a.hand.indexOf(1)), 4)
      assert.equal(e.incoming(), 0)
      assert.equal(e.preview(1), 0)
    }
    if (law === 3) {
      e.intent.value = 0
      e.power.value = 6
      assert.equal(e.incoming(), 9)
      assert.equal(e.preview(0), 8)
    }
    e.outcome.value = 1
    assert.ok(e.seal(law, 1))
    assert.equal(get('hp'), law === 1 ? 11 : 19)
    assert.equal(get('edict'), 0)
    assert.ok(e.applies(law))
    assert.equal(e.enact(a.hand.indexOf(5), law), 0)
    assert.ok(e.inherited(law))
    const other = law === 1 ? 2 : 1
    play(5, other)
    assert.ok(e.applies(law) && e.applies(other))
  }
})
test('Borrowed Crown: changing a decree and rewinding the audience restores both hand and rules', () => {
  const { vm, e, a, get, play } = court(),
    history = new Timeline(vm, { steps: 10 })
  history.save()
  play(5, 2)
  assert.ok(e.applies(2))
  assert.equal(e.preview(1), 0)
  history.rewind()
  assert.equal(get('edict'), 0)
  assert.equal(e.preview(1), 7)
  const before = a.hand.slice()
  e.outcome.value = 1
  history.save()
  assert.ok(e.seal(2, 1))
  assert.ok(e.inherited(2))
  history.rewind()
  assert.equal(get('charter'), 0)
  assert.equal(get('outcome'), 1)
  assert.deepEqual(a.hand, before)
})
test('Borrowed Crown: the final royal ward requires a new edict despite two inherited laws', () => {
  const { e, get, play } = court()
  for (let stage = 0; stage < 3; stage++) {
    if (stage === 2) {
      assert.ok(e.applies(2) && e.applies(3))
      assert.equal(e.preview(3), 3)
    }
    play(5, stage === 2 ? 1 : 3)
    if (stage === 2) assert.equal(e.preview(3), 15)
    play(3)
    play(0)
    e.finish()
    play(4)
    if (stage !== 0) play(0)
    if (stage < 2) {
      assert.equal(get('outcome'), 1)
      assert.ok(e.seal(stage === 0 ? 2 : 3, 1))
    }
  }
  assert.equal(get('outcome'), 2)
  assert.equal(get('turns'), 6)
  assert.equal(get('strikes'), 11)
  assert.equal(get('changes'), 3)
  assert.equal(get('hp'), 13)
  assert.equal(get('foe'), 0)
  assert.equal(e.actions(), 0)
})
