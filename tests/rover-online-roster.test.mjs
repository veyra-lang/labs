import assert from 'node:assert/strict'
import test from 'node:test'
import { RULES } from '../web/rover-pack/arena.mjs'
import { hall } from '../web/rover-server/hall.mjs'

function fixture() {
  const pending = []
  const room = hall({
    now: () => 1000,
    world: { most: 30, list: [{ id: 0, laps: 1 }] },
    features: { chat: true },
    deferLobby: fn => pending.push(fn),
  })
  const connect = (i, legacy = false) => {
    const events = []
    const pipe = room.connect(
      {
        late: 0,
        send: msg => events.push(JSON.parse(msg)),
        close() {
          assert.fail('Unplanned disconnect')
        },
      },
      { address: 'guest' + i },
    )
    const send = m => pipe.message(JSON.stringify(m))
    if (!legacy) send({ op: 'speak', rules: RULES, protocol: 2 })
    return { send, events, states: () => events.filter(m => m.op === 'state') }
  }
  return { pending, connect }
}
test('30 joins with ready clicks produce one combined roster per observer within a frame', () => {
  const { pending, connect } = fixture()
  const host = connect(0)
  host.send({ op: 'create', settings: { seats: 30 } })
  const { code } = host.states().at(-1)
  host.send({ op: 'chat', text: 'First turn!' })
  const spectator = connect(30)
  spectator.send({ op: 'watch', code })
  const guests = Array.from({ length: 29 }, (_, j) => {
    const c = connect(j + 1)
    c.send({ op: 'join', code, player: { name: 'Driver ' + j } })
    assert.equal(c.states().at(-1).me, j + 1)
    assert.equal(c.events.at(-1).event.history[0].text, 'First turn!')
    c.send({ op: 'ready', value: true })
    return c
  })
  assert.equal(pending.length, 1)
  assert.equal(host.states().length, 1)
  pending.shift()()
  for (const [i, c] of [host, ...guests, spectator].entries()) {
    const states = c.states()
    assert.equal(states.length, 2)
    assert.equal(states[1].me, i === 30 ? -1 : i)
    assert.equal(states[1].players.length, 30)
    assert.ok(states[1].players.every(s => s.ready))
  }
})
test('a departure, host command or start supersedes pending roster updates', () => {
  const { pending, connect } = fixture()
  const a = connect(0),
    b = connect(1),
    c = connect(2)
  a.send({ op: 'create', settings: { seats: 30 } })
  const { code } = a.states().at(-1)
  b.send({ op: 'join', code })
  c.send({ op: 'join', code })
  c.send({ op: 'leave' })
  assert.equal(a.states().at(-1).players.length, 2)
  assert.equal(c.events.at(-1).left, true)
  const total = c.events.length
  b.send({ op: 'ready', value: true })
  a.send({ op: 'start' })
  const latest = a.states().at(-1)
  assert.ok(latest.starting > 0)
  assert.ok(latest.players[1].ready)
  for (const send of pending) send()
  assert.equal(a.events.at(-1), latest)
  assert.equal(c.events.length, total)
})
test('compatibility rooms keep their immediate ack and state semantics', () => {
  const { pending, connect } = fixture()
  const host = connect(0, true),
    guest = connect(1, true)
  host.send({ op: 'create' })
  guest.send({ op: 'join', code: host.states()[0].code })
  guest.send({ op: 'ready', value: true })
  assert.equal(host.states().length, 3)
  assert.ok(host.states().at(-1).players[1].ready)
  assert.equal(pending.length, 0)
})
