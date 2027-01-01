import { engineFiles, checkPlayerBundle } from '../../../tools/engine-files.mjs'
import { projectTools } from '../project-build.mjs'
import { build } from 'esbuild'
import { gzipSync } from 'node:zlib'
import { zipSync, strToU8 } from 'fflate'
import { readFileSync as read, writeFileSync as write, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { withBrand } from '../../../tools/brand.mjs'
import { protect } from '../../../tools/policy.mjs'
import { file } from '../../site/base.mjs'

const source = 'web/studio/games/'
const engine = 'packages/engine/'
const generated = 'packages/studio/gen/'
const get = path => read(path, 'utf8')
const config = JSON.parse(get('package.json'))
const licenses = [
  'LICENSE',
  'node_modules/fflate/LICENSE',
  'compiler/UNICODE-LICENSE.txt',
]
  .map(get)
  .join('\n\n')
const escapeScript = s => s.replaceAll(/<\/script/gi, '<\\/script')
async function bundle(entry, define = {}) {
  const result = await build({
    entryPoints: [source + entry + '.mjs'],
    bundle: true,
    format: 'iife',
    platform: 'browser',
    write: false,
    metafile: entry === 'player',
    minify: true,
    target: 'es2022',
    legalComments: 'none',
    charset: 'utf8',
    define,
    alias: {
      '@veyra-lang/engine/audio': resolve(engine + 'audio.mjs'),
      '@veyra-lang/engine/play': resolve(engine + 'play/index.mjs'),
      '@veyra-lang/engine/paint': resolve(engine + 'paint/index.mjs'),
      '@veyra-lang/engine/assets': resolve(engine + 'assets/index.mjs'),
      '@veyra-lang/engine/compare': resolve(engine + 'compare.mjs'),
      '@veyra-lang/veyra/native': resolve('src/native.mjs'),
      '@veyra-lang/veyra/trace': resolve('src/trace.mjs'),
      '@veyra-lang/veyra/review': resolve('src/review.mjs'),
      '@veyra-lang/veyra': resolve('src/index.mjs'),
    },
  })
  if (result.metafile) checkPlayerBundle(result.metafile)
  return escapeScript(result.outputFiles[0].text)
}
async function archive() {
  const files = {}
  const add = (name, value) => (files[name] = strToU8(value))
  for (const name of ['player.mjs', 'device.mjs', 'player.html', 'device.css', 'AGENTS.md'])
    add(name, get(source + name))
  // A local user may have a C compiler and no Node or network at all.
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
  ])
    add('desktop/' + name, get('packages/studio/desktop/' + name))
  add('desktop/LICENSE', get('LICENSE'))
  add(
    'engine/board.mjs',
    get('packages/studio/desktop/bridge.mjs')
      .replace("'@veyra-lang/engine/audio'", "'./audio.mjs'")
      .replace("'@veyra-lang/engine/play'", "'./play/index.mjs'")
      .replace("'@veyra-lang/engine/assets'", "'./assets/index.mjs'"),
  )
  add('build.mjs', get(source + 'toolchain.mjs'))
  add('README.md', get(source + 'README.md').replaceAll('__VERSION__', config.version))
  add('LICENSE', get('LICENSE'))
  add('CREDITS.txt', licenses)
  add('standalone.mjs', get('packages/studio/standalone.mjs'))
  for (const [path, data] of engineFiles([
    'audio.mjs',
    'play/index.mjs',
    'paint/index.mjs',
    'assets/index.mjs',
  ]))
    add('engine/' + path, data)
  await projectTools(files, config, false)
  return Buffer.from(zipSync(files, { level: 9, mtime: new Date(2025, 0, 1) })).toString('base64')
}
export async function buildGames() {
  mkdirSync(generated, { recursive: true })
  const js = await bundle('player')
  const template = protect(
    get(source + 'player.html')
      .replace('/*DEVICE*/', () => get(source + 'device.css'))
      .replace('/*PLAYER*/', () => js)
      .replace('/*CREDITS*/', () => escapeScript(licenses)),
  )
  const compressed = gzipSync(template, { level: 9 })
  write(generated + 'flat.html.gz', compressed)
  const worker = await bundle('worker')
  const ui = await bundle('editor', {
    __COMPARE_WORKER__: JSON.stringify(worker),
    __STANDALONE__: JSON.stringify(compressed.toString('base64')),
    __SOURCES__: JSON.stringify(await archive()),
  })
  const styles = [
    'style.css',
    'device.css',
    '../compare.css',
    '../rule-check.css',
    '../playback.css',
    '../playtest/style.css',
    '../library.css',
    '../../site/term-help.css',
  ]
    .map(p => get(source + p))
    .join('\n')
  const markup = withBrand(get(source + 'index.html'))
    .replace('/*STYLES*/', () => styles)
    .replace('/*CODE*/', () => ui)
    .replace('/*CREDITS*/', () => escapeScript(licenses))
  const page = protect(markup)
  file('studio/play.html', page)
  write(generated + 'games.html.gz', gzipSync(page, { level: 9 }))
  console.log(
    'Game editor',
    Buffer.byteLength(page),
    'B · exported player',
    Buffer.byteLength(template),
    'B',
  )
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await buildGames()
