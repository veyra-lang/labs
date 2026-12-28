import test from 'node:test'
import assert from 'node:assert/strict'
import { attachMacExport } from '../web/studio/mac-export.mjs'

test('Mac export runs only for a local studio, never on a website', () => {
  for (const location of [
    { protocol: 'https:', hostname: 'editor' },
    { protocol: 'vstudio:', hostname: 'example' },
    { protocol: 'http:', hostname: '127.0.0.1' },
  ]) {
    const scope = { location }
    attachMacExport(() => {
      throw Error('unexpected')
    }, scope)
    assert(!scope.veyraMacExport)
  }
})
test('Studio exports only its C or mesh outputs and drops finished or cancelled buffers', () => {
  const scope = { location: new URL('vstudio://editor/play.html') }
  const body = Uint8Array.from({ length: 810283 }, (_, i) => (i * 31 + 97) % 256)
  const files = Object.fromEntries(
    ['game.c', 'game.h', 'board.c', 'scene.zlib', 'unknown.m'].map(f => ['desktop/' + f, body]),
  )
  attachMacExport(() => files, scope)
  const api = scope.veyraMacExport
  assert(Object.isFrozen(api))
  assert.deepEqual(Object.keys(api.prepare().sizes), ['game.c', 'game.h', 'board.c', 'scene.zlib'])
  assert.throws(() => api.read('unknown.m', 0))
  for (const offset of [1.01, Infinity, -1, body.length])
    assert.throws(() => api.read('game.h', offset))
  const full = Buffer.concat(
    [0, 1, 2].map(n => Buffer.from(api.read('game.h', n * 384 * 1024), 'base64')),
  )
  assert(full.equals(body))
  assert.throws(() => api.read('game.h', 0))
  api.close()
  assert.throws(() => api.read('game.c', 0))
  delete files['desktop/board.c']
  assert(api.prepare().problem.includes('board.c'))
  assert.throws(() => api.read('game.c', 0))
})
