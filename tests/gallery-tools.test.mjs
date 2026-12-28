import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { wif } from '../gallery/loom/draft.mjs'
import { load } from '../src/index.mjs'
import { csvSelection, numeric, readCSV } from '../gallery/rows/csv.mjs'

const demo = id => load(read('gallery/' + id + '/sim.vey', 'utf8'))
const close = (v, w, eps = 1e-5) => assert.ok(Math.abs(v - w) <= eps, `${v} differs from ${w}`)
const indices = (a, e) => Array.from(a.selectedId.slice(0, e.selected.value))
function lasso(vm, points) {
  const { arrays: a, exports: e } = vm
  for (const [i, [x, y]] of points.entries()) {
    a.vx[i] = x
    a.vy[i] = y
  }
  e.lasso(points.length)
  e.aggregate()
}

test('Rows tests original coordinates, intersects brushes and exports sorted source records', async () => {
  const vm = demo('rows'),
    { arrays: a, exports: e } = vm
  const data = readCSV(
    '\ufeffx;y;"title;note"\r\n0;0;λ\r\n7;7;"two,\nlines"\r\n7.5;7.1;"=sum(5,2)"\r\n100;100;Ω\r\n;25;missing\r\n-0;12;ν\r\n',
  )
  for (const [i, row] of data.rows.entries()) [a.x[i], a.y[i]] = row.map(numeric)
  e.prepare(data.rows.length)
  assert.equal(e.valid.value, 5)
  assert.equal(a.xBin[1], a.xBin[2])
  assert.equal(a.yBin[1], a.yBin[2])
  lasso(vm, [
    [0.073, 0],
    [0.2, 0],
    [0.2, 0.25],
    [0.073, 0.25],
  ])
  assert.deepEqual(indices(a, e), [2])
  assert.equal(await csvSelection(data, a, 1).text(), 'x,y,title;note\r\n7.5,7.1,"\'=sum(5,2)"\r\n')
  e.filterY(0, 2)
  e.aggregate()
  assert.equal(e.selected.value, 0)
  assert.equal(await csvSelection(data, a, 0).text(), 'x,y,title;note\r\n')
  lasso(vm, [])
  assert.deepEqual(indices(a, e), [0])
  e.filterY(0, 63)
  lasso(vm, [
    [0, 0],
    [0.07, 0],
    [0.07, 0.07],
    [0, 0.07],
  ])
  assert.deepEqual(indices(a, e), [0, 1])
  assert.deepEqual(readCSV(await csvSelection(data, a, 2).text()).rows, data.rows.slice(0, 2))
  assert.throws(() => readCSV('x,y\n0,1,2'), /field count/)
  assert.throws(() => readCSV('x,y\n"missing,2'), /Unclosed/)
  assert.deepEqual(readCSV('"a,\n""b"""\tx\r1\t2').header, ['a,\n"b"', 'x'])
})

test('Rows handles constant axes and compares concave paths against a reference', () => {
  const vm = demo('rows'),
    { arrays: a, exports: e } = vm
  const n = 5029
  for (let i = 0; i < n; i++) {
    a.x[i] = i % 101
    a.y[i] = (i * 43) % 101
  }
  e.prepare(n)
  const p = [
    [0.18, 0.13],
    [0.93, 0.31],
    [0.59, 0.48],
    [0.94, 0.97],
    [0.48, 0.61],
    [0.06, 0.79],
    [0.3, 0.53],
    [0.18, 0.13],
  ]
  const expected = []
  for (let i = 0; i < n; i++) {
    const x = a.x[i] / 100,
      y = a.y[i] / 100
    let inside = false,
      boundary = false
    for (let j = 1; j < p.length; j++) {
      const [x0, y0] = p[j - 1],
        [x1, y1] = p[j]
      const cross = x0 + ((x1 - x0) * (y - y0)) / (y1 - y0)
      if (y > y0 !== y > y1 && x < cross) inside = !inside
      if (y >= Math.min(y0, y1) && y <= Math.max(y0, y1) && Math.abs(cross - x) < 1e-10)
        boundary = true
    }
    if (inside || boundary) expected.push(i)
  }
  lasso(vm, p)
  assert.deepEqual(indices(a, e), expected)
  lasso(vm, p.toReversed())
  assert.deepEqual(indices(a, e), expected)
  a.x.fill(7, 0, 3)
  a.y.set([4, 8, 12])
  e.prepare(3)
  assert.deepEqual(indices(a, e), [0, 1, 2])
  lasso(vm, [
    [0.4, 0.4],
    [0.6, 0.4],
    [0.6, 0.6],
    [0.4, 0.6],
  ])
  assert.deepEqual(indices(a, e), [1])
  e.filterX(0, 2)
  e.aggregate()
  assert.equal(e.selected.value, 0)
  a.x.fill(NaN, 0, 3)
  e.prepare(3)
  assert.equal(e.valid.value, 0)
  assert.equal(e.selected.value, 0)
})

function checkHead(a, temp, leftOnly) {
  for (let i = 0; i < 8; i++) {
    const scores = Array.from({ length: 8 }, (_, j) => {
      let sum = 0
      for (let d = 0; d < 4; d++) sum += a.query[4 * i + d] * a.key[4 * j + d]
      const score = sum / (2 * temp)
      close(a.scores[i * 8 + j], score, 1e-4)
      return (leftOnly && j > i) || a.mode[j] === 1 ? -Infinity : score
    })
    const top = Math.max(...scores)
    const exp = scores.map(v => (Number.isFinite(v) ? Math.exp(v - top) : 0))
    const denom = exp.reduce((l, r) => l + r) || 1
    const expected = exp.map(x => x / denom)
    for (let j = 0; j < 8; j++) close(a.weights[i * 8 + j], expected[j], 3e-6)
    for (let d = 0; d < 3; d++) {
      const target = expected.reduce(
        (sum, w, j) => sum + w * (a.mode[j] === 2 ? 0 : a.value[3 * j + d]),
        0,
      )
      close(a.output[i * 3 + d], target, 0.0004)
    }
  }
}

test('Attention matches a double-precision reference after feature edits, masks and temperature changes', () => {
  const { arrays: a, exports: e } = demo('attention')
  for (let i = 0; i < 8; i++) e.token(i, i % 4, i * 20, 111, 200 - i * 10)
  for (const causal of [true, false]) {
    for (const temp of [0.2, 0.85, 1, 3]) {
      e.run(temp, causal)
      checkHead(a, temp, causal)
    }
  }
  e.edit(0, 0, -6)
  e.edit(1, 5, 3.8)
  e.edit(3, 10, 247.75)
  e.source(4, 1)
  e.source(6, 2)
  e.edit(4, 4, 8)
  e.edit(4, 2, 8)
  for (const causal of [true, false]) {
    e.run(0.3, causal)
    checkHead(a, 0.3, causal)
  }
  e.pair()
  assert.equal(a.output[3], 4)
  e.source(0, 1)
  e.run(1, false)
  assert.equal(a.output[3], 6)
  e.source(0, 2)
  e.run(1, false)
  assert.equal(a.output[3], 3)
  assert.equal(a.weights[8], 0.5)
  e.source(0, 1)
  e.source(1, 1)
  e.run(1, false)
  checkHead(a, 1, false)
  assert.ok(a.output.every(x => x === 0))
})

const maskBit = (array, i) => (array[i >>> 5] >>> (i & 31)) & 1
test('Handloom uses the minimum number of shafts and repairs conflicting picks for a fixed threading', () => {
  const { arrays: a, exports: e } = demo('loom')
  const palettes = ['#a4233a', '#fae6b8']
  for (let trial = 0; trial < 80; trial++) {
    e.pattern(trial % 6)
    if (trial >= 6)
      for (let k = 0; k < 1 + (trial % 10); k++) {
        const i = (k * 11 + trial * 7) % 16,
          j = (k * 3 + trial * 5) % 16
        e.flip(i, j, !e.cell(j * 16 + i), trial % 2 === 0)
      }
    const original = a.warp.slice()
    const signature = new Set(
      Array.from({ length: 16 }, (_, i) =>
        Array.from({ length: 16 }, (_, j) => maskBit(original, j * 16 + i)).join(''),
      ),
    ).size
    assert.equal(e.required.value, signature)
    e.loom(signature)
    assert.equal(e.clashes.value, 0)
    for (let i = 0; i < 256; i++)
      assert.equal(maskBit(original, i), (a.lifts[i >>> 4] >>> a.threading[i & 15]) & 1)
    if (signature <= 2) continue
    e.loom(2)
    assert.ok(e.clashes.value > 0)
    assert.throws(() => wif(a, 2, palettes), /conflicting/)
    let minimal = 0,
      conflicts = 0
    for (let j = 0; j < 16; j++) {
      for (let shaft = 0; shaft < 2; shaft++) {
        const count = [0, 0]
        for (let i = 0; i < 16; i++)
          if (a.threading[i] === shaft) count[maskBit(original, j * 16 + i)]++
        minimal += Math.min(...count)
        if (Math.min(...count) > 0) conflicts++
      }
    }
    assert.equal(e.edits.value, minimal)
    assert.equal(e.clashes.value, conflicts)
    e.repair()
    assert.equal(e.clashes.value, 0)
    assert.equal(
      Array.from({ length: 256 }, (_, i) => maskBit(original, i) ^ maskBit(a.warp, i)).reduce(
        (x, y) => x + y,
      ),
      minimal,
    )
  }
  e.pattern(4)
  e.loom(2)
  e.rethread(0, 1)
  assert.equal(e.clashes.value, 16)
  e.rethread(0, 0)
  assert.equal(e.clashes.value, 0)
  assert.match(wif(a, 2, palettes), /\[LIFTPLAN\]\r\n1=1\r\n2=2\r\n/)
})

// Exhaustive permutation search over distances from an independent street BFS.
// It does not use any of the solver's distance, partition or timing tables.
function verifySchedule(vm) {
  const { arrays: a, exports: e } = vm
  const stop = i => [a['stop.x'][i], a['stop.y'][i]]
  const now = e.now.value
  const open = (x, y) =>
    x >= 0 &&
    x <= 14 &&
    y >= 0 &&
    y <= 12 &&
    (x !== 7 || [2, 6, 10].some((row, i) => y === row && e.bridges.value & (1 << i)))
  const bfs = (x, y) => {
    const queue = [[x, y, 0]],
      costs = new Map()
    for (let i = 0; i < queue.length; i++) {
      const [x, y, t] = queue[i]
      if (costs.has(16 * y + x)) continue
      costs.set(16 * y + x, t)
      for (const [u, v] of [
        [x - 1, y],
        [x + 1, y],
        [x, y - 1],
        [x, y + 1],
      ])
        if (open(u, v)) queue.push([u, v, t + 1])
    }
    return Array.from({ length: 9 }, (_, i) => {
      const [x, y] = stop(i)
      return costs.get(16 * y + x) ?? Infinity
    })
  }
  const jobs = Array.from({ length: 9 }, (_, i) => i)
  const matrix = jobs.map(i => bfs(...stop(i)))
  const plans = []
  const trail = (r, t) => [a['trail.x'][r * 61 + t], a['trail.y'][r * 61 + t]]
  for (let r = 0; r < 2; r++) {
    const [x, y] = trail(r, now)
    assert.deepEqual([x, y], [a['rider.x'][r], a['rider.y'][r]])
    const crossing = x === 7
    const origin = bfs(crossing ? 14 - trail(r, now - 1)[0] : x, y)
    const best = new Map()
    function enumerate(mask, cost, distances) {
      if (!best.has(mask) || cost < best.get(mask)) best.set(mask, cost)
      if (r >= e.fleet.value) return
      for (const i of jobs) {
        if ((e.done.value | mask) & (1 << i)) continue
        const completion = cost + distances[i] + 1
        if (completion <= a['stop.due'][i]) enumerate(mask | (1 << i), completion, matrix[i])
      }
    }
    enumerate(0, now + Number(crossing), origin)
    plans.push(best)
    for (let t = now + 1; t <= e.duration.value; t++) {
      const [u, v] = trail(r, t - 1),
        [p, q] = trail(r, t)
      assert.ok(open(p, q))
      assert.ok(Math.abs(u - p) + Math.abs(v - q) <= 1)
      if (u === 7) assert.equal(p, 14 - trail(r, t - 2)[0])
    }
    const route = jobs
      .filter(i => a['stop.rider'][i] === r)
      .sort((i, j) => a['stop.rank'][i] - a['stop.rank'][j])
    for (const [rank, i] of route.entries()) {
      const arrival = a['stop.arrive'][i],
        complete = a['stop.complete'][i]
      assert.equal(a['stop.rank'][i], rank + 1)
      assert.equal(arrival + 1, complete)
      assert.ok(complete <= a['stop.due'][i])
      assert.deepEqual(trail(r, arrival), stop(i))
      assert.deepEqual(trail(r, complete), stop(i))
      assert.equal(!!e.completed(i), complete <= now)
    }
  }
  const count = mask => mask.toString(2).replaceAll('0', '').length
  assert.equal(e.delivered.value, count(e.done.value))
  let total = 0,
    time = Infinity
  for (const [first, t] of plans[0])
    for (const [second, u] of plans[1]) {
      if (first & second) continue
      const n = count(first | second | e.done.value)
      if (n > total || (n === total && Math.max(t, u) < time)) {
        total = n
        time = Math.max(t, u)
      }
    }
  assert.equal(e.served.value, total)
  assert.equal(e.duration.value, time)
  assert.equal(jobs.filter(i => a['stop.rider'][i] >= 0).length, total)
}

test('Routes replans from actual cells and committed bridge exits, with locked delivered times', () => {
  const vm = demo('routes'),
    { arrays: a, exports: e } = vm
  e.init()
  verifySchedule(vm)
  e.advance(2)
  assert.equal(a['rider.x'][1], 7)
  e.bridge(1)
  verifySchedule(vm)
  assert.equal(a['trail.x'][61 + 3], 8)
  for (let trial = 0; trial < 42; trial++) {
    e.init()
    if (trial % 3 === 0) e.bridge(trial % 2)
    if (trial % 4 === 0) e.riders(1)
    e.advance(1 + (trial % 20))
    const before = e.now.value,
      mask = e.done.value
    const history = () => ({
      x: [...a['trail.x'].slice(0, before + 1), ...a['trail.x'].slice(61, 62 + before)],
      y: [...a['trail.y'].slice(0, before + 1), ...a['trail.y'].slice(61, 62 + before)],
      locked: Array.from({ length: 9 }, (_, i) => i)
        .filter(i => mask & (1 << i))
        .map(i =>
          ['x', 'y', 'due', 'rider', 'rank', 'arrive', 'complete'].map(k => a['stop.' + k][i]),
        ),
    })
    const immutable = history()
    e.bridge(trial % 3)
    if (trial % 6 === 1) {
      e.bridge(0)
      e.bridge(2)
    }
    e.deadline((trial * 7) % 9, ((trial * 13) % 60) + 1)
    e.move(trial % 9, (trial * 5) % 15, (trial * 7) % 13)
    e.riders(1 + (trial % 2))
    assert.deepEqual(history(), immutable)
    assert.equal(e.now.value, before)
    verifySchedule(vm)
    e.advance(60)
    assert.equal(e.delivered.value, e.served.value)
  }
})

function checkConnector(items, src, dst, path) {
  assert.ok(path.length >= 2)
  function attached(id, [x, y]) {
    const { x: u, y: v, w, h, k } = items[id]
    const dx = Math.abs(x - u - w / 2),
      dy = Math.abs(y - v - h / 2)
    assert.ok(
      (dx === 0 && dy === h / 2) || (dy === 0 && dx === (k === 3 ? w / 4 : w / 2)),
      'Anchor belongs to shape ' + id,
    )
  }
  attached(src, path[0])
  attached(dst, path.at(-1))
  for (let i = 1; i < path.length; i++) {
    const [x0, y0] = path[i - 1],
      [x1, y1] = path[i]
    assert.ok((x0 === x1) !== (y0 === y1))
    assert.ok(x1 >= 0 && x1 <= 1200 && y1 >= 0 && y1 <= 820)
    for (const [j, item] of items.entries()) {
      if ((i === 1 && j === src) || (i === path.length - 1 && j === dst)) continue
      const { x, y, w, h } = item
      const avoids =
        Math.max(x0, x1) <= x - 12 ||
        Math.min(x0, x1) >= x + w + 12 ||
        Math.max(y0, y1) <= y - 12 ||
        Math.min(y0, y1) >= y + h + 12
      assert.ok(avoids, 'Connector crosses box ' + j + ' in ' + JSON.stringify(path))
    }
  }
}

test('Shape School routes attached arrows around occupied blocks and follows a moved endpoint', () => {
  const { arrays: a, exports: e } = demo('draw')
  const items = []
  const place = (i, k, x, y, w, h) => {
    assert.equal(e.place(i, k, x, y, w, h), 1)
    items[i] = { k, x, y, w, h }
  }
  const route = (src, dst) => {
    const count = e.route(src, dst)
    const points = Array.from({ length: count }, (_, i) => [a.viaX[i], a.viaY[i]])
    checkConnector(items, src, dst, points)
    return points
  }
  e.clearSheet()
  place(0, 0, 40, 300, 120, 100)
  place(1, 1, 1000, 300, 120, 100)
  assert.deepEqual(route(0, 1), [
    [160, 350],
    [1000, 350],
  ])
  place(2, 2, 500, 140, 200, 420)
  const detour = route(0, 1)
  assert.ok(detour.length >= 4)
  assert.equal(e.place(1, 1, 580, 300, 120, 100), 0)
  assert.deepEqual(route(0, 1), detour)
  place(1, 1, 1000, 232, 120, 100)
  assert.notDeepEqual(route(0, 1), detour)
  e.clearSheet()
  items.length = 0
  for (let i = 0; i < 96; i++) {
    place(
      i,
      i % 4,
      20 + (i % 12) * 98 + (i % 5) * 2,
      20 + Math.floor(i / 12) * 98 + (i % 3) * 2,
      48 + (i % 4) * 4,
      48 + (i % 6) * 4,
    )
  }
  const sample = route(0, 95)
  for (let i = 0; i < 96; i++) for (const offset of [1, 12, 39, 89]) route(i, (i + offset) % 96)
  assert.deepEqual(route(0, 95), sample)
  assert.equal(e.route(-1, 0), 0)
  assert.equal(e.route(1, 1), 0)
  assert.equal(e.place(96, 0, 20, 20, 50, 50), 0)
})
