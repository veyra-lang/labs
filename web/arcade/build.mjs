import { build } from 'esbuild'
import { existsSync, readFileSync as read, writeFileSync as write, mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { writeArcadeProject } from './project.mjs'
import { dir, code, compileArcade } from './compile.mjs'

const text = file => read(file, 'utf8')
function faces(root) {
  let css = ''
  for (const [family, font, weight] of [
    ['Pixel', 'press-start-2p', 400],
    ['Display', 'russo-one', 400],
    ['Body', 'manrope', 800],
  ]) {
    const range = 'U+0000-024F,U+2000-206F,U+20AC,U+2190-21FF,U+2212'
    const f = resolve(
      root,
      'node_modules/@fontsource',
      font,
      'files',
      font + '-latin-' + weight + '-normal.woff2',
    )
    css +=
      '@font-face{font-family:' +
      family +
      ';font-weight:' +
      weight +
      ';font-display:swap;unicode-range:' +
      range +
      ';src:url(data:font/woff2;base64,' +
      read(f).toString('base64') +
      ') format("woff2")}\n'
  }
  return css
}
export async function buildArcade(
  out = 'docs',
  { root = process.cwd(), entry = 'app.mjs', verify = true, inspect = false } = {},
) {
  const { protect } = await import(pathToFileURL(resolve(root, 'tools/policy.mjs')).href)
  if (verify) await compileArcade(root, true)
  const program = await compileArcade(root)
  const assets = [
    resolve(root, 'LICENSE'),
    ...['fflate', '@fontsource/press-start-2p', '@fontsource/russo-one', '@fontsource/manrope'].map(
      p => resolve(root, 'node_modules', p, 'LICENSE'),
    ),
  ]
  const credits = assets.map(text).join('\n\n')
  const source = code()
  const excerpt = source.match(/fn protectionFrames\([\s\S]*?\n\}/)?.[0]
  if (!excerpt) throw Error('Refresh the in-game source excerpt.')
  const valve = source.match(/pub fn atTap\([\s\S]*?pub fn venting\(\)[^\n]*/)?.[0]
  if (!valve) throw Error('Refresh the Last Call vent example.')
  const bundle = await build({
    entryPoints: [resolve(dir, entry)],
    format: 'iife',
    platform: 'browser',
    bundle: true,
    metafile: true,
    write: false,
    minify: true,
    target: 'es2022',
    charset: 'utf8',
    legalComments: 'none',
    alias: {
      '#arcade-map': resolve(root, 'web/goldsrc/import.mjs'),
      '#arcade-mesh': resolve(root, 'web/goldsrc/mesh.mjs'),
    },
    define: {
      __RIOT_INSPECT__: String(inspect),
      __SPAWN_EXAMPLE__: JSON.stringify(excerpt),
      __BOTTLE_EXAMPLE__: JSON.stringify(valve),
      __RIOT__: JSON.stringify(Buffer.from(program).toString('base64')),
      __VEYRA_CODE__: JSON.stringify(
        text(assets[0])
          .split('\n')
          .map(line => '// ' + line)
          .join('\n') +
          '\n' +
          source,
      ),
    },
  })
  const files = Object.keys(bundle.metafile.inputs).map(name => name.replaceAll('\\', '/'))
  const render = files.some(name => name.endsWith('engine/render/renderer.mjs'))
  if (!render || files.some(name => name.includes('node_modules/three/')))
    throw Error('Fizz Riot must use the Veyra renderer.')
  const inline = source => source.replace(/<\/script/gi, '<\\/script')
  const page = text(join(dir, 'screen.html'))
    .replace('/*STYLES*/', () => faces(root) + text(join(dir, 'style.css')))
    .replace('/*APP*/', () => inline(bundle.outputFiles[0].text))
    .replace('/*LICENSES*/', () => inline(credits))
  const html = protect(page)
  // The site adds the player passport. The downloaded project has no other games.
  const extra = resolve(root, 'tools/passport-script.mjs')
  const site = existsSync(extra)
    ? protect(await (await import(pathToFileURL(extra).href)).withPassport(page, 'arcade'))
    : html
  mkdirSync(join(out, 'arcade'), { recursive: true })
  write(join(out, 'arcade/index.html'), site)
  if (!inspect && entry === 'app.mjs') writeArcadeProject(root, out, html, files)
  console.log(
    'Fizz Riot · ' + Buffer.byteLength(html) + ' bytes · ' + program.length + ' bytes of Veyra',
  )
  return { html, program }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url)
  await buildArcade()
