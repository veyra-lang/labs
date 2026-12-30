// The areas of the pack are called after pack.mjs has made its hooks. None of them may replace one.
import test from 'node:test'
import assert from 'node:assert/strict'
import { sound } from '../web/rover-pack/sound.mjs'

test('the hook that opens the audio of the game stays a function', () => {
  const open = () => {}
  const pack = { sound: open }
  sound({}, pack)
  assert.equal(typeof pack.sound, 'function')
})
