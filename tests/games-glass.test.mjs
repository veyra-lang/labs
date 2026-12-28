import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { compile, instantiate } from '../src/index.mjs'

const source = read(new URL('../gallery/glass/sim.vey', import.meta.url), 'utf8')
const module = compile(source)
function abbey(stage) {
  const { exports: e, arrays: a } = instantiate(module)
  e.init(stage)
  return { e, a, get: key => e[key].value }
}
test('Prism Abbey: 1,000 turns stay responsive, undo retains exactly the newest 256', () => {
  const { e, a, get } = abbey(0)
  const snapshots = []
  const ids = [16, 19, 30]
  for (let i = 0; i < 1000; i++) {
    snapshots.push(a['tile.way'].slice())
    assert.ok(e.turn(ids[(i * 13 + (i % 5)) % 3]))
    assert.ok(get('tail') <= 588)
  }
  assert.equal(get('moves'), 1000)
  for (let i = 999; i >= 744; i--) {
    e.undo()
    assert.deepEqual(a['tile.way'], snapshots[i])
  }
  e.undo()
  assert.equal(get('moves'), 744)
  assert.equal(get('retained'), 0)
  assert.ok(e.turn(16))
  e.undo()
  assert.deepEqual(a['tile.way'], snapshots[744])
})
test('Prism Abbey: reflection spends an extra beat and editing is locked during flight', () => {
  const { e, a, get } = abbey(7)
  assert.equal(e.fire(), 0)
  e.turn(10)
  assert.equal(a.arrival[1], 8)
  assert.equal(a.arrival[4], 3)
  assert.equal(get('ready'), 1)
  assert.equal(get('aligned'), 0)
  assert.ok(e.fire())
  e.step(1)
  assert.equal(e.turn(41), 0)
  e.undo()
  assert.equal(get('moves'), 1)
  e.step(1)
  assert.equal(get('mismatch'), 1)
  assert.equal(get('complete'), 0)
  for (let j = 0; j < 5; j++) e.turn(41)
  assert.equal(get('aligned'), 1)
  assert.ok(e.fire())
  e.step(1.7)
  assert.equal(get('complete'), 0)
  e.step(0.1)
  assert.equal(get('complete'), 1)
  e.undo()
  assert.equal(a.arrival[4], 7)
  assert.equal(get('complete'), 0)
})
test('Prism Abbey: all nine rooms have a legal hinted solution and a finite light queue', () => {
  const { e, get } = abbey(0)
  for (let stage = 0; stage < 9; stage++) {
    e.init(stage)
    for (let i = 0; i < get('perfect'); i++) {
      assert.ok(e.turn(e.hint()))
      assert.ok(get('tail') <= 588)
    }
    if (stage >= 7) {
      assert.ok(e.fire())
      e.step(3)
    }
    assert.equal(get('complete'), 1)
    assert.equal(get('mastered'), 0)
  }
  assert.equal(get('cleared'), 511)
})
