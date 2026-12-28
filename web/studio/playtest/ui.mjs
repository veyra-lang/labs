import { preview, displayed } from './views.mjs'

const $ = id => document.getElementById(id)
const text = (id, value) => {
  $(id).textContent = value
}
const el = (tag, content) => {
  const node = document.createElement(tag)
  if (content !== undefined) node.textContent = content
  return node
}
const signed = n => (n === 0 ? '0' : (n > 0 ? '+' : '−') + Math.abs(n))

function dialog(tr) {
  const popup = el('dialog')
  popup.id = 'timingStudy'
  popup.setAttribute('aria-labelledby', 'ptTitle')
  popup.innerHTML = `
    <div class="ptHead">
      <div><h2 id="ptTitle">${tr('Input timing|Точность управления')}</h2><p id="ptRecording"></p></div>
      <button id="ptClose">${tr('Close|Закрыть')}</button>
      <div id="ptWorking" role="status"><span id="ptMessage"></span><button id="ptCancel">${tr('Cancel|Отменить')}</button></div>
    </div>
    <div class="ptBody">
      <div id="ptContent" hidden>
        <div class="ptControls">
          <label>${tr('Action|Действие')}<select id="ptAction"></select></label>
          <label>${tr('Press number|Нажатие по счёту')}<span class="ptNumber"><input id="ptIndex" type="number" min="1" value="1" inputmode="numeric"><span id="ptCount"></span></span></label>
          <label>${tr('Spacing in ticks|Интервал в шагах')}<select id="ptSpacing"></select></label>
          <label>${tr('Measurement|Показатель')}<select id="ptMetric"></select></label>
          <button id="ptSearch">${tr('Find changes|Найти отличия')}</button>
        </div>
        <div class="ptSuggestions"><span id="ptCoverage"></span><div id="ptPicks"></div></div>
        <div class="ptColumns">
          <section aria-labelledby="ptPress">
            <h3 id="ptPress"></h3>
            <p id="ptSummary"></p>
            <div class="ptMap" id="ptMap">
              <strong>${tr('Press offset|Сдвиг нажатия')}</strong>
              <strong>${tr('Release offset|Сдвиг отпускания')}</strong>
              <table id="ptGrid" aria-labelledby="ptPress" aria-describedby="ptLegend"></table>
            </div>
            <button id="ptShowFrames" class="ptMove">${tr('Compare frames|Сравнить кадры')}</button>
            <div id="ptLegend">
              <span><i data-result="won">✓</i>${tr('Won|Победа')}</span>
              <span><i data-result="lost">×</i>${tr('Lost|Поражение')}</span>
              <span><i data-result="open">○</i>${tr('Open|Игра идёт')}</span>
              <span><i data-result="blocked">—</i>${tr('Unavailable|Недоступно')}</span>
            </div>
            <p id="ptGuide">${tr('The outlined centre is the recording. Pick another cell to change the press and release together or separately. Negative means earlier.|В рамке по центру исходная попытка. Выбери клетку, чтобы сдвинуть нажатие или отпускание. Минус значит раньше.')}</p>
          </section>
          <section id="ptDetail" aria-labelledby="ptChoice">
            <h3 id="ptChoice"></h3>
            <p id="ptConsequence" role="status"></p>
            <div id="ptFilms">
              <div class="ptImages" id="ptImages">
                <figure><figcaption>${tr('Original|Исходная')} <b id="ptValueA"></b></figcaption><div id="ptOriginal"></div></figure>
                <figure><figcaption>${tr('Variant|Вариант')} <b id="ptValueB"></b></figcaption><div id="ptVariant"></div></figure>
              </div>
              <div class="ptScrub"><button id="ptWatch" aria-pressed="false">${tr('Play|Смотреть')}</button><input id="ptSeek" type="range" min="0" max="1" step="1" value="0" aria-label="${tr('Preview tick|Шаг просмотра')}"></div>
              <div class="ptActions ptFrameControls"><button id="ptLarge" aria-pressed="false">${tr('Larger frames|Крупнее')}</button><button id="ptTable" class="ptMove">${tr('Return to grid|К таблице')}</button></div>
              <div class="ptPlotHead"><span id="ptTime"></span><select id="ptView" aria-label="${tr('Chart|График')}"></select></div>
              <canvas id="ptPlot" aria-label="${tr('Original in mint, variant in orange|Исходная зелёным, вариант оранжевым')}"></canvas>
              <div class="ptActions"><button id="ptBegin">${tr('Before input|До нажатия')}</button><button id="ptFirst"></button></div>
              <div class="ptFiles">
                <h4>${tr('Save this variation|Сохранить этот вариант')}</h4>
                <div class="ptActions">
                  <button id="ptReplay">${tr('Replay|Повтор')} <span>JSON</span></button>
                  <button id="ptTest">${tr('Result test|Тест итога')} <span>.vey</span></button>
                  <button id="ptGoal">${tr('Goal test|Тест цели')} <span>.vey</span></button>
                </div>
                <p id="ptGoalNote"></p>
              </div>
            </div>
          </section>
        </div>
        <details id="ptAbout"><summary>${tr('How to read the grid|Как читать таблицу')}</summary>
          <p>${tr('Rows shift the first step with the button up. Columns shift the first step with it down. Other buttons keep their original commands. A shorter gesture ends early. A longer one waits at the final point.|Строки сдвигают момент отпускания, столбцы — нажатия. Остальные кнопки работают как в записи. Укороченное касание обрывается раньше, удлинённое задерживается в последней точке.')}</p>
          <p>${tr('An unavailable hold would be empty, leave the recording or collide with the next press of the same button. An open run has no final result by the last recorded tick. Early finishes hold their last frame.|Недоступные варианты выходят за границу записи, имеют нулевую длительность или сливаются с другим нажатием. «Игра идёт» означает, что к концу записи исход ещё неизвестен. Ранний финиш остаётся на последнем кадре.')}</p>
          <p>${tr('The search samples presses and ranks changes in outcome, measurement and duration. It does not cover all inputs. Each job runs locally for at most 15 seconds and one million simulation steps. Long runs use a smaller grid.|Поиск пробует часть нажатий и учитывает исход, показатель и длительность. Это выборочная проверка. На каждое задание отводится до 15 секунд и миллиона шагов игры. Для длинной записи таблица меньше.')}</p>
          <p>${tr('Your run stays intact. A replay includes the project, assets and controls. A source test includes the game code and the selected input. Review files before sharing.|Исходная запись останется прежней. В повтор попадут проект, файлы и команды. В тесте будут код игры и выбранные нажатия. Проверь содержимое перед отправкой другим людям.')}</p>
        </details>
      </div>
    </div>`
  return popup
}

export function openTiming({ project, commands, source, tr, workerSource, save, renderer }) {
  if ($('timingStudy')?.open) return
  const popup = dialog(tr)
  document.body.append(popup)
  popup.showModal()
  $('ptClose').focus({ preventScroll: true })
  const action = $('ptAction'),
    index = $('ptIndex'),
    metric = $('ptMetric'),
    spacing = $('ptSpacing')
  const waiting = $('ptWorking'),
    content = $('ptContent')
  const names = {
    won: tr('Won|Победа'),
    lost: tr('Lost|Поражение'),
    open: tr('Still playing|Игра идёт'),
    error: tr('Rule error|Ошибка в правилах'),
    blocked: tr('Unavailable|Недоступно'),
  }
  const glyph = { won: '✓', lost: '×', open: '○', error: '!', blocked: '—' }
  const blocked = {
    empty: tr('Release must follow press.|Отпускание должно быть позже нажатия.'),
    outside: tr('Outside the recording.|За пределами записи.'),
    adjacent: tr('Would merge two presses.|Сольются два нажатия.'),
  }
  let worker,
    url,
    timer,
    serial = 0,
    pending,
    viewer
  let info, table, selected
  const title = tr(project.name)
  const span = n => Number((n / info.hz).toFixed(3)) + tr('\u00a0s|\u00a0с')
  const shift = n => signed(n) + ' (' + signed(Math.round((n * 1000) / info.hz)) + tr(' ms)| мс)')
  const measure = () => info.fields.find(field => field.id === metric.value)
  const control = id => info.actions.find(row => row.id === id)
  const updateIndex = () => {
    const count = control(action.value).count
    index.max = String(count)
    text('ptCount', '/ ' + count)
    index.value = String(Math.max(1, Math.min(count, Math.round(Number(index.value) || 1))))
    index.disabled = count === 1
  }
  function release() {
    clearTimeout(timer)
    worker?.terminate()
    worker = null
    if (url) URL.revokeObjectURL(url)
    url = null
    viewer?.dispose()
    viewer = null
    pending = null
  }
  function failed(reason) {
    release()
    if (!popup.open) return
    waiting.hidden = false
    waiting.setAttribute('role', 'alert')
    text('ptMessage', String(reason?.message ?? reason))
    content.hidden = true
    text('ptCancel', tr('Retry|Повторить'))
    $('ptCancel').onclick = start
  }
  function cancel() {
    failed(
      tr(
        'Check cancelled. The original run is unchanged.|Проверка отменена. Исходная попытка сохранена.',
      ),
    )
  }
  function request(job, data, done) {
    if (!worker || !popup.open) return
    clearTimeout(timer)
    const request = ++serial
    pending = { job, request, done }
    const heavy = ['open', 'scan', 'grid', 'file'].includes(job)
    content.inert = heavy
    waiting.hidden = !heavy
    if (heavy) {
      waiting.setAttribute('role', 'status')
      text(
        'ptMessage',
        job === 'file'
          ? tr('Preparing file…|Готовлю файл…')
          : tr('Testing recorded inputs…|Проверяю нажатия…'),
      )
      text('ptCancel', tr('Cancel|Отменить'))
      $('ptCancel').onclick = cancel
    }
    timer = setTimeout(
      () =>
        failed(
          tr(
            '15 second limit reached. Try a shorter run.|Вышло 15 секунд. Возьми более короткую запись.',
          ),
        ),
      15000,
    )
    worker.postMessage({ op: 'timing', request, job, ...data })
  }
  function message({ data }) {
    if (!popup.open || !pending || pending.request !== data.request) return
    if (data.progress) {
      const { done, total } = data.progress
      text('ptMessage', tr('Checking |Проверено ') + done + ' / ' + total)
      return
    }
    const { done } = pending
    clearTimeout(timer)
    pending = null
    waiting.hidden = true
    content.inert = false
    if (data.error) return failed(data.error)
    try {
      done(data.payload)
    } catch (reason) {
      failed(reason)
    }
  }
  function start() {
    release()
    try {
      url = URL.createObjectURL(new Blob([workerSource], { type: 'text/javascript' }))
      worker = new Worker(url)
      worker.onmessage = message
      worker.onerror = event =>
        failed(event.message || tr('Unable to start the checker.|Не удалось начать проверку.'))
      request('open', { project, commands }, setup)
    } catch (error) {
      failed(error)
    }
  }

  function setup(data) {
    info = data
    text(
      'ptRecording',
      title +
        ' · ' +
        source +
        ' · ' +
        info.ticks +
        tr('\u00a0ticks|\u00a0шагов') +
        ' · ' +
        span(info.ticks),
    )
    if (!info.actions.length) {
      release()
      waiting.hidden = false
      text(
        'ptMessage',
        tr(
          'No presses found. Record a move or tap, then try again.|В записи нет нажатий. Сыграй ещё раз и нажми кнопку или коснись поля.',
        ),
      )
      $('ptCancel').hidden = true
      return
    }
    action.replaceChildren(...info.actions.map(row => new Option(tr(row.label), row.id)))
    metric.replaceChildren(...info.fields.map(row => new Option(tr(row.label), row.id)))
    metric.value = info.scan.field
    const values = [...new Set([1, 2, 3, 6, 8, 12, 15, 20, 30, 45, 60, info.scan.step])].sort(
      (a, b) => a - b,
    )
    spacing.replaceChildren(
      ...values.map(
        n => new Option(n + ' · ' + Math.round((n * 1000) / info.hz) + tr(' ms| мс'), String(n)),
      ),
    )
    spacing.value = String(info.scan.step)
    content.hidden = false
    if (project.format === 'veyra.game.1')
      $('ptImages').style.setProperty(
        '--pt-aspect',
        String(Math.max(1, Math.min(2, project.width / project.height))),
      )
    viewer = preview({ project, tr, renderer, request, error: failed })
    suggestions(info.scan)
  }
  function suggestions(scan) {
    info.scan = scan
    text(
      'ptCoverage',
      tr('Sampled presses |Проверено нажатий ') +
        scan.rows.filter(r => r.tested).length +
        ' / ' +
        scan.total,
    )
    const links = $('ptPicks')
    links.replaceChildren()
    const select = window => {
      action.value = window.action
      index.value = String(window.index + 1)
      grid()
    }
    for (const row of scan.rows.filter(r => r.tested).slice(0, 3)) {
      const button = el('button')
      button.append(
        el('span', tr(control(row.window.action).label)),
        el('b', tr('Tick |Шаг ') + row.window.press),
      )
      button.title = tr('Changes of outcome |Другой исход ') + row.changed + ' / ' + row.tested
      button.onclick = () => select(row.window)
      links.append(button)
    }
    select(scan.rows[0].window)
  }
  function grid() {
    viewer.stop()
    updateIndex()
    const change = { action: action.value, index: Number(index.value) - 1 }
    request('grid', { change, field: metric.value, step: Number(spacing.value) }, render)
  }
  function showValue(record) {
    if (!record.state) return glyph[record.outcome]
    const value = record.state[metric.value]
    const unit = tr(measure().unit ?? '')
    return displayed(value) + (unit ? ' ' + unit : '')
  }
  function describe(row) {
    return names[row.outcome] + ' · ' + showValue(row) + ' · ' + span(row.tick)
  }
  function render(report, keep = null) {
    table = report
    const w = report.window
    // The last held tick precedes the release, which can fall just beyond the recording.
    const hold =
      w.release === w.press + 1
        ? tr('Tick |Шаг ') + w.press
        : tr('Ticks |Шаги ') + w.press + '–' + (w.release - 1)
    text('ptPress', tr(control(w.action).label) + ' · ' + hold)
    const actual = report.cells.filter(c => !c.invalid)
    const changed = actual.filter(c => c.outcome !== info.original.outcome)
    text(
      'ptSummary',
      tr('Different outcome |Другой исход ') +
        changed.length +
        ' / ' +
        actual.length +
        ' · ' +
        tr('Gap |Интервал ') +
        Math.round((report.step * 1000) / info.hz) +
        tr(' ms| мс'),
    )
    const grid = $('ptGrid'),
      head = el('thead'),
      body = el('tbody'),
      row = el('tr')
    row.append(el('td'))
    for (const n of table.offsets) {
      const th = el('th', signed(n))
      th.scope = 'col'
      row.append(th)
    }
    head.append(row)
    grid.replaceChildren(head, body)
    const options = []
    for (const [j, y] of table.offsets.entries()) {
      const line = el('tr'),
        name = el('th', signed(y))
      name.scope = 'row'
      line.append(name)
      for (const [i, x] of table.offsets.entries()) {
        const cell = table.cells[j * table.offsets.length + i],
          slot = el('td'),
          button = el('button')
        const centre = !x && !y
        button.dataset.result = cell.outcome
        if (centre) button.dataset.original = 'true'
        button.dataset.press = String(x)
        button.dataset.release = String(y)
        const caption = tr('Press |Нажатие ') + shift(x) + tr(', release |, отпускание ') + shift(y)
        const detail = cell.invalid ? blocked[cell.invalid] : (cell.error ?? describe(cell))
        button.title = caption + '. ' + detail
        button.setAttribute('aria-label', button.title)
        const mark = el('i', glyph[cell.outcome])
        mark.setAttribute('aria-hidden', 'true')
        button.append(mark)
        if (cell.state) {
          const value = el('span', displayed(cell.state[metric.value]))
          if (value.textContent.length > 5)
            value.textContent = Number(cell.state[metric.value]).toPrecision(2)
          button.append(value)
        }
        button.tabIndex = -1
        button.disabled = !!cell.invalid
        button.onclick = () => choose(cell, button)
        if (!cell.invalid) options.push({ cell, button })
        slot.append(button)
        line.append(slot)
      }
      body.append(line)
    }
    const lead =
      keep ??
      info.scan.rows.find(r => r.window.action === w.action && r.window.index === w.index)?.example
    const pick =
      options.find(
        ({ cell }) => cell.pressBy === lead?.pressBy && cell.releaseBy === lead?.releaseBy,
      ) ??
      options.find(({ cell }) => cell.outcome !== info.original.outcome) ??
      options.find(({ cell }) => cell.pressBy || cell.releaseBy) ??
      options[0]
    choose(pick.cell, pick.button)
  }
  function choose(cell, button) {
    selected = cell
    const grid = $('ptGrid')
    const previous = grid.querySelector('[aria-pressed=true]')
    if (previous) {
      previous.setAttribute('aria-pressed', 'false')
      previous.tabIndex = -1
    }
    button.tabIndex = 0
    button.setAttribute('aria-pressed', 'true')
    text('ptShowFrames', names[cell.outcome] + ' · ' + tr('Compare frames|Сравнить кадры'))
    text(
      'ptChoice',
      tr('Press |Нажатие ') +
        signed(cell.pressBy) +
        tr(' · release | · отпускание ') +
        signed(cell.releaseBy),
    )
    const films = $('ptFilms')
    films.hidden = cell.outcome === 'error'
    if (films.hidden) {
      viewer.stop()
      text(
        'ptConsequence',
        tr('Rule error at tick |Ошибка на шаге ') + (cell.tick + 1) + ' · ' + cell.error,
      )
      return
    }
    const field = measure()
    const metricName = tr(field.label)
    text('ptConsequence', metricName + ' · ' + describe(info.original) + ' → ' + describe(cell))
    text(
      'ptGoalNote',
      info.original.outcome === 'won'
        ? tr(
            'Result reproduces this run. Goal requires a win.|Тест итога повторяет эту попытку. Тест цели требует победы.',
          )
        : tr(
            'Result reproduces this run. Goal checks the original value of |Тест итога повторяет эту попытку. Тест цели проверяет исходное значение «',
          ) +
            metricName +
            tr('.|».'),
    )
    const trajectory =
      project.format === 'veyra.scene.1'
        ? ['playerX', 'playerY', 'playerZ', 'falls', 'lights', 'score', 'won']
        : [...info.fields.filter(r => r.axis).map(row => row.id), 'won', 'lost']
    const fields = [
      ...new Set([field.id, 'tick', ...trajectory, ...info.fields.map(r => r.id)]),
    ].slice(0, 16)
    viewer.compare(cell, field, fields)
  }
  function exportFile(kind) {
    if (!selected || !selected.state) return
    viewer.suspend()
    request('file', { change: selected, kind, field: metric.value }, payload => {
      const replay = kind === 'replay'
      save(
        payload,
        replay ? 'timing-replay.json' : kind === 'goal' ? 'timing-goal.vey' : 'timing-result.vey',
        replay ? 'application/json' : 'text/plain',
      )
      text(
        'ptGoalNote',
        tr(
          'File saved. Your recording is unchanged.|Файл сохранён. Исходная запись не изменилась.',
        ),
      )
    })
  }
  $('ptClose').onclick = () => popup.close()
  $('ptSearch').onclick = () => {
    viewer.stop()
    request('scan', { field: metric.value, step: Number(spacing.value) }, data =>
      suggestions(data.scan),
    )
  }
  action.onchange = () => {
    index.value = '1'
    grid()
  }
  index.onchange = spacing.onchange = grid
  metric.onchange = () => render(table, selected)
  $('ptLarge').onclick = () => {
    const large = $('ptImages').classList.toggle('ptLarge')
    $('ptLarge').setAttribute('aria-pressed', String(large))
    text('ptLarge', large ? tr('Side by side|Рядом') : tr('Larger frames|Крупнее'))
    if (large) $('ptImages').scrollIntoView({ block: 'start' })
    else $('ptDetail').scrollIntoView({ block: 'start' })
  }
  $('ptShowFrames').onclick = () => $('ptDetail').scrollIntoView({ block: 'start' })
  $('ptTable').onclick = () => $('ptPress').scrollIntoView({ block: 'start' })
  $('ptGrid').onkeydown = event => {
    const button = event.target.closest('button')
    const vectors = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
    if (!button || !Object.hasOwn(vectors, event.key)) return
    event.preventDefault()
    const [dx, dy] = vectors[event.key]
    const x = Number(button.dataset.press) + dx * table.step
    const y = Number(button.dataset.release) + dy * table.step
    const target = $('ptGrid').querySelector(
      '[data-press="' + x + '"][data-release="' + y + '"]:enabled',
    )
    if (target) {
      target.focus()
      target.click()
    }
  }
  $('ptReplay').onclick = () => exportFile('replay')
  $('ptTest').onclick = () => exportFile('test')
  $('ptGoal').onclick = () => exportFile('goal')
  popup.onclose = () => {
    release()
    popup.remove()
  }
  start()
}
