import { measurements } from './measurements.mjs'
import { renderToString } from 'react-dom/server'
import { createElement as h } from 'react'
import { views } from './views.mjs'
import { queueHTML } from './renderer/queue.mjs'
import { entries, route } from './entries.mjs'
import { page, html, code, file, repo } from '../site/base.mjs'
import { bundle, text } from '../../tools/build.mjs'
import { fileURLToPath } from 'node:url'

const chapter = {
  sheet: 'formula-engine',
  series: 'time-series',
  graph: 'graphs',
  vectors: 'vector-and-word-search',
  text: 'vector-and-word-search',
  join: 'before-joining-two-tables',
  diff: 'text-changes',
  atlas: 'texture-sheets',
  rig: 'skeletal-motion',
  profile: 'profiling',
  renderer: 'keep-counters-while-sorting',
}

export async function buildWorkshop() {
  const samples = text('results/workshop.json')
  const report = JSON.parse(samples)
  file('benchmarks/workshop.json', samples)
  const js = await bundle('web/workshop/client.mjs', { 'process.env.NODE_ENV': '"production"' })
  file('workshop/app.js', js)
  file(
    'workshop/THIRD_PARTY.txt',
    ['react', 'react-dom', 'scheduler']
      .map(name => name + '\n' + text('node_modules/' + name + '/LICENSE'))
      .join('\n\n'),
  )
  for (const [i, [id, name, pitch, about, snippet]] of entries.entries()) {
    const reactHTML = renderToString(h(views[id]))
    const ssr =
      id === 'renderer' ? queueHTML() + '<div id="chart-root">' + reactHTML + '</div>' : reactHTML
    const kernel =
      id === 'renderer'
        ? 'packages/react/kernels/keys.vey'
        : 'packages/tools/kernels/' + id + '.vey'
    const pkg = id === 'renderer' ? 'react' : 'tools'
    const install =
      pkg === 'react'
        ? 'npm install @veyra-lang/veyra @veyra-lang/react react react-dom'
        : 'npm install @veyra-lang/tools'
    const next = entries[(i + 1) % entries.length]
    const links = entries
      .map(
        ([key, title], n) =>
          `<a href="${route(key)}" ${id === key ? 'aria-current="page"' : ''}><span class="num">${n === 10 ? 'UI' : String(n + 1).padStart(2, '0')}</span>${html(title)}</a>`,
      )
      .join('')
    const options = entries
      .map(
        ([key, title]) =>
          `<option value="${route(key)}" ${key === id ? 'selected' : ''}>${html(title)}</option>`,
      )
      .join('')
    const body = `<div class="frame workshop">
    <aside class="index"><h2>Workshop</h2><select id="tool-picker" aria-label="Workshop tool">${options}</select><nav aria-label="Tools">${links}</nav></aside>
    <article class="readout"><h1>${name}</h1><p class="lead">${pitch}</p>
    <div id="sample" data-view="${id}">${ssr}</div>
    <p class="reading">${about} ${id === 'renderer' ? '<a class="text-link" href="../benchmarks/dom.html">Compare nine updates across two browsers</a>' : ''}</p>
    <p class="small"><a href="../guide/tools.html#${chapter[id]}">Try the step-by-step exercise</a> · <a href="../projects/workshop.zip" download>Get all workshop projects</a>${id === 'renderer' ? '' : ' · <a href="../benchmarks/workshop.html#' + id + '">All timings and inputs</a>'}</p>
    ${measurements(id, report)}
    <div class="code">
      ${code(snippet, 'TypeScript · @veyra-lang/' + pkg)}
      <details><summary>Read the Veyra kernel</summary>${code(text(kernel), kernel.split('/').at(-1))}</details>
      <details><summary>Install in a project</summary>${code(install, 'Shell')}
      <p class="reading">The precompiled modules have several capacities. The wrapper selects the smallest one that fits. <a href="${repo}/tree/main/packages/${pkg}">Package sources</a> · <a href="../install/index.html#${pkg}">Choose npm packages</a></p></details>
    </div>
    <div class="journey"><a href="../guide/react.html">React integration</a><a href="${route(next[0])}">${next[1]}</a></div>
    <p class="small sub" style="margin-top:25px"><a href="THIRD_PARTY.txt">Third-party notices</a></p>
    </article></div>`
    page('workshop/' + route(id), {
      title: name,
      active: 'Workshop',
      description: pitch,
      body,
      styles: text('web/workshop/style.css'),
      head: '<script defer src="app.js"></script>',
    })
  }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await buildWorkshop()
