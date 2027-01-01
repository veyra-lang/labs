import assert from 'node:assert/strict'
import { median } from '../../labs/bench/independent/stats.mjs'
import { web, native, names, digest } from './fixtures.mjs'

const geo = xs => Math.exp(xs.reduce((a, b) => a + Math.log(b), 0) / xs.length)
const sum = xs => xs.reduce((a, b) => a + b, 0)
const positive = n => Number.isSafeInteger(n) && n > 0
export function summarize(bytes, r, host) {
  const manifest = JSON.parse(bytes)
  const ids = host === 'native' ? native : web
  assert.equal(r.build, digest(bytes))
  assert.equal(r.compiler, manifest.compiler)
  assert.equal(r.format, 'veyra.play.timing.1')
  assert.equal(r.target, host === 'native' ? 'native' : 'web')
  if (host !== 'native') assert.equal(r.version.split('.')[0], 'v' + host)
  assert.deepEqual(r.participants, ids)
  assert.equal(r.threshold, 2000000)
  assert.equal(r.rounds, 40)
  assert.equal(r.warmup, 10)
  assert.ok(Date.parse(r.finished) > Date.parse(r.started))
  assert.equal(r.unit, 'nanoseconds per batch')
  assert.equal(r.tasks.length, 3)
  assert.equal(r.probes.length, 3)
  for (const [i, row] of r.tasks.entries()) {
    assert.equal(row.name, names[i])
    assert.ok(r.probes[i].length >= 1 && r.probes[i].length <= 17)
    assert.equal(row.calls, 2 ** (r.probes[i].length - 1))
    for (const [j, probes] of r.probes[i].entries()) {
      assert.equal(probes.length, 3)
      for (const p of probes) {
        assert.equal(p.length, ids.length)
        assert.ok(p.every(positive))
      }
      assert.equal(
        ids.every((_, index) => median(probes.map(p => p[index])) >= r.threshold),
        j === r.probes[i].length - 1,
      )
    }
    assert.deepEqual(Object.keys(row.samples), ids)
    for (const id of ids) {
      assert.equal(row.samples[id].length, r.rounds)
      assert.ok(row.samples[id].every(positive))
    }
  }
  const times = indices =>
    r.tasks.map(row =>
      Object.fromEntries(
        ids.map(id => {
          const sample = row.samples[id]
          return [id, median(indices ? indices.map(t => sample[t]) : sample) / row.calls / 1000]
        }),
      ),
    )
  const pairs = ids.slice(0, -2).flatMap(base => ids.slice(-2).map(other => ({ base, other })))
  const medians = times()
  const stats = pairs.map(({ base, other }) => {
    const ratios = medians.map(m => m[base] / m[other])
    return {
      base,
      other,
      ratios,
      geometric: geo(ratios),
      arithmetic: sum(ratios) / ratios.length,
      whole: sum(medians.map(m => m[base])) / sum(medians.map(m => m[other])),
      faster: ratios.filter(v => v < 1).length,
    }
  })
  // Preserve order slots. Each draw keeps all implementations paired.
  let rand = 917113
  const stride = 2 * ids.length,
    bands = stats.map(() => [])
  for (let b = 0; b < 2000; b++) {
    const subset = Array.from({ length: r.rounds }, (_, i) => {
      rand ^= rand << 13
      rand ^= rand >>> 17
      rand ^= rand << 5
      return (i % stride) + stride * Math.floor(((rand >>> 0) / 4294967296) * (r.rounds / stride))
    })
    const t = times(subset)
    stats.forEach(({ base, other }, i) => bands[i].push(geo(t.map(m => m[base] / m[other]))))
  }
  stats.forEach((m, i) => {
    const values = bands[i].sort((a, b) => a - b)
    m.band = [values[49], values[1949]]
  })
  return { host, cpu: r.cpu, version: r.version, rounds: r.rounds, medians, stats }
}
