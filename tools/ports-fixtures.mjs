import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { sampleScene } from '../packages/engine/templates.mjs'
import { Stage } from '../packages/engine/runtime.mjs'
import { expandInputs } from '../packages/engine/scene.mjs'
import { Game } from '../packages/engine/play/index.mjs'
import { templates } from '../web/studio/games/project.mjs'
import { courses } from '../web/studio/courses.mjs'

export const examples = ['orchard', 'crossing', 'midnight', 'tidepost', 'prism', 'sparks']
export function example(id) {
  assert.ok(examples.includes(id))
  const board = Object.hasOwn(templates, id)
  const game = board ? new Game(templates[id].create()) : new Stage(sampleScene(id))
  const words = board ? templates[id].run() : expandInputs(courses[id])
  try {
    for (const word of words) if (!game.step(word)) break
    const replay = game.replay()
    assert.ok(replay.state.won, id)
    return replay
  } finally {
    game.dispose()
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = process.argv[2]
  assert.ok(out, 'Pass a new output directory.')
  mkdirSync(out)
  for (const name of examples) {
    const tape = example(name)
    writeFileSync(join(out, name + '.json'), JSON.stringify(tape, null, 2) + '\n')
    console.log(name, tape.format, tape.state.tick)
  }
}
