import { build } from 'esbuild'
import { gzipSync } from 'node:zlib'
import { readFileSync as read, writeFileSync as write, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { withBrand } from '../../../tools/brand.mjs'
import { protect } from '../../../tools/policy.mjs'
import { file } from '../../site/base.mjs'
import { sampleScene } from '../../../packages/engine/templates.mjs'
import { sceneSources, expandInputs } from '../../../packages/engine/scene.mjs'
import { compile, instantiate, version } from '../../../src/index.mjs'
import { gameSources, readFrame } from '../../../packages/engine/play/index.mjs'
import { templates } from '../games/project.mjs'
import { courses } from '../courses.mjs'
import assert from 'node:assert/strict'
const dir = 'web/studio/start/'
const text = path => read(path, 'utf8')
function buildSamples() {
  const data = []
  for (const id of ['orchard', 'tidepost', 'prism', 'midnight', 'crossing', 'sparks']) {
    const stage = Object.hasOwn(courses, id)
    const project = stage ? sampleScene(id) : templates[id].create()
    const input = stage ? expandInputs(courses[id]) : templates[id].run()
    const program = stage ? sceneSources(project) : gameSources(project)
    const target = compile(program, {
      simd: false,
      fuel: 300000,
      optimize: 'speed',
      maxBytes: 1048576,
    })
    const vm = instantiate(target)
    vm.call(stage ? 'start' : 'playReset')
    for (const word of input) {
      vm.exports.$fuel.value = 300000
      vm.call(stage ? 'advance' : 'playStep', word)
    }
    assert.ok(
      stage ? vm.exports.won.value : readFrame(project, vm).result === 'won',
      id + ' must finish under recorded control.',
    )
    const list = []
    for (const code of input) {
      const last = list.at(-1)
      if (last && last[0] === code) last[1]++
      else list.push([code, 1])
    }
    data.push({
      id,
      stage,
      project,
      input: list,
      max: input.length,
      hz: stage ? 120 : project.hz,
      wasm: Buffer.from(target.bytes).toString('base64'),
    })
  }
  return data
}
export async function buildStart() {
  const games = buildSamples()
  const result = await build({
    entryPoints: [dir + 'start.mjs'],
    bundle: true,
    format: 'iife',
    platform: 'browser',
    write: false,
    minify: true,
    target: 'es2022',
    legalComments: 'none',
    charset: 'utf8',
    define: { __GAMES__: JSON.stringify(games) },
    alias: {
      '@veyra-lang/engine/play': resolve('packages/engine/play/index.mjs'),
      '@veyra-lang/engine/paint': resolve('packages/engine/paint/index.mjs'),
      '@veyra-lang/veyra/trace': resolve('src/trace.mjs'),
      '@veyra-lang/veyra': resolve('src/index.mjs'),
    },
  })
  const safe = s => s.replaceAll(/<\/script/gi, '<\\/script')
  const fonts = []
  for (const weight of [600, 800])
    for (const face of ['latin', 'cyrillic']) {
      const data = read(
        'node_modules/@fontsource/manrope/files/manrope-' + face + '-' + weight + '-normal.woff2',
      )
      const range = face === 'latin' ? 'U+0000-00FF,U+2000-206F' : 'U+0400-052F,U+2116'
      fonts.push(
        '@font-face{font-family:Manrope;font-display:swap;font-weight:' +
          weight +
          ';unicode-range:' +
          range +
          ';src:url(data:font/woff2;base64,' +
          data.toString('base64') +
          ') format("woff2")}',
      )
    }
  const styles =
    fonts.join('\n') +
    ['style.css', '../touch.css', '../games/device.css'].map(p => text(dir + p)).join('\n')
  const licenses = [
    'LICENSE',
    'node_modules/fflate/LICENSE',
    'node_modules/@fontsource/manrope/LICENSE',
  ]
    .map(text)
    .join('\n\n')
  const content = withBrand(text(dir + 'index.html'))
    .replace('/*STYLES*/', () => styles)
    .replace('/*CREDITS*/', () => safe(licenses))
    .replace('/*CODE*/', () => safe(result.outputFiles[0].text))
    .replace('__VERSION__', version)
  const page = protect(content)
  file('studio/start.html', page)
  mkdirSync('packages/studio/gen', { recursive: true })
  write('packages/studio/gen/start.html.gz', gzipSync(page, { level: 9 }))
  console.log(
    'Project chooser',
    games.length,
    'playable recordings and',
    Buffer.byteLength(page),
    'B',
  )
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await buildStart()
