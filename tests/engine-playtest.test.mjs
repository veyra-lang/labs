import { test } from 'node:test'
import assert from 'node:assert/strict'
import { load } from '../src/index.mjs'
import { Stage } from '../packages/engine/runtime.mjs'
import { expandInputs } from '../packages/engine/scene.mjs'
import { sampleScene } from '../packages/engine/templates.mjs'
import { Game, encodeInput } from '../packages/engine/play/index.mjs'
import { Playtest, playtestLimits } from '../packages/engine/playtest/index.mjs'
import { courses } from '../web/studio/courses.mjs'
import { templates } from '../web/studio/games/project.mjs'

const basic = () => ({
  format: 'veyra.game.1',
  name: 'Latch',
  goal: 'Open the latch',
  instructions: 'Hold',
  width: 512,
  height: 320,
  hz: 60,
  background: '#131d20',
  surface: 'plain',
  actions: [
    { id: 'roll', label: 'Roll', keys: ['KeyR'], touch: 'button' },
    { id: 'grip', label: 'Grip', keys: ['Space'], touch: 'button' },
  ],
  values: [
    { id: 'turns', label: 'Turns', read: 'hits' },
    { id: 'total', label: 'Total' },
  ],
  source: `state hits = 0
state total = 0
fn start() {
    hits = 0
    total = 0
}
fn advance(command: int) {
    total = total * 17 + command
    if playHeld(command, ACT_roll) {
        hits += 1
    }
}`,
})

function runLast(source) {
  const vm = load(source, { tests: true, fuel: 100000000 })
  const task = vm.manifest.tests.at(-1)
  assert.ok(task)
  vm.call(task.name)
}

function baseline(name) {
  if (courses[name]) return [sampleScene(name), expandInputs(courses[name])]
  return [templates[name].create(), templates[name].run()]
}

function expected(project, commands) {
  const sim = project.format === 'veyra.scene.1' ? new Stage(project) : new Game(project)
  try {
    for (const word of commands) if (!sim.step(word)) break
    return sim.state
  } finally {
    sim.dispose()
  }
}

test('Playtest treats a press as one action even when another button changes under it', () => {
  const project = basic(),
    tape = Int32Array.of(0, 3, 1, 1, 2, 2, 0, 1, 0)
  const session = new Playtest(project, tape)
  const action = { action: 'roll', index: 0 }
  try {
    assert.deepEqual(session.window('roll'), { ...action, press: 2, release: 5, first: 1, last: 7 })
    assert.equal(session.actions[0].count, 2)
    assert.deepEqual(
      [...session.commands({ ...action, pressBy: -1, releaseBy: 1 })],
      [1, 3, 1, 1, 3, 2, 0, 1, 0],
    )
    assert.deepEqual(
      [...session.commands({ ...action, pressBy: 1, releaseBy: -1 })],
      [0, 2, 1, 0, 2, 2, 0, 1, 0],
    )
    assert.throws(() => session.commands({ ...action, releaseBy: 3 }), /adjacent/)
    assert.throws(() => session.commands({ ...action, pressBy: -2 }), /outside/)
    assert.throws(() => session.commands({ ...action, pressBy: 3 }), /empty/)
    assert.throws(() => session.commands({ ...action, index: 1, pressBy: -3 }), /adjacent/)
    assert.throws(() => session.commands({ ...action, pressBy: 0.25 }))
    assert.throws(() => session.commands({ ...action, releaseBy: 601 }))
    const untouched = session.commands()
    tape.fill(31)
    project.source = ''
    session.actions[0].id = 'changed'
    session.fields[0].id = 'invalid'
    session.original.state.turns = -1
    assert.deepEqual(session.commands(), untouched)
    assert.equal(session.actions[0].id, 'roll')
    assert.equal(session.original.state.turns, 4)
    assert.equal(session.fields[0].id, 'turns')
  } finally {
    session.dispose()
  }
})

test('Pointer perturbations copy signed coordinates, retain overlapping keys and hold the final point', () => {
  const project = basic()
  const p = (x, y) => encodeInput(project, { pointer: { x, y, down: true } })
  const a = p(0.4, 0.1),
    b = p(0.2, 0.8),
    c = p(0.85, 0.95)
  assert(c < 0)
  const session = new Playtest(project, [2, a | 1, b | 2, c, 1, 0, 2])
  try {
    const action = { action: '@pointer', index: 0 }
    assert.deepEqual([...session.commands(action)], [2, a | 1, b | 2, c, 1, 0, 2])
    assert.deepEqual(
      [...session.commands({ ...action, pressBy: 1, releaseBy: 2 })],
      [2, (a & ~2048) | 1, a | 2, b, c | 1, c, 2],
    )
    assert.deepEqual(
      [...session.commands({ ...action, pressBy: -1, releaseBy: -2 })],
      [a | 2, b | 1, (b & ~2048) | 2, c & ~2048, 1, 0, 2],
    )
    const keys = session.commands({ action: 'grip', index: 1, releaseBy: 1 })
    assert.deepEqual([...keys], [2, a | 1, b | 2, c | 2, 1, 0, 2])
  } finally {
    session.dispose()
  }
})

test('A grid uses an exact baseline and never restores the overwritten future of a prior branch', () => {
  const [project, tape] = baseline('midnight')
  const session = new Playtest(project, tape)
  try {
    const scan = session.scan()
    assert.equal(scan.rows[0].window.action, 'jump')
    assert(scan.rows.some(row => row.changed))
    for (const index of [2, 0, 1, 2]) {
      const table = session.grid('jump', index, { step: 3, radius: 1 })
      assert.equal(table.cells.length, 9)
      assert.deepEqual(table.cells[4].state, session.original.state)
      for (const row of table.cells) {
        if (row.invalid) continue
        const direct = expected(project, session.commands(row))
        assert.deepEqual(row.state, direct)
        assert.equal(row.tick, direct.tick)
      }
    }
    assert.deepEqual([...session.commands()], [...tape])
    assert.deepEqual(session.original.state, expected(project, tape))
  } finally {
    session.dispose()
  }
})

test('An early jump reaches a different trajectory. The exact test passes while the original win test fails', () => {
  const session = new Playtest(...baseline('orchard'))
  try {
    const change = { action: 'jump', index: 0, pressBy: -45, releaseBy: -45 }
    const grid = session.grid('jump', 0)
    assert.equal(grid.step, 15)
    assert.equal(grid.cells.length, 49)
    assert.equal(grid.cells[0].outcome, 'open')
    assert.equal(grid.cells[0].state.falls, 1)
    assert.equal(grid.cells[1].outcome, 'won')
    const report = session.compare(change, { fields: ['playerY', 'falls', 'grounded'] })
    assert.equal(report.before.outcome, 'won')
    assert.equal(report.after.outcome, 'open')
    assert.equal(report.input, 45)
    assert.equal(report.first, 45)
    assert(report.tracks[0].peak > 1)
    assert.deepEqual(report.tracks[0].before.slice(0, 45), report.tracks[0].after.slice(0, 45))
    const { test, goal, replay } = session.capture(change)
    runLast(test)
    assert.throws(() => runLast(goal))
    const restored = Stage.fromReplay(replay)
    assert.deepEqual(restored.state, report.after.state)
    restored.dispose()
    const unedited = session.capture({ action: 'jump', index: 0 })
    runLast(unedited.goal)
    assert(unedited.result.state.won)
  } finally {
    session.dispose()
  }
})

test('A fast finish does not manufacture extra commands and a game without an outcome retains its own field', () => {
  const game = new Playtest(...baseline('sparks'))
  const change = { action: '@pointer', index: 4, pressBy: -10, releaseBy: -10 }
  try {
    const altered = game.capture(change)
    assert(altered.result.tick < game.ticks)
    const recording = Game.fromReplay(altered.replay)
    assert.equal(recording.state.won, true)
    assert.equal(recording.loop.commands().length, altered.result.tick)
    recording.dispose()
    const diff = game.compare(change, { fields: ['lit', 'tick'] })
    assert.equal(diff.tracks[1].after.at(-1), altered.result.tick)
    runLast(altered.test)
    runLast(altered.goal)
  } finally {
    game.dispose()
  }
  const project = basic()
  project.source +=
    '\npub fn main() -> int = 0\nfn playRecording() -> int = 0\ntest "preserve the recorded goal" { assert true }\n'
  const open = new Playtest(project, [0, 1, 1, 1, 0])
  try {
    const file = open.capture({ action: 'roll', index: 0, pressBy: 1 }, { field: 'turns' })
    assert.equal(file.result.state.turns, 2)
    assert.match(file.goal, /test "preserve the recorded goal \(2\)"/)
    runLast(open.capture({ action: 'roll', index: 0 }, { field: 'turns' }).goal)
    runLast(file.test)
    assert.throws(() => runLast(file.goal))
    assert.equal(open.original.state.turns, 3)
  } finally {
    open.dispose()
  }
})

test('Previewing a frame does not expose mutable stage lanes, graphics, or rule state', () => {
  for (const name of ['orchard', 'tidepost']) {
    const [project, commands] = baseline(name)
    if (name === 'orchard')
      project.script += '\ntest "preserve the recorded goal" { assert true }\n'
    const session = new Playtest(project, commands)
    try {
      const change = { action: session.actions[0].id, index: 0 }
      const original = session.views(change, 4)
      const reference = structuredClone(original)
      if (name === 'orchard') {
        original.before.state.tick = -1
        original.after.items['item.x'][0] = Number.NaN
        const { goal } = session.capture(change)
        assert.match(goal, /test "preserve the recorded goal \(2\)"/)
        runLast(goal)
      } else {
        original.before.frame.values[0].value = -1
        const path = original.after.frame.graphics.find(item => item.points?.length)
        assert(path)
        path.points[0] = Number.NaN
      }
      const repeat = session.views(change, 4)
      assert.deepEqual(repeat.before, reference.before)
      assert.deepEqual(repeat.after, reference.after)
      assert.throws(() => session.views(change, -1))
      assert.throws(() => session.views(change, session.ticks + 1))
    } finally {
      session.dispose()
    }
  }
})

test('Every studio project runs in the same API. A changed action can cause an actual loss', () => {
  for (const name of ['orchard', 'crossing', 'midnight', 'tidepost', 'prism', 'sparks']) {
    const s = new Playtest(...baseline(name))
    try {
      const study = s.scan()
      assert.equal(s.original.outcome, 'won')
      assert(study.probes > 0 && study.rows.length > 0)
      assert(study.work.steps <= playtestLimits.steps)
      if (name === 'tidepost') {
        const loss = study.rows.find(r => r.example?.outcome === 'lost')
        assert(loss)
        assert.equal(loss.example.state.hearts, 0)
        const clip = s.capture(loss.example)
        assert.equal(clip.result.tick, loss.example.tick)
        const loaded = Game.fromReplay(clip.replay)
        assert.equal(loaded.result, 'lost')
        loaded.dispose()
      }
    } finally {
      s.dispose()
    }
  }
})

test('A trap belongs to its own trial. Later cells still start from the correct state', () => {
  const project = basic()
  project.source = project.source.replace('hits += 1', 'hits += 1 / (playTick - 3)')
  const session = new Playtest(project, [0, 1, 0, 0, 0])
  try {
    const result = session.grid('roll', 0, { step: 1, radius: 1 })
    assert.equal(result.cells.at(-1).outcome, 'error')
    assert.throws(() => session.capture(result.cells.at(-1)), /aborted/)
    const good = session.capture({ action: 'roll', index: 0, pressBy: -1, releaseBy: -1 })
    assert.equal(good.result.outcome, 'open')
    assert.equal(good.result.state.turns, 0)
    assert.deepEqual(session.original.state, expected(project, [0, 1, 0, 0, 0]))
  } finally {
    session.dispose()
  }
})

test('Cancellation, malformed input, budget failures and disposal are explicit', () => {
  const fixture = baseline('orchard')
  assert.throws(() => new Playtest(fixture[0], []))
  assert.throws(() => new Playtest(fixture[0], [32]))
  assert.throws(() => new Playtest(fixture[0], [1.5]))
  assert.throws(() => new Playtest(fixture[0], new Uint8Array(36001)))
  assert.throws(() => new Playtest(fixture[0], [...fixture[1], 0]), /beyond/)
  assert.throws(() => new Playtest(...fixture, { steps: 10 }), /step limit/)
  const session = new Playtest(...fixture)
  const abort = new AbortController()
  assert.throws(
    () => session.scan({ signal: abort.signal, progress: () => abort.abort() }),
    /cancelled/,
  )
  assert.throws(() => session.scan({ field: '__proto__' }), /field/)
  assert.throws(() => session.scan({ probes: 999 }), /probe/)
  assert.throws(() => session.scan({ progress: () => session.dispose() }), /Cannot dispose/)
  assert.throws(() => session.grid('jump', 0, { steps: 1 }), /step limit/)
  assert.throws(() => session.compare({ action: 'jump', index: 0 }, { fields: ['score', 'score'] }))
  assert.throws(() => session.grid('jump', 0, { radius: 20 }))
  assert.throws(() => session.grid('jump', 0, { step: 0 }))
  assert.throws(() => session.grid('jump', 0, { milliseconds: 0 }))
  assert.throws(() => session.grid('jump', 0, { steps: 1000001 }))
  assert.equal(session.grid('jump', 0, { radius: 1 }).cells.length, 9)
  session.dispose()
  assert.throws(() => session.scan(), /disposed/)
})

test('The final allowed tick remains recoverable even after changing the first one', () => {
  const input = new Int32Array(36000)
  input[0] = 1
  input[35999] = 1
  const session = new Playtest(basic(), input)
  try {
    const row = session.grid('roll', 0)
    assert.equal(row.radius, 2)
    assert.equal(session.capture({ action: 'roll', index: 1, pressBy: -1 }).result.state.turns, 3)
    const report = session.compare({ action: 'roll', index: 0, releaseBy: 1 })
    assert.equal(report.before.state.turns, 2)
    assert.equal(report.after.state.turns, 3)
    assert.equal(report.first, 2)
    assert.equal(session.original.state.tick, 36000)
  } finally {
    session.dispose()
  }
})
