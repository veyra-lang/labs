import test from 'node:test'
import assert from 'node:assert/strict'
import { openGame } from '@veyra-lang/engine/cli'

test('waiting alone loses the night', () => {
  const game = openGame('.')
  while (game.step(0));
  assert.equal(game.result, 'lost')
  assert.equal(game.state.lives, 0)
})

test('equal buttons give an equal game', () => {
  const a = openGame('.'),
    b = openGame('.')
  for (let i = 0; i < 200; i++) {
    a.step(i % 16)
    b.step(i % 16)
  }
  assert.equal(a.hash, b.hash)
})
