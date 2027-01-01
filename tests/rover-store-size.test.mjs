// Relative invariants only. Wall-clock times and retained heap depend on
// Node and the machine. Byte equality is checked inside the report itself.
import assert from 'node:assert/strict'
import test from 'node:test'
import { archiveReport } from '../tools/rover-archive-report.mjs'

test('archiving actual finishes preserves old and new ghosts, historical states, cache limits and cleanup', async () => {
  const report = await archiveReport({ drivers: 2, requests: 306, quick: true })
  const { records, history, sqlite, publicReplay, cache, cleanup } = report
  assert.equal(records, 4)
  assert.equal(history, 4)
  assert.equal(sqlite.migration.scanned, records + history + 2)
  assert.ok(sqlite.migration.converted > 0)
  assert.equal(sqlite.migration.saved, sqlite.payload.total.saved)
  assert.equal(sqlite.migration.idleWrites, 0)
  for (const category of ['commands', 'current', 'history'])
    assert.ok(sqlite.payload[category].saved > 0)
  assert.ok(publicReplay.path.saved > 0)
  assert.ok(publicReplay.sameContent.saved > 0)
  assert.ok(publicReplay.comparedWith28.saved > 0)
  assert.ok(publicReplay.contact.after > 0 && publicReplay.nitro.after > 0)
  assert.equal(cache.previous.entries, 301)
  assert.ok(cache.current.peakCount <= 96)
  assert.ok(cache.current.peak <= 2 * 1024 * 1024)
  assert.ok(cache.current.largeOnly.budgeted <= 2 * 1024 * 1024)
  assert.equal(cache.current.remainingAfterRemoval, cache.current.entries - 1)
  assert.equal(cache.current.afterExpiry, 0)
  assert.equal(cleanup.orphans, 0)
  assert.equal(cleanup.previousPlace, 2)
  assert.equal(cleanup.newPlace, 1)
  assert.equal(cleanup.superseded, 'gone')
  assert.equal(cleanup.erased, 'gone')
  assert.ok(cleanup.releasedFile > 0)
})
