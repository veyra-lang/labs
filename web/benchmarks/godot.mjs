import { fileURLToPath } from 'node:url'
import { verify } from '../../bench/godot/verify.mjs'
import { compile, instantiate } from '../../src/index.mjs'
import { bundle, text } from '../../tools/build.mjs'
import { page, code, file, html, repo } from '../site/base.mjs'

const entries = [
  [
    'One call per hit',
    'Call a scalar function 4,096 times. Each call subtracts armour from damage and clamps the result at zero. GDScript owns the loop and the arrays. The extension crosses the language boundary on every hit.',
    'total damage',
  ],
  [
    'All hits in one call',
    'Calculate the same 4,096 scores inside a single loop. The numbers already live in the appropriate runtime. Only one integer comes back to the game. Compare the answer with the row above.',
    'total damage',
  ],
  [
    'Objects in range',
    'Test 4,096 points against a circle of radius 70 centred on (128, 128). A point exactly on the circle is outside. The green points are in range.',
    'points inside',
  ],
  [
    'Traffic peak',
    'Keep a running count of the last 64 readings, including the current one. Return the largest sum. The window grows from one to 64 at the start.',
    'largest count',
  ],
  [
    'Choose a heading',
    'Compare one 64-component query with 64 potential directions. Select the first index with the largest dot product. The output is a direction index, starting at zero.',
    'best index',
  ],
  [
    'Cheapest route',
    'Find the minimum cost of travelling right or down across a 64 by 64 map. Brighter cells have higher cumulative cost. The line follows a legal cheapest route.',
    'route cost',
  ],
  [
    'Move with resident data',
    'Update 4,096 positions using (position + 3 × velocity) modulo 256. Leave the new positions in the simulation. Only the sum of those positions comes back to the game.',
    'position sum',
  ],
  [
    'Move and copy the data',
    'Use the same movement rule. Start with two packed 64-bit floating-point arrays in Godot and return a third. Veyra validates and copies both inputs and copies the result back. GDScript can work directly with the host arrays.',
    'position sum',
  ],
]

export async function buildGodotChart() {
  const raw = text('results/godot.json')
  const data = JSON.parse(raw)
  if (!data.release) throw Error('Use an exported release build for the Godot comparison.')
  const rows = verify(data)
  const src = text('bench/godot/work.vey')
  const gd = text('bench/godot/work.gd')
  const calls = text('bench/godot/study.gd')
  const bytes = compile(src, { simd: false }).bytes
  const vm = instantiate(bytes)
  const base = repo + '/tree/main/bench/godot'
  for (const [index, seed] of data.seeds.entries()) {
    let value = seed
    const next = () => (value = (value * 48271) % 2147483647) & 255
    for (let i = 0; i < 4096; i++) {
      vm.arrays.x[i] = next()
      vm.arrays.y[i] = next()
    }
    for (const [i, row] of rows.entries()) {
      const answer =
        row.id === 'boundary'
          ? vm.arrays.x.reduce((n, x, k) => n + vm.exports.cost(x, vm.arrays.y[k]), 0)
          : vm.call(row.id === 'transfer' ? 'move' : row.id)
      if (answer !== data.answers[index][i])
        throw Error('WebAssembly and Godot differ on ' + row.id + ', ' + seed)
    }
  }
  file('benchmarks/godot.json', raw)
  const body = `<article class="frame godot">
    <p class="eyebrow">Godot ${html(data.engine)} · Release build · ${html(data.cpu)}</p>
    <h1>One call or 4,096?</h1>
    <p class="intro">The first two rows score exactly the same hits. In one, Godot calls a function for every hit. In the other, a single call scores the entire batch.</p>
    <div class="gd-modes">
      <div role="group" aria-label="Veyra execution budget">
        <button data-cost="2" aria-pressed="true">Default budget</button>
        <button data-cost="1" aria-pressed="false">No budget</button>
      </div>
      <a href="../guide/godot.html">Build a Godot project</a>
    </div>
    <p id="gd-budget"></p>
    <div id="gd-outcome" aria-live="polite"></div>
    <p class="gd-key">Median time in microseconds for one task. Lower is better. The bars in each row share a scale. Select a row to inspect the code and run it on the same input.</p>
    <div class="gd-header"><span>Task</span><span>Typed GDScript</span><span>Veyra in Godot</span><span>Faster in this run</span></div>
    <div id="gd-table"></div>
    <section id="gd-case" tabindex="-1">
      <p class="eyebrow">Check the calculation</p>
      <h2 id="gd-label"></h2>
      <div class="gd-layout"><div><p id="gd-explanation"></p>
        <p id="gd-verdict"></p>
        <div class="gd-run"><label>Input <select id="gd-seed">${data.seeds.map((n, k) => `<option value="${k}">${n}${k === 3 ? ' (timed)' : ''}</option>`).join('')}</select></label>
        <button class="btn" type="button" id="gd-run">Run WebAssembly</button></div>
        <p id="gd-result" role="status"></p>
        <p class="gd-key">This browser checks the answer. The timings above come from the native extension inside the exported game.</p></div>
        <figure><canvas id="gd-canvas" width="640" height="416" aria-describedby="gd-caption"></canvas><figcaption id="gd-caption"></figcaption></figure>
      </div>
      <details><summary>Nanoseconds per task in all 21 rounds</summary><div id="gd-samples"></div></details>
      <div class="grid2"><div>${code(src, 'work.vey')}</div><div>${code(gd, 'GDScript · work.gd')}</div></div>
      <details><summary>How the game calls both versions</summary>${code(calls, 'GDScript · study.gd')}</details>
    </section>
    <section id="gd-method">
      <h2>How to read the comparison</h2>
      <p>This measures CPU work within Godot, including calls to the native extension. Rendering, input polling, imports and compilation are outside the timed interval. A speedup for one function cannot predict the frame rate of a game.</p>
      <p>Godot runs a typed GDScript reference and two builds of the same Veyra functions. Values fit in a signed 32-bit integer throughout. GDScript stores intermediate integers in 64 bits. Both implementations use 32-bit integer buffers for resident data. The transfer task includes the conversion from the host arrays.</p>
      <p>The verifier checks four sets of input. All three builds must return the same integer and matching output buffers. Only the final set is timed. The timer warms up each build and chooses a batch size near seven milliseconds. Each method goes first seven times in 21 rotating rounds. The game checks the last answer after every batch.</p>
      <p>We resample the same rounds in pairs 800 times. The label stays undecided when the middle 95% of the time ratios includes one. These intervals describe this run on ${html(data.cpu)} with ${html(data.cc)}, ${html(data.os)} on ${html(data.when.slice(0, 10))} UTC.</p>
      <p><a href="godot.json" download>Raw samples</a> · <a href="${base}">Reproduce the study</a> · <a href="index.html">120 language comparisons</a></p>
    </section>
  </article>`
  const js = await bundle('web/benchmarks/godot-client.mjs', {
    __STUDY__: JSON.stringify({ data, entries, rows, wasm: Buffer.from(bytes).toString('base64') }),
  })
  page('benchmarks/godot.html', {
    body,
    js,
    active: 'Benchmarks',
    title: 'Veyra inside Godot',
    description:
      'Time eight tasks in an exported Godot game. Run the same code in your browser and check the answers.',
    styles: text('web/benchmarks/godot.css'),
  })
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await buildGodotChart()
