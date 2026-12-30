import { line, rect, mono } from '../paint.mjs'
import { recording } from '../recording.mjs'
import { bookBytes, channelReadings, fieldTrial, glyphProof, restoreJournal } from './journal.mjs'
import { channel } from './channel.mjs'
import source from './sim.vey'

const traceColour = ['#ffde91', '#78f8ff', '#ff997d']
function drawGlyphs(canvas, book, names) {
  const g = canvas.getContext('2d')
  rect(g, 0, 0, 720, 150, '#071e28')
  for (let k = 0; k < 3; k++) {
    const cx = k * 240 + 120
    if (k)
      line(
        g,
        [
          [k * 240, 18],
          [k * 240, 132],
        ],
        '#a9804244',
        2,
      )
    const points = []
    for (let i = 40 * k; i < 40 * k + 40; i += 2)
      points.push([cx + book.a.runes[i] * 43, 54 + book.a.runes[i + 1] * 43])
    line(g, points, traceColour[k], 6)
    const last = book.changes.findLast(c => c[1] === k && c[3] === 1)
    mono(g, names[k] + (last ? ' ' + last[2] + '%' : ''), cx, 124, 23, '#f8eaca', 'center')
  }
}
export function notebook(app, book, labels, adopt, teach) {
  const { extra } = app
  let trial = null,
    playing = false,
    frame = 0
  const room = recording(app, {
    id: 'spellJournal',
    prefix: 'runeweaver',
    title: 'Rune journal',
    limit: bookBytes,
    body: () => `
    <p id="journalScore"></p>
    <canvas id="journalGlyphs" width="720" height="150" aria-label="Current three glyphs"></canvas>
    <p id="spellEvidence"></p>
    <details id="strokeReview">
      <summary>Review your strokes</summary>
      <select id="strokeList" aria-label="Stroke"></select>
      <canvas id="strokeWindow" width="720" height="226" aria-hidden="true"></canvas>
      <input id="tracePoint" type="range" min="1" step="1" aria-label="Stroke point">
      <output id="strokeStatus"></output>
    </details>
    <section class="rainStudy">
      <label>Water study
        <select id="flowMode">
          <option value="game">Your game</option>
          <option value="0">No ridge</option>
          <option value="1">One slope</option>
          <option value="2">Both slopes</option>
        </select>
      </label>
      <canvas id="rainWindow" width="800" height="268" aria-hidden="true"></canvas>
      <strong id="poolCounts"></strong>
      <output id="wetCells"></output>
      <div id="rainControls"><button id="rainMotion"></button><input id="rainFrame" type="range" min="0" max="229" step="1" aria-label="Experiment frame"></div>
      <p id="rainExplanation"></p>
    </section>
    <button id="newMark">New trial with your own glyph</button>`,
    capture: () => book.capture(),
    proof: data => glyphProof(source, data),
    load: text => {
      restoreJournal(book, text)
      adopt()
    },
    onOpen: prepare,
    onClose: () => {
      trial = null
      playing = false
    },
  })
  const { find } = room
  const canvas = find('#rainWindow'),
    g = canvas.getContext('2d')
  const mode = find('#flowMode'),
    slider = find('#rainFrame'),
    play = find('#rainMotion')
  const button = document.createElement('button')
  button.id = 'fieldNotes'

  button.textContent = 'Journal'
  button.title = 'Experiments, glyphs and game recording'

  button.onclick = room.show
  extra.append(button)
  const history = find('#strokeReview')
  const strokes = find('#strokeList'),
    point = find('#tracePoint')
  function selected() {
    const row = book.commands[+strokes.value]
    if (!row) return
    point.max = String(Math.max(1, row[2].length / 2))
    point.value = point.max
    point.disabled = +point.max <= 1
    inspect()
  }
  function inspect() {
    const index = +strokes.value
    const [frame, id, flat] = book.commands[index]
    const [target, recognized, confidence, code] = book.changes[index]
    const actual = Math.min(+point.value, flat.length / 2)
    const ref = book.samples[index]
    const wanted = id < 0 ? target : id
    const c = find('#strokeWindow').getContext('2d')
    rect(c, 0, 0, 720, 226, '#061b25')
    const plot = (points, amount, x, color) => {
      const marks = []
      for (let i = 0; i < amount; i++)
        marks.push([x + 72 * points[2 * i], 91 + 72 * points[2 * i + 1]])
      line(c, marks, color, 6)
      for (const [x, y] of marks) rect(c, x - 3, y - 3, 6, 6, '#fff0c4')
    }
    plot(ref, 20, 180, traceColour[wanted])
    plot(flat, actual, 540, '#ecf8eb')
    mono(c, 'Template', 180, 196, 25, '#f8eaca', 'center')
    mono(c, 'Point ' + actual + '/' + flat.length / 2, 540, 196, 25, '#f8eaca', 'center')
    const detected =
      code === 2
        ? 'Learned'
        : code === -5
          ? 'Centre the glyph on the marked side'
          : code === -4
            ? 'Wrong bank'
            : code === -3
              ? 'Too similar'
              : recognized < 0
                ? 'Unknown'
                : labels[recognized] + ' ' + confidence + '%'
    find('#strokeStatus').textContent =
      (frame / 120).toFixed(2) + ' s · Target ' + labels[wanted] + ' · ' + detected
  }
  strokes.onchange = selected
  point.oninput = inspect
  function prepare() {
    const n = book.get('roundNo')
    find('#journalScore').textContent =
      (book.get('guardian') ? 'Guardian · ' : '') +
      'Matched ' +
      n +
      '/9 · Best chain ' +
      book.get('bestStreak')
    drawGlyphs(find('#journalGlyphs'), book, labels)
    history.hidden = !book.commands.length
    history.open = false
    strokes.replaceChildren()
    for (const [i, [goal, , , code]] of book.changes.entries()) {
      const type = code === 2 || code === -3 ? 'Teaching' : labels[goal]
      strokes.add(new Option(String(i + 1).padStart(2, '0') + ' · ' + type, i))
    }
    if (book.commands.length) {
      strokes.value = String(book.commands.length - 1)
      selected()
    }
    for (const selector of ['[data-save]', '[data-proof]']) find(selector).disabled = book.overflow
    const recent = book.changes.filter(action => action[3] === 1).length
    find('#spellEvidence').textContent = recent
      ? 'Percentages show model confidence in your last match for each glyph.'
      : 'Tap a small glyph in the game to change it, or draw your own in a new trial.'
    if (book.overflow)
      find('#spellEvidence').textContent =
        'A recording holds 64 strokes and 10,240 points. Start a new trial to record it.'
    mode.value = book.get('ridge') || book.get('effect') ? 'game' : '1'
    choose()
  }
  function choose() {
    playing = false
    trial = mode.value === 'game' ? null : fieldTrial(app.vm, +mode.value)
    find('#rainControls').hidden = !trial
    frame = 229
    draw()
  }
  function draw() {
    const sample = trial?.inspect(Math.min(229, Math.floor(frame)))
    const { view, readings } = sample ?? { view: app, readings: channelReadings(app.vm) }
    rect(g, 0, 0, 800, 268, '#06212e')
    channel(
      { ...view, g },
      { x: 37, y: 222, width: 726, height: 228 },
      trial ? frame / 120 : app.time,
    )
    const { left, right, wet, powered } = readings
    find('#poolCounts').textContent =
      'Left ' + left + ' · Right ' + right + ' · Drops ' + (left + right) + '/48'
    find('#wetCells').textContent = 'Wet cells ' + wet + ' · Conducting ' + powered
    slider.value = String(Math.floor(frame))
    play.textContent = playing ? 'Pause' : 'Run'
    play.setAttribute('aria-pressed', String(playing))
    find('#rainExplanation').textContent = !trial
      ? book.get('guardian')
        ? 'The steep bank changes after every spell. On the final fork, 32 drops go to the marked root and 16 go to the far root.'
        : 'Your current attempt. Choose a study to compare terrain.'
      : mode.value === '0'
        ? 'Without a ridge the drops drain away. The bolt cannot reach a root.'
        : mode.value === '1'
          ? 'The first shower falls just right of the peak. Water opens a path to the right root.'
          : 'The third shower falls on both slopes. Two streams carry the bolt to both roots.'
  }
  mode.onchange = choose
  slider.oninput = () => {
    playing = false
    frame = +slider.value
    draw()
  }
  play.onclick = () => {
    if (frame >= 229) frame = 0
    playing = !playing
    draw()
  }
  find('#newMark').onclick = () => {
    room.dialog.close()
    teach()
  }
  return {
    active: () => room.dialog.open,
    update(dt) {
      if (!playing) return
      frame = Math.min(229, frame + dt * 63)
      if (frame === 229) playing = false
      draw()
    },
    show: room.show,
  }
}
