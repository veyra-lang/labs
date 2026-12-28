import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { load } from '../src/index.mjs'
import { captureViews, compareViews, readViews, viewsHTML } from '../src/views.mjs'

const source = readFileSync('examples/traffic.vey', 'utf8')
function run(limit = 120) {
  const vm = load(source)
  vm.call('main', limit, 731)
  return captureViews(vm)
}
const sample = (values, kind = 'plot') => ({
  format: 'veyra.views.1',
  views: [
    {
      title: 'Cost',
      kind,
      labels: values.map((_, i) => 'samples' + i),
      count: values[0].length,
      indices: values[0].map((_, i) => i),
      values,
    },
  ],
})

test('chart comparison matches by title, even when the file order changes', () => {
  const before = run(120)
  const after = run(150)
  after.views.reverse()
  const diff = compareViews(before, after)
  assert.equal(diff.format, 'veyra.views.diff.1')
  assert.deepEqual(
    diff.views.map(v => v.changed),
    [38, 0, 0],
  )
  assert.deepEqual(
    diff.views.map(v => v.previous),
    [2, 1, 0],
  )
  assert.equal(diff.views[0].first, 57)
  assert.deepEqual(diff.views[0].peak, { index: 61, channel: 0, size: 30, overflow: false })
  assert.equal(diff.views[1].first, null)
  assert.equal(diff.views[1].peak, null)
  assert.deepEqual(diff.removed, [])
  const alt = structuredClone(after)
  alt.views[1].title = 'New title'
  alt.views[0].labels[0] = 'different'
  const mismatch = compareViews(before, alt)
  assert.deepEqual(
    mismatch.views.map(v => v.status),
    ['incompatible', 'added', 'matched'],
  )
  assert.deepEqual(mismatch.removed, [before.views[1].title])
})

test('differently sampled data or mismatched grids have no numeric verdict', () => {
  const before = run(120)
  const vm = load(source)
  vm.call('main', 150, 731)
  const fewer = captureViews(vm, { maxPoints: 128 })
  assert(
    compareViews(before, fewer).views.every(v => v.status === 'incompatible' && !('changed' in v)),
  )
  const map = sample([[1, 2, 3, 4]], 'heatmap')
  map.views[0].grid = { width: 4, height: 1, columns: 4, rows: 1 }
  const grid = structuredClone(map)
  grid.views[0].grid = { width: 2, height: 2, columns: 2, rows: 2 }
  assert.match(compareViews(map, grid).views[0].reason, /Grid/)
  const sparse = sample([[1, 2, 3, 4]])
  sparse.views[0].count = 500
  sparse.views[0].indices = [0, 166, 333, 499]
  const alt = structuredClone(sparse)
  alt.views[0].values[0][1] = 0
  assert.equal(compareViews(sparse, alt).views[0].first, 166)
  alt.views[0].indices[1] = 167
  assert.match(compareViews(sparse, alt).views[0].reason, /indices/)
})

test('XY counts changed samples once, reports gaps, and preserves signed zero on input', () => {
  const a = sample(
    [
      [null, 3, 2, 1, null],
      [1, 1, 1, 0, null],
    ],
    'path',
  )
  const b = sample(
    [
      [5, 1, 2, 1, null],
      [1, -3, 1, '-0', null],
    ],
    'path',
  )
  const d = compareViews(a, b).views[0]
  assert.equal(d.changed, 2)
  assert.equal(d.gaps, 2)
  assert.equal(d.first, 0)
  assert.deepEqual(d.peak, { index: 1, channel: 1, size: 4, overflow: false })
  assert(Object.is(readViews(b).views[0].values[1][3], -0))
  const missing = compareViews(sample([[null, null]]), sample([[null, 5]])).views[0]
  assert.equal(missing.changed, 1)
  assert.equal(missing.peak, null)
  assert.equal(missing.gaps, 2)
})

test('opposite extreme doubles retain a meaningful peak location without serializing infinity', () => {
  const max = Number.MAX_VALUE
  const d = compareViews(sample([[-max, -max, max]]), sample([[0, max / 2, -max]])).views[0]
  assert.deepEqual(d.peak, { index: 2, channel: 0, size: null, overflow: true })
  assert.equal(d.changed, 3)
  assert.deepEqual(JSON.parse(JSON.stringify(d)), d)
})

test('untrusted reports are bounded and extra fields never enter an exported comparison', async () => {
  const data = sample([[12, 15, 23]])
  const many = Array(262145).fill(1)
  assert.throws(() => readViews(sample([many])), /262144/)
  for (const patch of [
    { indices: [0, 0, 1] },
    { indices: [3, 4, 5] },
    { indices: [0, 1.1, 2] },
    { indices: [1, 0, 2] },
    { indices: [] },
    { labels: [] },
    { labels: ['\u202eabc'] },
    { title: '\n' },
    { values: [[1, 2, Infinity]] },
    { values: [[1, 2, '10']] },
    { values: [[]] },
    { kind: 'constructor' },
    { grid: {} },
    { kind: 'heatmap' },
    { count: 0 },
  ]) {
    const changed = structuredClone(data)
    Object.assign(changed.views[0], patch)
    assert.throws(() => compareViews(data, changed))
  }
  const odd = sample([[1, 2, 3, 4]], 'heatmap')
  Object.assign(odd.views[0], {
    count: 6,
    indices: [0, 2, 3, 4],
    grid: { columns: 2, rows: 2, width: 3, height: 2 },
  })
  assert.throws(() => readViews(odd), /rectangular/)
  const duplicate = { ...data, views: [data.views[0], data.views[0]] }
  assert.throws(() => readViews(duplicate), /unique/)
  const old = structuredClone(data)
  old.views[0].title = '</script><div id="leak">'
  old.path = 'unrelated-input'
  old.views[0].details = 'private-program'
  const html = await viewsHTML(data, {
    baseline: old,
    focus: { title: 'Cost', layer: 'current', index: 0, notes: 'private-notes' },
  })
  assert(!/<div id="leak">|private-program|private-notes|unrelated-input/.test(html))
  assert.match(html, /veyra\.views\.diff\.1/)
  assert.doesNotMatch(html, /unsafe-eval/)
})

test('the CLI compares saved JSON and prevents accidental replacement of its baseline', t => {
  const dir = mkdtempSync(join(tmpdir(), 'view-test-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const program = 'examples/traffic.vey'
  const call = (...params) =>
    execFileSync(process.execPath, ['src/cli.mjs', 'view', program, ...params], {
      encoding: 'utf8',
    })
  const path = join(dir, 'saved.html'),
    out = join(dir, 'both.html')
  const input = call('main', '120', '731', '--json')
  writeFileSync(path, input)
  const diff = JSON.parse(call('main', '150', '731', '--against', path, '--json', '-o', out))
  assert.equal(diff.result, 23)
  assert.deepEqual(diff.comparison, compareViews(run(120), run(150)))
  assert.equal(diff.views.length, 3)
  assert.match(readFileSync(out, 'utf8'), /veyra\.views\.diff\.1/)
  const check = (...args) =>
    spawnSync(process.execPath, ['src/cli.mjs', 'view', program, '--against', path, ...args], {
      encoding: 'utf8',
    })
  const collides = check('-o', path)
  assert.equal(collides.status, 1)
  assert.match(collides.stderr, /replace an input/)
  assert.equal(readFileSync(path, 'utf8'), input)
  writeFileSync(path, 'bad')
  const bad = check('--json')
  assert.equal(bad.status, 1)
  assert.match(JSON.parse(bad.stderr).error, /view --json/)
})

test('threshold decisions include equality, ignore gaps and use indices of recorded samples', () => {
  const a = sample([[0.49, 0.5, 0.5, 0.6, null]])
  const b = sample([[0.5, 0.51, 0.49, 0.5, 0.7]])
  const c = compareViews(a, b, { threshold: 0.5 }).views[0]
  assert.deepEqual(c.crossings, { threshold: 0.5, up: 1, down: 1, first: 0, gaps: 1 })
  assert.equal(c.changed, 5)
  assert.throws(() => compareViews(a, b, { threshold: NaN }), /finite/)
  assert.equal(compareViews(a, b).views[0].crossings, undefined)
  const pair = sample(
    [
      [1, 2],
      [3, 4],
    ],
    'scatter',
  )
  assert.equal(compareViews(pair, pair, { threshold: 1 }).views[0].crossings, undefined)
})

test('the two published landing runs retain all decisions in command-line mode', t => {
  const dir = mkdtempSync(join(tmpdir(), 'view-test-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const program = 'examples/radar.vey'
  const call = (...params) =>
    execFileSync(process.execPath, ['src/cli.mjs', 'view', program, '--json', ...params], {
      encoding: 'utf8',
    })
  const path = join(dir, 'seed42.json')
  const baseline = call('main', '42')
  assert.equal(JSON.parse(baseline).result, 6042)
  writeFileSync(path, baseline)
  const current = JSON.parse(call('main', '67', '--against', path, '--threshold', '.5'))
  assert.equal(current.result, 5760)
  assert.deepEqual(current.comparison.views[0].crossings, {
    threshold: 0.5,
    up: 583,
    down: 191,
    gaps: 0,
    first: 674,
  })
  assert.equal(current.comparison.views[2].changed, 0)
  for (const args of [
    ['--threshold', '0'],
    ['--threshold', 'Infinity', '--against', path],
  ]) {
    const bad = spawnSync(process.execPath, ['src/cli.mjs', 'view', program, '--json', ...args], {
      encoding: 'utf8',
    })
    assert.equal(bad.status, 1)
    assert.match(JSON.parse(bad.stderr).error, /threshold/)
  }
})
