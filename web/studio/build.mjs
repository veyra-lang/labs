import { engineFiles, checkPlayerBundle } from '../../tools/engine-files.mjs'
import { projectTools } from './project-build.mjs'
import { buildStart } from './start/build.mjs'
import { buildGames } from './games/build.mjs'
import { buildRollback } from './rollback/build.mjs'
import { build } from 'esbuild'
import { gzipSync } from 'node:zlib'
import { zipSync, strToU8 } from 'fflate'
import { readFileSync as read, writeFileSync as write, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { withBrand } from '../../tools/brand.mjs'
import { protect } from '../../tools/policy.mjs'
import { file } from '../site/base.mjs'
const text = path => read(path, 'utf8')
const config = JSON.parse(text('package.json'))
const studio = 'web/studio/'
const legal = () =>
  ['LICENSE', 'node_modules/fflate/LICENSE', 'compiler/UNICODE-LICENSE.txt']
    .map(path => text(path))
    .join('\n\n')
const inline = s => s.replaceAll(/<\/script/gi, '<\\/script')
async function bundle(name, define = {}) {
  const result = await build({
    entryPoints: [studio + name + '.mjs'],
    bundle: true,
    format: 'iife',
    platform: 'browser',
    write: false,
    metafile: name === 'player',
    minify: true,
    target: 'es2022',
    legalComments: 'none',
    charset: 'utf8',
    define,
    alias: {
      '@veyra-lang/engine/audio': resolve('packages/engine/audio.mjs'),
      '@veyra-lang/engine/view': resolve('packages/engine/view.mjs'),
      '@veyra-lang/engine/scene': resolve('packages/engine/scene.mjs'),
      '@veyra-lang/engine/mesh': resolve('packages/engine/mesh/index.mjs'),
      '@veyra-lang/engine/play': resolve('packages/engine/play/index.mjs'),
      '@veyra-lang/engine/assets': resolve('packages/engine/assets/index.mjs'),
      '@veyra-lang/veyra/native': resolve('src/native.mjs'),
      '@veyra-lang/veyra/trace': resolve('src/trace.mjs'),
      '@veyra-lang/veyra': resolve('src/index.mjs'),
    },
  })
  if (result.metafile) checkPlayerBundle(result.metafile)
  return inline(result.outputFiles[0].text)
}
async function project() {
  const source = {}
  const add = (name, value) => (source[name] = strToU8(value))
  for (const name of ['player.html', 'inputs.mjs', 'touch.css']) add(name, text(studio + name))
  add(
    'player.mjs',
    text(studio + 'player.mjs').replaceAll(
      /'@veyra-lang\/engine\/(view|scene|audio)'/g,
      "'./engine/$1.mjs'",
    ),
  )
  for (const [path, data] of engineFiles([
    'view.mjs',
    'scene.mjs',
    'audio.mjs',
    'runtime.mjs',
    'assets/index.mjs',
    'mesh/index.mjs',
    'play/index.mjs',
  ]))
    add('engine/' + path, data)
  // Deliver the runnable C11 sources even to a user without Node or a
  // package registry. The optional rebuild uses these same local modules.
  const desktop = 'packages/studio/desktop/'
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
    'metal.h',
    'metal.m',
    'stage.metal',
  ])
    add('desktop/' + name, text(desktop + name))
  add('desktop/LICENSE', text('LICENSE'))
  for (const name of ['bridge.mjs', 'stage.mjs']) {
    const local = text(desktop + name)
      .replaceAll("'@veyra-lang/engine/audio'", "'./audio.mjs'")
      .replaceAll("'@veyra-lang/engine/scene'", "'./scene.mjs'")
      .replaceAll("'@veyra-lang/engine/play'", "'./play/index.mjs'")
      .replaceAll("'@veyra-lang/engine/assets'", "'./assets/index.mjs'")
      .replaceAll("'@veyra-lang/engine/mesh'", "'./mesh/index.mjs'")
    if (local.includes('@veyra-lang/engine/')) throw Error('Missing local engine path in ' + name)
    add('engine/' + name, local)
  }
  add('standalone.mjs', text('packages/studio/standalone.mjs'))
  add('build.mjs', text(studio + 'game-build.mjs'))
  await projectTools(source, config, true)
  add('README.md', text(studio + 'game-guide.md').replaceAll('__VERSION__', config.version))
  add('AGENTS.md', text(studio + 'project-agents.md'))
  add('LICENSE', text('LICENSE'))
  add('CREDITS.txt', legal())
  return Buffer.from(zipSync(source, { mtime: new Date(2025, 0, 1), level: 9 })).toString('base64')
}
export async function buildStage() {
  const dest = 'packages/studio/gen/'
  mkdirSync(dest, { recursive: true })
  const js = await bundle('player')
  const template = protect(
    text(studio + 'player.html')
      .replace('/*PLAYER*/', () => js)
      .replace('/*TOUCH*/', () => text(studio + 'touch.css'))
      .replace('/*CREDITS*/', () => inline(legal())),
  )
  const archived = gzipSync(template, { level: 9 })
  write(dest + 'player.html.gz', archived)
  const compare = await bundle('compare-worker')
  const app = await bundle('app', {
    __COMPARE_WORKER__: JSON.stringify(compare),
    __GAME_PAGE__: JSON.stringify(archived.toString('base64')),
    __GAME_SOURCES__: JSON.stringify(await project()),
  })
  const markup = withBrand(text(studio + 'index.html'))
    .replace('/*CREDITS*/', () => inline(legal()))
    .replace('<!--ANIMATION-->', () => text(studio + 'animation.html'))
    .replace(
      '/*STYLES*/',
      () =>
        text(studio + 'style.css') +
        text(studio + 'tiles/style.css') +
        text(studio + 'artwork.css') +
        text(studio + 'appearance.css') +
        text(studio + 'animation.css') +
        text(studio + 'touch.css') +
        text(studio + 'compare.css') +
        text(studio + 'rule-check.css') +
        text(studio + 'playback.css') +
        text(studio + 'playtest/style.css') +
        text(studio + 'prefabs/style.css') +
        text(studio + 'library.css') +
        text('web/site/term-help.css'),
    )
    .replace('/*CODE*/', () => app)
  const page = protect(markup)
  file('studio/index.html', page)
  write(dest + 'studio.html.gz', gzipSync(page, { level: 9 }))
  console.log('Studio', Buffer.byteLength(page), 'B · player', Buffer.byteLength(template), 'B')
}
export async function buildStudio() {
  await buildStage()
  await buildGames()
  await buildRollback()
  await buildStart()
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await buildStudio()
