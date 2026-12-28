// An opt-in layer on the Studio web pages. The gzipped npm and desktop
// sources come from buildStudio() and buildRollback() and must remain byte-for-byte unchanged.
import { readFileSync as read, writeFileSync as write } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { Resvg } from '@resvg/resvg-js'
import { build } from 'esbuild'
import { protect } from '../../../tools/policy.mjs'
import { files, format, pages, icons, inventory, script } from './files.mjs'
const source = name => read(new URL(name, import.meta.url), 'utf8')
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const dark = '#191d20',
  warm = '#ff713b'
const block = html => '<!--studio-offline-->' + html + '<!--/studio-offline-->'
const tag =
  /<meta http-equiv="Content-Security-Policy" content="[^"]+"><meta name="referrer" content="no-referrer">/
const marked = /<!--studio-offline-->[\s\S]*?<!--\/studio-offline-->/g
const button = `<button type="button" id="offline" aria-haspopup="dialog" aria-controls="offline-dialog" data-title="Offline|Без сети">
  <svg viewBox="0 0 24 24" aria-hidden="true"><path class="os-arrow" d="M12 3v12m-5-5 5 5 5-5"/><path class="os-tick" d="m5 10 5 5 9-10"/><path d="M4 16v4h16v-4"/></svg>
  <span data-t="Offline|Без сети"></span>
</button>`

async function bundle(name) {
  const result = await build({
    entryPoints: [fileURLToPath(new URL(name, import.meta.url))],
    platform: 'browser',
    format: 'iife',
    target: 'es2022',
    write: false,
    bundle: true,
    minify: true,
    legalComments: 'none',
    charset: 'utf8',
  })
  return result.outputFiles[0].text.replaceAll(/<\/script/gi, '<\\/script')
}

function image(mark, size, maskable) {
  const inset = maskable ? 20 : 14
  const side = 100 - inset * 2
  const art = mark
    .replace('<svg ', `<svg x="${inset}" y="${inset}" width="${side}" height="${side}" `)
    .replace('currentColor', warm)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100"><rect width="100" height="100" fill="${dark}"/>${art}</svg>`
  return new Resvg(svg, { fitTo: { mode: 'width', value: size }, font: { loadSystemFonts: false } })
    .render()
    .asPng()
}

function insert(html, anchor, fragment) {
  const i = html.indexOf(anchor)
  if (i < 0) throw Error('Missing Studio landmark ' + anchor)
  return html.slice(0, i) + block(fragment) + html.slice(i)
}
function decorate(original, start, style, dialog, js) {
  const base = original.replace(tag, '')
  // Only process a page with the known site policy, plus exactly our
  // manifest exception on a repeated build. Never loosen an unknown policy.
  const protectedPage = protect(base)
  const allowManifest = s =>
    s.replace("default-src 'none';", "default-src 'none'; manifest-src 'self';")
  if (original !== protectedPage && original !== allowManifest(protectedPage))
    throw Error('Unexpected Studio security policy')
  let html = base.replaceAll(marked, '')
  html = insert(
    html,
    '</head>',
    `<link rel="manifest" href="./manifest.json"><link rel="apple-touch-icon" sizes="180x180" href="./studio-180.png">` +
      (start ? '<style>' + style + '</style>' : ''),
  )
  if (start) {
    html = insert(html, '<a id="manual"', button)
    html = insert(html, '<script type="text/plain">', dialog)
    const end = html.lastIndexOf('</body>')
    if (end < 0) throw Error('Missing Studio body')
    html = html.slice(0, end) + block('<script>' + js + '</script>') + html.slice(end)
  }
  return allowManifest(protect(html))
}

export async function buildStudioOffline(directory = resolve('docs/studio')) {
  const [js, worker] = await Promise.all([bundle('client.mjs'), bundle('worker.mjs')])
  const mark = source('../../../brand/mark.svg').trim()
  const style = source('style.css')
  const dialog = source('dialog.html').replace('<!--OFFLINE_MARK-->', () => mark)
  const version = JSON.parse(source('../../../package.json')).version
  const assets = {}
  for (const name of pages)
    assets[name] = decorate(
      read(join(directory, name), 'utf8'),
      name === 'start.html',
      style,
      dialog,
      js,
    )
  // The relative start URL also supplies the stable app identity. An
  // explicit relative manifest id would resolve against the origin root.
  const manifest = {
    name: 'Veyra Studio',
    short_name: 'Veyra Studio',
    lang: 'en',
    description:
      'Create, play and edit 2D and 3D games, with a choice to keep the editors offline.',
    start_url: './start.html',
    scope: './',
    display: 'standalone',
    background_color: dark,
    theme_color: dark,
    prefer_related_applications: false,
    icons: icons.map(name => {
      const side = Number(name.match(/(\d+)\.png$/)[1])
      const maskable = name.includes('maskable')
      assets[name] = image(mark, side, maskable)
      return {
        src: './' + name,
        type: 'image/png',
        sizes: side + 'x' + side,
        purpose: maskable ? 'maskable' : 'any',
      }
    }),
  }
  assets['manifest.json'] = JSON.stringify(manifest, null, 2) + '\n'
  const bytes = files.reduce((n, name) => n + Buffer.byteLength(assets[name]), 0)
  assets['start.html'] = assets['start.html'].replace(
    'data-bytes="0000000000"',
    () => `data-bytes="${String(bytes).padStart(10, '0')}"`,
  )
  const entries = files.map(name => ({
    name,
    bytes: Buffer.byteLength(assets[name]),
    sha256: sha(assets[name]),
  }))
  const revision = sha(JSON.stringify([version, entries]))
  const info = { format, version, revision, bytes, files: entries }
  // Write the inventory last. A transient mix of deployments will fail
  // verification rather than replace the previous complete download.
  for (const name of files) write(join(directory, name), assets[name])
  write(join(directory, script), worker)
  write(join(directory, inventory), JSON.stringify(info, null, 2) + '\n')
  console.log('Studio offline', bytes, 'B ·', revision.slice(0, 12))
  return info
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await buildStudioOffline()
