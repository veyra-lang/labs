import assert from 'node:assert/strict'
import test from 'node:test'
import { evening } from './rover-online-kit.mjs'

test('a grid budget counts AI and loading cars, holds races together and frees cancelled starts', async t => {
  const e = evening({ gridLimit: 30, look: { most: 30 } })
  t.after(() => e.records.close())
  const a = e.person({ name: 'Alix' }),
    b = e.person({ name: 'Bo' }),
    c = e.person({ name: 'Cam' })
  await e.run(1)
  for (const driver of [a, b, c]) {
    await driver.wait(driver.net.host({ track: 0, fill: true, grid: 30, seats: 30, laps: 1 }))
    driver.room.start()
  }
  await e.run(4)
  assert.equal(e.lobby.activeRovers, 30)
  assert.equal(e.lobby.waitingForGrid, 2)
  assert.ok(b.net.room.waitingForGrid)
  assert.ok(c.net.room.waitingForGrid)
  assert.equal(c.log.starts.length, 0)
  b.room.start(false)
  await e.run(0.5)
  assert.equal(e.lobby.waitingForGrid, 1)
  assert.equal(b.net.room.starting, null)
  assert.ok(!b.net.room.waitingForGrid)
  a.net.leave()
  await e.run(1)
  assert.equal(e.lobby.waitingForGrid, 0)
  assert.equal(e.lobby.activeRovers, 30)
  assert.equal(c.log.starts.length, 1)
  assert.equal(c.net.room.players.length, 30)
  await e.until(() => c.log.ends.length, 160)
  assert.equal(e.lobby.activeRovers, 0)
  assert.equal(b.log.starts.length, 0)
})
