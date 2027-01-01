import { strToU8, zipSync, unzipSync, gunzipSync, strFromU8 } from 'fflate'
import { compile, instantiate } from '@veyra-lang/veyra'
import { standalone, sceneMemory, sceneSources, readScene } from '@veyra-lang/engine/scene'
import { bakeScene } from '@veyra-lang/engine/mesh'
import { generateStage } from '../../packages/studio/desktop/stage.mjs'
import { assetBytes, assetInfo, frozenClip } from '../../packages/engine/assets/index.mjs'
import { gamePage } from '../../packages/studio/standalone.mjs'

const decode = s => Uint8Array.from(atob(s), x => x.charCodeAt(0))
const text = s => strFromU8(gunzipSync(decode(s)))
const html = () => text(__GAME_PAGE__)
export function exportGame(level) {
  const scene = readScene(level)
  const { bytes } = compile(sceneSources(scene), {
    maxBytes: sceneMemory(scene),
    fuel: 300000,
    optimize: 'speed',
    simd: false,
  })
  const vm = instantiate(bytes)
  vm.call('start')
  if (vm.manifest.growth) throw TypeError('Use fixed capacities for the replayable stage.')
  return { bytes, page: gamePage(html(), scene, bytes) }
}
export const hasLiveClips = level => level.nodes.some(n => n.clip && n.clip.mode !== 'pose')

function handoff(level, recording) {
  const animated = level.nodes.filter(node => node.track || node.axis !== 'none').length
  const context = [
    '# Make one change to this game',
    '',
    'The exported ' +
      level.mode.toUpperCase() +
      ' scene has ' +
      level.nodes.length +
      ' objects, ' +
      animated +
      ' moving objects and ' +
      (level.assets?.length ?? 0) +
      ' local artwork files.',
    recording
      ? 'The exported run contains ' +
        recording.state.tick +
        ' ticks, ' +
        recording.state.lights +
        ' collected lights, ' +
        recording.state.falls +
        ' falls and a final score of ' +
        recording.state.score +
        '. It ' +
        (recording.state.won ? 'reached the goal.' : 'ended before the goal.')
      : 'This export has no recorded run. You can play the level in Studio and export a recording to check future movement.',
    '',
    '## A first exercise',
    '',
    '1. Open the original index.html to see the starting point. Run `npm test` with Node.js. The compiler is in the project.',
    '2. Add the following test to `rules.vey` and run `npm test` again. The new test title should appear.',
    '',
    '```veyra',
    'test "the scene has its expected objects" {',
    '    start()',
    '    assert nodeCount == ' + level.nodes.length,
    '}',
    '```',
    '',
    '3. Change the lighting theme in `scene.json` to ' +
      (level.theme === 'dusk' ? '`midnight`' : '`dusk`') +
      '. Run `npm test` and `npm run preview`.',
    '4. Open `dist/index.html`. Compare the lighting and confirm that the recorded movement still works if a recording was included.',
    hasLiveClips(level)
      ? '5. This game uses GLB animation in the web player. For a Metal build, open the scene in Studio and export a desktop project with a held pose. You can also disable animation on each model first.'
      : '5. To check a desktop change, run `npm run build:desktop` and `make -C desktop check`. Use `make -C desktop play` on a Mac with Metal and developer tools.',
    '',
    'For your own task, describe the intended change, the scene or event that triggers it, and how you will recognise success. Keep a test for the behaviour you care about. Read `AGENTS.md` for the editable files and verification steps.',
    '',
  ]
  return context.join('\n')
}
const recordingFor = game => (game.loop.replayable && game.loop.tick > 0 ? game.replay() : null)
const compress = files => zipSync(files, { level: 6, mtime: new Date(2025, 0, 1) })
export function nativeFiles(level, recording) {
  const files = {}
  const outputs = generateStage(recording ?? level, {}, bakeScene)
  for (const [name, value] of Object.entries(outputs)) {
    files['desktop/' + name] = typeof value === 'string' ? strToU8(value) : value
  }
  return files
}
// Keep a single copy of the encoded archive in the bundled editor.
function unpack(options) {
  return unzipSync(decode(__GAME_SOURCES__), options)
}
export function desktopFiles(level, game, freeze = false) {
  const files = unpack({ filter: f => f.name.startsWith('desktop/') })
  let recording = recordingFor(game)
  if (freeze && hasLiveClips(level)) {
    // Bake a separate, explicitly requested copy. Never replace the live
    // scene or its command tape with a desktop-only pose.
    level = readScene(level)
    const state = game.state
    const map = new Map(level.assets.map(file => [file.id, assetInfo(file)]))
    const poses = []
    for (const n of level.nodes) {
      if (!n.clip || n.clip.mode === 'pose') continue
      n.clip = frozenClip(map.get(n.asset), n.clip, state.tick, state)
      poses.push({ id: n.id, index: n.clip.index, seconds: n.clip.offset ?? 0 })
    }
    if (recording) recording = { ...recording, scene: level }
    files['desktop/POSES.json'] = strToU8(
      JSON.stringify({ tick: state.tick, poses }, null, 2) + '\n',
    )
    files['desktop/POSES.md'] = strToU8(
      '# Fixed model poses\n\nThe desktop game moves each actor using the same game rules. Imported GLB artwork holds the sampled pose listed in POSES.json. It keeps its authored orientation. The web game supports live animation.\n',
    )
  }
  return compress(Object.assign(files, nativeFiles(level, recording)))
}
export function archive(level, game, warn, project) {
  const files = unpack()
  const { page, bytes } = exportGame(level)
  const add = (name, value) => (files[name] = strToU8(value))
  const json = obj => JSON.stringify(obj, null, 2) + '\n'
  add('index.html', page)
  add('scene.json', json(level))
  if (project) {
    add('studio-project.json', JSON.stringify(project))
    add(
      'COMPONENTS.md',
      [
        '# Linked components',
        '',
        'Open studio-project.json in Veyra Studio to edit linked copies. The file preserves the components, bindings and individual edits that produced this level.',
        '',
        'The game and the build scripts use scene.json and rules.vey. If you change those files directly, keep them when returning to the editor. Studio cannot merge later hand edits into an earlier linked project.',
        '',
      ].join('\n'),
    )
  }
  for (const asset of level.assets ?? [])
    files['assets/' + asset.id + '.' + asset.kind] = assetBytes(asset)
  add('rules.vey', level.script)
  add('game.vey', standalone(level))
  files['game.wasm'] = bytes
  for (const src of sceneSources(level))
    if (src.name !== 'rules.vey') add('generated/' + src.name, src.source)
  const recording = recordingFor(game)
  try {
    Object.assign(files, nativeFiles(level, recording))
  } catch (error) {
    // A large baked mesh can exceed the native target even when the WebGL
    // scene is valid. Keep the web game and the inputs for a later retry.
    add(
      'desktop/BUILD-NOTE.txt',
      [
        'At export time the native build could not be generated.',
        String(error?.message ?? error),
        'The web game is complete. Adjust the project and run npm run build:desktop to try again.',
        '',
      ].join('\n'),
    )
    warn?.(error)
  }
  add('TASK.md', handoff(level, recording))
  if (recording) {
    add('replay.json', json(recording))
    const { format, commands, state } = recording
    add('recording.json', JSON.stringify({ format, commands, state }) + '\n')
    try {
      add('playthrough.vey', game.testSource())
    } catch (e) {
      add('recording.txt', e.message)
    }
  }
  return compress(files)
}
export function save(value, name, mime = 'application/octet-stream') {
  const url = URL.createObjectURL(new Blob([value], { type: mime }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 20000)
}
