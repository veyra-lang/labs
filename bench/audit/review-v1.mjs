// Recompute decisions without rerunning the benchmark or requiring native executables.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync as read } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { interval } from '../../web/benchmarks/standings.mjs'

const median = values => values.slice().sort((x, y) => x - y)[values.length >> 1]
const geo = a => Math.exp(a.reduce((s, n) => s + Math.log(n), 0) / a.length)
export const hash = file => createHash('sha256').update(read(file)).digest('hex')
export function score(tasks, data, rounds) {
  assert.equal(data.length, tasks.length * 4)
  for (const item of data) {
    assert(Number.isInteger(item.batch) && item.batch > 0 && item.batch <= 500000)
    assert.equal(item.samples.length, rounds)
    assert(item.samples.every(v => Number.isFinite(v) && v > 0))
  }
  return tasks.map((task, i) => {
    const p = Object.fromEntries(
      data.filter(item => item.i === i).map(item => [item.key, item.samples]),
    )
    assert.deepEqual(Object.keys(p).sort(), ['C++', 'Previous', 'Rust', 'Veyra'])
    const q = Object.fromEntries(Object.entries(p).map(([k, a]) => [k, median(a)]))
    return {
      id: task.id,
      i,
      kind: task.kind,
      group: task.group,
      ...q,
      ratio: q.Rust / q.Veyra,
      gain: q.Previous / q.Veyra,
      cpp: q['C++'] / q.Veyra,
      paired: interval(p.Veyra, p.Rust, true),
      prevCI: interval(p.Veyra, p.Previous, true),
    }
  })
}
export function summarize(tasks, metrics) {
  const summary = {}
  for (const [target, sets] of Object.entries(metrics)) {
    assert.equal(sets.length, 4)
    const rows = tasks.map((t, i) => {
      const raw = sets.map(s => s[i]),
        ratios = raw.map(d => d.ratio),
        gains = raw.map(d => d.gain)
      return {
        id: t.id,
        ratios,
        gains,
        geo: geo(ratios),
        gain: geo(gains),
        cpp: geo(raw.map(d => d.cpp)),
        low: raw.map(d => d.paired[0]),
        high: raw.map(d => d.paired[1]),
      }
    })
    const stats = {
      average: rows.filter(r => r.geo > 1).length,
      all: rows.filter(r => Math.min(...r.ratios) > 1).length,
      strong: rows.filter(r => Math.min(...r.low) > 1).length,
      overall: geo(rows.map(d => d.geo)),
      gain: geo(rows.map(d => d.gain)),
    }
    summary[target] = { stats, rows }
  }
  return summary
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dir = process.argv[2]
  assert(dir, 'Pass the path to a completed control run.')
  const json = path => JSON.parse(read(join(dir, path)))
  const config = json('config.json')
  const fixtures = json('inputs.json')
  assert.equal(
    hash(join(dir, 'inputs.json')),
    'b9a2e938164e11bcd1a6ead7cfead7cea7600a60a455e4e288bc639606ef1c5f',
  )
  assert.deepEqual(
    fixtures.map(x => x.id),
    ['fresh', 'continuous', 'plateaus', 'edges'],
  )
  assert.equal(config.rounds, 15)
  assert.equal(config.ms, 2.4)
  const tasks = json('tasks.json')
  assert.equal(tasks.length, 120)
  assert.equal(new Set(tasks.map(x => x.id)).size, 120)
  const metrics = { wasm: [], native: [] }
  for (const target of Object.keys(metrics))
    for (const fixture of fixtures) {
      const saved = json(target + '-' + fixture.id + '.json')
      assert.equal(saved.target, target)
      assert.equal(saved.input, fixture.id)
      const rows = score(tasks, saved.data, config.rounds)
      assert.deepEqual(rows, saved.rows)
      metrics[target].push(rows)
    }
  const summary = summarize(tasks, metrics)
  assert.deepEqual(json('decision.json'), summary)
  for (const [target, { stats }] of Object.entries(summary)) console.log(target, stats)
}
