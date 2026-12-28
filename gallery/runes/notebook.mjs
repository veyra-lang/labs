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
  const { tr, extra } = app
  let trial = null,
    playing = false,
    frame = 0
  const room = recording(app, {
    id: 'spellJournal',
    prefix: 'runeweaver',
    title: tr => tr('Дневник рун', 'Rune journal'),
    limit: bookBytes,
    body: tr => `
    <p id="journalScore"></p>
    <canvas id="journalGlyphs" width="720" height="150" aria-label="${tr('Три текущих знака', 'Current three glyphs')}"></canvas>
    <p id="spellEvidence"></p>
    <details id="strokeReview">
      <summary>${tr('Смотреть свои штрихи', 'Review your strokes')}</summary>
      <select id="strokeList" aria-label="${tr('Рисунок', 'Stroke')}"></select>
      <canvas id="strokeWindow" width="720" height="226" aria-hidden="true"></canvas>
      <input id="tracePoint" type="range" min="1" step="1" aria-label="${tr('Точка контура', 'Stroke point')}">
      <output id="strokeStatus"></output>
    </details>
    <section class="rainStudy">
      <label>${tr('Опыт с водой', 'Water study')}
        <select id="flowMode">
          <option value="game">${tr('Во время игры', 'Your game')}</option>
          <option value="0">${tr('Без горы', 'No ridge')}</option>
          <option value="1">${tr('Один склон', 'One slope')}</option>
          <option value="2">${tr('Оба склона', 'Both slopes')}</option>
        </select>
      </label>
      <canvas id="rainWindow" width="800" height="268" aria-hidden="true"></canvas>
      <strong id="poolCounts"></strong>
      <output id="wetCells"></output>
      <div id="rainControls"><button id="rainMotion"></button><input id="rainFrame" type="range" min="0" max="229" step="1" aria-label="${tr('Ход опыта', 'Experiment frame')}"></div>
      <p id="rainExplanation"></p>
    </section>
    <button id="newMark">${tr('Новая игра со своим знаком', 'New trial with your own glyph')}</button>`,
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
  app.localize(() => {
    button.textContent = tr('Дневник', 'Journal')
    button.title = tr('Опыты, знаки и запись игры', 'Experiments, glyphs and game recording')
  })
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
    mono(c, tr('Образец', 'Template'), 180, 196, 25, '#f8eaca', 'center')
    mono(
      c,
      tr('Точка ', 'Point ') + actual + '/' + flat.length / 2,
      540,
      196,
      25,
      '#f8eaca',
      'center',
    )
    const detected =
      code === 2
        ? tr('Новый знак', 'Learned')
        : code === -3
          ? tr('Слишком похоже', 'Too similar')
          : recognized < 0
            ? tr('Не узнал', 'Unknown')
            : labels[recognized] + ' ' + confidence + '%'
    find('#strokeStatus').textContent =
      (frame / 120).toFixed(2) +
      tr(' с · Цель ', ' s · Target ') +
      labels[wanted] +
      ' · ' +
      detected
  }
  strokes.onchange = selected
  point.oninput = inspect
  function prepare() {
    const n = book.get('roundNo')
    find('#journalScore').textContent =
      tr('Верно ', 'Matched ') +
      n +
      '/9 · ' +
      tr('Лучшая серия ', 'Best chain ') +
      book.get('bestStreak')
    drawGlyphs(find('#journalGlyphs'), book, labels)
    history.hidden = !book.commands.length
    history.open = false
    strokes.replaceChildren()
    for (const [i, [goal, , , code]] of book.changes.entries()) {
      const type = code === 2 || code === -3 ? tr('Обучение', 'Teaching') : labels[goal]
      strokes.add(new Option(String(i + 1).padStart(2, '0') + ' · ' + type, i))
    }
    if (book.commands.length) {
      strokes.value = String(book.commands.length - 1)
      selected()
    }
    for (const selector of ['[data-save]', '[data-proof]']) find(selector).disabled = book.overflow
    const recent = book.changes.filter(action => action[3] === 1).length
    find('#spellEvidence').textContent = recent
      ? tr(
          'Проценты показывают уверенность модели в последнем верном знаке каждого вида.',
          'Percentages show model confidence in your last match for each glyph.',
        )
      : tr(
          'Измени любой маленький знак в игре или нарисуй свой в новом испытании.',
          'Tap a small glyph in the game to change it, or draw your own in a new trial.',
        )
    if (book.overflow)
      find('#spellEvidence').textContent = tr(
        'Дневник вмещает 64 штриха и 10 240 точек. Начни новую попытку, чтобы записать её.',
        'A recording holds 64 strokes and 10,240 points. Start a new trial to record it.',
      )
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
      tr('Слева ', 'Left ') +
      left +
      tr(' · Справа ', ' · Right ') +
      right +
      tr(' · Капель ', ' · Drops ') +
      (left + right) +
      '/48'
    find('#wetCells').textContent =
      tr('Влажных участков ', 'Wet cells ') + wet + tr(' · Под током ', ' · Conducting ') + powered
    slider.value = String(Math.floor(frame))
    play.textContent = playing ? tr('Пауза', 'Pause') : tr('Запустить', 'Run')
    play.setAttribute('aria-pressed', String(playing))
    find('#rainExplanation').textContent = !trial
      ? tr(
          'Снимок твоей попытки. Выбери другой опыт, чтобы сравнить рельеф.',
          'Your current attempt. Choose a study to compare terrain.',
        )
      : mode.value === '0'
        ? tr(
            'Без горы вода уходит в землю. Разряд не достигает корней.',
            'Without a ridge the drops drain away. The bolt cannot reach a root.',
          )
        : mode.value === '1'
          ? tr(
              'Первый ливень падает справа от вершины. Вода прокладывает путь к правому корню.',
              'The first shower falls just right of the peak. Water opens a path to the right root.',
            )
          : tr(
              'Третий ливень падает по обе стороны. Две струи проводят разряд к обоим корням.',
              'The third shower falls on both slopes. Two streams carry the bolt to both roots.',
            )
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
