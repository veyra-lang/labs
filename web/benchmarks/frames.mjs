// Join sampled frame times to the published runs and check that each movie
// still names the simulation that produced it. Never recalculate timings here.
import { createHash } from 'node:crypto'
import { readFileSync as read } from 'node:fs'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { file, html, repo, page } from '../site/base.mjs'
import { text, bundle } from '../../tools/build.mjs'
import { combine, middle } from './profile.mjs'
import { sampleScene } from '../../packages/engine/templates.mjs'
import { Stage } from '../../packages/engine/runtime.mjs'
import { expandInputs } from '../../packages/engine/scene.mjs'
import { Game } from '../../packages/engine/play/index.mjs'
import { courses } from '../studio/courses.mjs'
import { templates } from '../studio/games/project.mjs'

const sha = bytes => createHash('sha256').update(bytes).digest('hex')
function observations(record) {
  const { id, runs } = record
  const report = combine(runs)
  const isBoard = Object.hasOwn(templates, id)
  const player = isBoard ? new Game(templates[id].create()) : new Stage(sampleScene(id))
  const words = isBoard ? templates[id].run() : expandInputs(courses[id])
  let cursor = 0
  const values = []
  for (const sample of report.samples) {
    while (player.loop.tick < sample.tick) {
      assert(cursor < words.length && player.step(words[cursor++]), 'Invalid command in ' + id)
    }
    const s = player.state
    const list = isBoard
      ? player.values.map(v => [
          v.label.split('|')[0],
          v.value.toFixed(v.digits) + (v.unit ?? '').split('|')[0],
        ])
      : [
          ['Lights', s.lights + ' of ' + s.required],
          ['Score', s.score],
          ['Jumps', s.jumps],
          ['Feet', s.grounded ? 'On ground' : 'In the air'],
        ]
    values.push(list.slice(0, 5))
  }
  assert.deepEqual(player.state, report.state)
  assert.equal(sha(JSON.stringify(player.replay().commands)), record.commands)
  player.dispose()
  const file = read('web/static/assets/frames/' + id + '.mp4')
  assert.equal(sha(file), record.film)
  return values
}

export async function buildFrames() {
  const raw = text('results/game-frames.json')
  const info = JSON.parse(raw)
  assert.equal(info.games.length, 6)
  const source = text('results/game-drawing.json')
  const comparison = JSON.parse(source)
  assert.equal(sha(read('packages/studio/desktop/drawing.m')), comparison.drawing)
  assert.equal(comparison.cpu, info.cpu)
  assert.deepEqual(comparison.games.map(g => g.id).sort(), ['prism', 'sparks', 'tidepost'])
  file('benchmarks/game-drawing.json', source)
  function paired(game) {
    const alt = comparison.games.find(entry => entry.id === game.id)
    const a = game.runs[0]
    if (a.renderer === 'Metal') return null
    assert.equal(alt.commands, game.commands)
    assert.equal(alt.width, a.width)
    assert.equal(alt.height, a.height)
    assert.equal(alt.end, a.state.tick)
    function values(passes, cached) {
      assert.equal(passes.length, 5)
      for (const row of passes) {
        assert.equal(row.draw.length, a.samples.length)
        assert(row.draw.every(x => Number.isFinite(x) && x >= 0))
        assert.deepEqual(row.storage, {
          ...a.storage,
          drawingCache: cached ? a.storage.drawingCache : 0,
        })
      }
      return a.samples.map((_, i) => middle(passes.map(r => r.draw[i])))
    }
    const { peak, channels, gt2, sum, frames } = alt.pixels
    assert(
      frames >= a.samples.length &&
        channels > 0 &&
        peak <= 4 &&
        gt2 / channels < 0.00002 &&
        sum / channels < 0.01,
    )
    return { direct: values(alt.direct, false), cached: values(alt.cached, true), peak, frames }
  }
  const data = info.games.map(game => {
    assert.equal(game.runs.length, info.rounds)
    file('benchmarks/runs/' + game.id + '.json', JSON.stringify(game.runs))
    return { ...game, observations: observations(game), paired: paired(game) }
  })
  const js = await bundle('web/benchmarks/frames-client.mjs', { __GAMES__: JSON.stringify(data) })
  const body = `<article class="frame profile">
    <header>
      <a href="index.html">All benchmarks</a>
      <h1>Game frame timings</h1>
      <p>Scrub through a game to see how much time went into its rules and graphics.</p>
    </header>
    <div class="game-tabs" id="game-tabs" role="group" aria-label="Choose a game">
      ${info.games.map(g => `<button data-game="${html(g.id)}" aria-pressed="false">${html(g.title)}</button>`).join('')}
      <button id="open-profile">Open JSON</button>
      <input id="local-profile" type="file" accept=".json,application/json,.png,image/png" multiple hidden>
    </div>
    <p id="file-error" role="alert" hidden></p>
    <section class="frame-body" aria-label="Recorded gameplay">
      <figure id="native-replay">
        <div class="film">
          <video id="film" playsinline muted preload="auto" aria-label="Recording of the measured game"></video>
          <img id="pictured" alt="" hidden>
          <div id="no-film" hidden></div>
        </div>
        <figcaption class="frame-controls">
          <button id="roll">Play</button>
          <button id="prev" aria-label="Prev frame">Prev</button>
          <output id="frame-no" for="seek"></output>
          <button id="next" aria-label="Next frame">Next</button>
          <a id="open-game">Play from here</a>
        </figcaption>
        <input type="range" min="0" max="1" value="0" id="video-seek" aria-label="Scrub the game recording">
        <div id="visible-stats"></div>
      </figure>
      <div class="split">
        <div id="target-stats" class="eyebrow"></div>
        <h2 id="window-title"></h2>
        <p id="span-explained"></p>
        <dl id="frame-parts"></dl>
        <p id="frame-total"></p>
        <label id="run-choice">Measurement<select id="choose-run"></select></label>
        <p id="scope"></p>
        <details id="memory-note" hidden><summary>Memory for this build</summary>
          <dl id="frame-storage"></dl>
          <p>First two values are fixed C structure sizes. Drawing cache counts retained background images, facets and shape records. Stack, code, the process, history, display buffers, sprites and GPU resources are outside these numbers.</p>
        </details>
      </div>
    </section>
    <section class="series" aria-labelledby="series-title">
      <div class="line-tools">
        <h2 id="series-title">Across the run</h2>
        <div class="game-tabs" role="group" aria-label="Cost to plot">
          <button data-channel="drawMs" aria-pressed="true">Drawing</button>
          <button data-channel="logicMs" aria-pressed="false">Rules per tick</button>
          <button data-channel="frameDataMs" aria-pressed="false">Frame data</button>
        </div>
      </div>
      <p id="distribution-summary"></p>
      <figure id="costs">
        <svg id="cost-graph" aria-hidden="true"></svg>
        <input id="seek" type="range" min="0" step="1" value="0" aria-label="Selected frame">
        <div class="limits"><span>Start</span><button id="slowest">Jump to peak</button><span id="end-time"></span></div>
        <figcaption id="caption"></figcaption>
        <button id="review-tick">Show this frame</button>
      </figure>
      <div class="files"><a id="save-profile" download>Download this run</a><a id="save-curve" download>Save the table</a><a href="game-frames.json" download>All six games · raw data</a></div>
      <details id="numbers"><summary>Read the timing table</summary>
        <div class="scroll"><table><thead><tr><th>Tick</th><th>Steps</th><th>Rules</th><th>Data</th><th>Draw</th></tr></thead><tbody id="grid"></tbody></table></div>
      </details>
    </section>
    <section id="paint-cost" aria-labelledby="paint-title" hidden>
      <h2 id="paint-title">What does the cache save?</h2>
      <p id="cache-summary"></p>
      <div id="paint-rows"></div>
      <p id="cache-detail"></p>
      <details>
        <summary>How we compared drawing times</summary>
        <p>These are separate runs of the two Mac builds on the same recorded inputs. Each ran five times, alternating order. Each bar uses the median at the selected tick. Both start at zero. Shorter means less time drawing. Use the slider above to try another tick.</p>
        <p>One build draws every shape. The other reuses pixels for unchanged artwork at the same display scale. The simulation runs in both. The cached images take memory and can change how translucent edges round to 8-bit colour.</p>
        <p><a href="game-drawing.json" download>Download the comparison</a> · <a href="${repo}/blob/main/tools/studio-paint-test.mjs">Run this test</a></p>
      </details>
    </section>
    <section class="method">
      <h2>What did the clock include?</h2>
      <p>Each game ran on one ${html(info.cpu)} on ${html(info.when.slice(0, 10))} with its own compiled rules and fixed input. The Mac app made five separate passes. Each pass checked the ending against the recording from Studio. The default chart takes the median for each timing column at each sampled point. Use the selector for a single pass.</p>
      <p>One tick advances the simulation by a fixed amount of game time. A sample covers the inputs since the previous sample and draws the last state once. The graph of rules per tick divides the measured time by the number of inputs in that interval. Frame data includes reading observations, events and object positions.</p>
      <p>Metal waits for the GPU to finish an offscreen render. Quartz draws into a bitmap. The first draw warms the renderer. Startup, shader compilation, PNG capture, video encoding and display refresh are excluded. The movie shows the same inputs rendered in a separate pass. Playback advances through the sampled frames at a fixed viewing speed. It is not a frame-rate benchmark.</p>
      <p>Very short timings can be zero at this clock's resolution. Device, power settings and concurrent work can affect the measurements. The original inputs and the renderers are available in the <a href="${repo}/blob/main/tools/studio-profile.mjs">recording driver</a> and <a href="${repo}/tree/main/packages/studio/desktop">desktop package</a>.</p>
      <h2>Open your own profile</h2>
      <p>Build a <a href="../guide/desktop.html">recording from Studio</a>. Run <code>./Game.app/Contents/MacOS/Game --profile &gt; run.json</code> and choose <strong>Open JSON</strong> above. A timing file has no video or input history.</p>
      <p>To inspect your own frames, run <code>./Game.app/Contents/MacOS/Game --capture take</code>. Choose <strong>Open JSON</strong> and select <code>run.json</code> together with the PNG files in the new folder. The browser checks the picture for each tick as you move. Files stay on your device.</p>
    </section>
  </article>`
  file('benchmarks/game-frames.json', raw)
  page('benchmarks/frames.html', {
    title: 'Game frame timings',
    description:
      'Scrub six native games and compare simulation, frame data and drawing time at the same tick.',
    active: 'Benchmarks',
    body,
    styles: text('web/benchmarks/frames.css'),
    js,
  })
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await buildFrames()
