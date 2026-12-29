import { expandInputs, standaloneProgram } from '../../packages/engine/scene.mjs'
import { inspectTake } from './compare.mjs'
import { openTiming } from './playtest/ui.mjs'
import { stageRenderer } from './playtest/stage.mjs'
import { save } from './export.mjs'

// Injected only when bundling the interactive editor. Generating a take
// test is also supported directly in Node without building the editor.
export const stageWorker = () => __COMPARE_WORKER__
const $ = id => document.getElementById(id)
const reals = new Set(['vx', 'vy', 'vz', 'playerX', 'playerY', 'playerZ'])
function expectation(key, v) {
  if (!reals.has(key)) return key + ' == ' + v
  const raw = new DataView(new ArrayBuffer(4))
  raw.setFloat32(0, v)
  return 'floatBits(' + key + ') == 0x' + raw.getUint32(0).toString(16).padStart(8, '0')
}

export function testForTake(project, inputs, expected, field) {
  const { source, entry } = standaloneProgram(project, inputs)
  const lead = '// Expected observations come from the original run at tick ' + inputs.length + '.'
  const checks = Object.keys(expected)
    .sort((a, b) => Number(b === field) - Number(a === field))
    .map(name => '    assert ' + expectation(name, expected[name]))
    .join('\n')
  return (
    source.trimEnd() +
    '\n\n' +
    lead +
    '\ntest "preserve behaviour through tick ' +
    inputs.length +
    '" {\n    ' +
    entry +
    '()\n' +
    checks +
    '\n}\n'
  )
}

export function takeControls(api, route) {
  const { doc, tr } = api
  const pin = $('pinTake'),
    compare = $('compareRules'),
    summary = $('takeInfo')
  let saved = null
  function input() {
    const loop = doc.game.loop
    if (loop.replayable && loop.tick > 0) return { commands: loop.commands(), before: doc.level }
    const path = route()
    if (path) return { commands: expandInputs(path), before: doc.level }
    throw Error('Play from the start to record your own input.')
  }
  function trial() {
    return (
      !saved &&
      !api.hasDraft() &&
      !!route() &&
      doc.level.script.includes('score += 100') &&
      doc.level.nodes.some(n => n.kind === 'light') &&
      doc.game.loop.tick === 0
    )
  }
  function update() {
    pin.textContent = saved ? 'Unpin run' : 'Pin run'
    compare.textContent = trial() ? 'Try 250 points' : 'Compare runs'
    summary.textContent = saved
      ? saved.before.name + ' · ' + saved.commands.length + ' ticks pinned'
      : trial()
        ? 'Replay with 250 points per light instead of 100. Your script stays intact.'
        : 'Pin a run, change a rule and compare before applying.'
  }
  function pinRun() {
    api.pause()
    if (saved) saved = null
    else {
      const data = input()
      saved = { ...data, before: structuredClone(data.before) }
    }
    update()
  }
  function compareNow() {
    api.pause()
    const { before, commands } = saved ?? input()
    const demo = trial()
    const script = $('editor').value
    const after = {
      ...doc.level,
      script: demo ? script.replace('score += 100', 'score += 250') : script,
    }
    inspectTake({
      tr,
      workerSource: stageWorker(),
      commands,
      before,
      after,
      save,
      hz: 120,
      label: demo ? '100 or 250 per light' : before.name,
      makeTest: (inputs, state, key) => testForTake(after, inputs, state, key),
    })
  }
  function timing() {
    api.pause()
    const own = doc.game.loop.tick > 0
    if (!saved && own && !doc.game.loop.replayable)
      throw Error('Record from the start after changing the rules.')
    const { before, commands } = saved ?? input()
    const source = saved ? 'Pinned run' : own ? 'Current run' : 'Example run'
    openTiming({
      project: before,
      commands,
      source,
      tr,
      workerSource: stageWorker(),
      save,
      renderer: stageRenderer(before),
    })
  }
  return { pinRun, compareNow, update, timing }
}
