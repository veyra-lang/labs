import { strToU8, strFromU8, gunzipSync, unzipSync, zipSync } from 'fflate'
import { compile, instantiate } from '@veyra-lang/veyra'
import {
  readGame,
  gameSources,
  readFrame,
  gameTestSource,
  gameLimits,
} from '@veyra-lang/engine/play'
import { assetBytes } from '../../../packages/engine/assets/index.mjs'
import { generateBoard } from '../../../packages/studio/desktop/bridge.mjs'
import { gamePage } from '../../../packages/studio/standalone.mjs'

const binary = data => Uint8Array.from(atob(data), v => v.charCodeAt(0))
const json = data => JSON.stringify(data, null, 2) + '\n'
export function publication(input) {
  const project = readGame(input)
  const program = gameSources(project)
  const { bytes, manifest } = compile(program, {
    simd: false,
    fuel: gameLimits.budget,
    optimize: 'speed',
    maxBytes: gameLimits.bytes,
  })
  if (manifest.growth) throw Error('Use fixed storage for a replayable game.')
  const vm = instantiate({ bytes, manifest })
  vm.call('playReset')
  readFrame(project, vm)
  const template = strFromU8(gunzipSync(binary(__STANDALONE__)))
  const page = gamePage(template, project, bytes)
  return { project, bytes, page, program }
}

export function nativeFiles(project, game) {
  const files = {}
  const out = generateBoard(game.tick > 0 && game.loop.replayable ? game.replay() : project)
  for (const [name, data] of Object.entries(out)) files['desktop/' + name] = strToU8(data)
  return files
}
function unpack(options) {
  return unzipSync(binary(__SOURCES__), options)
}
export function desktopFiles(project, game) {
  const files = unpack({ filter: f => f.name.startsWith('desktop/') })
  Object.assign(files, nativeFiles(project, game))
  return zipSync(files, { level: 6 })
}
export function projectFiles(input, game) {
  const files = unpack()
  const add = (name, value) => (files[name] = strToU8(value))
  const { project, bytes, page, program } = publication(input)
  const source = program.map(p => p.source.trimEnd()).join('\n\n') + '\n'
  Object.assign(files, nativeFiles(project, game))
  add('index.html', page)
  add('game.json', json(project))
  add('bindings.vey', program[0].source)
  add('rules.vey', project.source)
  add('reference.vey', source)
  files['game.wasm'] = bytes
  for (const entry of project.modules) add('modules/' + entry.name, entry.source)
  for (const asset of project.assets) files['assets/' + asset.id + '.png'] = assetBytes(asset)
  const recorded = game.tick > 0 && game.loop.replayable
  if (recorded) {
    const { format, commands, state } = game.replay()
    add('recording.json', json({ format, commands, state }))
    add('playthrough.vey', gameTestSource(project, game.loop.commands(), state))
  }
  const first = project.parameters[0]
  add(
    'TASK.md',
    [
      '# A first experiment',
      '',
      'Your project has ' +
        project.objects.length +
        ' objects and runs at ' +
        project.hz +
        ' ticks per second.',
      'Run npm test before changing anything. The compiler is in this project.',
      recorded
        ? 'The test also replays ' + game.tick + ' recorded inputs against the current game.'
        : 'There is no recording yet. Play once in Studio and export again to include one.',
      '',
      first
        ? 'Locate the parameter named ' +
          first.id +
          ' in game.json. Its starting value is ' +
          first.value +
          '. Try changing it by ' +
          first.step +
          ' within the declared bounds.'
        : 'Locate advance in rules.vey. Add a test that calls playReset, runs one playStep and checks a visible state.',
      '',
      'Run npm test and inspect any mismatch. Explain the first observed difference before changing an expectation. Run npm run preview and compare index.html with dist/index.html.',
      '',
    ].join('\n'),
  )
  return zipSync(files, { level: 6 })
}
export function download(data, filename, type = 'application/octet-stream') {
  const url = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type }))
  const link = document.createElement('a')
  link.download = filename
  link.href = url
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 4000)
}
