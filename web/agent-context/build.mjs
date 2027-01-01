import { mkdirSync, readFileSync as read, writeFileSync as write } from 'node:fs'
import { join, basename } from 'node:path'
import { createHash } from 'node:crypto'
import { bundle, text, inline } from '../../tools/build.mjs'
import { protect } from '../../tools/policy.mjs'
import { withBrand } from '../../tools/brand.mjs'
import { focus } from '@veyra-lang/veyra/context'
import { cases } from '../../bench/prompts/cases.mjs'
import { lessons } from '../../bench/prompts/starter-cases.mjs'
const labels = {
  flight: 'Flight school · Gate clearance',
  prediction: 'Network play · Wind gust',
  cards: 'Card game · Rescue gift',
  blast: 'Islands · Fuse limit',
  rail: 'Railway · First train',
  courier: 'Courier · Gem exchange',
  radio: 'Search at sea · Forecast',
  mirrors: 'Mirrors · Tile selection',
  rain: 'Runes · Ridge height',
  bridge: 'Paper bridge · Undo',
  ink: 'Pen plotter · Duplicate lines',
  attention: 'Attention · Colour bytes',
  growth: 'Neural net · Unseen days',
  mill: 'Windmill · Speed limit',
  service: 'Service · Batch size',
  retry: 'Network · Retry limit',
  signals: 'Relay · Row mean',
}
const labelsTiny = {
  arch: 'Reef preview',
  damping: 'Spring damping',
  flight: 'Neural pilot',
  jump: 'Late jump',
  lamps: 'Lamp kernel',
  quarry: 'Crater radius',
  replay: 'Gate sequence',
  samples: 'Reserved codes',
  tickets: 'Ticket prices',
  wire: 'Damaged packet',
}
const identity = s => createHash('sha256').update(s).digest('hex')
const unit = file => ({ name: basename(file), source: text(file) })
async function prepare(report) {
  const inventory = {}
  const rows = [...report.projects.rows, ...report.lessons.rows]
  for (const item of [...cases, ...lessons]) {
    const { id, goal, target, find, replacement, tests } = item
    const files = (item.with ?? []).map(unit)
    const { name: file, source } = unit(item.file)
    const row = rows.find(r => r.id === id)
    const selected = await focus(source, {
      target,
      file,
      goal,
      dependencies: files,
      maxBytes: 64 << 20,
    })
    const combined = [...files.map(f => f.source), source].join('\n;\n')
    if (
      !selected.ok ||
      selected.revision !== row.revision ||
      identity(combined) !== row.hashes.source ||
      identity(selected.prompt) !== row.hashes.prompt
    ) {
      throw Error('Run the local token study after changing ' + item.file + '.')
    }
    inventory[id] = {
      id,
      file,
      source,
      dependencies: files,
      goal,
      target,
      find: find ?? '',
      replacement,
      tests,
      counts: row.tokens,
    }
  }
  return inventory
}
function fonts() {
  let css = '',
    licenses = text('LICENSE')
  for (const [name, family, weights] of [
    ['manrope', 'Manrope', [600, 800]],
    ['ibm-plex-mono', 'Plex', [500]],
  ]) {
    const path = 'node_modules/@fontsource/' + name + '/'
    licenses += '\n' + family + '\n' + text(path + 'LICENSE')
    for (const w of weights) {
      const url = read(path + 'files/' + name + '-latin-' + w + '-normal.woff2').toString('base64')
      css +=
        '@font-face{font-family:' +
        family +
        ';font-weight:' +
        w +
        ';font-display:swap;src:url(data:font/woff2;base64,' +
        url +
        ') format("woff2")}'
    }
  }
  return { css, licenses }
}
function choices(items, prefix = '') {
  return Object.entries(items)
    .map(([id, label]) => '<option value="' + prefix + id + '">' + label + '</option>')
    .join('')
}
export async function buildAgentContext(out = 'docs') {
  const report = JSON.parse(text('bench/prompts/report.json'))
  const projects = await prepare(report)
  const worker = await bundle('web/agent-context/worker.mjs', { 'import.meta.url': 'undefined' })
  const app = await bundle('web/agent-context/app.mjs', {
    __WORKER__: JSON.stringify(worker),
    __PROGRAMS__: JSON.stringify(projects),
    __REPORT__: JSON.stringify(report),
    __EXAM__: text('bench/exam/report.json'),
    __PAIRED__: text('bench/exam/paired/report.json'),
  })
  const { css, licenses } = fonts()
  const body = text('web/agent-context/screen.html').replace(
    '__CHOICES__',
    '<optgroup label="Projects">' +
      choices(labels) +
      '</optgroup><optgroup label="Short lessons">' +
      choices(labelsTiny, 'lesson-') +
      '</optgroup>',
  )
  const page = withBrand(
    '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#f8f6ef">' +
      '<title>Edit one function · Veyra</title><link rel="icon" href="__FAVICON__">' +
      '<meta name="description" content="Prepare a small, checked coding request. Test the reply locally and compare how many tokens each prompt needs.">' +
      '<link rel="canonical" href="https://veyra-lang.github.io/veyra/context/">' +
      '<style>' +
      css +
      text('web/agent-context/style.css') +
      '</style></head><body>' +
      body +
      '<script>' +
      inline(app) +
      '</script><script type="text/plain" id="licenses">' +
      inline(licenses) +
      '</script></body></html>',
  )
  mkdirSync(join(out, 'context'), { recursive: true })
  write(join(out, 'context', 'index.html'), protect(page))
  console.log(
    'One-function review · ' +
      Object.keys(projects).length +
      ' programs · ' +
      Buffer.byteLength(page) +
      ' bytes',
  )
}
