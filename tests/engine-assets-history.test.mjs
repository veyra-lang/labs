import test from 'node:test'
import assert from 'node:assert/strict'
import { TickLoop } from '../packages/engine/runtime.mjs'

const source = 'state score = 0 pub fn advance(n: int) { score += n }'
test('a wrapped command buffer stays unexportable after a seek or branch until reset', () => {
  for (const byteInputs of [false, true]) {
    const loop = new TickLoop(source, {
      init: null,
      historyTicks: 4,
      interval: 2,
      commandLimit: 6,
      byteInputs,
    })
    try {
      for (const input of [1, 2, 3, 4, 5, 6]) loop.step(input)
      assert.equal(loop.replayable, true)
      assert.deepEqual([...loop.commands()], [1, 2, 3, 4, 5, 6])
      loop.step(7)
      assert.equal(loop.replayable, false)
      loop.seek(5)
      assert.equal(loop.vm.exports.score.value, 15)
      assert.equal(loop.replayable, false)
      assert.throws(() => loop.commands(), /new run/)
      loop.step(9)
      assert.equal(loop.vm.exports.score.value, 24)
      assert.throws(() => loop.commands(), /new run/)
      loop.reset()
      assert.equal(loop.replayable, true)
      assert.deepEqual([...loop.commands()], [])
      for (const input of [8, 6, 5, 4]) loop.step(input)
      loop.seek(3)
      loop.step(9)
      assert.deepEqual([...loop.commands()], [8, 6, 5, 9])
    } finally {
      loop.dispose()
    }
  }
})

test('the default command limit records 36,000 ticks including the final available slot', () => {
  const loop = new TickLoop(source, { init: null })
  try {
    for (let i = 0; i < 36000; i++) loop.step(1)
    assert.equal(loop.commands().length, 36000)
    loop.step(7)
    loop.seek(35999)
    assert.equal(loop.vm.exports.score.value, 35999)
    assert.equal(loop.replayable, false)
    assert.throws(() => loop.commands(), /new run/)
  } finally {
    loop.dispose()
  }
})

test('a live update at tick zero preserves state and waits for reset before recording', () => {
  const text =
    'state score = 0 pub fn start() { score = 1 } pub fn advance(command: int) { score += command }'
  const loop = new TickLoop(text)
  try {
    loop.replace(text.replace('score = 1', 'score = 10'))
    assert.equal(loop.vm.exports.score.value, 1)
    assert.equal(loop.replayable, false)
    loop.step(2)
    assert.equal(loop.vm.exports.score.value, 3)
    assert.throws(() => loop.commands(), /new run/)
    loop.reset()
    assert.equal(loop.vm.exports.score.value, 10)
    assert.equal(loop.replayable, true)
  } finally {
    loop.dispose()
  }
})

test('checkpoint intervals that do not divide the history keep only fully replayable blocks', () => {
  let seeks = 0
  for (const byteInputs of [false, true])
    for (let interval = 1; interval <= 8; interval++) {
      for (let historyTicks = interval; historyTicks <= 4 * interval; historyTicks++) {
        const commandLimit = historyTicks + interval
        const loop = new TickLoop(source, {
          init: null,
          interval,
          historyTicks,
          commandLimit,
          byteInputs,
        })
        try {
          const sums = [0]
          const add = key => {
            loop.step(key)
            sums.push(sums.at(-1) + key)
            assert.equal(loop.latest, sums.length - 1)
            for (let t = loop.earliest; t <= loop.latest; t++) {
              loop.seek(t)
              assert.equal(loop.vm.exports.score.value, sums[t])
              seeks++
            }
          }
          for (let i = 1; i <= commandLimit * 3; i++) {
            add(i)
            if (historyTicks === 4 && interval === 3 && i === 8) {
              assert.equal(loop.earliest, 3)
              assert.throws(() => loop.seek(1), /seek target/)
            }
            if (i === 2 * commandLimit) {
              const cut = loop.earliest + 1
              loop.seek(cut)
              sums.length = cut + 1
              add(9)
            }
          }
        } finally {
          loop.dispose()
        }
      }
    }
  assert.ok(seeks > 120000)
})
