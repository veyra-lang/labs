import test from 'node:test'
import assert from 'node:assert/strict'
import { openGame } from '@veyra-lang/engine/cli'

test('the sun sets on an idle player', () => {
  const game = openGame('.')
  while (game.step(0));
  assert.equal(game.result, 'lost')
  assert.equal(game.state.falls, 0)
})

test('equal buttons give an equal game', () => {
  const a = openGame('.'),
    b = openGame('.')
  for (let i = 0; i < 400; i++) {
    a.step((i >> 4) & 31)
    b.step((i >> 4) & 31)
  }
  assert.equal(a.hash, b.hash)
})
