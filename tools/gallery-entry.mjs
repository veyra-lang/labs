import { games } from '../gallery/passport-book.mjs'
import { gallerySource } from './lib/gallery-source.mjs'
import { highlightFor } from '../gallery/highlights.mjs'
import { protect } from './policy.mjs'
import { withBrand } from './brand.mjs'
import { mkdirSync, writeFileSync as write, readFileSync as read, existsSync } from 'node:fs'
import { build } from 'esbuild'
import { gzipSync } from 'node:zlib'
import { instantiate } from '../src/index.mjs'
import { compilerInstance } from '../src/compiler-instance.mjs'
import { inline, text } from './build.mjs'

const names = { 'press-start-2p': 400, 'ibm-plex-mono': 600 }
export function family(f, font, w) {
  return ['cyrillic', 'latin']
    .map(locale => {
      const file = `node_modules/@fontsource/${font}/files/${font}-${locale}-${w}-normal.woff2`
      const range =
        locale === 'latin'
          ? 'U+0000-024F,U+0300-036F,U+1E00-1EFF,U+2000-206F,U+20AC,U+2122,U+2190-21FF,U+2212,U+FEFF'
          : 'U+0400-052F,U+2116'
      return `@font-face{font-family:${f};font-weight:${f === 'Title' ? 700 : w};font-display:swap;src:url(data:font/woff2;base64,${read(file).toString('base64')}) format('woff2');unicode-range:${range}}`
    })
    .join('\n')
}
export async function buildEntry(meta, study, strict = true) {
  const base = 'gallery/' + meta.id,
    src = gallerySource(meta.id).source
  const artifact = compilerInstance().compile(src, { file: meta.id + '.vey', metadata: true })
  meta = {
    ...meta,
    focus: highlightFor(meta.id, src, strict),
    gl: ['deep', 'rail', 'orbit', 'islands', 'maze', 'islet'].includes(meta.id),
  }
  let warm = ''
  if (meta.id === 'wind') {
    const vm = instantiate(artifact)
    vm.exports.init(0)
    vm.exports.advance(2470)
    const end = vm.arrays['next.o'].byteOffset
    warm = gzipSync(new Uint8Array(vm.exports.memory.buffer, 0, end)).toString('base64')
  }
  // Only Skyloam has a second Veyra module. Its memory is allocated lazily,
  // when a browser is using a software graphics driver.
  let raster = ''
  if (meta.id === 'islands') {
    const file = base + '/raster.vey'
    const cpu = compilerInstance().compile(text(file), { file, metadata: true })
    raster = Buffer.from(cpu.bytes).toString('base64')
  }
  const data = Buffer.from(artifact.bytes).toString('base64')
  const module = `import {boot,problem} from './gallery/shell.mjs'
    import create from './${base}/view.mjs'
    const bytes=Uint8Array.from(atob('${data}'),c=>c.charCodeAt(0))
    boot({meta:${JSON.stringify(meta)},source:${JSON.stringify(src)},bytes,create,proof:${JSON.stringify(study ?? null)}}).catch(problem)`
  const result = await build({
    define: { __WARM__: JSON.stringify(warm), __BLAST_RASTER__: JSON.stringify(raster) },
    stdin: { contents: module, resolveDir: process.cwd() },
    loader: { '.vey': 'text', '.webp': 'dataurl', '.jpg': 'dataurl', '.png': 'dataurl' },
    target: 'es2022',
    bundle: true,
    treeShaking: true,
    minify: true,
    write: false,
    platform: 'browser',
    format: 'iife',
    legalComments: 'none',
    charset: 'utf8',
  })
  const fonts =
    family('Manrope', 'manrope', 600) +
    family('Manrope', 'manrope', 800) +
    family('Plex', 'ibm-plex-mono', 500) +
    family('Title', meta.face, names[meta.face] || 700)
  const css =
    fonts +
    text('gallery/shell.css') +
    (Object.hasOwn(games, meta.id) ? text('gallery/passport.css') : '') +
    text('web/site/term-help.css') +
    (existsSync(base + '/style.css') ? text(base + '/style.css') : '')
  const licenses = [...new Set(['manrope', 'ibm-plex-mono', meta.face])].map(
    font => font + '\n' + text('node_modules/@fontsource/' + font + '/LICENSE'),
  )
  licenses.unshift(text('LICENSE'))
  const html = withBrand(text('gallery/shell.html'))
    .replace('/*CSS*/', () => css)
    .replaceAll('__ACCENT__', meta.accent)
    .replaceAll('__NAME__', meta.name)
    .replaceAll('__ID__', meta.id)
    .replaceAll('__BG__', meta.bg)
    .replace('/*JS*/', () => inline(result.outputFiles[0].text))
    .replace(
      '</body>',
      () =>
        '<script type="text/plain" id="licenses">' +
        inline(licenses.join('\n\n')) +
        '</script></body>',
    )
  const folder = 'docs/d/' + meta.id
  mkdirSync(folder, { recursive: true })
  write(folder + '/index.html', protect(html))
  if (meta.id === 'link') {
    const v = instantiate(artifact)
    v.call('Pulse_pack', 41, 0.75, true, 2)
    write(folder + '/probe.bin', v.arrays.Pulse_bytes)
  }
  console.log(meta.id, Math.round(html.length / 1024) + 'KiB · Wasm', artifact.bytes.length)
  return artifact
}
