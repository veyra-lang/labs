import { build } from 'esbuild'
import { readFileSync as read, writeFileSync as write, mkdirSync } from 'node:fs'
import { resolve, dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createCompiler } from '@veyra-lang/veyra/compiler'
import { islandSource } from '../../packages/engine/island/index.mjs'
import { directory } from '../../tools/directory.mjs'
import { recipeSource } from './recipes.mjs'
const folder = dirname(fileURLToPath(import.meta.url))
export function compileIsland(logic = '', test = false) {
  const compiler = createCompiler(
    read(fileURLToPath(import.meta.resolve('@veyra-lang/veyra/veyrac.wasm'))),
  )
  return compiler.compile(islandSource(logic), { tests: test, metadata: true, maxBytes: 8 << 20 })
    .bytes
}
export async function buildIsland(out = 'docs', { root = process.cwd(), inspect = false } = {}) {
  const { protect } = await import(pathToFileURL(resolve(root, 'tools/policy.mjs')).href)
  const program = directory(compileIsland(recipeSource))
  let font = ''
  for (const weight of [600, 800]) {
    const file = resolve(
      root,
      'node_modules/@fontsource/manrope/files/manrope-latin-' + weight + '-normal.woff2',
    )
    font +=
      '@font-face{font-family:Manrope;font-display:swap;font-weight:' +
      weight +
      ';src:url(data:font/woff2;base64,' +
      read(file).toString('base64') +
      ') format("woff2")}\n'
  }
  const licenses = [
    'LICENSE',
    'node_modules/@fontsource/manrope/LICENSE',
    'node_modules/fflate/LICENSE',
  ]
    .map(path => read(resolve(root, path), 'utf8'))
    .join('\n\n')
  const result = await build({
    entryPoints: [join(folder, 'app.mjs')],
    format: 'iife',
    platform: 'browser',
    bundle: true,
    metafile: true,
    write: false,
    minify: true,
    target: 'es2022',
    charset: 'utf8',
    legalComments: 'none',
    define: {
      __ISLAND_INSPECT__: String(inspect),
      __CALA__: JSON.stringify(Buffer.from(program).toString('base64')),
    },
  })
  const inline = s => s.replace(/<\/script/gi, '<\\/script')
  const page = read(join(folder, 'index.html'), 'utf8')
    .replace('/*STYLE*/', () => font + read(join(folder, 'style.css'), 'utf8'))
    .replace('/*APP*/', () => inline(result.outputFiles[0].text))
    .replace('/*CREDITS*/', () => inline(licenses))
  const html = protect(page)
  mkdirSync(join(out, 'island'), { recursive: true })
  write(join(out, 'island', 'index.html'), html)
  return {
    html,
    program,
    bytes: Buffer.byteLength(html),
    inputs: Object.keys(result.metafile.inputs),
  }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { bytes, program } = await buildIsland()
  console.log('Cala Luma · ' + bytes + ' bytes · ' + program.length + ' bytes of Veyra')
}
