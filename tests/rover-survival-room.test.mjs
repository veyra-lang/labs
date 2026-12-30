// The survival rule in a private room: the host turns it on and off, everybody sees it,
// the server decides about the laps. The race itself is in rover-online.test.mjs.
import assert from 'node:assert/strict'
import test from 'node:test'
import { evening, game } from './rover-online-kit.mjs'
import { CIRCUITS } from '../web/rover-pack/survival/list.mjs'

const good = Number(Object.keys(CIRCUITS)[0])
const bad = game.list.findIndex((c, id) => !CIRCUITS[id])
const own = game.list[good].laps

async function room(options) {
  const e = evening({ seed: 4 })
  const a = e.person({ name: 'Ana' })
  const b = e.person({ name: 'Bob', delay: 60 })
  await e.run(1)
  const { code } = await a.wait(a.net.host({ track: good, laps: own, fill: true, ...options }))
  await b.wait(b.net.join({ kind: 'code', code }))
  const set = async (who, settings) => {
    who.room.configure(settings)
    await e.run(1)
    return [a, b].map(p => [p.net.room.track, p.net.room.rule, p.net.room.laps])
  }
  const both = (...row) => [row, row]
  return { e, a, b, set, both }
}

test('the host turns survival on and off, the guest sees it before the start', async () => {
  const { e, a, b, set, both } = await room()
  assert.deepEqual(await set(a, {}), both(good, null, own))
  b.room.ready(true)
  await e.run(1)
  assert.equal(a.net.room.players[1].ready, true)
  assert.deepEqual(await set(a, { rule: 'survival' }), both(good, 'survival', CIRCUITS[good]))
  assert.equal(a.net.room.players[1].ready, false, 'the guest agrees to the new race again')
  assert.deepEqual(await set(a, { fill: false }), both(good, 'survival', CIRCUITS[good]))
  assert.deepEqual(await set(a, { rule: null, laps: own }), both(good, null, own))
  assert.deepEqual(e.failures, [])
})

test('the server refuses the rule where it does not fit', async () => {
  const { e, a, b, set, both } = await room()
  assert.deepEqual(await set(b, { rule: 'survival' }), both(good, null, own), 'only the host')
  assert.deepEqual(await set(a, { rule: true }), both(good, null, own), 'no such rule')
  assert.deepEqual(
    await set(a, { rule: 'survival', laps: 1 }),
    both(good, 'survival', CIRCUITS[good]),
    'the laps belong to the rule',
  )
  assert.deepEqual(
    await set(a, { track: bad }),
    both(bad, null, game.list[bad].laps),
    'a circuit that does not suit it',
  )
  assert.deepEqual(await set(a, { rule: 'survival' }), both(bad, null, game.list[bad].laps))
  assert.deepEqual(e.failures, [])
})
