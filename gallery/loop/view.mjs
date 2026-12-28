import { download } from '../paint.mjs'
import { scope } from './scope.mjs'
import { queues, restore, slots, snapshot, valueChanges } from './data.mjs'

export default function make(app) {
  document.body.classList.add('circuit')
  const { a, e, tr, $, extra, get } = app
  const cases = queues(app)
  let index = 0,
    unit = 10,
    showPlan = false,
    prior = null
  const history = []
  // All markup is fixed here. An imported file supplies numbers only.
  extra.innerHTML = `<main id="machine">
    <div id="bus-head">
      <select id="pattern"></select>
      <div class="bus-title"><strong id="bus-goal"></strong><small id="bus-caption"></small></div>
      <output id="delivered"></output>
    </div>
    <div id="instrument">
      <div id="glass">
        <canvas id="bus-display" role="img"></canvas>
        <div id="readings"><span id="bus-time"></span><span id="bus-range"></span></div>
      </div>
      <div id="tickets" role="group"></div>
    </div>
    <aside id="change">
      <div id="state-line" role="status" aria-live="polite">
        <strong id="bus-problem"></strong>
        <span id="bus-help"></span>
      </div>
      <div id="bus-transport">
        <button id="earlier" type="button">−1</button>
        <label id="bus-position"><span id="position-title"></span>
          <input type="range" min="0" max="63" step="1" id="start">
        </label>
        <button id="later" type="button">+1</button>
        <button id="pin"></button>
      </div>
      <div id="bus-plan">
        <div class="bus-keys">
          <button id="fault"></button><button id="undo"></button>
        </div>
        <p id="cost"></p>
        <div class="bus-keys">
          <button id="preview"></button>
          <button id="apply"></button>
        </div>
      </div>
    </aside>
    <div id="bus-files">
      <label id="unit-label"><span id="unit-title"></span><select id="unit">
        <option value="1">1 ns</option><option value="10">10 ns</option><option value="100">100 ns</option>
      </select></label>
      <input type="file" id="bus-open" hidden accept=".json,application/json">
      <button id="open"></button><button id="save"></button><button id="export"></button>
    </div>
  </main>`
  const j = (key, i = index) => a['job.' + key][i]
  const tag = i => (j('lane', i) ? 'B' : 'A') + (i + 1)
  const text = (key, s) => {
    if ($(key).textContent !== s) $(key).textContent = s
  }
  const shot = () => snapshot(app, index, unit)
  const remember = value => {
    history.push(value)
    if (history.length > 50) history.shift()
  }
  const choose = i => {
    if (i < 0 || i >= get('queued')) return
    index = i
    update()
  }
  const move = value => {
    if (j('locked')) return
    const start = Math.min(slots - j('width'), Math.max(0, value))
    if (start === j('start')) return
    if (!prior) remember(shot())
    e.place(index, start)
    update()
  }
  function finish(cancel = false) {
    if (!prior) return
    if (cancel) {
      restore(app, prior, cases)
      index = prior.selected
      unit = prior.unit
    } else if (prior.starts[index] !== j('start')) remember(prior)
    prior = null
    update()
  }
  const paint = scope(app, { choose, move, begin: () => (prior = shot()), finish })
  function tickets() {
    const row = $('tickets')
    row.replaceChildren()
    const n = get('queued')
    row.style.setProperty('--tickets', n)
    for (let i = 0; i < n; i++) {
      const b = document.createElement('button')
      b.type = 'button'
      b.onclick = () => choose(i)
      b.dataset.writer = j('lane', i) ? 'b' : 'a'
      b.textContent = tag(i)
      row.append(b)
    }
  }
  function feedback() {
    const problem = j('fault')
    const start = j('start')
    const late = !!(problem & 2)
    const details = tr(
      'Перетащи пакет за номер или смести его на один шаг.',
      'Drag a packet by its number or shift its start by one tick.',
    )
    if (get('cost') < 0) {
      const held = Array.from({ length: get('queued') }, (_, i) => i)
        .filter(i => j('locked', i))
        .map(tag)
      return [
        tr('Расписание невозможно', 'No legal schedule'),
        tr('Сними фиксацию. Проверь ', 'Release a pinned packet. Check ') + held.join(', ') + '.',
      ]
    }
    if (!get('broken'))
      return [
        tr('Все пакеты доставлены', 'All packets delivered'),
        tr(
          'Нет конфликтов. Сохрани график для просмотра в GTKWave.',
          'No conflicts. Save the trace to inspect it in GTKWave.',
        ),
      ]
    if (problem & 4) {
      const other = Array.from({ length: get('queued') }, (_, i) => i).find(
        i =>
          i !== index &&
          start < j('start', i) + j('width', i) &&
          j('start', i) < start + j('width'),
      )
      const clash = Math.max(start, j('start', other))
      return [
        tr('Конфликт на шаге ', 'Collision at tick ') + clash,
        tr(
          tag(index) + ' и ' + tag(other) + ' передают одновременно. ' + details,
          tag(index) + ' and ' + tag(other) + ' are driving the same wire. ' + details,
        ),
      ]
    }
    if (problem & 3)
      return [
        tr('Пакет вне окна', 'Outside the window'),
        late
          ? tr('Конец позже шага ', 'Finish by tick ') +
            j('until') +
            tr('. Сдвинь пакет влево.', '. Move this packet left.')
          : tr('Слишком рано. Начни с шага ', 'Too early. Start at or after tick ') +
            j('ready') +
            '.',
      ]
    if (problem & 8)
      return [
        tr('Нарушена очередь', 'Queue order broken'),
        tr('Пакеты должны идти по порядку номеров.', 'Send the packets in numerical order.'),
      ]
    return [
      tag(index) + tr(' доставлен', ' delivered'),
      tr(
        'Выбери следующий конфликт или включи подсказку.',
        'Find the next issue or preview the repair.',
      ),
    ]
  }
  function update() {
    const n = get('queued'),
      broken = get('broken'),
      cost = get('cost'),
      held = !!j('locked')
    const start = j('start'),
      size = j('width'),
      end = start + size
    $('pattern').value = String(get('scenario'))
    $('unit').value = String(unit)
    $('start').max = String(slots - size)
    $('start').value = String(start)
    $('start').disabled = held
    $('earlier').disabled = held || !start
    $('later').disabled = held || end === slots
    $('undo').disabled = !history.length
    $('pin').setAttribute('aria-pressed', String(held))
    text('pin', held ? tr('Снять', 'Release') : tr('Закрепить', 'Pin'))
    text('position-title', tag(index) + tr(' · старт ', ' · start ') + start)
    $('machine').dataset.state = broken ? (cost < 0 ? 'blocked' : 'edit') : 'solved'
    const suffix = tr(' Б', ' B')
    text('delivered', get('delivered') + ' / ' + get('total') + suffix)
    text(
      'bus-time',
      tag(index) + '   ' + start * unit + '–' + end * unit + ' ns   ·   ' + size + suffix,
    )
    text('bus-range', tr('Окно ', 'Window ') + j('ready') + '–' + j('until'))
    if ($('tickets').childElementCount !== n) tickets()
    for (const [i, b] of [...$('tickets').children].entries()) {
      const bad = !!j('fault', i),
        locked = !!j('locked', i)
      b.dataset.bad = String(bad)
      b.dataset.lock = String(locked)
      b.setAttribute('aria-pressed', String(i === index))
      const label =
        tag(i) +
        tr(', старт ', ', starts at ') +
        j('start', i) +
        (bad ? tr(', ошибка', ', issue') : '') +
        (locked ? tr(', закреплён', ', pinned') : '')
      b.setAttribute('aria-label', label)
      b.title = label
    }
    const [title, message] = feedback()
    text('bus-problem', title)
    text('bus-help', message)
    text('fault', tr('Найти сбой', 'Next issue') + (broken ? ' · ' + broken : ''))
    $('fault').disabled = !broken
    text(
      'cost',
      cost < 0
        ? tr('Закреплённые пакеты мешают друг другу.', 'Some pinned requests cannot fit.')
        : cost === 0
          ? tr(
              'Все старты в срок. Линия свободна ' + (slots - get('total')) + ' из 64 шагов.',
              'Every request fits. The bus is free for ' + (slots - get('total')) + ' of 64 ticks.',
            )
          : showPlan
            ? tr(
                'Золотые метки — новые позиции. Сдвигов ',
                'Gold marks show the plan. Total shift · ',
              ) + cost
            : tr('Пакетов к переносу · ', 'Move ') +
              get('moved') +
              tr('   ·   Сдвиг в шагах · ', ' packets. Total shift in ticks · ') +
              cost,
    )
    $('preview').disabled = $('apply').disabled = cost <= 0
    $('preview').setAttribute('aria-pressed', String(showPlan && cost > 0))
    text('preview', showPlan && cost > 0 ? tr('Скрыть', 'Hide plan') : tr('План', 'Preview'))
    paint(index, showPlan && cost > 0, unit)
  }
  function language() {
    const select = $('pattern')
    select.replaceChildren()
    tr(
      ['01   Одна линия', '02   Всплеск', '03   Очередь', '04   Фиксация'],
      ['01   Shared wire', '02   Double write', '03   Queue order', '04   Deadlock'],
    ).forEach((value, i) => select.add(new Option(value, String(i))))
    select.setAttribute('aria-label', tr('Задача', 'Scenario'))
    $('tickets').setAttribute('aria-label', tr('Пакеты по порядку', 'Packets in queue order'))
    text('unit-title', tr('Шаг', 'Tick'))
    text('bus-goal', tr('Два источника. Одна линия.', 'Two writers. One wire.'))
    text(
      'bus-caption',
      tr(
        'Уложи пакеты в 64 шага. Красный отмечает ошибку, золотая черта сверху — окно передачи.',
        'Fit all packets in 64 ticks. Red marks an error. The gold bracket shows when the selected packet can use the wire.',
      ),
    )
    text('apply', tr('Исправить', 'Apply plan'))
    text('undo', tr('Отменить', 'Undo'))
    text('open', tr('Открыть', 'Open'))
    text('save', tr('Сохранить', 'Save JSON'))
    text('export', tr('Сигналы VCD', 'Export VCD'))
    $('earlier').setAttribute('aria-label', tr('−1, на один шаг раньше', '−1, one tick earlier'))
    $('later').setAttribute('aria-label', tr('+1, на один шаг позже', '+1, one tick later'))
    update()
  }
  function startCase(which) {
    e.loadCase(which)
    index = Math.max(0, get('first'))
    showPlan = false
    prior = null
    tickets()
    update()
  }
  $('pattern').onchange = () => {
    remember(shot())
    startCase(+$('pattern').value)
  }
  $('unit').onchange = () => {
    unit = +$('unit').value
    update()
  }
  $('earlier').onclick = () => move(j('start') - 1)
  $('later').onclick = () => move(j('start') + 1)
  $('start').onpointerdown = () => (prior = shot())
  $('start').onpointercancel = () => finish(true)
  $('start').onchange = $('start').onpointerup = () => finish()
  $('start').oninput = () => move($('start').valueAsNumber)
  $('fault').onclick = () => {
    const n = get('queued')
    for (let s = 1; s <= n; s++) {
      const k = (index + s) % n
      if (j('fault', k)) {
        choose(k)
        break
      }
    }
  }
  $('pin').onclick = () => {
    remember(shot())
    e.pin(index, !j('locked'))
    update()
  }
  $('preview').onclick = () => {
    showPlan = !showPlan
    update()
  }
  $('apply').onclick = () => {
    if (get('cost') <= 0) return
    remember(shot())
    e.apply()
    showPlan = false
    update()
  }
  function open(state) {
    if (!restore(app, state, cases)) throw Error('schedule')
    unit = state.unit
    index = state.selected
    prior = null
    showPlan = false
    tickets()
    update()
  }
  $('undo').onclick = () => {
    if (history.length) open(history.pop())
  }
  $('open').onclick = () => $('bus-open').click()
  $('bus-open').onchange = async () => {
    const f = $('bus-open').files[0]
    $('bus-open').value = ''
    if (!f) return
    try {
      if (f.size > 8192) throw Error('size')
      const data = JSON.parse(await f.text())
      const prior = shot()
      open(data)
      remember(prior)
      update()
    } catch {
      app.say(
        tr(
          'Открой расписание Pocket Circuit до 8 КиБ.',
          'Choose a Pocket Circuit JSON file up to 8 KiB.',
        ),
      )
    }
  }
  $('save').onclick = () =>
    download(JSON.stringify(shot(), null, 2) + '\n', 'shared-wire.json', 'application/json')
  $('export').onclick = () => download(valueChanges(a, unit), 'shared-wire.vcd', 'text/plain')
  language()
  return {
    reset() {
      remember(shot())
      startCase(get('scenario'))
    },
    language,
  }
}
