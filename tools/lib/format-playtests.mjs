// A recording pins the exact authored sources, including whitespace used
// for the compiler revision. Regenerate its other units from the project.
// Check the entire formatted assembly before preserving those input bytes.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { compile } from '../../src/index.mjs'
import { Game, expandCommands, gameSources } from '../../packages/engine/play/index.mjs'
import { Stage } from '../../packages/engine/runtime.mjs'
import { expandInputs, sceneSources } from '../../packages/engine/scene.mjs'

function replay(project, tape, fixture, label, win) {
  const stage = project.format === 'veyra.scene.1'
  const commands = (stage ? expandInputs : expandCommands)(tape.commands)
  assert.equal(commands.length, fixture.ticks, label)
  const game = stage ? new Stage(project) : new Game(project)
  try {
    const frames = [game.state]
    for (const command of commands) {
      assert.ok(game.step(command), 'Recording stopped early in ' + label)
      frames.push(game.state)
    }
    assert.deepEqual(game.replay(), tape, 'Refresh the recording in ' + label)
    assert.deepEqual(game.state, fixture.state, 'Unexpected final state in ' + label)
    assert.equal(game.state.won, win, label)
    assert.equal(game.events.length, fixture.events, label)
    const hash = createHash('sha256').update(JSON.stringify(frames)).digest('hex')
    assert.equal(hash, fixture.hash, 'A recorded frame changed in ' + label)
  } finally {
    game.dispose()
  }
}

export function verifyPlaytestSources(files, read, layout) {
  const verified = new Set()
  const root = 'bench/playtest/games/'
  const program = units => Buffer.from(compile(units, { metadata: false }).bytes)
  for (const spec of JSON.parse(read('bench/playtest/cases.json'))) {
    assert.match(spec.id, /^[a-zA-Z0-9_-]+$/)
    const dir = root + spec.id + '/'
    const project = JSON.parse(read(dir + 'project.json'))
    const units = (project.format === 'veyra.scene.1' ? sceneSources : gameSources)(project)
    assert.deepEqual(
      units.map(u => u.name),
      spec.unitNames,
      'Check unit order for ' + spec.id,
    )
    const formatted = units.map(({ name, source }) => {
      const path = dir + name
      assert.ok(!verified.has(path), 'Duplicate recording source ' + path)
      assert.ok(read(path).equals(Buffer.from(source)), 'Refresh the recorded unit ' + path)
      verified.add(path)
      return { name, source: layout(source, path) }
    })
    assert.ok(program(units).equals(program(formatted)), 'Formatting changed the game ' + spec.id)
    for (const route of ['win', 'miss']) {
      const path = dir + route + '.json'
      const tape = JSON.parse(read(path))
      assert.deepEqual(tape.scene ?? tape.project, project, 'Source differs in ' + path)
      replay(project, tape, spec[route], path, route === 'win')
    }
  }
  assert.deepEqual(
    new Set(files.filter(file => file.startsWith(root))),
    verified,
    'Every playtest source must belong to exactly one recorded project.',
  )
  return verified
}
