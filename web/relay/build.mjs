import { fileURLToPath } from 'node:url'
import { readFileSync as read, writeFileSync as write, mkdirSync as mkdir } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { bundle, text, inline } from '../../tools/build.mjs'
import { protect } from '../../tools/policy.mjs'
import { withBrand } from '../../tools/brand.mjs'
import { buildKernels } from './kernels.mjs'

const pages = {
  rpc: {
    title: 'Signal Lab',
    theme: '#10161a',
    description:
      'Compare binary RPC and JSON on three Veyra signal processors and verify every reply.',
  },
  meet: {
    title: 'Veyra Rooms',
    theme: '#f9f6f1',
    description:
      'Host a small meeting in a browser tab with a Veyra WebAssembly server and direct WebRTC media.',
  },
}

function typefaces(page) {
  const families = [
    ['Manrope', 'manrope', [600, 800]],
    ['Unbounded', 'unbounded', [600]],
  ]
  if (page === 'rpc') families.push(['Plex', 'ibm-plex-mono', [500]])
  let css = '',
    notices = 'Veyra\n' + text('LICENSE')
  for (const [family, slug, weights] of families) {
    const folder = 'node_modules/@fontsource/' + slug
    notices += '\n' + family + '\n' + text(folder + '/LICENSE')
    for (const n of weights)
      for (const lang of ['latin', 'cyrillic']) {
        const bytes = read(folder + '/files/' + slug + '-' + lang + '-' + n + '-normal.woff2')
        const range =
          lang === 'latin'
            ? 'U+0000-024F,U+0300-036F,U+1E00-1EFF,U+2000-206F,U+20AC,U+2122,U+2190-21FF,U+2212,U+FEFF'
            : 'U+0400-052F,U+2116'
        css +=
          '@font-face{font-family:"' +
          family +
          '";font-weight:' +
          n +
          ';font-display:swap;src:url(data:font/woff2;base64,' +
          bytes.toString('base64') +
          ') format("woff2");unicode-range:' +
          range +
          '}\n'
      }
  }
  return { css, notices }
}

async function make(id, server, worker) {
  const config = pages[id]
  const { css, notices } = typefaces(id)
  const reference =
    id === 'rpc'
      ? JSON.parse(text('results/relay.json')).rows.map(row => ({
          count: row.count,
          width: row.width,
          format: row.format,
          ...row.median,
          meanBytes: Math.round(
            (row.trials[0].bytesIn + row.trials[0].bytesOut) / row.trials[0].calls,
          ),
        }))
      : []
  const js = await bundle('web/relay/' + id + '/main.mjs', {
    __RELAY_REF__: JSON.stringify(reference),
    __RELAY_WORKER__: JSON.stringify(worker),
    __RELAY_SERVER__: JSON.stringify(server),
  })
  const content = text('web/relay/' + id + '/screen.html')
  const home = server ? (id === 'rpc' ? '../meet/' : '../rpc/') : '../index.html'
  const head = server
    ? ''
    : '<link rel="canonical" href="https://veyra-lang.github.io/veyra/' + id + '/">'
  const source = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${config.title} · Veyra</title><meta name="description" content="${config.description}">
<meta name="theme-color" content="${config.theme}">${head}<link rel="icon" href="__FAVICON__">
<style>${css}${text('web/relay/shared.css')}${text('web/relay/' + id + '/style.css')}</style>
</head><body data-deployment="${server ? 'server' : 'static'}">
<header class="top">
<a class="brand" href="${home}" aria-label="${server ? (id === 'rpc' ? 'Veyra Rooms' : 'Veyra · Signal Lab') : 'Veyra'}"><!--MARK-->VEYRA</a>
<span class="product">${id === 'rpc' ? 'Signal Lab' : 'Rooms'}</span>
<div class="tools">
<button id="help" type="button" aria-haspopup="dialog"><span data-ru="Как работает">How it works</span></button>
<button id="language" type="button" aria-label="Switch to Russian">RU</button>
</div></header>
${server ? content : content.replace(/<\/dialog>(?![\s\S]*<\/dialog>)/, '<a class="project" href="../projects/relay.zip" download data-ru="Проект целиком">Download project</a></dialog>')}
<noscript>Enable JavaScript and WebAssembly to use this page.</noscript>
<script type="text/plain" id="notices">${inline(notices)}</script>
<script>${inline(js)}</script></body></html>`
  return protect(withBrand(source))
}
export async function buildRelay(only) {
  buildKernels()
  for (const page of Object.keys(pages)) {
    if (only && only !== page) continue
    const worker = await bundle('web/relay/' + page + '/worker.mjs')
    const [standalone, local] = await Promise.all([
      make(page, false, worker),
      make(page, true, worker),
    ])
    mkdir('docs/' + page, { recursive: true })
    write('docs/' + page + '/index.html', standalone)
    write('packages/relay/gen/' + page + '.html.gz', gzipSync(local, { level: 9 }))
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await buildRelay(process.argv[2])
