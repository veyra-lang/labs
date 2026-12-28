import { readFileSync as read } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { page, html } from '../site/base.mjs'
import { text, bundle } from '../../tools/build.mjs'
import { displaySource } from '../../tools/style.mjs'
import { tenSamples } from '../ten/build.mjs'
import { seedSamples } from '../ideas/build.mjs'
import { samples } from '../site/examples.mjs'
import { preview } from './probes.mjs'
import { typescriptExamples, buildTS } from './typescript.mjs'
const programs = [
  [
    'hello',
    'First function',
    'Add the squares from 1 to n. Select a bar to trace the sum or turn the result into a test.',
  ],
  [
    'radar',
    'Train a landing-zone classifier',
    'Train a pilot to land inside a ring. Test it on 6,400 points. Yellow and red mark the predicted landing zone. Pin this run and try 67 in Arguments to change the initial weights.',
  ],
  [
    'offsets',
    'Find a sensor delay',
    'Run at 17 70 41 and the peak appears at 17 ticks. Pin the run. Try 17 5 41 and find the peak again. Did it move?',
  ],
  [
    'traffic',
    'Spot a traffic burst',
    'Run once and choose Pin run. In Arguments, enter 150 731 and run again. The same traffic now has a higher limit. Find the first tick where the excess changed.',
  ],
  [
    'current',
    'Plot a moving particle',
    'Run the program. Follow a point around the current, then select its horizontal position. Change the force and compare the shape.',
  ],
  [
    'properties',
    'Generate test inputs',
    'Press Test for 768 reproducible inputs, including signed limits. Change the clamp upper bound to 256 to see a failing case.',
  ],
  [
    'debug',
    'Debug an out-of-range index',
    'Step through the loop. The ninth write is outside the buffer. Set the argument to 8, then run again.',
  ],
  [
    'island',
    'A voxel island',
    'Build a hill, stamp an ore deposit and count the quads after greedy meshing.',
  ],
  [
    'island-art',
    'The home page',
    'Change the seed and compare the block count. The renderer on the home page reads the land columns.',
  ],
  [
    'arch',
    'A sea arch',
    'Carve a tunnel through limestone. Run main to count triangles, then compare Reef.block, Reef.faceted and Reef.smooth.',
  ],
  [
    'dice',
    'Roll and replay',
    'Run a reproducible round. Change the seed in Arguments. Press Test to exercise independent streams and replay a saved throw.',
  ],
  [
    'pilot',
    'Fly through a new wind',
    'The pilot learns from measured changes in speed. Run for gates passed out of six. Arguments start with the course, test wind, learning rate in thousandths and number of personal flights. Try 1 1 0 0 to see the same course without learning.',
  ],
  [
    'mill',
    'Teach the mill',
    'Run 64 lessons with two rotor speeds. The third argument is a new wind speed. The result is revolutions per minute. Change the examples and run again.',
  ],
  [
    'xor',
    'Learn XOR',
    'Train a two-input network. main returns its largest absolute error across the four cases.',
  ],
  [
    'attention',
    'Causal attention',
    'Three tokens and one head. Inspect the result of the third query.',
  ],
  [
    'classifier',
    'Affine classifier',
    'Choose the winning class for three scores using affine, softmax and argmax.',
  ],
  [
    'prediction',
    'Predict client input',
    'Edit the flight equations and check the wire test. The complete interactive example is in the network guide.',
  ],
  [
    'packet',
    'Binary packets',
    'Encode a movement update, reject a truncated frame and read the payload back.',
  ],
  [
    'compute',
    'Parallel kernels',
    'Run the CPU implementation of a GPU-compatible kernel. The playground meters iterations and disables the each SIMD path.',
  ],
  [
    'stars',
    'Position updates',
    '10,003 stars leave three rows after processing groups of four in a release build.',
  ],
  ['masks', 'A million flags', 'Combine packed sets and count matching positions.'],
  ['fibonacci', 'Fibonacci', 'Inspect the simultaneous update of two values.'],
  [
    'route',
    'Grid path',
    'Compute a minimum-cost east and south path using one row of working storage.',
  ],
  ['wave', 'Double precision', 'Run a numerical example using f64 arithmetic.'],
  [
    'lift',
    'Animation curve',
    'Sample a lift at any time. Compare 0.25 s with 1.75 s. The height is the same and the velocity changes sign.',
  ],
  [
    'factorial',
    'Exact integers',
    'Compute 1,000 factorial. Main returns the number of digits. The inspector shows the entire result. Try 1001 and inspect the first changed digit.',
  ],
  [
    'grow',
    'Grow on demand',
    'Change the number of readings. Compare initial and allocated memory. The list grows to its limit and tryPush returns false.',
  ],
  [
    'collections',
    'Bounded collections',
    'Keep three recent scores, track leaders and build a UTF-8 label. Try a caption capacity of eight to inspect the error.',
  ],
  [
    'text',
    'UTF-8 buffers',
    'Write text to an explicit byte buffer. Compare Unicode character counts with UTF-8 byte lengths.',
  ],
]
export const listings = [
  ...programs.map(([id, name, description]) => {
    const f = id === 'island-art' ? 'web/site/terrain.vey' : 'examples/' + id + '.vey'
    const source = text(f) + (id === 'hello' ? '\ntest "default" { assert main() == 385 }\n' : '')
    return {
      id,
      name,
      description,
      source: displaySource(source, f),
      ...(id === 'mill' ? { args: '4 20 8' } : {}),
      ...(id === 'pilot' ? { args: '1 1 35 0' } : {}),
      ...(id === 'debug' ? { entry: 'walk', args: '9' } : {}),
    }
  }),
  ...samples.map(({ id, name, description, Veyra }) => ({
    id,
    name,
    description,
    source: displaySource(Veyra, id),
    tour: id,
  })),
  ...tenSamples(),
  ...seedSamples(),
  ...typescriptExamples,
]
export async function buildLab() {
  await buildTS()
  const worker = await bundle('web/lab/worker.mjs', {
      __VEYRAC__: JSON.stringify(read('compiler/veyrac.wasm').toString('base64')),
    }),
    js = await bundle('web/lab/app.mjs', {
      __SAMPLES__: JSON.stringify(
        listings.map(sample => ({ ...sample, preview: preview(sample) })),
      ),
      __WORKER__: JSON.stringify(worker),
    })
  const body = `<section class="frame lab">
    <div class="section-top">
      <h1>Playground</h1>
      <div class="examples-bar">
        <div class="tabs" role="group" aria-label="Choose a task">
          <button type="button" id="show-vey" aria-pressed="true" aria-controls="mode-note editor">Write Veyra</button>
          <button type="button" id="show-ts" aria-pressed="false" aria-controls="mode-note editor">Compile TypeScript</button>
        </div>
      </div>
    </div>
    <div id="mode-note" aria-live="polite">
      <p data-vey><strong>Veyra source</strong> compiles to WebAssembly and runs in this tab. You can use every example here without TypeScript.</p>
      <p data-ts hidden><strong>Already using TypeScript?</strong> Compile a TypeScript file to JavaScript. Auto tries Veyra first and uses the TypeScript compiler for unsupported syntax.</p>
    </div>
    <div class="examples-bar program-picker">
      <label class="picker" for="example"><span id="example-total"></span><span class="example-choice"><span id="example-name" aria-hidden="true"></span><select id="example"></select></span></label>
    </div>
    <p id="summary"></p><div id="run-reference" hidden><span id="pin-label" role="status"></span><button type="button" class="text-link" id="unpin">Unpin</button></div><div id="program-picture" class="run-output" hidden></div><div id="declared-views" class="run-output" hidden></div>
    <div class="work"><div class="editorbox">
    <div class="toolrow primary-actions"><button id="execute" class="btn accent">Run</button>
    <button id="ts-run" type="button" data-ts hidden>Run</button>
    <label data-ts hidden>TypeScript compiler <select id="ts-engine"><option value="auto">Auto</option><option value="veyra">Veyra only</option><option value="official">Official TypeScript</option></select></label>
    <button id="trace" data-vey>Trace</button>
    <button id="pair" data-vey>AI review</button><button id="undo-proposal" hidden>Undo proposal</button><button id="check" data-vey>Check</button><button id="test" data-vey>Test</button><button id="format" data-vey>Format</button><button id="back" data-vey disabled>Back</button><button id="step" data-vey>Step</button>
    <button id="restore" title="Return to the original example">Reset</button><button id="undo-reset" hidden>Undo reset</button><button id="cancel" hidden>Stop</button><span id="location"></span></div>
    <button id="jump-to-result" hidden><span id="compact-status"></span><b>Details</b></button>
    <div class="pad"><pre id="lines" aria-hidden="true"></pre><pre id="syntax" aria-hidden="true"></pre>
    <textarea id="editor" maxlength="65536" aria-label="Source code" aria-describedby="draft-note" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" wrap="off"></textarea></div>
    <div class="toolrow file-actions"><label data-vey>Function <input id="entry" type="text" maxlength="65536" autocomplete="off" value="main"></label>
    <label data-vey>Arguments <input id="args" type="text" maxlength="65536" autocomplete="off" placeholder="Defaults"></label>
    <button id="explore-inputs" data-vey>Compare inputs</button><button id="compare-build" data-vey>Compare builds</button><button id="source">Download source</button><button data-ts hidden id="ts-save" disabled>Download JavaScript</button><button id="binary" data-vey>Download Wasm</button><span id="draft-note" role="status" hidden>Edits stay in this tab. Download source before leaving or reloading.</span></div></div>
    <section class="inspector" id="inspector" tabindex="-1"><div><h2 class="eyebrow" id="outtitle">Inspector</h2><a id="inspector-link" href="../guide/debugging.html" class="small">Debug guide</a></div>
      <p data-ts id="ts-expect" hidden></p>
    <section id="explore" aria-labelledby="plot-title" hidden>
      <p class="probe-source" id="origin"></p>
      <h3 id="plot-title"></h3>
      <div id="probe-call"><span id="actual-call"></span><output id="actual-result"></output></div>
      <div id="plot-area">
        <svg id="distribution" viewBox="0 0 336 134" role="img"></svg>
        <div class="probe-axis"><span id="smallest"></span><span id="plot-summary"></span><span id="largest"></span></div>
        <input id="point" type="range" min="0" step="1" value="0" aria-label="Choose a measured input">
      </div>
      <p id="point-note"></p>
      <div class="probe-actions"><button id="run-point">Run this call</button><button id="trace-point">Trace</button><button id="pin-value">Add as test</button></div>
      <form id="range-form" hidden>
        <details id="range-options"><summary>Change the range</summary>
          <label id="choose-param">Input<select id="which-input"></select></label>
          <div class="interval"><label>From<input type="text" inputmode="decimal" id="range-from" required></label>
          <label>To<input type="text" inputmode="decimal" id="range-to" required></label></div>
          <button type="submit" class="btn">Run range</button>
        </details>
      </form>
      <button id="save-grid">Download values</button>
    </section>
    <output id="status">Ready</output><button type="button" class="text-link" id="replay-jump" hidden>See a verified example</button><pre id="ts-result" aria-live="polite" hidden></pre><p id="ts-info" data-ts hidden></p><section id="ts-kernels" hidden></section><dl id="metrics"></dl><section id="ts-head" hidden><h3>Compiled JavaScript</h3><label hidden id="ts-positioned"><input type="checkbox" id="ts-columns"> Keep source columns</label></section><pre id="out" tabindex="0"></pre></section></div>
    <section id="replay-case" hidden aria-labelledby="case-label">
      <h2 id="case-label" tabindex="-1">Replay the failure</h2>
      <p id="replay-summary"></p>
      <div class="snippet"><div class="snippet-top"><span id="replay-position">replay.vey</span><button type="button" data-copy>Copy</button></div><pre tabindex="0"><code id="replay-source"></code></pre></div>
      <div class="row"><button id="run-case" class="btn">Trace this case</button><button class="text-link" id="append-case">Add test to editor</button><button class="text-link" id="save-case">Save test</button></div>
    </section>
    <dialog id="compilers" aria-labelledby="compile-heading">
      <div class="build-top"><h2 id="compile-heading">Compare compiler settings</h2><button class="text-link" id="close-build">Close</button></div>
      <p>One compiler, written in Veyra, builds your program twice. Compare scalar code with the optimised version. Run both to check the result, then download either WebAssembly file or inspect the generated C code.</p>
      <div class="row"><button id="run-pair" class="btn">Run both</button><code id="chosen-call"></code><button id="rebuild-pair" class="text-link">Build again</button><button class="text-link" id="stop-build" hidden>Stop</button></div>
      <output id="build-state" role="status"></output><div id="built"></div>
      <p id="workspace-size"></p>
      <p>Warm times are medians of ten batches with alternating order. They include validation and metadata. Large programs can skip warm timing. Running both programs compares one call in each fresh instance. The worker stops after five seconds.</p>
      <div class="row"><button class="text-link" id="built-data" hidden>Download measurements</button><a class="text-link" href="../guide/compilation.html">Compiler guide</a></div>
    </dialog>
    <dialog id="assistant" aria-labelledby="pair-title">
      <div class="row heading"><h2 id="pair-title">Review an AI edit</h2><button id="exit-pair">Close</button></div>
      <p>Prepare a task for your own assistant. Veyra checks the reply locally against the original tests. No source or prompt is sent.</p>
      <label for="goal">1 · Describe the change</label>
      <textarea id="goal" rows="2" maxlength="4096"></textarea>
      <div class="row"><button id="prepare">Prepare task</button><button id="copy-prompt" disabled>Copy task</button></div>
      <details id="prompt-details" hidden><summary>Review the exact text to share</summary><textarea id="task-text" rows="7" readonly aria-label="Task to copy"></textarea></details>
      <label for="proposal">2 · Paste the proposed Veyra file</label>
      <textarea id="proposal" rows="7" aria-describedby="hint-pair" autocapitalize="off" autocomplete="off" spellcheck="false" maxlength="65536"></textarea>
      <div class="row"><button id="verify" class="btn">Check proposal</button><button id="repair" hidden>Check as repair</button><button id="use-answer" disabled>Use proposal</button><button id="reuse">Start from original</button></div>
      <output id="pair-status" role="status"></output><div id="case-report"></div>
      <details id="delta" hidden>
        <summary id="change-count"></summary>
        <p>Minus shows an original line. Plus shows the checked replacement. Numbers refer to each file separately.</p>
        <div tabindex="0" role="region" aria-label="Changed lines" id="changes"></div>
        <button id="more-diff" hidden>Show all changes</button>
      </details>
      <p id="hint-pair">Missing original tests are added to the proposal before checking it. Applying a change is optional and reversible. A passing test cannot prove a program is safe.</p>
    </dialog>
    <dialog id="recording" aria-label="Execution timeline"><article id="timeline"></article></dialog>
    <div class="lab-help" data-ts hidden><p>Compile checks this file and produces a JavaScript module. Auto tries Veyra first, then uses TypeScript 5.9.3 for unsupported syntax. Run evaluates the module in a fresh QuickJS worker with a 12 MiB heap. Use exports or console.log to see values. No page access, files, imports or network. <a href="THIRD_PARTY.txt">Licences</a></p><a class="text-link" href="../guide/typescript.html">Use your own project</a></div>
    <div class="lab-help" data-vey><p>Trace records a run so you can plot values, inspect data and compare two moments. Use Ctrl or ⌘ + Enter to run. Each step replays a fresh debug instance up to the selected statement. The playground keeps source in this tab and stops jobs after five seconds. Downloaded modules have no execution budget.</p>
    <a class="text-link" href="../guide/index.html">Language reference</a></div></section>`
  page('lab/index.html', {
    title: 'Playground',
    active: 'Playground',
    description:
      'Compile Veyra to WebAssembly, inspect storage or step through a program. No account or build tools needed.',
    body,
    styles: text('web/lab/style.css') + text('web/runs/style.css') + text('web/lab/ts.css'),
    js,
  })
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await buildLab()
