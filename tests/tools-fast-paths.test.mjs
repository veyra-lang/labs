import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createSheet,
  cpuProfile,
  pose2D,
  timeSeries,
  vectorIndex,
} from '../packages/tools/index.mjs'

const operations = {
  '+': (x, y) => x + y,
  '-': (x, y) => x - y,
  '*': (x, y) => x * y,
  '/': (x, y) => x / y,
  min: Math.min,
  max: Math.max,
}
const many = (n, fn) => Array.from({ length: n }, (_, i) => fn(i))
function recompute(cells) {
  const values = new Float64Array(cells.length)
  for (const [i, cell] of cells.entries()) {
    if (typeof cell === 'number') values[i] = cell
    else {
      const [op, a, b] = cell
      values[i] = operations[op](values[a], values[b])
    }
  }
  return values
}

test('ordered forests preserve operand order, dependent notifications and changes after a batch', () => {
  let state = 910429
  const next = n =>
    Math.floor(((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296) * n)
  for (const n of [1, 3, 7, 65, 123, 527, 2053]) {
    const cells = many(n, i => [0, -0, 2, -3, 1e280, 1e-280, 13][i % 7])
    const indices = many(n, i => i)
    const parents = []
    while (indices.length > 1) {
      const a = indices.splice(next(indices.length), 1)[0]
      const b = indices.splice(next(indices.length), 1)[0]
      const i = cells.length
      parents[a] = parents[b] = i
      cells.push([Object.keys(operations)[next(6)], a, b])
      indices.push(i)
    }
    const sheet = createSheet(cells)
    const snapshot = () => assert.deepEqual(sheet.snapshot(), recompute(cells))
    snapshot()
    let calls = 0,
      version = 0,
      dirty = []
    const stop = sheet.subscribe(changed => {
      calls++
      dirty = [...changed]
      assert.throws(() => sheet.set(0, 8), /subscriber/)
    })
    for (let turn = 0; turn < 30; turn++) {
      const i = next(n)
      const x = [0, -0, -1, 1e280, -1e-280, 46][next(6)]
      const changed = !Object.is(cells[i], x)
      const path = []
      if (changed) for (let k = i; k !== undefined; k = parents[k]) path.push(k)
      cells[i] = x
      assert.equal(sheet.set(i, x), path.length)
      if (changed) {
        version++
        assert.deepEqual(dirty, path)
      }
      assert.equal(calls, version)
      assert.equal(sheet.version, version)
      snapshot()
      if (turn === 7 && n > 1) {
        const first = next(n),
          second = (first + 1) % n
        const saved = sheet.snapshot()
        assert.throws(
          () =>
            sheet.batch([
              [first, 1],
              [n, 0],
            ]),
          /formula/,
        )
        assert.deepEqual(sheet.snapshot(), saved)
        const changed = sheet.batch([
          [first, 5],
          [second, 19],
          [first, 17],
        ])
        version++
        cells[first] = 17
        cells[second] = 19
        assert.equal(dirty.length, changed)
        assert.equal(new Set(dirty).size, changed)
        for (const j of dirty) {
          if (parents[j] !== undefined) assert(dirty.indexOf(parents[j]) > dirty.indexOf(j))
        }
        snapshot()
      }
    }
    stop()
    const before = calls
    sheet.set(0, 39)
    cells[0] = 39
    assert.equal(calls, before)
    snapshot()
  }
})

test('forward, shared and duplicate operands preserve general graph behavior', () => {
  const s = createSheet([2, 4, ['-', 0, 1], ['*', 4, 2], ['+', 2, 2], ['/', 0, 1]])
  assert.deepEqual([...s.snapshot()], [2, 4, -2, 8, -4, 0.5])
  assert.equal(s.set(1, 8), 5)
  assert.deepEqual([...s.snapshot()], [2, 8, -6, 72, -12, 0.25])
  assert.throws(() => createSheet([3, 5, ['+', 0, 1], ['+', 4, 2], ['*', 3, 2]]), /Cyclic/)
  assert.throws(() => createSheet([3, 5, ['?', 0, 1]]), TypeError)
  assert.throws(() => createSheet([3, 5, ['+', 2 ** 33, 1]]), RangeError)
  assert.throws(() => createSheet([3, 5, ['+', 0.1, 1]]), RangeError)
  assert.throws(() => createSheet([3, Infinity]), TypeError)
})

test('tree edits keep logical labels, operand order and versions across storage sizes', () => {
  const values = [0, -0, Number.MIN_VALUE, -Number.MAX_VALUE, Number.MAX_VALUE, 2, 0.25, 1, -3]
  const operators = Object.keys(operations)
  for (const n of [2, 3, 5, 19, 53, 64, 65, 127, 512, 513]) {
    for (const op of [...operators, 'mixed']) {
      for (const reverse of [false, true]) {
        const cells = many(n, i => values[i % values.length])
        const order = many(n, i => (reverse ? n - 1 - i : i))
        const owner = []
        for (let i = 0; i < n - 1; i++) {
          const left = order[2 * i],
            right = order[2 * i + 1]
          owner[left] = owner[right] = cells.length
          order.push(cells.length)
          cells.push([op === 'mixed' ? operators[i % operators.length] : op, left, right])
        }
        const s = createSheet(cells)
        const verify = () => assert.deepEqual(s.snapshot(), recompute(cells))
        verify()
        const edits = []
        const stop = s.subscribe(ids => {
          assert.throws(() => s.batch([[0, 7]]), /subscriber/)
          edits.push(Array.from(ids))
        })
        let version = 0
        for (const i of [0, n - 1, n >> 1, 0]) {
          const next = Object.is(cells[i], -0) ? 0 : -0
          const path = []
          for (let j = i; j !== undefined; j = owner[j]) path.push(j)
          assert.equal(s.set(i, next), path.length)
          assert.equal(s.set(i, next), 0)
          cells[i] = next
          assert.equal(s.version, ++version)
          assert.deepEqual(edits.pop(), path)
          verify()
        }
        const before = s.snapshot()
        assert.throws(
          () =>
            s.batch([
              [0, 11],
              [n, 21],
            ]),
          /formula/,
        )
        assert.deepEqual(s.snapshot(), before)
        assert.equal(s.version, version)
        const count = s.batch([
          [0, 11],
          [n - 1, 7],
          [0, 5],
        ])
        cells[0] = 5
        cells[n - 1] = 7
        const seen = edits.pop()
        assert.equal(count, seen.length)
        assert.equal(new Set(seen).size, count)
        assert.deepEqual(seen.slice(0, 2), [0, n - 1])
        assert.equal(seen.at(-1), cells.length - 1)
        assert.equal(s.version, ++version)
        verify()
        stop()
        s.set(n - 1, 12)
        cells[n - 1] = 12
        verify()
        assert.equal(edits.length, 0)
      }
    }
  }
})

test('sparse trees and disconnected inputs retain the original graph after a refused layout', () => {
  for (const n of [4, 17, 1031]) {
    const cells = many(n, i => i + 1)
    for (let i = 1; i < n; i++) cells.push(['-', i === 1 ? 0 : cells.length - 1, i])
    for (const extra of [[], [10, 20, ['/', cells.length, cells.length + 1]]]) {
      const input = cells.concat(extra)
      const s = createSheet(input)
      assert.equal(s.set(0, 27), n)
      input[0] = 27
      assert.deepEqual(s.snapshot(), recompute(input))
      assert.equal(
        s.batch([
          [0, 5],
          [1, 4],
        ]),
        n + 1,
      )
      input[0] = 5
      input[1] = 4
      assert.deepEqual(s.snapshot(), recompute(input))
      assert.equal(s.set(n - 1, 7), 2)
      input[n - 1] = 7
      assert.deepEqual(s.snapshot(), recompute(input))
    }
  }
})

test('profile IDs can be consecutive near the safe integer limit or arbitrarily shuffled', () => {
  for (const ids of [
    [0, 1, 2],
    [Number.MAX_SAFE_INTEGER - 2, Number.MAX_SAFE_INTEGER - 1, Number.MAX_SAFE_INTEGER],
    [100, 101, 45],
    [8, 321132, 19],
  ]) {
    const nodes = ids.map((id, i) => ({ id, children: i ? [] : ids.slice(1) }))
    const input = { nodes, samples: [ids[0], ids[2], ids[1], ids[2]], timeDeltas: [2, 3, 5, 7] }
    const out = cpuProfile(input)
    assert.equal(out.micros, 17)
    assert.deepEqual(
      out.frames.map(x => x.self),
      [2, 5, 10],
    )
    assert.deepEqual(
      out.frames.map(x => x.total),
      [17, 5, 10],
    )
    assert.throws(
      () => cpuProfile({ ...input, samples: [String(ids[0])], timeDeltas: [1] }),
      /Unknown/,
    )
    assert.throws(() => cpuProfile({ ...input, nodes: [...nodes, { id: ids[1] }] }), /Duplicate/)
  }
})

test('a changing viewport honors exact ties, gaps, negative zero and fractional boundaries', () => {
  const input = Float64Array.from(
    many(2057, i => (i % 11 === 0 ? NaN : i % 7 === 0 ? -0 : (i % 3) - 1)),
  )
  const series = timeSeries(input)
  for (const [start, end] of [
    [0, 2057],
    [1, 2056],
    [5, 11],
    [11, 12],
    [209, 1701],
  ]) {
    for (const width of [1, 7, 91, 157, 1733, 8192]) {
      const count = Math.min(width, end - start)
      const delta = (end - start) / count
      const actual = series.window(width, start, end)
      for (let j = 0; j < count; j++) {
        const a = start + Math.floor(j * delta)
        const b = j + 1 === count ? end : start + Math.floor((j + 1) * delta)
        let lo = -1,
          hi = -1,
          missing = 0
        for (let i = a; i < b; i++) {
          if (Number.isNaN(input[i])) missing++
          else {
            if (lo === -1 || input[i] < input[lo]) lo = i
            if (hi === -1 || input[i] > input[hi]) hi = i
          }
        }
        assert.deepEqual([actual.lo[j], actual.hi[j], actual.gaps[j]], [lo, hi, missing])
      }
    }
  }
})

test('a reused pose matches fresh instances on changing phases and signed endpoints', () => {
  const parents = Int32Array.of(-1, 0, 1, 0)
  const a = Float32Array.of(0, 0, -0, 1, 1, 0, 1, -1, 3.141592, 2, 4, 0)
  const b = Float32Array.of(2, 5, 0, 2, 2, -0, 1, -3, -3.141593, -2, -1, -1.7)
  const pose = pose2D(parents, a, b)
  for (const phase of [0.375, -2, 0.25, 1.3, 1, 0, -0, 0.75, 0.03125]) {
    assert.deepEqual(pose.blend(phase), pose2D(parents, a, b).blend(phase))
  }
})

test('bulk numeric input retains a private copy and rejects infinities and invalid vectors', () => {
  const samples = Float64Array.of(-0, 0, Number.MIN_VALUE, Number.MAX_VALUE, NaN)
  new BigUint64Array(samples.buffer)[4] = 0xfff8000000000314n
  const chart = timeSeries(samples)
  samples.fill(19)
  assert(Object.is(chart.at(0), -0))
  assert.equal(chart.at(2), Number.MIN_VALUE)
  assert.equal(chart.at(3), Number.MAX_VALUE)
  assert.deepEqual(
    new BigUint64Array(Float64Array.of(chart.at(4)).buffer),
    new BigUint64Array(Float64Array.of(NaN).buffer),
  )
  const points = Float32Array.of(1, 0, 0, 1, 1e30, -1e30)
  const index = vectorIndex(points, 2)
  points.fill(0)
  assert.equal(index.search([1, 0])[0].index, 0)
  for (const invalid of [-Infinity, Infinity, NaN]) {
    if (!Number.isNaN(invalid)) assert.throws(() => timeSeries(Float64Array.of(invalid)), TypeError)
    assert.throws(() => vectorIndex(Float32Array.of(0, invalid), 1), TypeError)
    assert.throws(() => index.search(Float32Array.of(1, invalid)), TypeError)
    assert.throws(
      () => pose2D([-1], Float32Array.of(1, 0, invalid), Float32Array.of(0, 0, 0)),
      TypeError,
    )
  }
  assert.throws(() => vectorIndex([Number.MAX_VALUE], 1), RangeError)
  assert.throws(() => vectorIndex(['1'], 1), TypeError)
})
