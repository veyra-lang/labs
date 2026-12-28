import test from 'node:test'
import assert from 'node:assert/strict'
import { median, paired } from '../bench/dom/stats.mjs'

test('list timing uses both the five per cent gap and agreement in 27 of 36 pairs', () => {
  const base = Array(36).fill(100)
  const caseWith = (n, v) => [...Array(n).fill(v), ...Array(36 - n).fill(110)]
  assert.equal(median([3, 5, 4, 8]), 4.5)
  assert.equal(paired(caseWith(27, 95), base).status, 'lower')
  assert.equal(paired(base, caseWith(27, 95)).status, 'higher')
  assert.equal(paired(caseWith(27, 96), base).status, 'close')
  assert.equal(paired(caseWith(26, 80), base).status, 'close')
  assert.equal(paired(caseWith(33, 0), base).status, 'short')
  assert.equal(paired(base, base).ties, 36)
  assert.throws(() => paired(base, []))
})
