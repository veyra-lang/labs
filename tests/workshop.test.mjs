import test from 'node:test'
import assert from 'node:assert/strict'
import { timeSeries, cpuProfile } from '../packages/tools/index.mjs'
import { workshopSheet, batchRows } from '../web/workshop/sheet.mjs'
import { chartWindow, parseTrace } from '../web/workshop/series.mjs'
import { mapLayout, parseLinks, routeEdges } from '../web/workshop/graph.mjs'
import { alternatives, prepareCorpus } from '../web/workshop/text.mjs'
import { parseKeys, joinReport } from '../web/workshop/join.mjs'
import { editLines, lineReport, lineFormat } from '../web/workshop/diff.mjs'
import { pngSize } from '../web/workshop/atlas.mjs'
import { skeletonFor } from '../web/workshop/rig.mjs'
import { profileRows } from '../web/workshop/profile.mjs'

test('one material belongs to 128 quotes, a quantity belongs to one, and batch edits visit shared nodes once', () => {
  const data = workshopSheet()
  assert.equal(data.length, 65536)
  const untouched = data.snapshot().slice(512)
  let ids = []
  const stop = data.subscribe(changed => {
    ids = Array.from(changed)
  })
  assert.equal(data.set(1, 4), 10)
  assert.equal(data.set(0, 7), 384)
  assert.equal(
    data.batch([
      [0, 8],
      [1, 5],
      [2, 8],
      [2, 9],
    ]),
    386,
  )
  assert.equal(new Set(ids).size, 386)
  assert.ok(ids.every(id => id < 512))
  assert.deepEqual(data.snapshot().slice(512), untouched)
  const rows = batchRows(data, 2)
  assert.equal(rows.length, 128)
  assert.deepEqual(rows.slice(0, 2), [
    [1, 8, 5, 40, 48],
    [2, 8, 9, 72, 80],
  ])
  assert.equal(
    rows.reduce((sum, row) => sum + row[4], 0),
    data.get(511),
  )
  assert.equal(batchRows(data, 16383).at(-1)[0], 16384)
  stop()
})

test('chart columns, ties and all-gap windows follow the actual trace at every zoom', () => {
  const input = parseTrace('12.5, 40, -, 5, 40, 0, 1, NaN, 6, 8, 2')
  const data = timeSeries(input)
  for (const power of [0, 1, 2, 3, 4])
    for (let center = 0; center < input.length; center++) {
      const { rows, info, start, end } = chartWindow(data, power, center, 3)
      const slice = input.slice(start, end)
      const present = slice.filter(Number.isFinite)
      const expected = present.length ? slice.indexOf(Math.max(...present)) + start : -1
      assert.equal(info.hi, expected)
      assert.equal(info.missing, slice.length - present.length)
      assert.equal(rows[0][0], start)
      assert.equal(rows.at(-1)[1], end)
      assert.equal(
        rows.reduce((sum, row) => sum + row[6], 0),
        info.missing,
      )
      if (expected >= 0) assert.ok(rows.some(row => row[4] === expected))
      for (const [i, row] of rows.entries()) {
        if (i) assert.equal(rows[i - 1][1], row[0])
        if (row[4] !== '') assert.equal(row[5], input[row[4]])
      }
    }
  assert.equal(chartWindow(data, 4, data.range().hi).start, 1)
  assert.throws(() => parseTrace('1, -3'), /Sample 2/)
  assert.throws(() => parseTrace(''), /Paste/)
})

test('dependency diagrams use the kernel level and ordinal and orient cycles correctly', () => {
  for (const portrait of [false, true]) {
    const model = parseLinks(
      'input -> ui\ninput -> render\nui -> store\nstore -> ui\nstore -> render\nrender -> app',
    )
    const result = mapLayout(model, portrait)
    const axis = portrait ? 'y' : 'x',
      cross = portrait ? 'x' : 'y'
    const { nodes, graph } = result
    for (const a of nodes)
      for (const b of nodes) {
        if (a.level === b.level) {
          assert.equal(a[axis], b[axis])
          if (a.offset < b.offset) assert.ok(a[cross] < b[cross])
        } else if (a.level < b.level) assert.ok(a[axis] < b[axis])
      }
    assert.deepEqual(result.cycles, [['ui', 'store']])
    assert.deepEqual(graph.affected(0), [1, 2, 3, 4])
    const paths = routeEdges(result, model.edges)
    assert.equal(paths.length, model.edges.length)
    assert.ok(paths.every(path => path.startsWith('M') && !/NaN|Infinity/.test(path)))
    const acyclic = mapLayout(
      parseLinks('input -> ui\nui -> store\nstore -> render\nrender -> app'),
      portrait,
    )
    assert.equal(acyclic.cycles.length, 0)
    assert.notEqual(acyclic.nodes[2][axis], nodes.find(x => x.name === 'store')[axis])
  }
  assert.throws(() => parseLinks('A ->'), /names/)
  assert.throws(() => parseLinks('A -> B -> C'), /one arrow/)
})

test('suggested searches only name words that really have postings', () => {
  const db = prepareCorpus('stars and sky\nmoon orbit\n\norbit orbit\n')
  assert.equal(db.documents.length, 3)
  assert.equal(db.index.search('gravity').length, 0)
  const picks = alternatives(db, 'gravity')
  assert.equal(picks[0], 'orbit')
  assert.ok(!picks.includes('planet'))
  for (const word of picks) assert.ok(db.index.search(word).length)
  assert.deepEqual(alternatives(prepareCorpus(''), 'gravity'), [])
  assert.throws(() => prepareCorpus('x\n'.repeat(1025)), /1,024/)
})

test('join diagnostics keep zero input distinct from a missing key and cap materialized pairs', () => {
  assert.deepEqual(parseKeys(''), [])
  assert.deepEqual(parseKeys('\n'), [null])
  assert.deepEqual(parseKeys('A\r\n\r\n B\n'), ['A', null, 'B'])
  const empty = joinReport('', '', 8)
  assert.equal(empty.orders + empty.payments + empty.unmatchedLeft + empty.unmatchedRight, 0)
  const out = joinReport('A\nA\nB\n\n', 'A\nA\nA\nC\n', 2)
  assert.equal(out.rows, 6)
  assert.equal(out.missingOrders, 1)
  assert.equal(out.unmatchedLeft, 2)
  assert.equal(out.unmatchedRight, 1)
  assert.deepEqual(out.pairs, [
    { key: 'A', order: 1, payment: 1 },
    { key: 'A', order: 1, payment: 2 },
  ])
})

test('a textarea edit preserves untouched CRLF, LF, CR and a missing final newline', () => {
  const original = '\uFEFFα\r\nbravo\nc\rd'
  const value = editLines(original, '\uFEFFα\nBravo\nc\nd')
  assert.equal(value, '\uFEFFα\r\nBravo\nc\rd')
  assert.equal(lineFormat(value), 'Mixed')
  assert.equal(lineFormat('x\r\ny\r\n'), 'CRLF')
  const changed = editLines('x\r\ny', 'x\nz\ny', '\r\n')
  assert.equal(changed, 'x\r\nz\r\ny')
  for (const before of ['', original, '\r\n', '\n', 'a\rb', 'a\n\n'])
    for (const after of ['', value, changed, '\r', 'α\n']) {
      const report = lineReport(before, after)
      assert.equal(report.original, before)
      assert.equal(report.edited, after)
      assert.equal(report.added, report.operations.filter(x => x.op === 'insert').length)
    }
  assert.equal(lineReport('x\n'.repeat(2000), 'y\n'.repeat(501)), null)
})

test('PNG header checks reject malformed signatures and excess dimensions before decoding', () => {
  const bytes = new ArrayBuffer(24)
  const data = new DataView(bytes)
  assert.throws(() => pngSize(bytes), /valid PNG/)
  data.setUint32(0, 0x89504e47)
  data.setUint32(4, 0x0d0a1a0a)
  data.setUint32(8, 13)
  data.setUint32(12, 0x49484452)
  data.setUint32(16, 224)
  data.setUint32(20, 224)
  assert.deepEqual(pngSize(bytes), { width: 224, height: 224 })
  data.setUint32(16, 225)
  assert.throws(() => pngSize(bytes), /224/)
  assert.throws(() => pngSize(bytes.slice(0, 18)), /valid PNG/)
})

test('editing one shoulder moves its hand and leaves the other arm alone', () => {
  const a = skeletonFor(94, -123).rig.blend(1)
  const b = skeletonFor(-80, -123).rig.blend(1)
  assert.notDeepEqual(a.slice(11 * 6 + 4, 12 * 6), b.slice(11 * 6 + 4, 12 * 6))
  assert.deepEqual(a.slice(12 * 6, 13 * 6), b.slice(12 * 6, 13 * 6))
  assert.deepEqual(a.slice(3 * 6 + 4, 4 * 6), b.slice(3 * 6 + 4, 4 * 6))
})

test('two functions on one line keep distinct columns and shares remain undefined for zero-duration inputs', () => {
  const profile = (a, b) =>
    cpuProfile({
      nodes: [
        { id: 1, children: [2, 3], callFrame: { functionName: 'frame' } },
        {
          id: 2,
          callFrame: { functionName: 'callback', url: 'app.js', lineNumber: 0, columnNumber: 0 },
        },
        {
          id: 3,
          callFrame: { functionName: 'callback', url: 'app.js', lineNumber: 0, columnNumber: 9 },
        },
      ],
      samples: [2, 3],
      timeDeltas: [a, b],
    })
  const diff = profileRows(profile(10, 30), profile(25, 25))
  assert.deepEqual(
    diff.filter(x => x.name === 'callback').map(x => [x.location, x.delta, x.shareChange]),
    [
      ['app.js:1:1', 15, 25],
      ['app.js:1:10', -5, -25],
    ],
  )
  assert.ok(profileRows(profile(0, 0), profile(1, 1)).every(x => x.shareChange === null))
})
