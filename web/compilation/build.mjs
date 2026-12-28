import { readFileSync as read } from 'node:fs'
import { page, file, html, size, number, repo } from '../site/base.mjs'
import { bundle, text } from '../../tools/build.mjs'
import { compilerSource } from '../../compiler/source.mjs'
import { cases, project } from '../../bench/compile/cases.mjs'
import {
  verifyCompilation,
  verifyMeasuredSources,
  referenceIdentity,
} from '../../bench/compile/verify.mjs'

const options = choices =>
  choices.map(([id, title]) => `<option value="${html(id)}">${html(title)}</option>`).join('')

function sources() {
  const sheets = {}
  for (const target of ['wasm', 'native'])
    for (const { id } of cases) {
      for (const revision of [0, 1]) {
        const { veyra, rust } = project(id, revision, target)
        sheets[target + '/' + id + '/' + revision] = { veyra, rust }
      }
    }
  return sheets
}

function panel(data) {
  const counts = data.totals
  const proof = data.corpus.summary
  const checks = data.corpus.rows
    .map(row => {
      const file =
        row.group === 'joined'
          ? html(row.path)
          : `<a href="${repo}/blob/main/${html(row.path)}">${html(row.path)}</a>`
      const observed = row.replay
        ? row.replay.result + ' · tick ' + number(row.replay.tick)
        : String(row.result)
      return `<tr data-group="${row.group}"><th scope="row">${file}</th><td data-label="Scenario">${html(row.kind)}</td><td data-label="Wasm bytes">${number(row.bytes)}</td><td data-label="Result">${html(observed)}</td><td data-label="Native checks">${number(row.observations)}</td></tr>`
    })
    .join('')
  const model = html(data.machine.cpu)
  const date = value =>
    new Date(value).toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    })
  const stamp = date(data.started)
  const checkedAt = date(data.corpus.checkedAt ?? data.finished)
  const snapshot = data.package.id.slice(0, 12)
  const tested = (data.corpus.reference ?? data.package).id.slice(0, 12)
  const old = referenceIdentity().id !== data.package.id
  return `<section class="frame ct-top">
    <div class="ct-overline eyebrow"><a href="./index.html">Program speed</a><span>Build times</span></div>
    <div class="ct-hero">
      <h1>Compilation time</h1>
      <p>Compare fresh builds and one-file edits. <a href="#try">Compile an example</a> in this tab.</p>
    </div>
    <div class="ct-controls">
      <fieldset id="target"><legend>Output</legend>
        <div class="ct-segments">
          <label><input type="radio" name="target" value="wasm" checked><span>Wasm file</span></label>
          <label><input type="radio" name="target" value="native"><span>Native app</span></label>
          <label><input type="radio" name="target" value="browser"><span>Browser tab</span></label>
        </div>
      </fieldset>
      <label>Project<select id="workload">${options(cases.map(item => [item.id, item.name]))}</select></label>
      <label>Build<select id="phase">${options([
        ['cold', 'First build'],
        ['warm', 'No changes'],
        ['edit', 'One file changed'],
      ])}</select></label>
      <label id="browser-label" hidden>Browser<select id="browser">${options([
        ['chromium', 'Chromium'],
        ['webkit', 'WebKit'],
        ['firefox', 'Firefox'],
      ])}</select></label>
    </div>
    <div class="ct-results">
      <div class="ct-readout" role="status" aria-live="polite">
        <p class="eyebrow">Veyra median</p>
        <strong><span id="time">—</span> <small id="unit">ms</small></strong>
        <p id="comparison"></p>
        <p id="sample-count" class="ct-byline"></p>
      </div>
      <figure aria-labelledby="graph-label">
        <figcaption id="graph-label">Build time <span>Shorter is faster</span></figcaption>
        <div id="chart"></div>
        <p class="ct-key"><span class="ct-chip"></span> Median <span class="ct-dot"></span> Individual measurements</p>
      </figure>
    </div>
    <div class="ct-caption"><p id="conditions"></p><p>${model} · ${stamp}</p></div>
    <p id="spread" class="ct-muted"></p>
    ${old ? `<p><strong>Earlier compiler version.</strong> The Veyra package has changed since these timings. The chart uses snapshot <code>${snapshot}</code>.</p>` : ''}
    <details class="ct-detail" id="raw"><summary>Every sample and command</summary>
      <div class="ct-scroll" tabindex="0" role="region" aria-label="All samples"><table id="samples"></table></div>
      <p id="edits"></p>
      <p>Package at measurement time · <code>${snapshot}</code>. The download lists every source file and its SHA-256 digest.</p>
      <pre id="commands" tabindex="0"></pre>
      <div class="row"><a href="compilation.json" download>Raw measurements</a><a href="compile-sources.json" download>Source pairs</a><a href="${repo}/tree/main/bench/compile">Benchmark code</a></div>
    </details>
  </section>
  <section class="frame ct-lab" id="try">
    <div class="ct-lab-title">
      <p class="eyebrow">On this device</p>
      <h2>Try a change</h2>
      <p>Edit the program or switch examples. Veyra builds a WebAssembly module and calls <code>main</code> once with your input. Everything stays in this tab.</p>
      <div class="ct-live-options">
        <label>Starting example<select id="example"><option value="squares">Sum of squares</option><option value="sequence">Fibonacci</option><option value="dice">Seeded dice</option><option value="mask">Two filters</option><option value="packet">Wire packet</option><option value="factorial">Factorial digits</option><option value="curve">Moving lift</option><option value="terrain">Voxel brush</option><option value="tensor">Attention</option></select></label>
        <label>Input<input type="number" step="1" min="-2147483648" max="2147483647" id="argument" value="10"></label>
      </div>
      <label class="ct-include"><input type="checkbox" id="metadata"> Include Veyra runtime metadata</label>
      <p class="ct-muted">One setup build, then 32 timed builds. The average excludes running the program. A worker stops after three seconds.</p>
    </div>
    <div class="ct-editor">
      <div class="ct-file"><label for="source">main.vey<span id="edited" hidden> · edited</span></label><button type="button" id="restore">Reset example</button></div>
      <textarea id="source" rows="10" spellcheck="false" autocapitalize="off" autocomplete="off" aria-describedby="shortcut"></textarea>
      <div class="ct-keys"><button class="btn accent" id="compile" type="button">Compile and run</button><span id="shortcut">Ctrl or ⌘ + Enter to run</span><a id="download" download="main.wasm" hidden>Download Wasm</a></div>
      <output id="result" aria-live="polite">Ready to compile.</output>
    </div>
  </section>
  <section class="frame ct-notes">
    <h2>What the clock covers</h2>
    <div class="ct-method">
      <article><h3>Local builds</h3>
        <p>Each measurement starts a new process and ends when a fresh file is ready. The direct command is a native executable. The npm command includes Node.js startup and loads the compiler as Wasm. A native build includes C compilation and linking. Rust runs directly with optimization level 3.</p>
        <p>A first build starts with an empty project cache. The operating system may already have files in memory. A repeat keeps the compiler cache. An edit rewrites one file before starting the timer.</p>
      </article>
      <article><h3>Browser builds</h3>
        <p>Both routes load the same compiler module and compile the same sources. The first build includes a new worker, initialization and delivery of the first module. Assets are already in memory. Later builds measure compilation and validation inside that worker.</p>
        <p>The direct route returns Wasm bytes. The npm interface also returns the program description. Both validate every module, and their bytes must match. Rust runs in the local comparisons.</p>
      </article>
      <article><h3>Output checks</h3>
        <p>We ran all ${number(counts.localArtifacts)} local outputs and ${number(counts.browserArtifacts)} browser modules after timing. The 120 algorithms use four input sets in Wasm and two in native builds. Integers must match exactly.</p>
        <p>For a floating result we allow an error of one part in 100 million, with a minimum allowance of 0.00000001. See <a href="compilation.json">the data</a> for every sample.</p>
      </article>
    </div>
    <section class="ct-coverage" aria-labelledby="compat-heading">
      <p class="eyebrow">Independent correctness checks</p>
      <h3 id="compat-heading">What did the compiler build?</h3>
      <div class="ct-counts">
        <p><strong>${number(proof.standalone)}</strong> standalone programs</p>
        <p><strong>${number(proof.joined)}</strong> multi-file programs</p>
        <p><strong>${number(proof.observations)}</strong> native value checks</p>
      </div>
      <p>Program checks on ${checkedAt} · Package snapshot <code>${tested}</code>. Rechecking a program leaves the original timing samples unchanged.</p>
      <p>${number(proof.entries)} cases used a main function or the gallery’s normal workload. ${number(proof.interfaces)} more used a library-specific sequence of calls. Together with the multi-file builds, all ${number(data.corpus.rows.length)} WebAssembly programs agreed with an independently executed scalar build on the checked result, user globals and linear memory.</p>
      <p>We also executed ${number(proof.nativeExecutables)} native applications and replayed the recorded host operations in ${number(proof.nativeLibraries)} native libraries. Integers must agree exactly. Library float checks use a tolerance of 10⁻⁵ for real and 10⁻⁹ for double, multiplied by the larger of one and the absolute reference value. A separate motion test checked ${number(proof.curves)} sampled values and velocities.</p>
      <details class="ct-detail" id="corpus">
        <summary>Inspect the programs and results</summary>
        <div class="ct-live-options">
          <label>Folder<select id="corpus-folder">${options([
            ['all', 'All folders'],
            ['examples', 'Examples'],
            ['gallery', 'Gallery'],
            ['packages', 'Libraries'],
            ['web', 'Website'],
            ['bench', 'Benchmarks'],
            ['joined', 'Multi-file builds'],
          ])}</select></label>
          <label>Find a program<input id="corpus-filter" type="search" placeholder="e.g. loom or graph"></label>
          <span id="corpus-count" role="status"></span>
        </div>
        <div class="ct-scroll" tabindex="0" role="region" aria-label="Verified compiler corpus"><table id="corpus-table">
          <thead><tr><th>Source</th><th>Scenario</th><th>Wasm bytes</th><th>Result</th><th>Native checks</th></tr></thead>
          <tbody>${checks}</tbody>
        </table></div>
        <p>Results are specific to each program. Inspect the <a href="${repo}/blob/main/bench/compile/corpus.mjs">input and calls</a> for the interpretation. The recorded file includes hashes of the sources, output modules, C code and memory. This corpus covers the listed programs only.</p>
        <div class="row"><a href="compiler-corpus.json" download>Download the full check log</a><a href="${repo}/blob/main/bench/compile/host.mjs">Native replay source</a></div>
      </details>
    </section>
    <div class="ct-own">
      <h3>How Veyra builds itself</h3>
      <p>The host builds an earlier compiler from saved C source. That compiler reads the current ${size(data.compiler.sourceBytes)} of Veyra source. Its native and browser builds must reproduce identical Wasm and C code before the benchmark starts.</p>
      <p>The standalone command and the package run the same compiler written in Veyra. Both use the speed profile. Rust applies its own optimizations. <a href="./index.html">Program speed</a> needs a separate experiment.</p>
      <div class="row"><a class="btn secondary" href="../guide/compilation.html">Build it locally</a><a href="veyrac.vey" download>Compiler source</a><a href="veyrac.wasm" download>Compiler module</a></div>
    </div>
  </section>`
}

export async function buildCompilation() {
  const report = JSON.parse(read('results/compilation.json', 'utf8'))
  verifyCompilation(report, { fresh: false })
  if (!report.package)
    throw Error('Run the compiler study for the self-hosted package before publishing a new page.')
  const compiler = verifyMeasuredSources(report)
  file('benchmarks/compilation.json', JSON.stringify(report) + '\n')
  file('benchmarks/compiler-corpus.json', JSON.stringify(report.corpus, null, 2) + '\n')
  file('benchmarks/compile-sources.json', JSON.stringify(sources(), null, 2) + '\n')
  file('benchmarks/veyrac.wasm', compiler)
  file('benchmarks/veyrac.vey', compilerSource())
  const rows = [...report.local.samples, ...report.browser.samples].map(
    ({ id, target, phase, browser, compiler, round, ms, batch }) => ({
      id,
      target: target || 'browser',
      phase,
      browser,
      compiler,
      round,
      ms,
      batch,
    }),
  )
  const worker = await bundle('web/compilation/worker.mjs')
  const js = await bundle('web/compilation/app.mjs', {
    __TRIALS__: JSON.stringify({
      rows,
      cases,
      commands: report.local.commands,
      local: report.local.tools,
      browsers: report.browser.versions,
    }),
    __WORKER__: JSON.stringify(worker),
    __ENGINE__: JSON.stringify(Buffer.from(compiler).toString('base64')),
  })
  page('benchmarks/compile.html', {
    title: 'Compilation time',
    description:
      'Compare fresh builds, repeated builds and single-file edits in Veyra and Rust. Run the Veyra compiler in your browser.',
    active: 'Benchmarks',
    cls: 'compilation',
    body: panel(report),
    styles: text('web/compilation/style.css'),
    js,
  })
}
