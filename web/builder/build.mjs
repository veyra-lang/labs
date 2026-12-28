import { readFileSync as read } from 'node:fs'
import { page, html, file, repo, number } from '../site/base.mjs'
import { bundle, text } from '../../tools/build.mjs'
import { buildCompilerWasm } from '../../compiler/build.mjs'
import { example } from '../../packages/build/lib/template.mjs'
import { verifyBuilder } from '../../bench/builder/verify.mjs'
import { compilerSources, digest } from '../../bench/builder/cases.mjs'

const files = ['score.vey', 'settings.ts', 'style.css']
function editor() {
  return `<section class="frame bd-head">
    <div><p class="eyebrow red">Developer tools · Live example</p><h1>Veyra Build</h1></div>
    <div><p>Change a scoring rule without losing points. Try the app here, then download the project.</p>
    <div class="row"><a href="#times">Compare build times</a><a href="../guide/builder.html">Local setup</a></div></div>
  </section>
  <section class="frame" aria-label="Scorekeeper project">
    <div class="bd-work">
      <div class="bd-left">
        <div class="bd-tabs" role="group" aria-label="Source file">
          ${files.map((file, i) => `<button type="button" aria-pressed="${i === 0}" data-file="${file}">${file}</button>`).join('')}
        </div>
        <label for="editor" class="bd-visually-hidden">Edit the selected source file</label>
        <textarea id="editor" rows="11" spellcheck="false" autocapitalize="off" autocomplete="off"></textarea>
        <div class="bd-action">
          <button type="button" id="apply" class="btn accent">Apply change</button>
          <button type="button" id="reset-file">Restore file</button>
          <span>Ctrl or ⌘ + Enter</span>
        </div>
        <output id="message" aria-live="polite">Starting the example…</output>
      </div>
      <div class="bd-right">
        <div class="bd-live-head"><span class="eyebrow"><i></i> Live preview</span><button type="button" id="restart">Restart app</button></div>
        <div id="preview"></div>
        <p id="lesson">Select Add points twice, then change the multiplier in score.vey.</p>
      </div>
    </div>
    <div class="bd-tree">
      <div><h2>Which files changed?</h2><p id="plan" role="status">All six files are in the import graph.</p></div>
      <div class="bd-map" aria-label="Dependency graph" role="group">
        <span data-id="1">index.html</span>
        <span data-id="2">main.ts</span>
        <div>${[...files, 'mark.svg'].map((name, i) => `<span data-id="${i + 3}">${name}</span>`).join('')}</div>
      </div>
    </div>
    <div class="bd-take">
      <p>The editor uses Veyra’s import graph and a small TypeScript checker in this tab. The local project uses the full development server and esbuild. The archive includes every saved edit.</p>
      <button type="button" class="btn" id="download">Download project</button>
    </div>
  </section>`
}

function measurements(report, earlier) {
  const date = new Date(report.started).toLocaleDateString('en-GB', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  })
  return `<section id="times" class="frame bd-times">
    <p class="eyebrow red">Recorded on ${html(report.machine.cpu)} · ${date}</p>
    <h2>From source to a page</h2>
    <p class="intro">${number(report.counts.builds)} builds checked in Chromium. Each program must return the expected values and display them on the page. Select a project and a build to compare the medians.</p>
    ${earlier ? '<p>The compiler project uses an earlier version of the JavaScript sources. The raw samples include a file digest for each measured module.</p>' : ''}
    <div class="bd-controls">
      <label>Project<select id="project">${report.projects.map(item => `<option value="${item.id}" ${item.id === 'compiler' ? 'selected' : ''}>${html(item.name)} · ${item.modules} modules</option>`).join('')}</select></label>
      <label>Build<select id="phase"><option value="cold">New process</option><option value="warm">Repeat in process</option><option value="edit">One file changed</option><option value="context">Changed file · retained context</option></select></label>
    </div>
    <div class="bd-chart-head"><strong id="case"></strong><span>Median build time · lower is faster</span></div>
    <div id="bars"></div>
    <p class="bd-method" id="scope" role="status"></p>
    <details class="bd-more"><summary>Every sample and output size</summary>
      <div class="bd-overflow" tabindex="0" role="region" aria-label="Measured samples"><table id="samples"></table></div>
      <p>Every production build uses the same JavaScript sources, without minification or source maps. Vite and Veyra Build process the HTML. This template fits Veyra’s small HTML scanner. More complex pages load parse5. The other four tools use a small adapter to write the entry URL. The two retained-context rows use their own persistent compiler contexts.</p>
      <div class="row"><a href="build-times.json" download>Raw samples</a><a href="${repo}/tree/main/bench/builder">Source and method</a></div>
    </details>
    <div class="bd-hot">
      <div><h3>How soon does an edit appear?</h3>
        <p>We save one imported file, then stop the clock when Chromium confirms the new text. The page and score must survive all ${report.editRounds} edits per tool at each pace. This includes the file watcher and browser callback. A screen paint may follow later.</p>
        <p>Rapid saves follow the previous confirmation. Paced saves wait 250 milliseconds before the next timer starts. Scheduling and file watchers vary across computers.</p>
      </div>
      <div class="bd-overflow" tabindex="0" role="region" aria-label="Live edit results"><table id="edits"></table></div>
    </div>
    <div class="bd-credit">
      <p>Veyra plans updates and preserves compatible storage. <a href="https://esbuild.github.io/api/">esbuild</a> transforms TypeScript and JSX, processes CSS and bundles the app. Running esbuild directly skips Veyra’s HTML handling, import graph and managed file writes.</p>
      <details><summary>Project archive license · fflate</summary><pre>${html(text('node_modules/fflate/LICENSE'))}</pre></details>
    </div>
  </section>`
}

export async function buildBuilder() {
  const report = JSON.parse(read('results/builder.json', 'utf8'))
  verifyBuilder(report)
  const files = Object.entries(await compilerSources())
  const earlier =
    files.length !== Object.keys(report.inputs).length ||
    files.some(([path, source]) => digest(source) !== report.inputs[path])
  file('builder/build-times.json', JSON.stringify(report) + '\n')
  const compact = {
    projects: report.projects,
    builds: report.builds
      .filter(row => row.phase !== 'prime')
      .map(({ id, mode, tool, phase, round, ms, bytes }) => ({
        id,
        mode,
        tool,
        phase,
        round,
        ms,
        bytes,
      })),
    live: report.live,
    tools: report.tools,
  }
  const worker = await bundle('web/builder/worker.mjs')
  const js = await bundle('web/builder/app.mjs', {
    __PROJECT__: JSON.stringify(Buffer.from(JSON.stringify(example)).toString('base64')),
    __BUILDS__: JSON.stringify(compact),
    __PROGRAM__: JSON.stringify(worker),
    __COMPILER__: JSON.stringify(Buffer.from(buildCompilerWasm()).toString('base64')),
  })
  page('builder/index.html', {
    title: 'Veyra Build',
    description:
      'Edit a live Veyra application, keep its state and compare production builds with Vite, webpack, Rspack, Rolldown and esbuild.',
    active: 'Workshop',
    cls: 'builder',
    body: editor() + measurements(report, earlier),
    styles: text('web/builder/style.css'),
    js,
  })
}
