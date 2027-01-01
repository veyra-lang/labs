// Build-time helper for the two Studio source ZIPs. The only external module
// imports in the resulting command are Node built-ins and the existing local
// compiler exposed through the archive's package.json imports.
import { readFileSync as read, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import {isBuiltin} from 'node:module'
import { strFromU8, strToU8 } from 'fflate'
import { describeSelection } from './selection.mjs'

const pkg = file => fileURLToPath(new URL('../' + file, import.meta.url))
const engine = file => fileURLToPath(new URL('../../engine/' + file, import.meta.url))
const location = file => fileURLToPath(new URL('./' + file, import.meta.url))

async function offlineCommand(build) {
  const bundle = await build({
    entryPoints: [location('cli.mjs')],
    platform: 'node',
    format: 'esm',
    target: 'node22.18',
    write: false,
    minify: true,
    bundle: true,
    legalComments: 'inline',
    alias: {
      '@veyra-lang/engine/audio': engine('audio.mjs'),
      '@veyra-lang/engine/scene': engine('scene.mjs'),
      '@veyra-lang/engine/runtime': engine('runtime.mjs'),
      '@veyra-lang/engine/play': engine('play/index.mjs'),
      '@veyra-lang/engine/mesh': engine('mesh/index.mjs'),
      '@veyra-lang/engine/assets': engine('assets/index.mjs'),
    },
    plugins: [
      {
        name: 'project-compiler',
        setup(api) {
          api.onResolve({ filter: /^@veyra-lang\/veyra(?:\/|$)/ }, ({ path }) => ({
            path: path.replace('@veyra-lang/veyra', '#veyra'),
            external: true,
          }))
        },
      },
    ],
    define: { 'import.meta.resolve': 'localVeyraPackage' },
    banner: {
      js: `function localVeyraPackage(name) {
      if (name !== '@veyra-lang/veyra/package.json') throw Error('Unexpected package in the offline toolchain.')
      return new URL('../package.json', import.meta.url).href
    }`,
    },
    metafile: true,
  })
  const imports = Object.values(bundle.metafile.outputs).flatMap(out => out.imports)
  for (const entry of imports)
    if (!isBuiltin(entry.path) && !/^#veyra(?:$|\/)/.test(entry.path))
      throw Error('Unexpected external dependency in the portable game builder: '+entry.path)
  return bundle.outputFiles[0].contents
}

export async function addPortKit(files, stage, build) {
  // The multiplayer laboratory shares projectTools but has a different
  // document format. It has no native board or stage to export.
  if (!Object.hasOwn(files, 'desktop/board.h')) return
  const type = stage ? 'player' : 'flat'
  files['ports/cli.mjs'] = await offlineCommand(build)
  files['ports/gen/' + type + '.html.gz'] = read(pkg('gen/' + type + '.html.gz'))
  files['gen/game.icns'] = read(pkg('gen/game.icns'))
  for (const folder of ['runtime', 'templates']) {
    for (const entry of readdirSync(location(folder), { withFileTypes: true })) {
      if (entry.isFile() && !entry.name.startsWith('.')) {
        const name = folder + '/' + entry.name
        files['ports/' + name] = read(location(name))
      }
    }
  }
  // The Mac host loads drawing code relative to its own module. Its source
  // is bundled into ports/cli.mjs, so keep its fixed resources beside it.
  for (const name of [
    'board.h',
    'audio.h',
    'audio.m',
    'drawing.h',
    'drawing.m',
    'player.m',
    'replay.c',
    'README.md',
    'Makefile',
    ...(stage ? ['metal.h', 'metal.m', 'stage.metal'] : []),
  ]) {
    const original = files['desktop/' + name]
    if (!original) throw Error('Missing native template ' + name)
    files['ports/' + name] = original
  }
  const metadata = JSON.parse(strFromU8(files['package.json']))
  const recipe = describeSelection({ targets: ['web'] })
  Object.assign(metadata.scripts, recipe.scripts)
  files['package.json'] = strToU8(JSON.stringify(metadata, null, 2) + '\n')
  files['PORTS.md'] = strToU8(recipe.guide)
}
