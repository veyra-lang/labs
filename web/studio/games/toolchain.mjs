// Entry point for the source archive made in Veyra Studio. Only current
// source files, bindings and selected artwork control the new build.
import { readFileSync as read, lstatSync } from 'node:fs'
import { options, playerTemplate, writeOutputs } from './build-support.mjs'
import { compile } from '@veyra-lang/veyra'
import { review } from '@veyra-lang/veyra/review'
import { readGame, Game, gameLimits, gameSources, expandCommands } from './engine/play/index.mjs'
import { importAsset, assetLimits } from './engine/assets/index.mjs'
import { generateBoard } from './engine/board.mjs'
import { gamePage } from './standalone.mjs'

const file = (path, limit = assetLimits.sceneBytes) => {
  const stat = lstatSync(path)
  if (!stat.isFile() || stat.size > limit)
    throw Error('Choose a regular file of at most ' + limit + ' bytes for ' + path + '.')
  return read(path)
}
const text = path => file(path).toString('utf8')
function dir(path) {
  if (!lstatSync(path).isDirectory()) throw Error('Use a regular directory for ' + path + '.')
}
function current() {
  const raw = readGame(text('game.json'))
  raw.source = text('rules.vey')
  if (raw.modules.length) dir('modules')
  for (const entry of raw.modules) entry.source = text('modules/' + entry.name)
  if (raw.assets.length) dir('assets')
  raw.assets = raw.assets.map(a =>
    importAsset(file('assets/' + a.id + '.png', assetLimits.fileBytes), { name: a.name, id: a.id }),
  )
  return readGame(raw)
}
const sourceOf = p =>
  gameSources(p)
    .map(s => s.source.trimEnd())
    .join('\n\n') + '\n'
function recording(selected) {
  const path = selected ?? 'recording.json'
  if (selected === undefined && !lstatSync(path, { throwIfNoEntry: false })) return null
  const take = JSON.parse(file(path, assetLimits.sceneBytes + 1048576).toString('utf8'))
  if (
    take?.format !== 'veyra.game-replay.1' ||
    !take.state ||
    typeof take.state !== 'object' ||
    Array.isArray(take.state)
  )
    throw Error('Expected a board recording in ' + path + '.')
  const commands = expandCommands(take.commands)
  if (!commands.length || commands.length !== take.state.tick)
    throw Error('Replay mismatch. Invalid recording length in ' + path + '.')
  return { format: take.format, commands: take.commands, state: take.state }
}
function test(project, take) {
  const check = review(text('reference.vey'), sourceOf(project), {
    maxBytes: gameLimits.bytes,
    budget: 10000000,
  })
  const failed = check.checks.find(c => !c.ok)
  if (!check.ok)
    throw Error(
      'Review failed at ' +
        check.phase +
        '. ' +
        (failed?.diagnostic?.message ??
          check.diagnostic?.message ??
          check.changes.map(c => c.name + ' ' + c.reason).join(', ')),
    )
  console.log(
    check.checks.length + ' source checks passed using the original and the current tests.',
  )
  const game = new Game(project)
  try {
    game.frame()
    if (!take) {
      console.log('The game started. No recording was supplied.')
      return
    }
    const commands = expandCommands(take.commands)
    for (const input of commands)
      if (!game.step(input)) throw Error('The game stopped before tick ' + commands.length + '.')
    const actual = game.state
    for (const key of new Set([...Object.keys(take.state), ...Object.keys(actual)])) {
      if (actual[key] !== take.state[key])
        throw Error(
          'Replay mismatch. ' +
            key +
            ' expected ' +
            take.state[key] +
            ', received ' +
            actual[key] +
            '.',
        )
    }
    console.log(
      'The current game reproduced all ' +
        commands.length +
        ' inputs and matched the recorded final values.',
    )
  } finally {
    game.dispose()
  }
}
async function produce(project, preview) {
  const check = new Game(project)
  check.dispose()
  const { bytes } = compile(gameSources(project), {
    simd: false,
    fuel: gameLimits.budget,
    optimize: 'speed',
    maxBytes: gameLimits.bytes,
  })
  const page = await playerTemplate(preview, false)
  writeOutputs('dist', {
    'index.html': gamePage(page, project, bytes),
    'game.wasm': bytes,
    'game.json': JSON.stringify(project, null, 2) + '\n',
    'combined.vey': sourceOf(project),
  })
  console.log(
    'Open dist/index.html to play the new build. ' + bytes.length + ' bytes of WebAssembly.',
  )
}
function desktop(project, take) {
  const files = generateBoard(take ? { ...take, project } : project)
  writeOutputs('desktop', files)
  console.log('Rebuilt the C11 board in desktop. Run make there to check it.')
}
try {
  const { mode, selected } = options()
  const project = current()
  if (mode === '--desktop') desktop(project, recording(selected))
  else if (mode === '--test') test(project, recording(selected))
  else await produce(project, mode === '--preview')
} catch (error) {
  console.error(String(error))
  process.exitCode = 1
}
