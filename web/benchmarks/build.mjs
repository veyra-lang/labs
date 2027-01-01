import { describe, operations, observations } from './work.mjs'
import { inputPicker, prepareProfiles } from './profiles.mjs'
import { inputs } from '../../bench/atlas/inputs.mjs'
import { buildFrames } from './frames.mjs'
import { buildMemory } from './memory.mjs'
import { buildPools } from './pools.mjs'
import { buildToolStudy } from './workshop.mjs'
import { buildBits } from './bits.mjs'
import { buildGodotChart } from './godot.mjs'
import { buildDOM } from './dom.mjs'
import { fileURLToPath } from 'node:url'
import { page, html, code, repo, file, number, size } from '../site/base.mjs'
import { text, bundle } from '../../tools/build.mjs'
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'

export async function buildCharts() {
  await buildGodotChart()
  await buildDOM()
  await buildBits()
  await buildMemory()
  await buildPools()
  buildToolStudy()
  await buildFrames()
  await buildAtlas()
}
export async function buildAtlas() {
  const reports = inputs.map(entry => JSON.parse(text('results/' + entry.file)))
  const data = reports[0],
    micro = JSON.parse(text('results/measurements.json'))
  const tasks = JSON.parse(text('bench/atlas/generated/tasks.json'))
  const fixtures = JSON.parse(text('bench/atlas/generated/fixtures.json'))
  if (tasks.length !== 120 || tasks.some((t, i) => t.id !== data.rows[i].id))
    throw Error('Regenerate the measured suite')
  const counters = JSON.parse(text('results/atlas-counts.json'))
  const history = JSON.parse(text('bench/atlas/history/measurements.json'))
  const stories = describe(data, counters, history, fixtures)
  const js = await bundle('web/benchmarks/app.mjs', {
    __OPERATIONS__: JSON.stringify(operations),
    __OBSERVATIONS__: JSON.stringify(observations),
    __REPORT__: JSON.stringify(prepareProfiles(reports, stories, fixtures)),
    __CODE__: JSON.stringify(tasks.map(t => t.code)),
    __CHECKS__: JSON.stringify(fixtures.map(f => f.results)),
  })
  const groups = [...new Set(tasks.map(t => t.group))]
  const flags = micro.results.filter(x =>
    ['Rust', 'Veyra', 'Veyra scalar', 'C++', 'TypeScript', 'NumPy'].includes(x.key),
  )
  file('benchmarks/measurements.json', text('results/measurements.json'))
  for (const entry of inputs) file('benchmarks/' + entry.file, text('results/' + entry.file))
  file('benchmarks/operations.json', text('results/atlas-counts.json'))
  file('benchmarks/earlier.json', text('bench/atlas/history/measurements.json'))
  file('benchmarks/comparisons.csv', text('results/atlas-comparison/cells.csv'))
  const table = `<div class="scrolltable" tabindex="0"><table class="data">
    <thead><tr><th>Implementation</th><th>Task</th><th>Layout</th><th>Median</th><th>P05</th><th>P95</th></tr></thead><tbody>
    ${flags.map(t => `<tr><th scope="row">${t.key}</th><td>${t.task}</td><td>${t.layout}</td>${[t.median, t.p05, t.p95].map(v => '<td>' + v.toFixed(2) + ' µs</td>').join('')}</tr>`).join('')}</tbody></table></div>`
  const when = data.when.slice(0, 10)
  const body = `<section class="frame bench"><div class="section-top"><h1>120 benchmarks</h1>
    <div class="tabs"><button data-mode="web" aria-pressed="true">WebAssembly</button><button data-mode="native" aria-pressed="false">Native</button></div></div>
    <p class="intro">Choose an input. Open a row to compare the rankings, code and times on all four inputs.</p>
    <div class="bench-byline"><div id="unit"></div>
    <a href="#method">Method</a><a href="${repo}/blob/main/bench/audit/ATLAS-INSPECTION.md">What each task does</a><a href="atlas.json" data-measurements download>Raw data</a></div>
    <details id="more-studies"><summary>Other benchmarks and source</summary><nav class="bench-links" aria-label="Benchmark resources"><a href="frames.html">Game frames</a><a href="workshop.html">All workshop costs</a><a href="godot.html">Inside Godot</a><a href="memory.html">Inspect memory</a><a href="pools.html">Compare memory models</a><a href="bits.html">Try four Rust implementations</a><a href="dom.html">React &amp; DOM</a><a href="compile.html">Compiler speed</a><a href="../builder/index.html#times">App builds and updates</a><a href="#layout">Memory layout</a><a href="../downloads/benchmark-inputs.zip" download>Code and inputs</a><a href="${repo}/tree/main/bench/atlas">Run locally</a><a href="${repo}/tree/main/results/atlas-review">Independent checks</a></nav></details>
    ${inputPicker(fixtures)}
    <div class="filters" id="filters">
    <label>Compare with<select id="language"></select></label>
    <label>Workload<select id="group"><option value="">All 12 groups</option><option value="@losses">12 earlier losses</option>${groups.map(g => `<option>${html(g)}</option>`).join('')}</select></label>
    <label>Sort by<select id="order"><option value="original">Group</option><option value="fastest">Largest gain</option><option value="slowest">Largest loss</option><option value="duration">Longest runtime</option></select></label>
    <select aria-label="Show comparison outcomes" id="filter"><option value="all">All outcomes</option><option value="1">Veyra faster</option><option value="0">Unclear</option><option value="-1" id="rival-option">Rust faster</option></select>
    <label>Search<input type="search" id="search" placeholder="Matrix, path, bit…"></label><button id="reset" class="reset">Reset</button></div>
    <div class="stats" aria-live="polite">
      <div><b id="median"></b><small id="med-label">Median ratio</small></div>
      <div><b id="count-wins"></b><small>Veyra faster</small></div>
      <div><b id="count-ties"></b><small id="unclear"></small></div>
      <div><b id="count-losses"></b><small id="against"></small></div>
    </div>
    <div class="robust" aria-label="Results on all inputs">
      <span>Across all four inputs</span>
      <button data-stability="wins" aria-pressed="false"></button>
      <button data-stability="losses" aria-pressed="false"></button>
      <button data-stability="flips" aria-pressed="false"></button>
      <button data-stability="uncertain" aria-pressed="false"></button>
    </div>
    <div class="retake"><p class="sub" id="compareInfo"></p><button id="review" aria-pressed="false">Revisit 12 earlier losses</button></div><p id="subset" hidden>The original WebAssembly run puts these twelve tasks furthest behind Rust. The table shows fresh timings with your selected target and input.</p>
    <p id="comparison-study" hidden><a href="${repo}/tree/main/results/atlas-comparison">How the code changed</a> · <a href="comparisons.csv" download>All 960 comparisons with Rust (CSV)</a></p>
    <div class="axis"><span id="summary"></span><span class="times">Veyra</span><span class="times" id="vs"></span>
      <span class="meter"><span id="lower"></span><span>1×</span><span id="upper"></span></span><span>Head to head</span></div>
    <p hidden id="metric"></p>
    <div id="graph"></div><p id="empty" hidden>No results. Clear the search or choose a different group.</p>
    <article id="method"><h2>How to read the numbers</h2>
    <p>Every task has four measured inputs. <a href="${repo}/tree/main/results/atlas-comparison">Trace the slowest cases</a> through the source and instruction counts, or <a href="comparisons.csv" download>download all 960 comparisons with Rust</a>. For compiler checks outside this set, read the <a href="${repo}/tree/main/results/atlas-review">independent checks and negative results</a>. Our first 0.2.1 run included a short Python batch. We retained the <a href="${repo}/tree/main/bench/atlas/history/version-0.2.1-first">entire rejected run</a> and repeated the same experiment for every language.</p>
      <p>The generator starts from <a href="${repo}/blob/main/bench/atlas/cases.py">120 reference functions in Python</a>. It writes matching scalar algorithms for Veyra, Rust, C++, Go and TypeScript. Generated code is useful for comparisons of compiler output. An expert can often improve an implementation by selecting another algorithm or layout.</p>
      <p>All four input sets are measured independently. Each contains two arrays of 4,096 values between 0 and 255. In the descriptions, a byte is the value of one reading. The typed integer arrays store one reading in 32 bits, so a full input column occupies 16,384 bytes. Floating-point inputs divide the same values by 256. The drivers validate all four sets before timing the selected input. Each batch checks its final result. Floating-point comparisons use a tolerance of 10⁻⁸ times the larger of 1 and the absolute expected value.</p>
      <p>The first fixture shown, Random A, uses seed 341098 from the original run. Random B uses seed 20261223. Ramps and Constant are constructed sequences. The small plots above show 24 values sampled from the first 256 positions of each array. No times from different inputs are averaged together.</p>
      <p>Each implementation warms up and calibrates the number of calls per batch toward ${data.ms} ms. The V8 group and the native C harness rotate task order and the first implementation. Every second round reverses the order of the previous round for each task. Across 21 rounds each member of a pair runs first either ten or eleven times. Python and native Go run separate series. The graph divides the comparison median by the Veyra median and uses a logarithmic axis. The headline takes the median of those ratios across the visible tasks. It gives each task equal weight.</p>
      <p>For each pair we resample 21 rounds with replacement 800 times. Runs in a shared harness use the same sampled round numbers. Comparisons with CPython or native Go sample the two series independently. If the middle 95% of the ratios includes 1, the result is too close to call. Open a task for the leading median and a separate comparison against the language you selected.</p>
      <p>We name a clear leader in one task only when its median beats every rival and all of those intervals exclude 1. This describes variation inside one run. The intervals are pairwise, with no adjustment for multiple comparisons, and do not account for other machines or toolchains.</p>
      <p>The same source also runs through an <a href="earlier.json" download>earlier development build</a> of Veyra. Its samples join the same rotation, outside the language ranking. The native comparison includes a change in the <a href="${repo}/blob/main/bench/atlas/native-glue.mjs">calling interface</a>. The earlier build returns a status and writes an output argument. The current module returns the result directly. The twelve cases in the review are the largest relative losses to Rust in that original WebAssembly run. The same twelve stay selected when you switch targets.</p>
      <p>The <a href="https://github.com/veyra-lang/veyra/tree/main/compiler/engine">compiler is written in Veyra</a>. It emits WebAssembly directly and generates C11 for the native toolchain. The <a href="compile.html">compilation study</a> measures how long it takes to build the files used here.</p>
      <p>For WebAssembly, V8 executes five compiled modules. TypeScript runs as JavaScript in the same process. CPython runs in a separate process. For native code the C harness calls both Veyra builds, Rust and C++. Go uses its own harness. Module loading, compilation, rendering and most input construction are outside the timer.</p>
      <p>The recorded native builds use the host CPU flag <code>${html(data.common.find(flag => /^-m(?:cpu|arch)=native$/.test(flag)) ?? 'portable')}</code>. To request host instructions on this checkout, run <code>veyra build game.vey --native --cpu native -o game</code>. Omit the CPU option for a portable build. CPU selection has no effect on the WebAssembly results.</p>
      <p>These are results from one ${html(data.cpu)} on ${html(data.os)} on ${when} UTC. A workload that loses here may still save memory. A win in one loop does not predict end-to-end application speed.</p>
      <p>Download the 21 rounds for each input. ${inputs.map(o => '<a download href="' + o.file + '">' + o.title + '</a>').join(' · ')}</p>
      ${code(
        Object.entries(data.tools)
          .map(([k, v]) => k.padEnd(10) + v)
          .join('\n') +
          '\n\nRust WebAssembly  ' +
          data.options.rust.web.join(' ') +
          '\nRust native  ' +
          data.options.rust.native.join(' ') +
          '\nClang ' +
          data.common.join(' ') +
          '\nWasm  Rust +simd128, C++ -msimd128 -O3 -flto',
        'Toolchain',
      )}
    </article>
    <article class="machine" id="layout"><h2>What packing changes</h2>
      <p>This separate test used Veyra ${html(micro.versions.veyra)} on ${micro.created.slice(0, 10)} UTC. It scans 1,048,576 positions. A byte per flag needs 1 MiB per column. A packed mask needs 128 KiB. Compare Rust byte with Rust packed before drawing conclusions about the languages. Rust manual uses explicit SIMD.</p>
      <p>The motion test resets 262,144 bodies before each batch and advances exactly 17 steps, checking the final bytes. The route test finds the cheapest east-or-south path on a 512 × 512 grid. All three are outside the 120-task count. They have ${micro.rounds} rounds each.</p>
      ${table}
      <a href="measurements.json" download>All layouts, including Go and Python</a>
    </article>
    <dialog id="detail" aria-labelledby="task-title">
      <div class="detail-cap"><p class="eyebrow sub" id="task-sub"></p><button id="close" aria-label="Close">✕</button></div><h2 id="task-title"></h2><p id="question"></p>
      <section id="winner" aria-label="Result for this task">
        <h3 id="fastest"></h3>
        <p id="lead"></p>
        <p id="task-ratio"></p>
      </section>
      <table class="race" aria-describedby="race-help">
        <caption id="race-help">Median time per call, fastest first. Less time is better.</caption>
        <thead><tr><th scope="col">Language</th><th scope="col" id="median-title" aria-sort="ascending">Time</th><th scope="col" class="efficiency">Speed relative to first place</th><th scope="col">Time vs first</th></tr></thead><tbody id="timings"></tbody>
      </table>
      <section class="input-summary" aria-label="Compare the four inputs">
        <h3 id="series-verdict"></h3>
        <p>Showing <strong id="timed-input"></strong>. Select an input to update the rankings, explanation and samples.</p>
        <div class="input-columns" aria-hidden="true"><span>Input</span><span>Veyra</span><span id="series-rival"></span><span>Head to head</span></div>
        <div id="input-rows"></div>
      </section>
      <section class="study" aria-label="Work and compiler comparison">
        <div>
          <h3>What one call does</h3>
          <p id="explain-work"></p>
          <p id="explain-cost"></p>
        </div>
        <div>
          <h3 id="effect"></h3>
          <div id="comparison"></div>
          <p>Longer bars mean higher speed. The numbers show the time for one call.</p>
        </div>
        <p id="explain-note"></p>
        <p id="measured-comparison"></p>
      </section>
      <details id="counter-panel">
        <summary>Count the WebAssembly instructions</summary>
        <label>Reproduce an input <select id="count-seed"></select></label>
        <p id="count-note"></p>
        <div class="scrolltable" role="region" aria-label="Instructions per call" tabindex="0">
          <table class="data counts"><thead><tr><th>Operation</th><th class="past"><span>Earlier Veyra</span></th><th>Veyra</th><th>Rust</th><th>C++</th></tr></thead><tbody id="count-rows"></tbody></table>
        </div>
        <p>Each row counts one kind of instruction executed in a separate copy of the program. A vector load appears in two rows. A single block copy can move thousands of bytes. Branch tests count <code>if</code>, <code>br_if</code> and <code>br_table</code>. A value select chooses between two values that have already been computed.</p>
        <p>This selector changes only the counters. Use the four input rows above to change the timed result as well. The timed builds have no counters. The browser translates the instructions to machine code, so these numbers alone cannot explain a time difference. <a href="operations.json" download>Download the counts</a></p>
      </details>
      <details id="passes">
        <summary>What the compiler changed</summary>
        <p>These transformations are from the measured compiler. The archived Atlas run used Veyra 0.4.0 at commit 249e41e.</p>
        <ul id="changes-list"></ul><p id="ordinary">The compiler reported no special loop transformation here. The runtime or C compiler may still optimise the code.</p>
        <p id="explain-then"></p><p id="explain-interval"></p>
        <p>Earlier Veyra, nanoseconds per call across 21 rounds. Each batch contains <span id="before-batch"></span> calls.</p>
        <pre id="before-samples"></pre>
        <p><a href="earlier.json" download>Original measurements</a> · <a href="atlas.json" data-measurements download>Same-run comparison</a> · <a href="../downloads/benchmark-inputs.zip" download>Both compiler sources</a></p>
      </details>
      <details id="spread"><summary>Timing ranges and batch sizes</summary>
        <p id="interval-note"></p><p id="paired-note" hidden></p>
        <p>Each language ran for 21 rounds. The low and high columns show the 5th and 95th percentiles. Batch size is the number of calls timed together. The ranking uses the time for one call. Three calibration probes at each candidate size set a fixed count for all measured rounds. Raw downloads include the probe history and elapsed nanoseconds for each batch.</p>
        <div class="scrolltable" tabindex="0" role="region" aria-label="Measurement details"><table class="data"><thead><tr><th>Language</th><th>Low (P05)</th><th>Median</th><th>High (P95)</th><th>Calls per batch</th><th>Median batch</th></tr></thead><tbody id="ranges"></tbody></table></div>
        <p>All runs use the <a href="${repo}/tree/main/bench/atlas#calibration-and-stopping-rules">published calibration rules</a>. See the <a href="${repo}/tree/main/bench/atlas/history/pilot-1/REVIEW.md">earlier run and its short batches</a> for why the rules changed.</p>
        <p>For each comparison we resample the timing rounds 800 times. An interval including 1 leaves the lead uncertain. A clear winner must be ahead of every other language in these pairwise comparisons. Results describe this run only.</p>
      </details>
      <details><summary>Inputs and expected answers</summary><pre id="fix"></pre></details>
      <details><summary>Raw timings in nanoseconds per call</summary><pre id="trials"></pre></details>
      <div class="grid2"><div class="snippet"><div class="snippet-top">Veyra <button data-copy>Copy</button></div><pre tabindex="0"><code id="first-src"></code></pre></div>
      <div class="snippet"><div class="snippet-top"><select aria-label="Language listing" id="second-lang"></select><button data-copy>Copy</button></div><pre tabindex="0"><code id="other-src"></code></pre></div></div>
      <div class="bottom"><a href="#" id="permalink">Link to this task</a><a href="${repo}/blob/main/bench/atlas/build.mjs">Build flags</a></div>
    </dialog>
  </section>`
  page('benchmarks/index.html', {
    title: 'Benchmarks',
    active: 'Benchmarks',
    description:
      'Raw results and source for 120 algorithms on WebAssembly and native code, with Rust, C++, Go, TypeScript and Python comparisons.',
    body,
    styles: text('web/benchmarks/style.css'),
    js,
  })
  mkdirSync('docs/downloads', { recursive: true })
  execFileSync(process.env.PYTHON || 'python3', [
    'tools/archive.py',
    'docs/downloads/benchmark-inputs.zip',
    'bench/atlas',
    'bench/audit',
    'results/atlas-comparison',
    'results/atlas-review',
    'compiler/browser.mjs',
    'compiler/veyrac.wasm',
    'compiler/UNICODE-LICENSE.txt',
    ...inputs.map(entry => 'results/' + entry.file),
    'results/atlas-counts.json',
    'web/benchmarks/standings.mjs',
    'src',
    'package.json',
    'LICENSE',
  ])
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await buildCharts()
