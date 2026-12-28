import { download } from '../paint.mjs'
import source from './sim.vey'
import { blueprint, maxBytes, program, restore } from './files.mjs'

const foldIcon =
  '<svg viewBox="0 0 34 24" aria-hidden="true"><path fill="#f3a448" stroke="#382f25" d="M2 20 9 8 25 3 33 17 20 22 17 16 Z"/><path fill="#ffe5a0" stroke="#392c23" d="M2 20 9 8 25 3 18 15 Z"/><path fill="#994e22" d="M20 21 25 9 30 17Z"/></svg>'
const tapeIcon =
  '<svg viewBox="0 0 34 24" aria-hidden="true"><path fill="#db5940" stroke="#45251e" d="M2 17 10 5 31 7 26 19Z"/><path fill="none" stroke="#fff1d2" stroke-dasharray="3 2" stroke-width="2" d="M7 12 27 13"/></svg>'
export function station(app, state, loaded) {
  const { tr, $, extra, get } = app
  const names = app.labels(
    ['Мельница', 'Пролив чаек', 'Еловый овраг', 'Высокий причал', 'Ночная почта'],
    ['Mill Brook', 'Gull Sound', 'Fir Ravine', 'Balloon Wharf', 'Night Mail'],
  )
  const roles = app.labels(
    [
      'От опоры F проведи балки к B, C и D. Затем пусти поезд.',
      'Подвесь рельсы на лентах к вершинам двух башен.',
      'Сложи треугольники из балок. Свяжи их внизу лентой.',
      'Подпирай путь снизу балками. Сверху крепи ленты к шару.',
      'Груз стал тяжелее. Сохрани бумагу на ленты для нижнего ряда.',
    ],
    [
      'Connect F to B, C and D with folds. Then send the train.',
      'Hang the rails from the two towers using ribbons.',
      'Fold triangles under the rails. Tie their lower corners together.',
      'Use folds below the rails and ribbons from the balloon above.',
      'Heavier cargo. Save some paper to tie the lower corners together.',
    ],
  )
  app.markup(
    extra,
    tr => `
    <div id="bridgeHUD">
      <select id="site" aria-label="${tr('Станция', 'Station')}"></select>
      <output id="stock"></output>
      <button id="plans">${tr('Чертёж', 'Plan')}</button>
    </div>
    <div id="pegs"></div>
    <div id="brief" role="status">
      <strong id="headline"></strong>
      <span id="advice"></span>
    </div>
    <dialog id="planDialog" aria-labelledby="bookTitle">
      <div class="bookHeader">
        <h2 id="bookTitle">${tr('Чертёж моста', 'Bridge plan')}</h2>
        <button id="closePlan" aria-label="${tr('Закрыть', 'Close')}">×</button>
      </div>
      <p>${tr('Балка из двух листов держит нагрузку и сверху, и снизу. Лента из одного листа работает только на растяжение.', 'A two-sheet fold resists pulling and pushing. A one-sheet ribbon can only pull.')}</p>
      <p>${tr('Соедини две точки касаниями или одним движением. Нажми на полосу, чтобы вернуть бумагу. Точки со скобами закреплены.', 'Tap two points or drag between them. Tap a strip to recover the paper. Bracketed points are fixed.')}</p>
      <div class="bookActions">
        <button id="savePlan">${tr('Чертёж и повтор', 'Plan and replay')} <small>JSON</small></button>
        <button id="saveProgram">${tr('Исходник с тестом', 'Source with test')} <small>.vey</small></button>
        <button id="loadPlan">${tr('Открыть чертёж', 'Open plan')} <small>JSON</small></button>
        <input hidden id="planInput" type="file" accept=".json,application/json">
      </div>
      <output id="planError" role="alert"></output>
      <p id="keysHelp">${tr('A–M выбирают точки по буквам. 1 и 2 меняют материал. Пробел пускает поезд. Скобки [ и ] сдвигают повтор на один шаг. R возвращает к сборке.', 'A–M select points. 1 and 2 change the material. Space runs or pauses the train. [ and ] move one tick. R returns to the drawing.')}</p>
      <p>${tr('Игрушечная модель. Для настоящих мостов она не подходит.', 'This toy model is for play. It cannot assess a real bridge.')}</p>
    </dialog>`,
  )
  app.markup(
    app.bar,
    tr => `
    <div id="draft">
      <button id="fold">${foldIcon}${tr('Балка', 'Fold')} <b>2</b></button>
      <button id="ribbon">${tapeIcon}${tr('Лента', 'Ribbon')} <b>1</b></button>
      <button id="undoBeam">${tr('Отмена', 'Undo')}</button>
      <button id="guide">${tr('Подсказки', 'Hints')}</button>
      <button id="runBridge" class="action">${tr('Пустить', 'Run train')}</button>
    </div>
    <div id="trial" hidden>
      <div id="timeControls">
        <button id="motion"></button>
        <button id="rate" aria-label="${tr('Скорость повтора', 'Playback speed')}">1×</button>
        <div id="film">
          <canvas id="scope" aria-hidden="true"></canvas>
          <input type="range" min="0" max="1" value="0" step="1" id="tick" aria-label="${tr('Шаг испытания', 'Test tick')}">
        </div>
        <output id="frame"></output>
      </div>
      <div id="reviewControls">
        <button id="bend">${tr('Прогиб', 'Bend')}</button>
        <button id="tear">${tr('Разрыв', 'Tear')}</button>
        <button id="revise">${tr('Сборка', 'Build')}</button>
        <button id="nextSite" class="action">${tr('Дальше', 'Next')}</button>
      </div>
    </div>`,
  )

  const menu = $('site')
  $('tick').onchange = () => $('tick').blur()
  for (const [i, name] of names.entries()) menu.add(new Option(name, i))
  function refresh() {
    menu.value = String(get('level'))
    for (const [i, name] of names.entries()) {
      const ok = state.wins.has(i)
      menu.options[i].text = (ok ? '✓  ' : '') + '0' + (i + 1) + '   ' + name
    }
  }
  const dialog = $('planDialog')
  const input = $('planInput')
  function open() {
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
      $('planError').textContent = tr(
        'Не удалось проверить чертёж. Текущая конструкция сохранена.',
        'The plan failed validation. Your current design is unchanged.',
      )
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
  const { a, get, $, tr } = app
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
    $('frame').textContent = (tick / 120).toFixed(2) + tr(' с', ' s')
    film.setAttribute('aria-valuetext', tr('Шаг ', 'Tick ') + tick + tr(' из ', ' of ') + n)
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
