// Compare each frame of the original Engine starter game with the modular game.
// Reuse the original game directory only for this validation, without editing it.
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, mkdtempSync, rmSync, cpSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { loadProject, compileGame } from '../engine/packages/engine/cli/project.mjs'
import { selectPlayer } from '../engine/packages/engine/cli/play.mjs'
import { Simulation } from '../engine/packages/engine/app/simulation.mjs'
import { stateParts, saveState } from '../engine/packages/engine/app/state.mjs'
const root = mkdtempSync(join(tmpdir(), 'veyra-starter-'))
try {
  const path = 'packages/engine/cli/templates/2d'
  const original = join(root, 'old'),
    updated = join(root, 'new')
  for (const dir of [original, updated]) {
    cpSync('engine/' + path, dir, { recursive: true })
    writeFileSync(
      join(dir, 'game.json'),
      readFileSync(join(dir, 'game.json'), 'utf8').replaceAll('__NAME__', 'Test Yard'),
    )
  }
  writeFileSync(
    join(original, 'rules.vey'),
    execFileSync('git', ['-C', 'engine', 'show', 'f068e70:' + path + '/rules.vey']),
  )
  const a = loadProject(original),
    b = loadProject(updated)
  assert.equal(a.project.modules.length, 0)
  assert.deepEqual(
    b.project.modules.map(m => m.name),
    ['motion.vey'],
  )
  const mode = (game, checked = false) =>
    new Simulation(game.project, compileGame(game, { checked }).bytes, { fuel: game.fuel })
  const old = mode(a),
    now = mode(b),
    checked = mode(b, true)
  const player = await selectPlayer(a, { seed: 1 })
  const bot = player.open(old)
  const sims = [old, now, checked]
  const parts = sims.map(sim => stateParts(sim.vm))
  for (let i = 0; i < player.ticks && old.result === 'running'; i++) {
    const command = bot(old.tick)
    for (const sim of sims) sim.step(command)
    const first = saveState(parts[0])
    for (let k = 1; k < 3; k++) {
      const other = saveState(parts[k])
      assert.deepEqual(other.values, first.values, 'globals ' + i)
      assert.equal(Buffer.compare(first.memory, other.memory), 0, 'memory ' + i)
      assert.deepEqual(sims[k].state, old.state)
      assert.deepEqual(sims[k].events, old.events)
    }
  }
  assert.equal(old.result, 'won')
  assert.equal(old.tick, 1204)
  assert.equal(old.hash, '27267b29')
  assert.equal(now.hash, old.hash)
  assert.equal(checked.hash, old.hash)
  console.log({
    ticks: old.tick,
    hash: old.hash,
    modules: b.project.modules.length,
    bytes: compileGame(b).bytes.length,
  })
} finally {
  rmSync(root, { recursive: true, force: true })
}
