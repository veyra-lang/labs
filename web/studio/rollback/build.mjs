import { gzipSync } from 'node:zlib'
import { build } from 'esbuild'
import { fileURLToPath } from 'node:url'
import { mkdirSync, readFileSync as read, writeFileSync as write } from 'node:fs'
import { resolve } from 'node:path'
import { strToU8, zipSync } from 'fflate'
import { engineFiles } from '../../../tools/engine-files.mjs'
import { projectTools } from '../project-build.mjs'
import { protect } from '../../../tools/policy.mjs'
import { favicon } from '../../../tools/brand.mjs'
import { file } from '../../site/base.mjs'

const dir = 'web/studio/rollback/'
const text = name => read(dir + name, 'utf8')
const metadata = JSON.parse(read('package.json', 'utf8'))
const host = ['app', 'arena', 'lab', 'signal', 'room', 'lobby', 'study']
const license = ['LICENSE', 'node_modules/fflate/LICENSE', 'compiler/UNICODE-LICENSE.txt']
  .map(p => read(p, 'utf8'))
  .join('\n\n')
const script = s => s.replaceAll(/<\/script/gi, '<\\/script')
const archive = async markup => {
  const files = {}
  const add = (name, value) => (files[name] = strToU8(value))
  add('build.mjs', text('kit.mjs'))
  add('lantern.vey', text('lantern.vey'))
  add('README.md', text('README.md'))
  add('LICENSE', read('LICENSE', 'utf8'))
  add('CREDITS.txt', license)
  add('web/index.html', markup)
  add('web/style.css', text('style.css'))
  add('web/rtc.mjs', read('web/relay/meet/rtc.mjs', 'utf8'))
  for (const name of host)
    add(
      'web/' + name + '.mjs',
      text(name + '.mjs')
        .replaceAll("'@veyra-lang/engine/rollback'", "'../engine/rollback/index.mjs'")
        .replaceAll("'../../relay/meet/rtc.mjs'", "'./rtc.mjs'"),
    )
  for (const [name, source] of engineFiles(['rollback/index.mjs'])) add('engine/' + name, source)
  await projectTools(files, metadata, false)
  const pkg = JSON.parse(Buffer.from(files['package.json']).toString())
  pkg.name = 'lantern-circuit'
  delete pkg.scripts['build:desktop']
  add('package.json', JSON.stringify(pkg, null, 2) + '\n')
  add('source-list.json', JSON.stringify(Object.keys(files).sort(), null, 2))
  return Buffer.from(zipSync(files, { level: 9, mtime: new Date(2025, 0, 1) })).toString('base64')
}
export async function buildRollback() {
  const markup = text('index.html')
    .replace('__FAVICON__', () => favicon)
    .replace('<!--LICENSE-->', () => '<!--' + license.replaceAll('--', '—') + '-->')
  const content = await archive(markup)
  const bundle = await build({
    entryPoints: [dir + 'app.mjs'],
    bundle: true,
    format: 'iife',
    platform: 'browser',
    write: false,
    minify: true,
    target: 'es2022',
    legalComments: 'none',
    charset: 'utf8',
    define: { __LANTERN_PACKAGE__: JSON.stringify(content) },
    alias: {
      '@veyra-lang/engine/rollback': resolve('packages/engine/rollback/index.mjs'),
      '@veyra-lang/veyra/trace': resolve('src/trace.mjs'),
      '@veyra-lang/veyra': resolve('src/index.mjs'),
    },
  })
  const page = protect(
    markup
      .replace('/*STYLE*/', () => text('style.css'))
      .replace('/*RULES*/', () => read(dir + 'lantern.vey').toString('base64'))
      .replace('/*PROGRAM*/', () => script(bundle.outputFiles[0].text)),
  )
  file('studio/rollback.html', page)
  mkdirSync('packages/studio/gen', { recursive: true })
  const compressed = gzipSync(page, { level: 9 })
  write('packages/studio/gen/rollback.html.gz', compressed)
  console.log(
    'Lantern Circuit',
    Buffer.byteLength(page),
    'B · bundled Studio',
    compressed.length,
    'B',
  )
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await buildRollback()
