import { dailyClock, dayRemaining } from '../web/rover-pack/day-clock.mjs'
import { DAY, today } from '../web/rover-pack/calendar.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
test('The daily countdown uses UTC, with remaining seconds rounded up and no negative numbers', () => {
  const end = 20820 * DAY
  for (const [delta, text] of [
    [DAY, '24:00:00'],
    [3600001, '01:00:01'],
    [60000, '00:01:00'],
    [1001, '00:00:02'],
    [1, '00:00:01'],
    [0, '24:00:00'],
    [-1000, '23:59:59'],
  ])
    assert.equal(dayRemaining(end - delta), text)
})
test('A UTC reply corrects the day on a fast device without using stale connection estimates', () => {
  const end = 20820 * DAY
  let stamp = end + 3600000
  const t = dailyClock(() => stamp)
  assert.equal(today(t.now()), 20820)
  assert.ok(t.sync(end - 2050, 100))
  assert.equal(today(t.now()), 20819)
  assert.equal(dayRemaining(t.now()), '00:00:02')
  for (const [utc, rtt] of [
    [end - 1, 12000],
    [end, NaN],
    [null, 21],
    [Infinity, 70],
    [end - 4500, -15],
  ])
    assert.equal(t.sync(utc, rtt), false)
  assert.equal(dayRemaining(t.now()), '00:00:02')
  stamp += 2000
  assert.equal(dayRemaining(t.now()), '24:00:00')
  assert.equal(today(t.now()), 20820)
})
