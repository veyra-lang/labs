import assert from 'node:assert/strict'
import test from 'node:test'
import { roomInbox } from '../web/rover-pack/chat.mjs'

const room = {
  code: 'ROOM1',
  private: true,
  me: 1,
  players: [
    { id: 3, tag: 'FIRST' },
    { id: 7, tag: 'OTHER' },
  ],
}
const line = (id, seat = 3) => ({
  id,
  seat,
  name: 'Sam',
  tag: seat === 3 ? 'FIRST' : 'OTHER',
  text: 'Line ' + id,
})
const receive = (box, entry, where = room) => box.receive(where, { code: where.code, ...entry })

test('room history and my own messages are quiet, including an echo after seat reassignment', () => {
  const box = roomInbox()
  assert.equal(box.bind(room), true)
  receive(box, { history: [line(1), line(3), line(6, 7)] })
  assert.equal(box.count, 0)
  assert.equal(box.rows.length, 3)
  assert.equal(receive(box, { line: line(7, 7) })[0].own, true)
  assert.equal(receive(box, { line: { ...line(8), tag: 'OTHER' } })[0].own, true)
  assert.equal(box.count, 0)
  assert.equal(receive(box, { line: line(9) })[0].alert, true)
  assert.equal(box.count, 1)
})

test('reconnecting preserves unread lines, counts only newly missed messages and ignores old copies', () => {
  const box = roomInbox()
  box.bind(room)
  receive(box, { line: line(1) })
  receive(box, { line: line(3) })
  assert.equal(box.bind(structuredClone(room)), false)
  receive(box, { history: [line(1), line(3), line(4, 7), line(5)] })
  assert.equal(box.count, 3)
  assert.deepEqual(
    box.rows.map(x => x.id),
    [1, 3, 4, 5],
  )
  box.read()
  receive(box, { history: [line(1), line(3), line(4, 7), line(5)] })
  assert.equal(box.count, 0)
  for (let i = 6; i <= 60; i++) receive(box, { line: line(i) })
  assert.equal(box.count, 32)
  assert.equal(box.rows.length, 32)
  assert.deepEqual(receive(box, { line: line(7) }), [])
  assert.equal(box.rows[0].id, 29)
})

test('a different room or a fresh seat cannot inherit a draft count, messages or mute', () => {
  const box = roomInbox()
  box.bind(room)
  receive(box, { line: line(1) })
  box.toggle()
  receive(box, { line: line(2) })
  assert.equal(box.count, 0)
  assert.equal(box.rows.length, 2)
  assert.equal(box.bind(room), false)
  assert.equal(box.muted, true)
  box.toggle()
  assert.equal(box.count, 1)
  box.toggle()
  const next = { ...room, code: 'ROOM2' }
  assert.equal(box.bind(next), true)
  assert.equal(box.muted, false)
  assert.equal(box.rows.length, 0)
  assert.deepEqual(receive(box, { line: line(3) }), [])
  receive(box, { line: line(4) }, next)
  assert.equal(box.count, 1)
  assert.equal(box.bind({ ...next, me: 0 }), true)
  assert.equal(box.count, 0)
  assert.equal(box.rows.length, 0)
})

test('the first missed message in a previously empty room arrives via reconnect history', () => {
  const box = roomInbox()
  box.bind(room)
  box.disconnected()
  box.bind(room)
  receive(box, { history: [line(23)] })
  assert.equal(box.count, 1)
  receive(box, { history: [line(23)] })
  assert.equal(box.count, 1)
})

test('a spectator cannot get unread room notifications', () => {
  const box = roomInbox()
  const watching = { ...room, me: -1 }
  box.bind(watching)
  assert.deepEqual(receive(box, { line: line(1) }, watching), [])
  assert.equal(box.count, 0)
})
