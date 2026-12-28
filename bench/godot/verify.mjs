import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { interval } from '../../web/benchmarks/standings.mjs'
import { compileC } from '../../src/native.mjs'
const input = path => read(new URL('../../' + path, import.meta.url))
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const paths = [
  'bench/godot/work.gd',
  'bench/godot/study.gd',
  'bench/godot/work.vey',
  'packages/studio/godot/binding.c',
  'packages/studio/godot/methods.mjs',
]
export const signatures = () => Object.fromEntries(paths.map(f => [f, sha(input(f))]))
export const names = ['boundary', 'hits', 'near', 'peak', 'heading', 'route', 'move', 'transfer']

// Independent JS oracle. Compute the moving sum from scratch. Use the
// complete row table for the path. Do not copy a pre-recorded answer.
function answers(seed) {
  let s = seed
  const next = () => (s = (s * 48271) % 2147483647) & 255
  const x = [],
    y = []
  for (let i = 0; i < 4096; i++) {
    x.push(next())
    y.push(next())
  }
  const sum = a => a.reduce((p, n) => p + n, 0)
  const hits = sum(x.map((v, i) => Math.max(0, v - y[i])))
  const near = x.filter((v, i) => (v - 128) ** 2 + (y[i] - 128) ** 2 < 4900).length
  const peak = Math.max(...x.map((v, i) => sum(x.slice(Math.max(0, i - 63), i + 1))))
  const scores = Array.from({ length: 64 }, (_, i) =>
    sum(y.slice(i * 64, i * 64 + 64).map((v, j) => (v - 128) * (x[j] - 128))),
  )
  const heading = scores.indexOf(Math.max(...scores))
  const dist = []
  for (let i = 0; i < x.length; i++) {
    const earlier = []
    if (i > 63) earlier.push(dist[i - 64])
    if (i % 64) earlier.push(dist[i - 1])
    dist.push(x[i] + 1 + (earlier.length ? Math.min(...earlier) : 0))
  }
  const move = sum(x.map((v, i) => (v + 3 * y[i]) % 256))
  return [hits, hits, near, peak, heading, dist.at(-1), move, move]
}

export function verify(data) {
  assert.deepEqual(data.sources, signatures())
  assert.deepEqual(data.seeds, [23, 243, 4701, 77033])
  assert.deepEqual(data.answers, data.seeds.map(answers))
  assert.equal(data.rounds, 21)
  assert.equal(data.duration, 7000)
  assert.deepEqual(data.variants, ['GDScript', 'Veyra', 'Veyra with budget'])
  assert.deepEqual(
    data.rows.map(x => x.id),
    names,
  )
  const work = input('bench/godot/work.vey').toString('utf8')
  for (const [name, budget] of [
    ['VeyraBatch', 0],
    ['VeyraChecked', 3000000],
  ]) {
    const c = compileC(work, { library: true, maxBytes: 16 * 1048576, budget, optimize: true })
    assert.deepEqual(data.libraries[name], { budget, c: sha(c.code) })
  }
  return data.rows.map(row => {
    assert.equal(row.samples.length, 3)
    const series = row.samples.map(({ batch, us }) => {
      assert(batch >= 1 && batch <= 250000 && Number.isInteger(batch))
      assert.equal(us.length, 21)
      assert(us.every(n => n > 0 && Number.isSafeInteger(n)))
      return us.map(n => (1000 * n) / batch)
    })
    const medians = series.map(a => a.toSorted((a, b) => a - b)[10])
    return {
      id: row.id,
      medians,
      ci: interval(series[1], series[0], true),
      checked: interval(series[2], series[0], true),
    }
  })
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const data = JSON.parse(input('results/godot.json'))
  assert(data.release)
  console.log(
    verify(data).length,
    'rows, all answers, hashes and',
    data.rounds * 3 * names.length,
    'timed batches checked',
  )
}
