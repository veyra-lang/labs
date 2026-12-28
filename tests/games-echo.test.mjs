import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { compile, instantiate } from '../src/index.mjs'

const source = read(new URL('../gallery/echo/sim.vey', import.meta.url), 'utf8')
const module = compile(source)
function heist(act) {
  const { exports: e, arrays: a } = instantiate(module)
  e.init(act)
  const get = key => e[key].value
  function advance(frames = 1) {
    for (let i = 0; i < frames; i++) e.step(0, 0)
  }
  function travel(x, y) {
    e.walk(x, y)
    const take = get('take')
    for (let i = 0; i < 720 && get('moving') && take === get('take'); i++) advance()
  }
  function plates() {
    for (let i = 0; i < get('gates'); i++) {
      travel(a['plate.x'][i], a['plate.y'][i])
      assert.ok(a['plate.open'][i])
      e.cut()
      assert.equal(get('take'), i + 1)
    }
  }
  function record() {
    travel(get('meetX'), get('meetY'))
    assert.ok(get('meeting') > 0)
    assert.equal(get('owner'), -1)
    e.cut()
    assert.equal(get('courier'), -1)
    travel(53, 196)
    assert.equal(get('returned'), 1)
    e.cut()
    assert.equal(get('courier'), get('gates'))
    assert.equal(get('tick'), 0)
  }
  return { e, a, get, advance, travel, plates, record }
}
test('Second Take: waiting from zero advances the ghost while a still actor stays put', () => {
  const { e, a, get, advance, travel } = heist(1)
  travel(a['plate.x'][0], a['plate.y'][0])
  e.cut()
  advance(40)
  assert.equal(get('tick'), 0)
  e.waitHere()
  advance(50)
  assert.equal(get('tick'), 50)
  assert.equal(a['actor.x'][1], 53)
  assert.equal(a['plate.open'][0], 1)
  assert.equal(a['actor.y'][0], a['film.y'][49])
  e.undo()
  assert.equal(get('take'), 1)
  e.undo()
  assert.equal(get('take'), 0)
})
test('Second Take: clicking through a closed door cannot bypass the lock', () => {
  const { e, a, get, advance } = heist(3)
  e.walk(get('lootX'), get('lootY'))
  advance(600)
  assert.ok(a['actor.x'][0] < a['plate.wall'][0] - 18)
  assert.equal(get('owner'), -1)
  assert.equal(get('won'), 0)
})
test('Second Take: all acts are completable and the ghost carries a unique diamond to the exit', () => {
  for (const i of [1, 2, 3]) {
    const { e, get, advance, travel, plates, record } = heist(i)
    plates()
    if (i > 1) record()
    travel(get('lootX'), get('lootY'))
    assert.equal(get('owner'), get('take'))
    if (i > 1) {
      assert.equal(get('won'), 0)
      advance(40)
      e.walk(get('meetX'), get('meetY'))
      advance(90)
      assert.equal(get('owner'), get('courier'))
      assert.ok(get('exchange') >= get('meeting'))
      assert.ok(get('exchange') <= get('departing'))
      assert.equal(get('won'), 0)
      advance(720)
    }
    assert.equal(get('won'), 1)
    assert.equal(get('failed'), 0)
    assert.ok(get('tick') < 720)
  }
})
test('Second Take: a late delivery fails, retaking the last scene restores the only diamond', () => {
  const { e, get, travel, advance, plates, record } = heist(3)
  plates()
  record()
  travel(get('lootX'), get('lootY'))
  advance(240)
  travel(get('meetX'), get('meetY'))
  advance(720)
  assert.equal(get('failed'), 1)
  assert.equal(get('owner'), 4)
  assert.equal(get('exchange'), -1)
  e.undo()
  assert.equal(get('take'), 4)
  assert.equal(get('owner'), -1)
  assert.equal(get('courier'), 3)
  travel(get('lootX'), get('lootY'))
  travel(get('meetX'), get('meetY'))
  advance(720)
  assert.equal(get('won'), 1)
})
