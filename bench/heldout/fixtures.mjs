import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
export const digest = data => createHash('sha256').update(data).digest('hex')
export function inputs(here) {
  return Object.fromEntries(
    ['suite.cpp', 'suite.rs', 'suite.mjs', 'suite.vey', 'run.mjs', 'fixtures.mjs'].map(name => [
      name,
      digest(readFileSync(join(name.startsWith('suite.') ? here : import.meta.dirname, name))),
    ]),
  )
}

export function fixture(start) {
  let seed = start
  const roll = () => (seed = (Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) + 0x9e3779b9) | 0) >>> 8
  const a = Int32Array.from({ length: 16384 }, roll)
  const reals = () => Float32Array.from({ length: 16384 }, () => (roll() & 65535) / 2048)
  const [x, y] = [reals(), reals()]
  const t = new Uint8Array(16384)
  for (let i = 0; i < t.length;)
    for (let v = roll() & 15, n = 1 + (roll() % 12); n-- && i < t.length;) t[i++] = v
  return { a, x, y, t }
}

export function load({ arrays }, data) {
  for (const [key, values] of Object.entries(data)) arrays[key].set(values)
}
const bits = a => Buffer.from(a.buffer, a.byteOffset, a.byteLength)
const results = ['b', 'c', 'z']

// Run all checks before the timing series. The current suite explicitly exposes
// scratch arrays in all four languages. Earlier suites only expose the inputs.
export function verify(engines, names, measured, full) {
  const checks = []
  const cases = [['random', measured]]
  if (full) {
    const flat = fixture(1)
    for (const values of Object.values(flat)) values.fill(0)
    const high = fixture(1)
    high.a.fill(0xffffff)
    high.x.fill(31.5)
    high.y.fill(0.5)
    high.t.fill(15)
    const ramp = fixture(1)
    for (let i = 0; i < 16384; i++) {
      ramp.a[i] = i * 977
      ramp.t[i] = i % 16
      ramp.x[i] = i / 128
      ramp.y[i] = 128 - i / 128
    }
    cases.unshift(['zero', flat], ['max', high], ['ramp', ramp], ['second random', fixture(17043)])
  }
  for (const [id, data] of cases) {
    for (const e of engines) load(e, data)
    for (const [k, name] of names.entries()) {
      if (full) for (const e of engines) for (const key of results) e.arrays[key].fill(0)
      const [first, ...others] = engines
      const fn = 'task' + k
      const expected = first.exports[fn]()
      assert.ok(Number.isFinite(expected), name)
      for (const e of others) {
        const value = e.exports[fn]()
        const legacyFloat =
          !full && e.id === 'js' && Math.abs(value - expected) <= Math.abs(expected) * 1e-3
        if (!legacyFloat) assert.equal(value, expected, id + ' ' + name + ' ' + e.id)
        if (full)
          for (const key of results)
            assert.ok(
              bits(e.arrays[key]).equals(bits(first.arrays[key])),
              id + ' ' + name + ' ' + e.id + ' ' + key,
            )
      }
      if (full) {
        for (const e of engines)
          for (const key of Object.keys(data))
            assert.ok(
              bits(e.arrays[key]).equals(bits(data[key])),
              id + ' ' + name + ' modified ' + key,
            )
        if (k === 11) {
          let total = 0n
          for (let i = 0; i < data.a.length; i++)
            total += BigInt(data.a[i]) * BigInt(1 + (data.t[i] & 15))
          assert.equal(expected, Number(BigInt.asIntN(32, total ^ (total >> 32n))))
        }
      }
      checks.push({
        id,
        k,
        expected,
        ...(full
          ? { memory: digest(Buffer.concat(results.map(key => bits(first.arrays[key])))) }
          : {}),
      })
    }
  }
  return checks
}

export function median(list) {
  const sorted = list.toSorted((a, b) => a - b),
    mid = sorted.length >> 1
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

export function ratios(tasks) {
  return Object.fromEntries(
    ['rust', 'cpp', 'js'].map(name => {
      const times = tasks.map(t => t.veyra / t[name])
      const mean = xs => xs.reduce((x, y) => x + y, 0) / xs.length
      return [
        name,
        {
          geometric: Math.exp(mean(times.map(Math.log))),
          arithmetic: mean(times),
          median: median(times),
        },
      ]
    }),
  )
}
