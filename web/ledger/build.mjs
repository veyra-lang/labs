import { build } from 'esbuild'
import { readFileSync as read, writeFileSync as write, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { join, resolve } from 'node:path'
import { compile } from '../../src/index.mjs'
import { protect } from '../../tools/policy.mjs'
import { sample, csv } from './orders.mjs'

const text = path => read(path, 'utf8')
const project = 'examples/ledger/'
const local = 'web/ledger/'
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const protocol = JSON.parse(text('bench/ledger/evaluation/protocol.json'))
const current = JSON.parse(text('bench/ledger/evaluation-2/protocol.json'))
const root = 'bench/ledger/edition-2/'
function locked(which) {
  const section = which === 'small' ? 'small' : 'large'
  return {
    'ledger.bin': current[section],
    ...Object.fromEntries(
      ['shape.vey', 'ledger.json'].map(name => [
        name,
        current.files['edition-2/' + which + '/' + name],
      ]),
    ),
  }
}
export function program(source, simd = false) {
  const module = compile(source, { simd, maxBytes: 1100000000 })
  const buffers = module.manifest.arrays.map(a => [a.name, a.storage ?? a.ty, a.offset, a.size])
  return { binary: Buffer.from(module.bytes).toString('base64'), buffers }
}
function model(dir, registry) {
  const info = JSON.parse(text(dir + 'ledger.json'))
  const shape = text(dir + 'shape.vey')
  const core = text(project + 'transformer.vey')
  if (
    hash(text(dir + 'ledger.json')) !== registry['ledger.json'] ||
    hash(shape) !== registry['shape.vey'] ||
    hash(core) !== protocol.browser['transformer.vey'] ||
    info.sha256 !== registry['ledger.bin']
  )
    throw Error('Review the model release before replacing the checkpoint.')
  const source = shape + '\n' + core
  return { info, vector: program(source, true), scalar: program(source, false) }
}
async function script(path, define) {
  const out = await build({
    entryPoints: [local + path + '.mjs'],
    bundle: true,
    format: 'iife',
    platform: 'browser',
    write: false,
    charset: 'utf8',
    minify: true,
    target: 'es2022',
    legalComments: 'none',
    define,
  })
  return out.outputFiles[0].text
}
// The executable and its reader share the actual module sources.
export function inferenceListing() {
  const sources = {
    'transformer.vey': text(project + 'transformer.vey'),
    'query.vey': text(project + 'query.vey'),
  }
  const spans = {}
  for (const [name, file] of Object.entries(sources)) {
    for (const entry of file.matchAll(/^(?:pub )?fn (\w+)\([^]*?^\}/gm)) {
      const number = file.slice(0, entry.index).split('\n').length
      spans[entry[1]] = { name, number, body: entry[0] }
    }
  }
  for (const fn of ['decode', 'advance', 'block', 'attend', 'decide', 'query']) {
    if (!spans[fn]) throw Error('Missing Veyra function: ' + fn)
  }
  return {
    spans,
    sources,
    shapes: { small: text(root + 'small/shape.vey'), large: text(root + 'adapter/shape.vey') },
  }
}
export async function buildLedger(dest = 'docs') {
  const output = join(dest, 'ledger')
  mkdirSync(output, { recursive: true })
  const weights = read(root + 'small/ledger.bin')
  if (hash(weights) !== current.small) throw Error('Browser model digest mismatch')
  const models = {
    small: model(root + 'small/', locked('small')),
    large: model(root + 'adapter/', locked('adapter')),
  }
  const worker = await script('worker', { __LEDGER_MODELS__: JSON.stringify(models) })
  const main = await script('app', {
    __LEDGER_PROGRAM__: JSON.stringify(program(text(project + 'query.vey'))),
    __LEDGER_LISTING__: JSON.stringify(inferenceListing()),
    __LEDGER_WORKER__: JSON.stringify(worker),
    __LEDGER_LARGE_SIZE__: String(models.large.info.fileBytes),
  })
  const fonts = [
    ['manrope', 'Manrope', 500],
    ['manrope', 'Manrope', 700],
    ['manrope', 'Manrope', 800],
    ['ibm-plex-mono', 'Plex', 500],
  ]
    .map(([pkg, name, w]) => {
      const path =
        'node_modules/@fontsource/' + pkg + '/files/' + pkg + '-latin-' + w + '-normal.woff2'
      return (
        '@font-face{font-display:swap;font-family:' +
        name +
        ';font-weight:' +
        w +
        ';src:url(data:font/woff2;base64,' +
        read(path).toString('base64') +
        ') format("woff2")}'
      )
    })
    .join('')
  const notes = [
    'LICENSE',
    'bench/ledger/NOTICE.txt',
    'bench/ledger/QWEN-LICENSE.txt',
    'node_modules/@fontsource/manrope/LICENSE',
    'node_modules/@fontsource/ibm-plex-mono/LICENSE',
  ]
    .map(f => text(f).replaceAll('&', '&amp;').replaceAll('<', '&lt;'))
    .join('\n\n')
  const body = text(local + 'index.html')
    .replace('/*STYLE*/', () => fonts + text(local + 'style.css'))
    .replace('<!-- LOGO -->', () =>
      text('brand/mark.svg').replace('<svg ', '<svg aria-hidden="true" '),
    )
    .replace('<!-- LICENSE -->', () => notes)
    .replace('/*MODEL*/', () => weights.toString('base64'))
    .replace('/*APP*/', () => main.replace(/<\/script/gi, '<\\/script'))
  const html = protect(body)
  write(join(output, 'index.html'), html)
  write(join(output, 'sample.csv'), csv(sample()))
  console.log(
    'Ledger · ' +
      Buffer.byteLength(html) +
      ' bytes · ' +
      models.small.info.parameters +
      ' parameters · local model included',
  )
  return html
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  await buildLedger()
