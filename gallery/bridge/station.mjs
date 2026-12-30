import { download } from '../paint.mjs'
import source from './sim.vey'
import { blueprint, maxBytes, program, restore } from './files.mjs'

const foldIcon =
  '<svg viewBox="0 0 34 24" aria-hidden="true"><path fill="#f3a448" stroke="#382f25" d="M2 20 9 8 25 3 33 17 20 22 17 16 Z"/><path fill="#ffe5a0" stroke="#392c23" d="M2 20 9 8 25 3 18 15 Z"/><path fill="#994e22" d="M20 21 25 9 30 17Z"/></svg>'
const tapeIcon =
  '<svg viewBox="0 0 34 24" aria-hidden="true"><path fill="#db5940" stroke="#45251e" d="M2 17 10 5 31 7 26 19Z"/><path fill="none" stroke="#fff1d2" stroke-dasharray="3 2" stroke-width="2" d="M7 12 27 13"/></svg>'
export function station(app, state, loaded) {
  const { $, extra, get, e } = app
  const names = [
    'Mill Brook',
    'Gull Sound',
    'Fir Ravine',
    'Balloon Wharf',
    'Night Mail',
    'Mill twins',
    'High wire',
    'Slate run',
    'Air post',
    'Night relay',
  ]
  const roles = [
    'Connect F to B, C and D with folds. Then send the train.',
    'Hang the rails from the two towers using ribbons.',
    'Fold triangles under the rails. Tie their lower corners together.',
    'Use folds below the rails and ribbons from the balloon above.',
    'Heavier cargo. Save some paper to tie the lower corners together.',
    'Two tracks share a deck. Connect F to B, C and D with folds.',
    'Two towers, six ribbons. Test an early and a late signal.',
    'Brace the triangles. Give the first freight train a head start.',
    'Try an early signal. The balloon carries the middle span.',
    'A heavy train and a light express. Space them out on the truss.',
  ]
  extra.innerHTML = `
    <div id="bridgeHUD">
      <select id="site" aria-label="Station"></select>
      <output id="stock"></output>
      <button id="twoTracks" title="Switch between one and two trains">Twin</button>
      <button id="plans">Plan</button>
    </div>
    <div id="pegs"></div>
    <div id="brief" role="status">
      <strong id="headline"></strong>
      <span id="advice"></span>
    </div>
    <dialog id="planDialog" aria-labelledby="bookTitle">
      <div class="bookHeader">
        <h2 id="bookTitle">Bridge plan</h2>
        <button id="closePlan" aria-label="Close">×</button>
      </div>
      <section id="signalBox" hidden>
        <h3>Return signal</h3>
        <p id="freight"></p>
        <p>Two parallel tracks share the same supports. Start red, then use Signal for blue. Or set a time below. A stripe marks when each train bears on the deck.</p>
        <label for="sendTime">Blue departure <output id="departure"></output></label>
        <input type="range" id="sendTime" min="0" max="480" step="1" value="0">
        <div><button id="byHand">Manual</button><button id="together">Together</button><button id="atBell">Last call</button></div>
        <p id="trialData"></p>
      </section>
      <p>A two-sheet fold resists pulling and pushing. A one-sheet ribbon can only pull.</p>
      <p>Tap two points or drag between them. Tap a strip to recover the paper. Bracketed points are fixed.</p>
      <div class="bookActions">
        <button id="savePlan">Plan and replay <small>JSON</small></button>
        <button id="saveProgram">Source with test <small>.vey</small></button>
        <button id="loadPlan">Open plan <small>JSON</small></button>
        <input hidden id="planInput" type="file" accept=".json,application/json">
      </div>
      <output id="planError" role="alert"></output>
      <p id="keysHelp">A–M select points. 1 and 2 change the material. Space runs or pauses the train. [ and ] move one tick. R returns to the drawing.</p>
      <p>This toy model is for play. It cannot assess a real bridge.</p>
    </dialog>`

  app.bar.innerHTML = `
    <div id="draft">
      <button id="fold">${foldIcon}Fold <b>2</b></button>
      <button id="ribbon">${tapeIcon}Ribbon <b>1</b></button>
      <button id="undoBeam">Undo</button>
      <button id="guide">Hints</button>
      <button id="runBridge" class="action">Run train</button>
    </div>
    <div id="trial" hidden>
      <div id="timeControls">
        <button id="motion"></button>
        <button id="rate" aria-label="Playback speed">1×</button>
        <div id="film">
          <canvas id="scope" aria-hidden="true"></canvas>
          <input type="range" min="0" max="1" value="0" step="1" id="tick" aria-label="Test tick">
        </div>
        <output id="frame"></output>
      </div>
      <div id="reviewControls">
        <button id="signal" hidden>Signal</button>
        <button id="peak" hidden>Peak</button>
        <button id="bend">Bend</button>
        <button id="tear">Tear</button>
        <button id="revise">Build</button>
        <button id="nextSite" class="action">Next</button>
      </div>
    </div>`

  const menu = $('site')
  $('tick').onchange = () => $('tick').blur()
  for (const [i, name] of names.entries()) menu.add(new Option(name, i))
  function refresh() {
    menu.value = String(get('level'))
    for (const [i, name] of names.entries()) {
      const ok = state.wins.has(i)
      menu.options[i].text = (ok ? '✓  ' : '') + String(i + 1).padStart(2, '0') + '   ' + name
    }
  }
  const dialog = $('planDialog')
  const input = $('planInput')
  const showTiming = () => {
    $('signalBox').hidden = !get('paired')
    if (!get('paired')) return
    const at = get('signalAt'),
      last = get('window'),
      trial = get('status') !== 0
    $('freight').textContent =
      'Blue load ' +
      e.relativeMass().toFixed(2) +
      '× red · signal by ' +
      (last / 120).toFixed(2) +
      ' s.'
    $('departure').textContent = at < 0 ? 'Manual' : (at / 120).toFixed(2) + ' s · tick ' + at
    $('sendTime').max = last
    $('sendTime').value = Math.max(0, at)
    for (const id of ['byHand', 'together', 'atBell', 'sendTime']) $(id).disabled = trial
    $('trialData').textContent = trial
      ? 'Peak stress ' +
        Math.round(get('peakStrain') * 100) +
        '% · sag ' +
        get('peakSag').toFixed(3) +
        ' · shared ' +
        e.overlapTime().toFixed(2) +
        ' s. Pause and rewind to move the signal.'
      : 'Press S during a test to release blue. K jumps to the highest stress recorded so far.'
  }
  $('sendTime').oninput = () => {
    e.schedule(+$('sendTime').value)
    showTiming()
  }
  $('byHand').onclick = () => {
    e.schedule(-1)
    showTiming()
  }
  $('together').onclick = () => {
    e.schedule(0)
    showTiming()
  }
  $('atBell').onclick = () => {
    e.schedule(get('window'))
    showTiming()
  }
  function open() {
    showTiming()
    $('planError').textContent = ''
    if (dialog.open) return
    state.rolling = false
    dialog.showModal()
  }
  $('plans').onclick = open
  dialog.onkeydown = ev => {
    if (dialog.open) ev.stopPropagation()
  }
  dialog.onclose = () => {
    if (dialog.contains(document.activeElement)) document.activeElement.blur()
  }
  $('closePlan').onclick = () => dialog.close()
  input.onchange = async () => {
    const file = input.files[0]
    input.value = ''
    if (!file) return
    try {
      if (file.size > maxBytes) throw Error('Large plan.')
      const text = await file.text()
      if (!dialog.open) return
      restore(app.vm, text)
      dialog.close()
      loaded()
    } catch {
      $('planError').textContent = 'The plan failed validation. Your current design is unchanged.'
    }
  }
  $('loadPlan').onclick = () => input.click()
  $('savePlan').onclick = () =>
    download(
      JSON.stringify(blueprint(app.vm), null, 2) + '\n',
      'paper-bridge-' + (get('level') + 1) + '.json',
      'application/json',
    )
  $('saveProgram').onclick = () =>
    download(
      program(source, blueprint(app.vm)),
      'paper-bridge-' + (get('level') + 1) + '.vey',
      'text/plain',
    )
  return {
    names,
    roles,
    refresh,
    open,
    get openBook() {
      return dialog.open
    },
  }
}

// Renders the full known history even after a backward seek.
export function strip(app) {
  const { a, get, $ } = app
  const film = $('tick'),
    scope = $('scope')
  let previous = '',
    cursor = -1
  function draw() {
    const n = get('recorded'),
      tick = get('p2Tick')
    if (tick === cursor && previous) return
    cursor = tick
    film.max = Math.max(n, 1)
    film.value = tick
    $('frame').textContent = (tick / 120).toFixed(2) + ' s'
    film.setAttribute('aria-valuetext', 'Tick ' + tick + ' of ' + n)
    const w = scope.clientWidth,
      h = scope.clientHeight
    const key = [w, h, n, get('firstBend'), get('firstBreak')].join()
    if (!w || !h || previous === key) return
    previous = key
    const ratio = app.ratio
    scope.width = Math.round(w * ratio)
    scope.height = Math.round(h * ratio)
    const g = scope.getContext('2d')
    g.scale(ratio, ratio)
    for (const [field, color, factor] of [
      ['trace.sag', '#69bfc1', 1.65],
      ['trace.stress', '#ffc15d', 0.88],
    ]) {
      const samples = a[field]
      g.beginPath()
      for (let i = 0; i <= n; i++)
        g.lineTo((w * i) / Math.max(1, n), h - 1 - Math.min(h - 2, h * samples[i] * factor))
      g.strokeStyle = color
      g.lineWidth = 1.6
      g.stroke()
    }
    if (get('paired') && n > 0) {
      const size = Math.max(1, w / n)
      for (let i = 0; i <= n; i++) {
        if (a['trace.redPush'][i] > 0) {
          g.fillStyle = '#ff9271'
          g.fillRect((w * i) / n, 0, size, 2)
        }
        if (a['trace.bluePush'][i] > 0) {
          g.fillStyle = '#76d8ff'
          g.fillRect((w * i) / n, 3, size, 2)
        }
      }
      const at = get('signalAt')
      if (at >= 0 && at <= n) {
        g.fillStyle = '#e7fcff'
        g.fillRect((w * at) / n - 1, 0, 2, h)
      }
    }
    for (const [key, color] of [
      ['firstBend', '#77f1da'],
      ['firstBreak', '#ff7157'],
    ]) {
      const pos = get(key)
      if (!pos) continue
      g.fillStyle = color
      g.fillRect((w * pos) / n - 1, 0, 2, h)
    }
  }
  return {
    draw,
    reset() {
      previous = ''
    },
  }
}
