import assert from 'node:assert/strict'
import test from 'node:test'
import { studioRoute, sendTake, receiveTake } from '../web/studio/courses.mjs'
import { Board, firstProject, templates } from '../web/studio/games/project.mjs'
import { Game } from '../packages/engine/play/index.mjs'
import { caption } from '../packages/engine/paint/geometry.mjs'

test('Old links retain the requested game, recording and tick', () => {
  const token = 'ab'.repeat(12),
    saved = 'cd'.repeat(16)
  for (const route of ['#orchard/tick/123', '#orchard/en/tick/123', '#orchard/xx/tick/123'])
    assert.deepEqual(studioRoute(route), ['orchard', 'tick', '123'])
  for (const route of ['#sparks/run/' + token, '#sparks/en/run/' + token])
    assert.deepEqual(studioRoute(route), ['sparks', 'run', token])
  assert.equal(studioRoute('#draft/' + saved + '/en')[1], saved)
  assert.deepEqual(studioRoute('#orchard/invalid/tick/3'), ['orchard', 'invalid', 'tick', '3'])
})

test('Only a matching run in the current tab can be handed to the editor once', () => {
  const store = new Map()
  const address = []
  const previous = ['history', 'sessionStorage'].map(name => [
    name,
    Object.getOwnPropertyDescriptor(globalThis, name),
  ])
  Object.defineProperties(globalThis, {
    sessionStorage: {
      configurable: true,
      value: {
        setItem: (name, v) => store.set(name, v),
        getItem: name => store.get(name),
        removeItem: name => store.delete(name),
      },
    },
    history: { configurable: true, value: { replaceState: (_, __, url) => address.push(url) } },
  })
  try {
    for (const suffix of ['', '/en']) {
      const key = sendTake('orchard', [0, 2, 18])
      const route = studioRoute('#orchard' + suffix + '/run/' + key)
      assert.equal(receiveTake('sparks', route, true), undefined)
      assert.equal(receiveTake('orchard', [...route, 'extra'], true), undefined)
      assert.equal(receiveTake('orchard', [...route.slice(0, 2), 'invalid'], true), undefined)
      assert.deepEqual(receiveTake('orchard', route, true), Uint8Array.of(0, 2, 18))
      assert.equal(receiveTake('orchard', route, true), undefined)
      assert.equal(address.at(-1), '#orchard')
      const token = sendTake('sparks', [0, -7, 2147483647])
      const game = studioRoute('#sparks' + suffix + '/run/' + token)
      assert.equal(receiveTake('sparks', game, true), undefined)
      assert.deepEqual(receiveTake('sparks', game), Int32Array.of(0, -7, 2147483647))
      assert.equal(address.at(-1), '#sparks')
    }
  } finally {
    for (const [name, descriptor] of previous)
      if (descriptor) Object.defineProperty(globalThis, name, descriptor)
      else delete globalThis[name]
  }
})

test('Built-in labels are single captions and earlier projects keep their complete Unicode data', () => {
  const original = firstProject()
  assert.deepEqual(
    original.objects.map(o => o.label),
    ['Stud 1', 'Stud 2', 'Stud 3', 'Stud 4', 'Stud 5'],
  )
  for (let i = 1; i <= 9; i++) assert.equal(templates['prism' + i].name, 'Room ' + i)
  const stored = structuredClone(original)
  stored.name = 'Orbit ✧ |Earlier name'
  stored.actions[0].label = 'Next|Stored caption'
  stored.objects[0].label = '☀️ · 星 · e\u0301'
  const keep = JSON.stringify(stored)
  const board = new Board(stored)
  try {
    assert.deepEqual(board.project, stored)
    board.edit(p => (p.objects[0].x += 8))
    board.undo()
    assert.deepEqual(board.project, stored)
    for (const command of templates.sparks.run()) board.engine.step(command)
    assert.ok(board.engine.state.won)
    const replay = Game.fromReplay(board.engine.replay())
    try {
      assert.deepEqual(replay.project, stored)
    } finally {
      replay.dispose()
    }
    assert.equal(JSON.stringify(stored), keep)
    assert.equal(caption('★ Score {value}|Earlier score {value}', 42), '★ Score 42')
  } finally {
    board.dispose()
  }
})
