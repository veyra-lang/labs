import test from 'node:test'
import assert from 'node:assert/strict'
import { countriesByIP, localRegion } from '../web/rover-server/geo/locate.mjs'
test('the local country table handles interval edges, both IP families and mapped addresses', () => {
  const ip = countriesByIP()
  for (const test of [
    '127.0.0.1',
    '0.0.0.0',
    '10.0.0.1',
    '::1',
    '::',
    'fe80::1',
    'not-ip',
    null,
    'US',
    '::1%en0',
  ])
    assert.equal(ip(test), '', test)
  assert.equal(ip('1.0.0.0'), 'AU')
  assert.equal(ip('1.0.0.255'), 'AU')
  assert.equal(ip('1.0.1.0'), 'CN')
  assert.equal(ip('::ffff:1.0.0.1'), 'AU')
  assert.equal(ip('::ffff:0100:0001'), 'AU')
  assert.ok(ip('2606:4700:4700::1111'))
  assert.equal(ip('2606:4700:4700::1111'), ip('2606:4700:4700:0:0:0:0:1111'))
  assert.equal(localRegion()({ headers: { 'cf-ipcountry': 'US' } }, '127.0.0.1'), '')
})
