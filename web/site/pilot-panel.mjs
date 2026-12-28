import { veyraCode } from '../lab/highlight.mjs'

// Show the actual learning rule from the compiled file in the small editor.
export function flightPanel(source) {
  function extract(pattern) {
    const found = source.match(pattern)
    if (!found) throw Error('Refresh the flight lesson excerpt.')
    return found[0]
  }
  const excerpt = [
    extract(/^net Pilot[\s\S]*?\}/m),
    extract(/^fn sensors\([\s\S]*?\n\}/m),
    extract(/^fn teach\([\s\S]*?\n\}/m),
  ].join('\n\n')
  const score = id => `<div class="pilot-line" id="line-${id}">
    <span class="pilot-key" id="key-${id}"></span>
    <div class="pilot-gates" id="gates-${id}" role="list" aria-label="Gates in order">${Array.from({ length: 6 }, (_, i) => `<span role="listitem">${i + 1}</span>`).join('')}</div>
    <strong id="score-${id}"></strong>
  </div>`
  return `<section id="pilot" aria-labelledby="pilot-title" hidden>
    <div class="pilot-nav">
      <button id="close-pilot">Back to island</button>
      <span id="route-name"></span>
      <button id="new-course" title="Start on a different route with no flight data">New course</button>
    </div>
    <div class="pilot-brief">
      <h2 tabindex="-1" id="pilot-title">Teach a pilot</h2>
      <p id="pilot-goal">Show the plane how to fly through six gates. Hold Space or touch the sky to climb. Release to glide. Then race your trained pilot in a new wind.</p>
    </div>
    <div class="pilot-scene">
      <canvas id="pilot-view" tabindex="0" role="application" aria-label="Fly the paper glider" aria-describedby="pilot-goal pilot-feedback"></canvas>
      <div class="pilot-strip">
        <span id="pilot-wind"></span>
        <span id="pilot-feedback" role="status"></span>
        <button id="pilot-pause" hidden>Pause</button>
        <button id="pilot-replay" hidden>Replay</button>
      </div>
    </div>
    <div class="pilot-results">
      ${score('lead')}
      ${score('repeat')}
      <div id="pilot-metric" title="Mean absolute error in predicted speed changes on the lesson data. Lower is better." hidden>
        <div><small id="metric-label">Mean speed error</small><span id="metric-value"></span></div>
        <svg id="error-graph" viewBox="-4 -5 128 42" aria-hidden="true">
          <path d="M0 0H120 M0 16H120 M0 32H120" stroke="var(--hair)" fill="none" stroke-dasharray="3 3"/>
          <polyline fill="none" id="loss-curve" stroke="var(--red)" stroke-linejoin="round" stroke-width="2.6"/>
          <circle r="3" id="loss-now" fill="var(--red)"/>
        </svg>
      </div>
    </div>
    <div class="pilot-actions">
      <button id="pilot-train" class="btn" hidden>Train my pilot</button>
      <button id="pilot-race" class="btn" hidden>Race pilot</button>
      <button id="pilot-next" hidden>New wind</button>
      <button id="pilot-fly" class="btn">Hold to climb</button>
      <button id="pilot-show" class="btn secondary">Watch a lesson</button>
      <button id="pilot-start" hidden>Fly yourself</button>
      <div id="flight-progress" hidden>
        <label for="flight-bar" id="progress-label"></label>
        <progress id="flight-bar"></progress>
      </div>
    </div>
    <div class="pilot-code">
      <button id="pilot-explain" aria-haspopup="dialog">How it learns</button>
      <a id="open-pilot" target="_blank" rel="noopener noreferrer" title="Edit and run in a new tab" href="lab/index.html#pilot">Edit code</a>
      <a id="trace-pilot" target="_blank" rel="noopener noreferrer" title="Trace the program in a new tab" href="lab/index.html#pilot/trace">Trace</a>
      <button id="ask-pilot" data-copy title="Copy this program, the flight inputs and a change request">Copy AI task</button>
    </div>
    <dialog id="pilot-code" aria-labelledby="pilot-code-title">
      <form method="dialog">
        <header><h2 id="pilot-code-title">How it learns</h2><button id="close-code" value="cancel" autofocus>Close</button></header>
        <p>Every flight gives the network 180 examples. It sees the glider’s speed, the lift button and the wind. Its job is to predict the change in speed.</p>
        <pre tabindex="0"><code>${veyraCode(excerpt)}</code></pre>
        <p>Before each move, the pilot predicts what lifting and gliding would do. It chooses the speed that aims closest to the next gate. In the wind test the dashed line repeats the last flight’s buttons. In a race you fly the red plane. The pilot cannot learn from the race itself.</p>
        <fieldset id="pilot-tuning">
          <legend>Try a different learning rate</legend>
          <div class="pilot-dial">
            <label for="pilot-rate">Step size</label>
            <input id="pilot-rate" type="range" min="0" max="70" step="1" value="35">
            <output id="pilot-setting" for="pilot-rate">0.035</output>
          </div>
          <p>Choose zero to freeze the initial weights. Compare with 0.035 on the same flight and wind.</p>
          <div class="pilot-tune-actions">
            <button type="button" id="pilot-apply" class="btn">Set rate</button>
            <button type="button" id="pilot-off">Zero</button>
            <button type="button" id="pilot-default">Default</button>
          </div>
        </fieldset>
        <div class="pilot-files"><a id="pilot-source" href="assets/pilot.vey" download>Flight source</a><a href="assets/pilot-art.vey" download>Drawing source</a><a id="pilot-lab" target="_blank" rel="noopener noreferrer" href="lab/index.html#pilot">Open Playground</a></div>
      </form>
    </dialog>
  </section>`
}
