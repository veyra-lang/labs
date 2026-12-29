import { fileURLToPath } from 'node:url'
import { page, file, code, repo } from '../site/base.mjs'
import { bundle, text } from '../../tools/build.mjs'
import { compile } from '../../src/index.mjs'

// The published page and the standalone worker use exactly the same encoder.
function packetExample() {
  const name = 'examples/positions/'
  const source = text(name + 'snapshot.vey')
  const module = compile(source, { file: 'snapshot.vey' })
  const prefix = 'network/positions/'
  file(prefix + 'snapshot.wasm', module.bytes)
  file(prefix + 'snapshot.vey', source)
  for (const entry of ['browser', 'worker', 'layout', 'pool', 'state', 'binding', 'transfer']) {
    const js = text(name + entry + '.mjs').replaceAll(".mjs'", ".js'")
    file(prefix + entry + '.js', js)
  }
  const doc = text(name + 'index.html')
  const block = doc.slice(doc.indexOf('<section '), doc.indexOf('</main>'))
  const body = `<div class="frame packet-lesson">
    ${block}
    <details>
      <summary>Read the Veyra encoder</summary>${code(source, 'snapshot.vey')}
      <p><a download href="snapshot.vey">Get the source</a> · <a href="${repo}/tree/main/examples/positions">Run the worker locally</a></p>
    </details>
    <p><a href="../../guide/network.html">Network guide</a> · <a href="../../benchmarks/pools.html#relocate">When memory moves</a> · <a href="../index.html">Try a delayed packet</a></p>
  </div>`
  page(prefix + 'index.html', {
    title: 'Five bytes per player',
    active: 'Demos',
    body,
    description:
      'Drag a player across a chunk. Watch signed coordinates and flags become a five-byte packet inside a Veyra worker.',
    head: '<script type="module" src="browser.js"></script>',
    styles: text(name + 'style.css'),
  })
}

export async function buildNetwork() {
  packetExample()
  const source = text('examples/prediction.vey')
  const bytes = compile(source).bytes
  const js = await bundle('web/network/player.mjs', {
    __BINARY__: JSON.stringify(Buffer.from(bytes).toString('base64')),
  })
  const body = `<section class="frame net">
    <div class="net-title">
      <h1>The missing reply</h1>

    </div>
    <p class="intro">Drag to steer the kite. Send a gust and watch the prediction catch up with the server.</p>
    <figure>
      <canvas id="flight" tabindex="0" role="img" aria-label="Client position, true position and last confirmed position. Use arrow keys to steer." aria-describedby="hint"></canvas>
      <figcaption id="hint"><span>Predicted</span><span>Server</span><span>Last reply</span><small>Local simulation · 60 ticks/s</small></figcaption>
    </figure>
    <div class="controls flight-tools">
      <button class="btn accent" id="gust">Send a gust</button>
      <button id="pause">Pause</button><button id="once">Step</button><button id="reset">Reset</button>
      <label class="lag"><span>Reply delay</span><input id="delay" type="range" min="0" max="48" step="3" value="24"><output id="latency" for="delay">400 ms</output></label>
      <label class="jitter"><input id="jitter" type="checkbox" checked><span>Reorder</span></label>
      <button id="hold" aria-pressed="false">Hold replies</button>
      <button id="drop">Lose one input</button><button id="retry" disabled>Resend now</button>
      <label class="automatic"><input id="auto" type="checkbox" checked><span>Retry after 12 ticks</span></label>
    </div>
    <div class="numbers">
      <div><small>Waiting for a reply</small><span id="pending"></span></div>
      <div><small>Position error</small><span id="error"></span></div>
      <div><small>Last correction</small><span id="replay"></span></div>
      <div><small>Stale replies</small><span id="stale"></span></div>
    </div>
    <p id="note" role="status">Both instances start in the same position.</p>
    <section class="trace-room" aria-labelledby="trace-title">
      <div class="trace-heading"><h2 id="trace-title">Where did the command go?</h2><button id="example-loss">Open a lost-input example</button></div>
      <p>Open the example. The client used input 4, but the server never received it. Choose Resend now, then +15 ticks and Verify replay. Reply 4 arrives after a newer confirmation.</p>
      <div class="trace-metrics"><span id="next-input"></span><span id="held-inputs"></span><span id="retries"></span></div>
      <div class="controls trace-tools">
        <button id="resend-trace" disabled>Resend now</button><button id="skip">+15 ticks</button>
        <button id="check-trace">Verify replay</button><button id="new-trace">New run</button>
        <button id="save-trace">Save run</button><button id="import-trace">Open run</button>
        <input hidden type="file" id="trace-file" accept=".json,application/json">
      </div>
      <label class="scrub" for="cursor"><span>Rewind</span><input id="cursor" type="range" min="0" max="0" value="0" step="1"><output id="tick" for="cursor"></output></label>
      <p class="trace-hint" id="trace-state" role="status" aria-live="off"></p>
      <div class="trace-table" tabindex="0" role="region" aria-label="Command timing diagram">
        <table>
          <thead><tr><th>Input</th><th>Sent</th><th>Server step</th><th>Reply</th><th>Flight time in ticks</th><th>Result</th></tr></thead>
          <tbody id="events"></tbody>
        </table>
      </div>
      <p class="trace-key"><span>Waiting for input</span><span>Waiting for reply</span><span>Lost or stale</span></p>
      <p id="wire-bytes" class="trace-hint"></p>
      <details><summary>What the timeline records</summary>
      <p>Each row is one command. Its line starts at the send tick, changes colour at the server step and ends when the reply is processed. Select a command number to pause and inspect its packet. The table shows up to 16 recent commands, keeping the latest loss visible while it is in the 128-row history.</p>
      <p>Saving includes up to 3,600 actions from the beginning of a run. Rewind restores the recorded inputs in two fresh instances. Play, Step, steering or a settings change starts a branch from that tick. Verification compares the packet history, command counters and final vectors. A file never supplies executable code.</p></details>
    </section>
    <div class="topline"><a href="positions/index.html">Five bytes per player</a><a href="../d/link/index.html" data-transport>Transport lab</a><a href="../guide/network.html">Network guide</a><a href="../projects/link.zip" download>Get both projects</a></div>
    <section class="notes">
      <article><h2>Three views of one kite</h2><p>The orange marker is the latest state the client has heard about. The server can be ahead of that marker or waiting for a missing input. The client predicts the current position from its own inputs, so steering can respond before a reply arrives.</p>
      <p>Press Hold replies. After 90 unconfirmed commands the queue refuses new input. A missing command blocks the server until its saved bytes are retransmitted. Release replies to accept the newest state. Old replies cannot undo the correction. With the canvas focused, use the arrow keys to set a target. Press Escape to return to automatic flight.</p></article>
      <article><h2>One checkpoint</h2><p>Each input takes 18 bytes. Each reply takes 26 bytes. The client reserves 1,774 bytes for 90 pending packets and one rollback checkpoint. That figure excludes both WebAssembly instances, the artificial delivery queue and the drawing code.</p>
      <p><span>Each instance runs the same compiled Veyra module. The client applies the server snapshot and replays inputs beyond its sequence number. Position error is the distance between the predictions and authority divided by the unit square’s diagonal. Timing here is simulated. Measure actual transports in </span><a href="../d/link/index.html" data-transport>Wire Room</a>.</p></article>
    </section>
    ${code("import {prediction} from '@veyra-lang/net'\n\nconst client = prediction(vm, {\n    input: 'Keys', snapshot: 'Frame', capacity: 90, maxBytes: 2048\n})\nconst bytes = client.push({ax: 0.4, ay: 0})\nif (bytes) sendToServer(bytes)\n// On receipt of a validated server response\nconst result = client.receive(replyBytes)", 'JavaScript · client')}
    <details><summary>Read the flight rules and packet layout</summary>${code(source, 'prediction.vey')}</details>
    <p><a href="${repo}/blob/main/packages/net/prediction.mjs">Replay implementation</a> · <a href="${repo}/blob/main/tests/prediction.test.mjs">Tests</a></p>
  </section>`
  page('network/index.html', {
    title: 'The missing reply',
    description:
      'Steer a predicted client through delayed, out-of-order state confirmations. Replay pending input from a Veyra packet queue.',
    body,
    active: 'Demos',
    js,
    styles: text('web/network/style.css'),
  })
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await buildNetwork()
