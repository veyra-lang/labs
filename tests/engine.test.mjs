import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { executablePath } from './native-file.mjs'
import { load, LiveModule, bigInteger } from '../src/index.mjs'
import { buildNative } from '../src/native-build.mjs'
import {
  Stage,
  TickLoop,
  node,
  scene,
  readScene,
  ordered,
  sampleScene,
  sceneSources,
  standalone,
  commandList,
  expandInputs,
} from '../packages/engine/index.mjs'

const routes = {
  orchard: [
    [2, 89],
    [18, 100],
    [2, 177],
  ],
  crossing: [
    [2, 54],
    [4, 112],
    [8, 103],
    [2, 227],
    [4, 16],
    [20, 90],
    [6, 2],
  ],
  midnight: [
    [2, 85],
    [18, 90],
    [2, 15],
    [18, 90],
    [2, 3],
    [18, 53],
  ],
}
for (const [id, pairs] of Object.entries(routes)) {
  test('the ' + id + ' course reaches the portal, rewinds and replays its own native test', () => {
    const game = new Stage(sampleScene(id))
    const actions = expandInputs(pairs)
    assert.deepEqual(commandList(actions), pairs)
    const states = []
    for (const n of actions) {
      states.push(game.state)
      assert.ok(game.step(n))
    }
    const final = game.state
    assert.deepEqual(
      game.events.slice(-1).map(v => v.kind),
      ['FINISHED'],
    )
    assert.equal(game.won, true)
    assert.equal(game.state.lights, 3)
    assert.equal(game.state.falls, 0)
    assert.equal(game.state.tick, actions.length)
    const recording = game.replay()
    const source = game.testSource()
    const second = Stage.fromReplay(JSON.parse(JSON.stringify(recording)))
    assert.deepEqual(second.state, final)
    assert.deepEqual(game.events, second.events)
    assert.equal(game.step(0), false)
    for (const at of [0, 31, 90, 178, 38, 51, 2, 68]) {
      game.seek(at)
      assert.deepEqual(game.state, states[at])
    }
    game.seek(actions.length)
    assert.deepEqual(game.state, final)
    const program = load(source, { tests: true, fuel: 10000000 })
    program.call('$test0')
    // Repeat the exact assertions inside a freestanding native executable.
    const native =
      source
        .replace('pub fn main()', 'fn playTake()')
        .replace('test "recorded playthrough" {', 'pub fn main() -> int {')
        .replace('\n    main()\n', '\n    playTake()\n')
        .trim()
        .slice(0, -1) + '    return score\n}\n'
    const dir = mkdtempSync(join(tmpdir(), 'veyra-level-'))
    try {
      const out = executablePath(dir, 'level')
      buildNative(native, out)
      assert.equal(Number(execFileSync(out, { encoding: 'utf8' })), final.score)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
    game.dispose()
    second.dispose()
  })
}
test('world-space transforms respect the parent and carry the player across a moving deck', () => {
  const level = scene({
    nodes: [
      node('floor', { parent: 'lift' }),
      node('player'),
      node('group', { id: 'lift', axis: 'y', travel: 1.75, duration: 3 }),
    ],
  })
  assert.equal(ordered(level)[0].id, 'lift')
  const game = new Stage(level)
  for (let i = 0; i < 720; i++) game.step(0)
  assert.equal(game.state.falls, 0)
  assert.ok(Math.abs(game.state.playerY) < 1e-4)
  assert.ok(game.state.grounded)
  game.seek(450)
  assert.ok(Math.abs(game.state.playerY - 1.75) < 1e-4)
})
test('input changes create branches and a tick can be inspected without altering the running state', () => {
  const game = new Stage(sampleScene('empty'))
  for (let i = 0; i < 120; i++) game.step(2)
  game.seek(60)
  const state = game.state
  const recording = game.loop.inspect(18)
  assert.ok(recording.ok)
  assert.deepEqual(game.state, state)
  assert.equal(recording.frames.at(-1).globals.tick, 61)
  game.step(18)
  assert.equal(game.state.playerY, recording.frames.at(-1).globals.playerY)
  assert.equal(game.loop.latest, 61)
  assert.throws(() => game.seek(119))
  assert.ok(game.vm.exports.jumps.value === 1)
  game.reset()
  assert.equal(game.loop.latest, 0)
  assert.equal(game.state.tick, 0)
})
test('compatible scripts preserve position, bad updates roll back and replay history is honest', () => {
  const game = new Stage(sampleScene('orchard'))
  for (let i = 0; i < 40; i++) game.step(2)
  const before = game.state
  const original = game.level.script
  assert.throws(() => game.script('invalid'))
  assert.deepEqual(game.state, before)
  const script = original.replace('score += 100', 'score += 240')
  game.script(script)
  assert.deepEqual(game.state, before)
  assert.equal(game.loop.replayable, false)
  assert.throws(() => game.replay(), /new run/)
  for (let i = 0; i < 14; i++) game.step(2)
  assert.equal(game.state.score, 240)
  const after = game.state
  game.script(script.replace('fn onStep() {', 'fn onStep() { assert false'))
  assert.throws(() => game.step(2), /Rolled back/)
  assert.deepEqual(game.state, after)
  assert.equal(game.level.script, script)
  game.reset()
  assert.equal(game.loop.replayable, true)
})
test('a clock drives an unrelated Veyra program at the same tick rate and caps catch-up', () => {
  const text = 'state n = 0 pub fn advance(input: int) { n += input }'
  const small = new TickLoop(text, {
    init: null,
    hz: 120,
    historyTicks: 48,
    interval: 12,
    maxHistory: 64,
    commandLimit: 60,
  })
  for (let i = 0; i < 60; i++) small.advance(1 / 60, 1)
  assert.equal(small.tick, 120)
  assert.equal(small.vm.exports.n.value, 120)
  assert.equal(small.earliest, 72)
  assert.ok(!small.replayable)
  assert.throws(() => small.seek(71))
  small.seek(74)
  assert.equal(small.vm.exports.n.value, 74)
  assert.equal(small.advance(60, 2), 12)
  assert.equal(small.tick, 86)
  assert.equal(small.vm.exports.n.value, 98)
  assert.ok(small.historyBytes <= 64 + 4 * 60)
  small.dispose()
  assert.throws(() => small.step(), /disposed/)
})
test('scene files and replay ranges validate before any run', () => {
  const empty = sampleScene('empty')
  assert.throws(() => readScene({ ...empty, mode: 'full' }))
  assert.throws(() => readScene({ ...empty, gravity: Infinity }))
  assert.throws(() => readScene({ ...empty, nodes: empty.nodes.concat(node('player')) }))
  assert.throws(
    () =>
      scene({
        nodes: [
          node('player'),
          node('tree', { parent: 'floor' }),
          node('floor', { parent: 'tree' }),
        ],
      }),
    /ancestor/,
  )
  assert.throws(() =>
    expandInputs([
      [4, 35000],
      [1, 2000],
    ]),
  )
  assert.throws(() => node('player', { id: 'close()' }))
  assert.throws(() => sceneSources({ ...empty, actions: [{ when: 'COLLECTED', do: 'write' }] }))
  assert.throws(() => standalone(empty, [256]))
  const item = node('light', { name: '<script>remove()</script>' })
  const source = standalone({ ...empty, nodes: [...empty.nodes, item] })
  assert.ok(!source.includes('<script>'))
})
test('undo after increasing decimal storage retains only the original mutable banks', () => {
  const text = 'big first[8] = 123n pub fn read()->int = first.digits'
  const live = new LiveModule(text)
  live.replace(
    'big current[2000] = 3n'.replace('big current', 'big first[8] = 123n big current') +
      ' pub fn read()->int = first.digits',
  )
  bigInteger(live.vm, 'first').replace('7000')
  assert.ok(live.undo())
  assert.equal(bigInteger(live.vm, 'first').value(), 7000n)
})
