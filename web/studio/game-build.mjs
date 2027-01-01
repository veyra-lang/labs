// The exported project always reads its editable inputs. A test never
// compiles the older game.vey or silently regenerates the expected result.
import { readFileSync as read, existsSync, lstatSync } from 'node:fs'
import { options, playerTemplate, writeOutputs } from './build-support.mjs'
import { compile, instantiate } from '@veyra-lang/veyra'
import { readScene, sceneMemory, sceneSources, standalone, expandInputs } from './engine/scene.mjs'
import { Stage } from './engine/runtime.mjs'
import { assetLimits, importAsset, assetInfo, remapClip } from './engine/assets/index.mjs'
import { gamePage } from './standalone.mjs'

function file(path, limit) {
  const stat = lstatSync(path)
  if (!stat.isFile() || stat.size > limit)
    throw Error('Expected a regular ' + path + ' file up to ' + limit + ' bytes.')
  return read(path)
}
function project() {
  const raw = JSON.parse(file('scene.json', assetLimits.sceneBytes).toString('utf8'))
  const rules = file('rules.vey', 131072).toString('utf8')
  const input = readScene({ ...raw, script: rules })
  // Paths come only from the asset IDs already checked by the scene reader.
  if (input.assets && existsSync('assets')) {
    if (!lstatSync('assets').isDirectory()) throw Error('Use a regular assets directory.')
    input.assets = input.assets.map(asset => {
      const path = 'assets/' + asset.id + '.' + asset.kind
      if (!existsSync(path)) return asset
      const next = importAsset(file(path, assetLimits.fileBytes), {
        id: asset.id,
        name: asset.name,
      })
      if (next.kind !== asset.kind) throw Error('The replacement format must match ' + path + '.')
      if (asset.data !== next.data) {
        const before = assetInfo(asset),
          after = assetInfo(next)
        for (const n of input.nodes)
          if (n.asset === asset.id && n.clip) n.clip = remapClip(n.clip, before, after)
      }
      return next
    })
  }
  return readScene(input)
}

function recording(path) {
  if (path == null) {
    if (!lstatSync('replay.json', { throwIfNoEntry: false })) return null
    path = 'replay.json'
  }
  const input = JSON.parse(file(path, assetLimits.sceneBytes + 1048576).toString('utf8'))
  if (
    input?.format !== 'veyra.replay.1' ||
    !input.state ||
    typeof input.state !== 'object' ||
    Array.isArray(input.state)
  )
    throw Error('Expected a stage recording in ' + path + '.')
  const controls = expandInputs(input.commands)
  if (!controls.length || controls.length !== input.state.tick)
    throw Error('Invalid recording length in ' + path + '.')
  // An embedded historical scene must never shadow the files being edited.
  return { format: input.format, commands: input.commands, state: input.state }
}
function verifyReplay(level, replay) {
  const controls = expandInputs(replay.commands)
  // Use the current level and rules. Only the commands and expected final
  // state come from the old recording.
  const game = new Stage(level)
  try {
    for (const input of controls)
      if (!game.step(input))
        throw Error('Replay mismatch. The current level ended before the last recorded input.')
    const actual = game.state
    const changes = []
    if (Object.keys(actual).length !== Object.keys(replay.state).length)
      throw Error('Expected exactly the final state fields of this stage.')
    for (const [key, value] of Object.entries(actual)) {
      const expected = replay.state[key]
      if (typeof expected !== typeof value)
        throw Error('Invalid expected ' + key + ' in the recording.')
      if (expected !== value) changes.push(key + ' expected ' + expected + ', received ' + value)
    }
    if (changes.length) throw Error('Replay mismatch. ' + changes.join('. ') + '.')
    console.log(
      'Recording matched all ' + controls.length + ' ticks. Final score ' + actual.score + '.',
    )
  } finally {
    game.dispose()
  }
}

function verify(level, replay) {
  const sources = sceneSources(level)
  const tested = compile(sources, {
    maxBytes: sceneMemory(level),
    tests: true,
    debug: true,
    fuel: 10000000,
    simd: false,
  })
  const tests = tested.manifest.tests
  const debug = new WebAssembly.Module(tested.bytes)
  const built = new WebAssembly.Module(
    compile(sources, { maxBytes: sceneMemory(level), tests: true, fuel: 10000000, simd: false })
      .bytes,
  )
  for (const test of tests) {
    try {
      instantiate(debug).call(test.name)
      instantiate(built).call(test.name)
    } catch (error) {
      throw Error('Test failed in ' + test.file + ' · ' + test.title + '\n' + error)
    }
    console.log('Passed ' + test.title)
  }
  console.log('Checked the current scene and rules.vey. Tests run: ' + tests.length + '.')
  if (replay) verifyReplay(level, replay)
  else console.log('No replay.json. Start and source tests only.')
}

async function generate(level, bytes, preview) {
  const page = await playerTemplate(preview, true)
  writeOutputs('dist', {
    'index.html': gamePage(page, level, bytes),
    'game.wasm': bytes,
    'game.vey': standalone(level),
    'stage.json': JSON.stringify(level, null, 2) + '\n',
  })
  console.log(
    'Open dist/index.html to play ' +
      level.name +
      '. Built ' +
      bytes.length +
      ' bytes of WebAssembly.',
  )
}

async function desktop(level, replay) {
  const { generateStage } = await import('./engine/stage.mjs')
  const { bakeScene } = await import('./engine/mesh/index.mjs')
  const outputs = generateStage(replay ? { ...replay, scene: level } : level, {}, bakeScene)
  writeOutputs('desktop', outputs)
  console.log(
    'Rebuilt the C11 game and Metal scene. Run make check in desktop to verify the result.',
  )
}
try {
  const { mode, selected } = options()
  const level = project()
  const { bytes } = compile(sceneSources(level), {
    maxBytes: sceneMemory(level),
    fuel: 300000,
    optimize: 'speed',
    simd: false,
  })
  const vm = instantiate(bytes)
  if (vm.manifest.growth) throw TypeError('Use fixed capacities for the replayable stage.')
  vm.call('start')
  if (mode === '--test') verify(level, recording(selected))
  else if (mode === '--desktop') await desktop(level, recording(selected))
  else await generate(level, bytes, mode === '--preview')
} catch (error) {
  console.error(String(error))
  process.exitCode = 1
}
