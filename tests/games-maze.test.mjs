import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { compile, instantiate } from '../src/index.mjs'

const source = read(new URL('../gallery/maze/sim.vey', import.meta.url), 'utf8')
const module = compile(source)
function floor(code = 1987, size = 8) {
  const vm = instantiate(module),
    e = vm.exports,
    a = vm.arrays
  const get = key => e[key].value
  e.start(code, size)
  return { e, a, get }
}

// Independent traversal checks both directions of every doorway, boundaries,
// the identity of the next tape and the route length reported to the player.
function audit({ a, get }) {
  const n = get('size'),
    links = a['cell.links'],
    room = get('here')
  const distance = Array(n * n).fill(-1)
  distance[room] = 0
  const queue = [room]
  let nearest = Infinity
  for (const s of queue) {
    if (get('found') === 3 ? s === get('home') : a['cell.tape'][s] !== 0)
      nearest = Math.min(nearest, distance[s])
    for (const [d, offset] of [-n, 1, n, -1].entries()) {
      if (!(links[s] & (1 << d))) continue
      const t = s + offset
      assert.ok(t >= 0 && t < n * n)
      assert.ok(Math.abs((s % n) - (t % n)) <= 1)
      assert.ok(links[t] & (1 << ((d + 2) % 4)))
      if (distance[t] !== -1) continue
      distance[t] = distance[s] + 1
      queue.push(t)
    }
  }
  assert.equal(queue.length, n * n)
  assert.equal(get('remaining'), nearest)
  assert.deepEqual(Array.from(a.distance.slice(0, n * n)), distance)
}

test('Floor Minus One: every door is reciprocal across all three changes', () => {
  for (const width of [8, 16])
    for (const code of [0, 1, 1987, 4444, 9164, 9999]) {
      const vm = floor(code, width),
        { e, a, get } = vm
      audit(vm)
      let changes = 0
      for (let i = 0; i < 2048 && !get('won'); i++) {
        const before = a['cell.links'].slice(),
          d = e.hint(),
          range = get('remaining')
        const result = e.step(d)
        assert.ok(result)
        if (result === 2) {
          audit(vm)
          changes++
          let changed = 0
          for (let j = 0; j < get('rooms'); j++)
            for (let bit = 1; bit < 16; bit *= 2)
              if ((before[j] ^ a['cell.links'][j]) & bit) changed++
          assert.equal(changed, 2 * get('changed'))
          assert.ok(changed > 0)
        } else assert.equal(get('remaining'), range - (d === 0 ? 1 : 0))
      }
      assert.equal(changes, 3)
      assert.equal(get('won'), 1)
      assert.equal(get('taken'), 7)
      assert.equal(get('remaining'), 0)
      assert.equal(e.hint(), -1)
      assert.equal(e.step(0), 0)
      assert.equal(e.step(1), 0)
      assert.equal(e.mark(), -1)
    }
})

test('Floor Minus One: map memory and marks survive a fold, a wall cannot be walked through', () => {
  const { e, a, get } = floor()
  const home = get('here')
  assert.equal(e.mark(), 1)
  assert.equal(a['cell.facing'][home], 0)
  assert.equal(e.step(2), 1)
  assert.equal(e.passage(0), 0)
  assert.equal(e.step(0), 0)
  assert.equal(get('here'), home)
  assert.equal(get('steps'), 0)
  assert.equal(e.step(2), 1)
  const doors = a['cell.links'][home]
  e.step(0)
  e.step(0)
  assert.equal(e.step(0), 2)
  assert.equal(get('found'), 1)
  assert.equal(a['cell.note'][home], 1)
  assert.equal(a['cell.remembered'][home], doors)
  assert.equal(a['cell.epoch'][home], 0)
  assert.equal(a['cell.epoch'][get('here')], 1)
  assert.equal(e.mark(), 2)
  assert.equal(e.mark(), 0)
  assert.equal(get('marks'), 1)
  e.init(1987)
  assert.equal(get('marks'), 0)
  assert.equal(get('explored'), 1)
  assert.equal(get('serial'), 0)
  assert.equal(a['cell.links'][home], doors)
  for (const invalid of [-1, 4, 0x7fffffff]) assert.equal(e.step(invalid), 0)
  assert.equal(get('here'), home)
})

test('Floor Minus One: finish all 20,000 size and code pairs with a bounded route', () => {
  const { e, get, a } = floor()
  for (const width of [8, 16]) {
    const layouts = new Set()
    for (let code = 0; code < 10000; code++) {
      e.start(code, width)
      layouts.add(String.fromCharCode(...a['cell.links'].subarray(0, width * width)))
      let actions = 0
      while (!get('won') && actions++ < 8 * width * width) {
        const result = e.step(e.hint())
        if (result === 0 || (result === 2 && get('changed') === 0))
          throw Error('Stalled at ' + width + '/' + code)
      }
      if (!get('won') || get('here') !== get('home') || get('taken') !== 7)
        throw Error('Lost exit at ' + width + '/' + code)
    }
    assert.equal(layouts.size, 10000)
  }
})
