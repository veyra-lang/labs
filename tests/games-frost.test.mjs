import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { compile, instantiate } from '../src/index.mjs'

const source = read(new URL('../gallery/frost/sim.vey', import.meta.url), 'utf8')
const module = compile(source)
function mail() {
  const { exports: e, arrays: a } = instantiate(module)
  e.init()
  const get = key => e[key].value
  function audit() {
    const total = values => values.reduce((sum, n) => sum + n, 0)
    assert.equal(get('letters') + get('loose') + get('stolen') + get('lost'), 8)
    assert.equal(total(a['thief.parcels']), get('stolen'))
    assert.equal(total(a['bag.count']), get('loose'))
    assert.equal(a['thief.life'].filter(v => v > 0).length, get('active'))
  }
  return { e, a, get, audit }
}
test('Winter Post: every purchase and upgrade has a matching preview circle', () => {
  for (const kind of [1, 2, 3]) {
    const { e, get } = mail()
    e.plan(kind)
    const old = e.radius(0)
    assert.ok(Math.abs(old - (kind === 1 ? 2.96 : 2.71)) < 0.00001)
    assert.ok(e.build(kind))
    assert.equal(e.radius(0), old)
    assert.ok(e.upgrade())
    assert.equal(e.radius(0), e.reach(kind, 2))
    const after = get('coins') + e.refund()
    e.sell()
    assert.equal(get('coins'), after)
  }
})
test('Winter Post: no tower loses mail at the cabin, loss is booked only at the return boundary', () => {
  const { e, get, audit } = mail()
  e.start()
  for (let i = 0; i < 4000 && get('stolen') === 0; i++) e.tick()
  assert.ok(get('stolen') > 0)
  assert.equal(get('lost'), 0)
  assert.equal(get('phase'), 1)
  for (let i = 0; i < 5000 && get('phase') === 1; i++) {
    e.tick()
    if (i % 10 === 0) audit()
  }
  assert.equal(get('phase'), -1)
  assert.equal(get('lost'), 8)
  assert.equal(get('letters'), 0)
  assert.equal(e.recover(0), 0)
})
test('Winter Post: six waves conserve inventory across theft, drops and deliberate recovery', () => {
  const { e, a, get, audit } = mail()
  const plans = [
    [
      [0, 3],
      [2, 2],
    ],
    [[0, 0]],
    [
      [0, 0],
      [1, 1],
    ],
    [
      [4, 3],
      [5, 1],
    ],
    [
      [2, 0],
      [4, 0],
      [1, 0],
    ],
    [
      [7, 3],
      [5, 0],
      [4, 0],
    ],
  ]
  let took = 0,
    stopped = 0
  for (const [index, orders] of plans.entries()) {
    for (const [site, kind] of orders) {
      e.choose(site)
      assert.ok(kind ? e.build(kind) : e.upgrade())
    }
    e.start()
    let lastCarrier = -1
    for (let i = 0; i < 6500 && get('phase') === 1; i++) {
      e.tick()
      const carrier = a['thief.parcels'].findIndex(n => n > 0)
      if (carrier >= 0) {
        took++
        if (lastCarrier === carrier) assert.ok(a['thief.d'][carrier] < a['stop.start'][8])
      }
      lastCarrier = carrier
      if (i % 8 === 0) audit()
    }
    if (get('loose')) {
      stopped++
      assert.equal(get('phase'), 3)
      e.start()
      assert.equal(get('wave'), index + 1)
      for (let i = 0; i < 8; i++) {
        if (!a['bag.count'][i]) continue
        const safe = get('letters') + a['bag.count'][i]
        assert.ok(e.recover(i))
        assert.equal(get('letters'), safe)
        assert.equal(e.recover(i), 0)
        audit()
      }
    }
    assert.equal(get('phase'), index === 5 ? 2 : 0)
  }
  assert.ok(took > 0 && stopped >= 3)
  assert.equal(get('letters'), 8)
  assert.equal(get('lost'), 0)
  assert.equal(get('caught'), 99)
  assert.ok(get('rescued') >= 7)
  const coins = get('coins')
  e.tick()
  e.start()
  e.sell()
  assert.equal(get('coins'), coins)
})
