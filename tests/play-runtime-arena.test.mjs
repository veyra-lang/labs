import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync, mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { executablePath } from './native-file.mjs'
import { compile, instantiate } from '../src/index.mjs'
import { buildNative } from '../src/native-build.mjs'
import {
  Game,
  arenaProject,
  arenaRun,
  encodeInput,
  gameSources,
  readFrame,
} from '../packages/engine/play/index.mjs'
import { compareRuns } from '../packages/engine/compare.mjs'

test('Tidepost survives for one minute, records events and identical positions, and restores every visible layer', () => {
  const project = arenaProject()
  assert.equal(project.source, readFileSync('packages/engine/play/arena.vey', 'utf8'))
  const route = arenaRun()
  const game = new Game(project)
  const snapshots = new Map()
  try {
    assert.equal(route.length, 7200)
    assert.ok(route.some(n => n < 0))
    assert.ok(route.some(n => n & 16))
    const artifact = compile(gameSources(project), { maxBytes: 1048576, fuel: 300000, simd: false })
    const offline = instantiate(artifact)
    offline.call('playReset')
    const events = new Set()
    for (const [tick, input] of route.entries()) {
      if (tick % 107 === 0) {
        const frame = game.frame()
        snapshots.set(tick, frame)
        for (const e of frame.events) events.add(e.id)
        assert.deepEqual(frame, readFrame(project, offline))
        assert.ok(frame.graphics.filter(g => g.id === 'drone').length <= 24)
      }
      assert.equal(game.step(input), true)
      offline.exports.$fuel.value = 300000
      offline.call('playStep', input)
    }
    const final = game.frame()
    assert.equal(game.step(), false)
    assert.equal(game.result, 'won')
    assert.deepEqual(final, readFrame(project, offline))
    assert.equal(game.state.mail, 41)
    assert.equal(game.state.hearts, 3)
    assert.equal(game.state.knockedOut, 5)
    assert.equal(game.state.strikes, 10)
    assert.equal(game.state.seconds, 0)
    assert.ok(events.has('wake') && events.has('pickup'))
    assert.equal(game.loop.earliest, 0)
    assert.ok(game.loop.historyBytes < 4 * 1024 * 1024)
    for (const [tick, expected] of [...snapshots].reverse()) {
      game.seek(tick)
      assert.deepEqual(game.frame(), expected)
    }
    game.seek(7200)
    assert.deepEqual(game.frame(), final)
    const recording = game.replay()
    const replay = Game.fromReplay(JSON.parse(JSON.stringify(recording)))
    try {
      assert.deepEqual(replay.frame(), final)
    } finally {
      replay.dispose()
    }
    assert.throws(
      () => Game.fromReplay({ ...recording, state: { ...game.state, mail: 42 } }),
      /diverged/,
    )
    const source = game.testSource()
    for (const debug of [false, true]) {
      const testProgram = compile(source, { tests: true, fuel: 10000000, debug, simd: false })
      assert.equal(testProgram.manifest.tests.length, 2)
      for (const check of testProgram.manifest.tests) {
        const vm = instantiate(testProgram)
        vm.call(check.name)
        if (check.title === 'recorded game') {
          assert.equal(vm.exports.playTick.value, 7200)
          assert.deepEqual(readFrame(project, vm), final)
        }
      }
    }
    // Ask the native runtime to execute the same saved assertions.
    const native =
      source
        .replace('pub fn main() -> int = playRecording()', '')
        .replace('test "recorded game" {', 'pub fn main() -> int {')
        .trim()
        .slice(0, -1) + '    return mail\n}\n'
    const dir = mkdtempSync(join(tmpdir(), 'veyra-arena-'))
    try {
      const out = executablePath(dir, 'tidepost')
      buildNative(native, out)
      assert.equal(Number(execFileSync(out, { encoding: 'utf8' })), game.state.mail)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  } finally {
    game.dispose()
  }
})

test('four direction keys can win without the pointer, while an idle boat eventually sinks', () => {
  const project = arenaProject()
  const game = new Game(project)
  try {
    while (game.tick < 7200 && game.step()) {}
    assert.equal(game.result, 'lost')
    assert.equal(game.state.hearts, 0)
    assert.ok(game.tick < 7200)
    game.reset()
    function hold(action, n) {
      const command = encodeInput(project, { actions: [action] })
      for (let i = 0; i < n && game.tick < 7200; i++) assert.equal(game.step(command), true)
    }
    hold('up', 90)
    while (game.tick < 7200) {
      hold('right', 340)
      hold('down', 178)
      hold('left', 340)
      hold('up', 178)
    }
    assert.equal(game.result, 'won')
    assert.ok(game.state.mail >= game.state.target)
  } finally {
    game.dispose()
  }
})

test('the editable reef changes collision and the first observed trajectory difference', () => {
  const before = arenaProject(),
    after = arenaProject()
  const reef = after.objects.find(o => o.id === 'reef1')
  reef.x = 280
  reef.y = 90
  const initial = new Game(after)
  try {
    const drawn = initial.frame().graphics.find(g => g.object === reef.id && g.id === 'reef')
    assert.equal(drawn.x, reef.x)
    assert.equal(drawn.y, reef.y)
    assert.equal(before.objects.find(o => o.id === reef.id).x, 300)
  } finally {
    initial.dispose()
  }
  const diff = compareRuns(
    arenaRun().slice(0, 350),
    () => new Game(before),
    () => new Game(after),
    { fields: ['boatX', 'boatY', 'mail'] },
  )
  assert.ok(diff.first > 120 && diff.first < 220)
  assert.ok(diff.tracks.find(track => track.key === 'boatX').peak > 100)
})

test('spawn timing, gate coordinates, score targets and removal of optional objects are real rules', () => {
  const project = arenaProject()
  project.objects = project.objects.filter(o => o.tag !== 2 || o.id === 'gate1')
  const gate = project.objects.find(o => o.id === 'gate1')
  gate.x = 863
  gate.y = 261
  project.parameters.find(p => p.id === 'roundSeconds').value = 10
  project.parameters.find(p => p.id === 'deliveryGoal').value = 22
  project.parameters.find(p => p.id === 'spawnTicks').value = 360
  const game = new Game(project)
  try {
    for (let i = 1; i < 120; i++) game.step()
    assert.ok(!game.frame().graphics.some(g => g.id === 'drone'))
    game.step()
    const drone = game.frame().graphics.find(g => g.id === 'drone')
    assert.ok(Math.hypot(drone.x - gate.x, drone.y - gate.y) < 1.1)
    assert.equal(game.state.target, 22)
    for (let i = 0; i < 200; i++) game.step()
    assert.equal(game.frame().graphics.filter(g => g.id === 'drone').length, 1)
  } finally {
    game.dispose()
  }
  project.objects = project.objects.filter(o => o.tag !== 2)
  const goal = new Game(project)
  try {
    for (let i = 0; i < 1200; i++) goal.step()
    assert.equal(goal.result, 'lost')
    assert.equal(goal.state.seconds, 0)
    assert.equal(goal.state.hearts, 5)
  } finally {
    goal.dispose()
  }
  project.objects = []
  const empty = new Game(project)
  try {
    for (let i = 0; i < 1200; i++) empty.step()
    assert.equal(empty.state.target, 0)
    assert.equal(empty.result, 'won')
    assert.equal(empty.state.boatX, project.width / 2)
  } finally {
    empty.dispose()
  }
})
