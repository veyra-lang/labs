import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { compile, instantiate } from '../src/index.mjs'
import {
  Shift,
  compareShifts,
  railProof,
  restoreShift,
  verifyShift,
} from '../gallery/rail/ledger.mjs'
import { Reels, screening, restoreReels, reelProof } from '../gallery/echo/reels.mjs'
import {
  Journal,
  verifyJournal,
  restoreJournal,
  glyphProof,
  fieldTrial,
} from '../gallery/runes/journal.mjs'

const file = id => read(new URL('../gallery/' + id + '/sim.vey', import.meta.url), 'utf8')
const rail = file('rail'),
  echo = file('echo'),
  runes = file('runes')
const railVM = compile(rail),
  echoVM = compile(echo),
  runeVM = compile(runes)
function testProof(source, inspect) {
  for (const debug of [false, true]) {
    const vm = instantiate(compile(source, { tests: true, fuel: 100000000, debug, simd: false }))
    vm.call(vm.manifest.tests.at(-1).name)
    inspect(vm)
  }
}
function atomic(log, restore, edits) {
  const before = log.capture()
  for (const invalid of ['null', '[]', '{}', '{', { ...before, extra: true }]) {
    assert.throws(() =>
      restore(log, typeof invalid === 'string' ? invalid : JSON.stringify(invalid)),
    )
    assert.deepEqual(log.capture(), before)
  }
  for (const edit of edits) {
    const changed = structuredClone(before)
    edit(changed)
    assert.throws(() => restore(log, JSON.stringify(changed)))
    assert.deepEqual(log.capture(), before)
  }
}
function dispatch(level, wait) {
  const log = new Shift(instantiate(railVM), level)
  if (!wait) log.command(4)
  log.command(8)
  log.command(16)
  while (log.get('phase') === 1 && log.ticks < 10800) {
    for (const i of [0, 1]) {
      const next = log.e.nextTrain(i)
      if (next < 0) continue
      const required = log.a['train.target'][next] === (i ? 2 : 0)
      if (required !== !!log.get(i ? 'east' : 'west')) log.command(1 << i)
    }
    log.step()
  }
  return log
}

test('Last Train Home: every transfer is observed on the actual carriage, including missed boardings', () => {
  for (const level of [0, 1, 2])
    for (const held of [true, false]) {
      const log = dispatch(level, held)
      const data = log.capture()
      assert.equal(data.result.phase, 2)
      assert.equal(data.tickets.length, data.result.seats)
      assert.equal(data.tickets.filter(row => row[3] === 2).length, data.result.home)
      assert.equal(data.tickets.filter(row => row[3] === 1).length, data.result.waiting)
      assert.equal(data.tickets.filter(row => row[6] > 0).length, data.result.connected)
      assert.ok(log.changes.length === 50)
      for (const [from, town, via, status, off, ready, board, arrive] of data.tickets) {
        if (off > 0) {
          assert.ok(ready > off)
          if (board) {
            assert.ok(via > from && board >= ready && arrive > board)
            assert.equal(log.a['train.path'][via - 1], town)
          } else assert.equal(status, 1)
        } else assert.equal(from, via)
      }
      const restored = verifyShift(log.vm, JSON.stringify(data))
      assert.deepEqual(restored.capture(), data)
      assert.deepEqual(restored.times, log.times)
      if (level === 1 && held) {
        const comparison = compareShifts(log)
        assert.equal(comparison.hold.home, 195)
        assert.equal(comparison.onTime.home, 186)
        assert.ok(comparison.onTime.elapsedMs < comparison.hold.elapsedMs)
        testProof(railProof(rail, data), vm => {
          assert.equal(vm.exports.home.value, 195)
          assert.equal(vm.exports.connected.value, 50)
          assert.equal(vm.exports.score.value, 5625)
        })
      }
    }
})

test('Last Train Home: same-tick toggles cancel, partial and failed shifts restore without rewriting outcomes', () => {
  const log = new Shift(instantiate(railVM))
  for (let i = 0; i < 500; i++) {
    log.command(4)
    log.command(1)
  }
  assert.deepEqual(log.inputs, [])
  log.command(8)
  for (let i = 0; i < 55; i++) log.step()
  const partial = log.capture()
  assert.equal(compareShifts(log), null)
  while (log.step()) {}
  assert.equal(log.get('phase'), -1)
  const lost = log.capture()
  assert.equal(log.command(1), false)
  restoreShift(log, JSON.stringify(partial))
  assert.deepEqual(log.capture(), partial)
  while (log.step()) {}
  assert.deepEqual(log.capture(), lost)
  atomic(log, restoreShift, [
    d => (d.tickets[0][3] = 99),
    d => (d.columns.buttons[1] = 'script'),
    d => d.arrivals[0][4]++,
    d => (d.ticks = 10801),
    d => d.commands.push([1, 0]),
    d => (d.result.score += 1),
    d =>
      (d.commands = [
        [0, 1],
        [0, 8],
      ]),
    d => (d.commands[0][0] = 1),
  ])
})

function heist() {
  const reels = new Reels(instantiate(echoVM), 3)
  const a = reels.a
  const walk = (x, y) => {
    reels.walk(x, y)
    for (let i = 0; i < 720 && reels.get('moving'); i++) reels.step(0, 0)
  }
  for (let i = 0; i < 3; i++) {
    walk(a['plate.x'][i], a['plate.y'][i])
    reels.cut()
  }
  walk(reels.get('meetX'), reels.get('meetY'))
  walk(53, 196)
  reels.cut()
  walk(reels.get('lootX'), reels.get('lootY'))
  walk(reels.get('meetX'), reels.get('meetY'))
  for (let i = 0; i < 720; i++) reels.step(0, 0)
  return reels
}

test('Second Take: editing table isolates the exact frame on which the only diamond changes hands', () => {
  const reels = heist(),
    record = reels.capture()
  assert.equal(record.result.won, 1)
  const { shots } = screening(reels.vm, JSON.stringify(record), true)
  assert.equal(shots.length, 5)
  const final = shots.at(-1)
  const { exchange, take, courier, tick } = record.result
  assert.ok(exchange >= 0)
  assert.equal(final[exchange].owner, take)
  assert.equal(final[exchange + 1].owner, courier)
  assert.ok(final.slice(exchange + 1).every(frame => frame.owner === courier))
  assert.equal(final.length, tick + 1)
  assert.deepEqual(final.at(-1).points, record.result.points)
  const loaded = new Reels(instantiate(echoVM))
  restoreReels(loaded, JSON.stringify(record))
  assert.deepEqual(loaded.capture(), record)
  testProof(reelProof(echo, record), vm => {
    assert.equal(vm.exports.exchange.value, exchange)
    assert.equal(vm.exports.owner.value, courier)
  })
  atomic(reels, restoreReels, [
    d => (d.takes[0][0][0] = 'walk(0)'),
    d => d.takes[1].push([0, 0, 721]),
    d => d.takes.push([]),
    d => d.result.exchange--,
    d => (d.result.points[4][1] += 1),
    d => d.takes[0].splice(0, 1),
    d => (d.hz = 120),
  ])
})

test('Second Take: an abandoned path disappears, held directions compress and an automatic cut can resume', () => {
  const reels = new Reels(instantiate(echoVM), 1)
  for (let i = 0; i < 80; i++) {
    reels.walk(550, 250)
    reels.wait()
    reels.step(1, -1)
    reels.undo()
  }
  assert.deepEqual(reels.takes, [[]])
  for (let i = 0; i < 80; i++) {
    reels.walk(600 - i, 100 + i)
    reels.wait()
  }
  assert.equal(reels.takes[0].length, 2)
  for (let i = 0; i < 720; i++) reels.step(1, 0)
  assert.equal(reels.get('take'), 1)
  assert.equal(reels.takes[0].length, 3)
  for (let i = 0; i < 50; i++) reels.step(0, 1)
  const record = reels.capture()
  reels.undo()
  assert.equal(reels.get('tick'), 0)
  restoreReels(reels, JSON.stringify(record))
  assert.deepEqual(reels.capture(), record)
  testProof(reelProof(echo, record), vm => assert.equal(vm.exports.tick.value, 50))
})

function trace(book, points, learn = -1) {
  book.e.begin()
  for (const [x, y] of points) book.e.plot(x, y)
  const accepted = book.cast(learn)
  book.e.feedback.value = 0
  return accepted
}
const square = [
  [-0.6, -0.5],
  [-0.52, 0.62],
  [0.52, 0.62],
  [0.6, -0.5],
  [-0.6, -0.5],
]
const trial = () => new Journal(instantiate(runeVM))

test('Runeweaver: the three cutaways use the real 48 drops and the powered lane count', () => {
  const book = trial(),
    before = book.capture()
  for (const [mode, left, right, wet] of [
    [0, 0, 0, 0],
    [1, 0, 48, 21],
    [2, 24, 24, 41],
  ]) {
    const study = fieldTrial(book.vm, mode)
    const first = study.inspect(0).readings
    assert.equal(first.drops, 48)
    assert.equal(first.wet, 0)
    const rain = study.inspect(160).readings
    assert.deepEqual(rain, { left, right, wet, drops: 0, powered: 0 })
    const after = study.inspect(229).readings
    assert.deepEqual(after, { left, right, wet, drops: 0, powered: wet })
    assert.deepEqual(study.inspect(0).readings, first)
  }
  assert.deepEqual(book.capture(), before)
})

test('Runeweaver: own glyphs survive a fresh trial, an invalid duplicate, a timeout and a complete recording', () => {
  const book = trial()
  assert.equal(trace(book, square, 0), true)
  assert.equal(trace(book, square, 1), false)
  assert.equal(trace(book, square), true)
  assert.deepEqual(verifyJournal(book.vm, JSON.stringify(book.capture())).capture(), book.capture())
  book.start()
  assert.equal(trace(book, square), true)
  assert.equal(book.get('roundNo'), 1)
  for (let i = 0; i < 814; i++) book.step()
  assert.equal(book.get('hearts'), 2)
  for (let k = 1; k < 9; k++) {
    const slot = k % 3
    const points = Array.from({ length: 20 }, (_, i) =>
      Array.from(book.a.runes.slice(slot * 40 + 2 * i, slot * 40 + 2 * i + 2)),
    )
    assert.equal(trace(book, points), true)
    for (let j = 0; j < 175 && book.get('effect'); j++) book.step()
  }
  const record = book.capture()
  assert.equal(record.result.roundNo, 9)
  assert.equal(record.result.hearts, 2)
  assert.equal(record.result.bestStreak, 8)
  assert.equal(record.result.result, 1)
  assert.equal(record.result.powered, 41)
  assert.equal(record.flows.length, 3)
  assert.equal(book.step(), false)
  assert.deepEqual(book.capture(), record)
  const copy = trial()
  restoreJournal(copy, JSON.stringify(record))
  assert.deepEqual(copy.capture(), record)
  assert.deepEqual(copy.a.runes, book.a.runes)
  testProof(glyphProof(runes, record), vm => assert.equal(vm.exports.hearts.value, 2))
  atomic(book, restoreJournal, [
    d => d.flows[1].left++,
    d => (d.recognized[0][1] = 2),
    d => (d.strokes[0][2][0] = false),
    d => d.strokes[0][2].push(0),
    d => (d.strokes[0][2][0] = 2),
    d => d.templates.splice(0, 40, ...d.templates.slice(40, 80)),
    d => (d.frames = 1000000),
    d => (d.result.lit = 3),
  ])
})
