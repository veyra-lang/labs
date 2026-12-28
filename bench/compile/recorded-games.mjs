// The bindings, game rules and recorded commands belong together. Verify the
// same script the player receives. The native host records every observed
// value used by the first and final frames in addition to the complete input.
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { createHash } from 'node:crypto'

const require = createRequire(import.meta.url)
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex')
function optional(name) {
  const path = '../../packages/engine/' + name + '.mjs'
  return existsSync(new URL(path, import.meta.url)) ? require(path) : undefined
}

export function recordedGames() {
  const play = optional('play/index')
  if (!play) return []
  // The project and command tape are independent of the canvas renderer.
  const paint = optional('paint/glass')
  const entries = []
  function add(name, make, run) {
    if (!make) return
    const project = play.readGame(make())
    const commands = run()
    assert.ok(
      commands instanceof Int32Array && commands.length > 0,
      'Missing command tape for ' + name,
    )
    const source = play
      .gameSources(project)
      .map(unit => unit.source)
      .join('\n;\n')
    const tape = hash(Array.from(commands))
    const record = vm => {
      const { playReset, playStep } = vm.exports
      playReset()
      const initial = play.readFrame(project, vm)
      assert.equal(initial.tick, 0)
      for (const command of commands) playStep(command)
      const frame = play.readFrame(project, vm)
      const { tick, result, graphics, events, values } = frame
      assert.equal(tick, commands.length, 'The recording continues after the game ended.')
      assert.ok(graphics.length > 0)
      assert.equal(result, 'won', 'The recorded input must finish ' + name + '.')
      for (const value of values) assert.ok(Number.isFinite(value.value))
      return {
        commands: commands.length,
        tick,
        result,
        shapes: graphics.length,
        events: events.length,
        firstFrame: hash(initial),
        lastFrame: hash(frame),
        values: Object.fromEntries(values.map(v => [v.id, v.value])),
      }
    }
    entries.push({ path: 'engine/' + name, group: 'joined', source, tape, record })
  }
  add('arena', play.arenaProject, play.arenaRun)
  add('glass', paint?.glassProject, paint?.glassRun)
  entries.push(lantern())
  return entries
}

// Compile the game's actual four-seat bindings. The initial lane change
// and dash force an interception before the periodic race inputs begin.
function lantern() {
  const rules = readFileSync(
    new URL('../../web/studio/rollback/lantern.vey', import.meta.url),
    'utf8',
  )
  const { configuration, program } = require('../../packages/engine/rollback/program.mjs')
  const config = configuration({ players: 4, frames: 1200, prediction: 36 })
  const { source, init: start, step } = program(rules, config.players)
  const commands = Array.from({ length: config.frames }, (_, i) => {
    if (i < 24) return i === 7 ? 3 << 8 : 0
    let word = 0
    for (let seat = 0; seat < 4; seat++) if ((i + seat * 8) % 89 === 0) word |= 3 << (seat * 8)
    return word
  })
  function record({ exports: e, arrays: a, manifest }) {
    const frame = () =>
      hash([
        ...manifest.globals.map(g => e[g.name].value),
        ...manifest.arrays.map(d => Array.from({ length: d.size }, (_, i) => a[d.name][i])),
      ])
    e[start]()
    assert.equal(e.tick.value, 0)
    assert.equal(e.pilots.value, 4)
    const firstFrame = frame()
    let events = 0
    for (const [i, input] of commands.entries()) {
      e[step](input)
      if (e.interception.value === i + 1) {
        events++
        assert.deepEqual([i + 1, e.catcher.value, e.donor.value], [16, 1, 0])
      }
    }
    const scores = Array.from({ length: 4 }, (_, i) => a['moth.score'][i])
    assert.equal(events, 1)
    assert.equal(e.tick.value, commands.length)
    assert.deepEqual(scores, [25, 4, 7, 12])
    assert.equal(e.winner.value, 1)
    return {
      commands: commands.length,
      tick: e.tick.value,
      result: 'won',
      shapes: a['moth.angle'].length + a['spark.angle'].length,
      events,
      firstFrame,
      lastFrame: frame(),
      values: { winner: e.winner.value, scores },
    }
  }
  return { path: 'engine/lantern', group: 'joined', source, tape: hash(commands), record }
}
