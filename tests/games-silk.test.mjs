import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { compile, instantiate, Timeline } from '../src/index.mjs'

const source = read(new URL('../gallery/silk/sim.vey', import.meta.url), 'utf8')
const module = compile(source)
function valley(mode) {
  const vm = instantiate(module),
    e = vm.exports,
    a = vm.arrays
  const get = key => e[key].value
  e.reset(mode)
  return { e, a, get, vm }
}
test('Red Thread: both courses wrap four pegs and finish with the feet on the ledge', () => {
  for (const mode of [0, 1])
    for (const response of [0, 4, 8, 12]) {
      const { e, a, get } = valley(mode)
      let reaction = -1
      assert.ok(e.grab())
      for (let i = 0; i < 4200 && get('phase') === 1; i++) {
        const cue = e.cue()
        if (cue === 2 || cue === 3) {
          if (reaction < 0) reaction = response
          if (reaction-- === 0) {
            if (cue === 2) e.release()
            else assert.ok(e.grab())
          }
        }
        const x = get('x'),
          y = get('y')
        e.step()
        assert.ok(Math.hypot(get('x') - x, get('y') - y) < 7, 'a hook teleported the runner')
        if (get('attached') >= 0) {
          const radius = get('radius')
          const actual = Math.hypot(get('anchorX') - get('x'), get('anchorY') - get('y'))
          assert.ok(actual <= radius + 0.002)
          if (get('wrapped')) assert.equal(radius + a['branch.drop'][get('attached')], get('rope'))
        }
        if (get('x') >= e.edge()) assert.ok(get('y') + e.foot() <= e.ledge() + 0.001)
      }
      assert.equal(get('phase'), 2)
      assert.equal(get('catches'), 11)
      assert.equal(get('wraps'), 4)
      assert.equal(get('launch'), 1)
      assert.equal(get('y') + e.foot(), e.ledge())
      assert.equal(get('vy'), 0)
      assert.equal(get('vx'), 0)
    }
})
test('Red Thread: rewinding past a peg restores the original anchor and the cloth', () => {
  const { vm, e, a, get } = valley(0),
    timeline = new Timeline(vm, { steps: 480 })
  e.grab()
  for (let i = 0; i < 450 && get('attached') !== 1; i++) {
    if (e.cue() === 2) e.release()
    if (e.cue() === 3) e.grab()
    e.step()
  }
  assert.equal(get('attached'), 1)
  const before = a['silk.x'].slice(),
    anchor = get('anchorY')
  let frames = 0
  while (!get('wrapped') && frames < 300) {
    timeline.save()
    e.step()
    frames++
  }
  assert.ok(get('wrapped'))
  assert.ok(get('anchorY') > anchor)
  const after = a['silk.x'].slice(),
    radius = get('radius')
  assert.equal(timeline.rewind(frames), frames)
  assert.equal(get('wrapped'), 0)
  assert.equal(get('wraps'), 0)
  assert.equal(get('anchorY'), anchor)
  assert.deepEqual(a['silk.x'], before)
  for (let i = 0; i < frames; i++) e.step()
  assert.equal(get('wrapped'), 1)
  assert.equal(get('radius'), radius)
  assert.deepEqual(a['silk.x'], after)
})
test('Red Thread: the former below-edge finish is a wall contact, never a win', () => {
  const { e, get } = valley(0)
  e.phase.value = 1
  e.x.value = e.edge() - 16
  e.y.value = 433
  e.vx.value = 310
  e.step()
  assert.equal(get('phase'), -1)
  assert.ok(get('wallHit'))
  assert.ok(get('x') < e.edge())
})
