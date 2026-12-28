import { clamp, download } from '../paint.mjs'
import { leg, voyageKey, writeVoyage, readVoyage } from './voyage-log.mjs'

const GROUND = 1,
  AIR = 2,
  MISS = 3,
  PORT = 4,
  HOME = 5
const lineIcons = [
  '<path d="M5 18 18 5l8 8-13 13H6l-4-5z M10 13l9 9M12 26h15"/>',
  '<path d="M3 23h12V6m-7 7 7-7 7 7"/><circle cx="4" cy="23" r="2"/>',
  '<path d="M3 20h24m-5-5 5 5-5 5M14 20V4m-5 5 5-5 5 5"/>',
  '<path d="M2 19Q8 19 10 11T21 7l5 4m-6 0h6V5M11 23h9v-6h-9z"/>',
  '<path d="M6 17c0-6 3-10 9-10s10 4 10 10M5 10v7h7M6 17l-3-3M20 24h-8"/>',
]
const icon = i =>
  `<svg width="26" height="26" viewBox="0 0 30 30" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${lineIcons[i]}</svg>`

// The simulation commits a leg exactly once, at landing. While airborne
// the progress panel also includes the part that a save would restore.
export function voyageSummary(get, tr) {
  const inFlight = get('voyage') === AIR
  const count = get('delivered') + (inFlight ? get('collected') : 0)
  const time = get('journeyTime') + (inFlight ? get('flightTime') : 0)
  const seconds = tr(' с', ' s')
  return (
    count +
    tr(' из 9 колец', ' of 9 rings') +
    '   ·   ' +
    time.toFixed(2) +
    seconds +
    '   ·   ' +
    tr('Перемотка ', 'Rewound ') +
    get('borrowed').toFixed(1) +
    seconds
  )
}

export function ringGoal(count, minimum, tr) {
  return tr('Кольца ', 'Rings ') + count + '/3 · ' + tr('нужно ', 'need ') + minimum
}

export function windRoads(app, view, change, backToTitle) {
  const { $, tr, a, e, get, vm, c, keys } = app
  const touch = matchMedia('(pointer:coarse)').matches
  const words = app.labels(
    ['Убрать', 'Флюгер', 'Развилка', 'Подъём'],
    ['Remove', 'Vane', 'Fork', 'Lift'],
  )
  const compass = app.labels(['вверх', 'вправо', 'вниз', 'влево'], ['up', 'right', 'down', 'left'])
  const stations = app.labels(
    ['Долина маяков', 'Каменный сад', 'Медовый мыс'],
    ['Beacon Vale', 'Quarry Gardens', 'Honey Head'],
  )
  const list = app.labels(
    ['', 'Впуск', 'Мельница', 'Цветы', 'Стапель', 'Скала'],
    ['', 'Intake', 'Mill', 'Flowers', 'Launch', 'Rock'],
  )
  const tips = app.labels(
    [
      'Коснись красного флюгера внизу. Направь поток к цветам, мельнице и стапелю.',
      'Ветер должен пройти через цветы и попасть на стапель. Подъём перекинет поток через скалу.',
      'Две развилки разделят поток. Питай мельницу, цветы и стапель. Каждому нужно 16 единиц.',
    ],
    [
      'Tap the red vane near the bottom until the wind reaches the flowers, mill and launch pad.',
      'Turn the wind down through the flowers. Use a lift to carry it over the rock.',
      'Feed the mill, flowers and launch pad. Forks split the wind. Each station needs at least 16.',
    ],
  )
  const help = app.labels(
    [
      'Нажми на деталь, чтобы убрать её и вернуть в запас.',
      'Флюгер поворачивает ветер. Коснись свободной клетки, затем нажимай, чтобы его вращать.',
      'Развилка делит поток пополам. Одна струя идёт прямо, другая вбок. Нажми для поворота.',
      'Поставь подъём перед скалой. Ветер пролетит над двумя клетками по прямой.',
    ],
    [
      'Tap a part to put it back in your supply.',
      'Tap an empty tile to set a vane. Tap it again to turn the wind clockwise.',
      'Half the wind continues straight. Half turns sideways. Tap again to rotate the fork.',
      'Place a lift just before a rock. Air passes above the next two tiles in a straight line.',
    ],
  )
  const panel = document.createElement('div')
  panel.id = 'wind-road'
  panel.hidden = true
  app.extra.append(panel)
  app.markup(
    panel,
    tr => `
  <section class="road-instruments">
    <div class="road-names"><b id="port-name"></b>
      <button id="wind-menu">${tr('Меню', 'Menu')}</button>
    </div>
    <div id="wind-stats">${[2, 3, 4].map(n => `<span>${list[n]} <b id="pressure-${n}"></b></span>`).join('')}</div>
    <p id="wind-task" role="status"></p>
    <div id="wind-route"><div class="wind-track"><i></i><b></b><b></b><b></b></div>
      <span id="caught"></span></div>
  </section>
  <div id="wind-pin" hidden></div>
  <div id="wind-parts">
    <div class="part-list">
    ${[1, 2, 3, 0].map(n => `<button data-part="${n}">${icon(n)}<span>${words[n]}</span>${n ? '<em></em>' : ''}</button>`).join('')}
    </div>
    <div class="road-row">
     <button id="undo-part">${tr('Отмена', 'Undo')}</button>
     <button id="redo-part">${tr('Повтор', 'Redo')}</button>
     <button id="next-part">${tr('Подсказка', 'Hint')}</button>
     <button id="seed-run" hidden>${tr('Разведка', 'Scout')}</button>
     <button id="take-off" class="brass">${tr('Взлететь', 'Launch')}</button>
    </div>
  </div>
  <div id="wind-pad" hidden>
    <button id="air-left">${tr('Влево', 'Left')}<kbd>A</kbd></button>
    <button id="air-brake">${tr('Медленнее', 'Slow')}<kbd>Space</kbd></button>
    <button id="air-back">${tr('Назад', 'Rewind')}<kbd>R</kbd><small></small></button>
    <button id="air-right">${tr('Вправо', 'Right')}<kbd>D</kbd></button>
  </div>
  <section class="road-paper" id="road-paper" hidden aria-labelledby="paper-title" role="dialog" aria-modal="true">
    <div><div class="paper-top"><small id="paper-label"></small><button id="roadLang" title="${tr('Перейти на английский', 'Switch to Russian')}">${tr('EN', 'RU')}</button></div><h2 tabindex="-1" id="paper-title"></h2>
      <p id="paper-note"></p><div id="paper-actions"></div></div>
  </section>`,
  )
  $('roadLang').onclick = () => $('lang').click()
  const parts = [...panel.querySelectorAll('[data-part]')]
  const deck = $('wind-parts'),
    sheet = $('road-paper'),
    message = $('wind-task')
  const track = $('wind-route').firstElementChild,
    gates = [...track.querySelectorAll('b')]
  const held = new Set()
  let cargo = [],
    kind = 1,
    selected = -1,
    hint = -1,
    elapsed = 0,
    finger = null,
    axis = 0,
    timer = 0,
    wasProbe = false
  let oldFocus,
    active = false,
    showingMenu = false,
    watching = null,
    needSave = false,
    currentHint,
    relabelSheet
  const disabled = () => !sheet.hidden
  const phase = () => get('voyage')
  const yard = () => phase() === GROUND && get('seedProbe') < 0
  const part = n => parts.find(b => +b.dataset.part === n)
  function readLocal() {
    try {
      return localStorage.getItem(voyageKey)
    } catch {
      return null
    }
  }
  function save() {
    if (!active || watching) return true
    try {
      localStorage.setItem(voyageKey, writeVoyage(vm, cargo))
      needSave = false
      return true
    } catch {
      needSave = true
      return false
    }
  }
  function exportFile() {
    download(
      writeVoyage(vm, cargo),
      'skyloam-wind-' + get('worldSeed') + '.skyloam',
      'application/json',
    )
  }
  function clear() {
    held.clear()
    keys.clear()
    elapsed = axis = 0
    finger = null
    for (const node of $('wind-pad').children) node.classList.remove('held')
  }
  function hideSheet() {
    clear()
    sheet.hidden = true
    relabelSheet = null
    for (const node of panel.children) node.inert = false
    showingMenu = false
    if (oldFocus?.isConnected && !oldFocus.closest('[hidden]'))
      oldFocus.focus({ preventScroll: true })
    else document.activeElement?.blur()
  }
  function paper(render) {
    clear()
    c.style.cursor = 'default'
    if (!disabled()) oldFocus = document.activeElement
    const buttons = $('paper-actions')
    buttons.replaceChildren()
    relabelSheet = () => {
      const [label, title, note, actions] = render()
      $('paper-label').textContent = label
      $('paper-title').textContent = title
      $('paper-note').textContent = note
      for (const [id, caption, action] of actions) {
        const name = 'road-' + id
        const b = $(name) || document.createElement('button')
        b.type = 'button'
        b.id = name
        b.textContent = caption
        b.onclick = action
        if (!b.parentNode) buttons.append(b)
      }
    }
    relabelSheet()
    for (const node of panel.children) node.inert = node !== sheet
    sheet.hidden = false
    $('paper-title').focus({ preventScroll: true })
  }
  function say(s) {
    if (message.textContent !== s) message.textContent = s
  }
  function select(index) {
    selected = index
    view.roads.highlight(index)
  }
  function refreshParts() {
    for (const b of parts) {
      const n = +b.dataset.part
      b.hidden = n > 0 && !a.supply[n]
      b.setAttribute('aria-pressed', String(n === kind))
      if (n) b.querySelector('em').textContent = a.supply[n] - a.fitted[n]
    }
    $('undo-part').disabled = !get('undos')
    $('redo-part').disabled = get('undos') >= get('historyEnd')
    const ok = !!e.readyToFly()
    $('take-off').disabled = !ok
    $('next-part').hidden = ok
    $('seed-run').hidden = !ok
    for (const [i, name] of ['pump', 'nectar', 'pressure'].entries()) {
      const node = $('pressure-' + (i + 2)),
        n = get(name)
      node.textContent = n
      node.parentNode.classList.toggle('wind-on', n >= 16)
    }
  }
  function aim(index) {
    hint = index
    $('wind-pin').hidden = index < 0
    if (index >= 0) select(index)
  }
  function placeGuide() {
    if (hint < 0 || !yard()) return
    const p = view.roads.position(hint)
    $('wind-pin').style.transform = 'translate3d(' + p.x + 'px,' + p.y + 'px,0)'
  }
  function choose(n) {
    if (n && !a.supply[n]) return
    kind = n
    aim(-1)
    say(help[n])
    refreshParts()
  }
  function suggest() {
    const code = e.nextChange()
    if (code < 0) return
    const target = code >> 4,
      n = (code >> 2) & 3
    choose(n)
    aim(target)
    currentHint = () =>
      n === 0
        ? tr('Убери выделенную деталь.', 'Remove the highlighted part.')
        : n === 3
          ? tr('Установи подъём в отмеченной клетке.', 'Put a lift in the marked square.')
          : tr(
              'Нажимай на выделенную клетку. Выход должен смотреть ',
              'Tap the marked square until the outlet points ',
            ) +
            compass[code % 4] +
            '.'
    say(currentHint())
  }
  function status(relabel = false) {
    const scout = get('seedProbe') >= 0,
      ground = yard()
    $('wind-parts').hidden = !ground
    $('wind-pad').hidden = phase() !== AIR || !!watching
    $('wind-route').hidden = ground
    $('wind-stats').hidden = !ground
    $('port-name').textContent = watching
      ? tr('Запись полёта', 'Flight replay')
      : phase() === HOME
        ? tr('Воздушная почта', 'Wind Roads')
        : '0' + (get('islandNo') + 1) + ' / 03   ' + stations[get('islandNo')]
    if (ground) {
      refreshParts()
      const ok = e.readyToFly()
      if (ok)
        say(
          tr(
            'Все три станции работают. В полёте собери пыльцу внутри колец.',
            'All stations have wind. Fly through flower rings to collect pollen.',
          ),
        )
      else say(tips[get('islandNo')])
      if (!relabel && !ok && get('islandNo') === 0 && get('turns') === 0) aim(e.yardCell(3, 5))
    } else if (scout)
      say(
        tr(
          'Пробный полёт семени. Запомни, с какой стороны первое кольцо.',
          'Scouting with a seed. Watch which side the first ring is on.',
        ),
      )
    c.style.cursor = 'default'
  }
  function alter(i, remove = false) {
    if (!yard() || disabled() || i < 0) return
    select(i)
    const fixture = a['yard.fixture'][i]
    if (fixture) {
      const notes = [
        null,
        tr(
          'Здесь рождается ветер. Направь его к трём станциям.',
          'The wind starts here. Send it through all three stations.',
        ),
        tr('Ветер должен пройти через мельницу.', 'Wind must pass through the mill.'),
        tr(
          'Направь ветер к цветам, чтобы они раскрылись.',
          'Bring wind to the flowers to open their petals.',
        ),
        tr(
          'Поток уходит в небо. Это конец пути на земле.',
          'The wind takes off here. This ends its path on the ground.',
        ),
        tr(
          'Скала преграждает путь. Подними поток или обойди её.',
          'A rock blocks the stream. Lift the wind or turn around it.',
        ),
      ]
      say(notes[fixture])
      return
    }
    const tool = remove ? 0 : kind,
      prior = a['yard.tool'][i],
      d = a['yard.heading'][i]
    if (tool === prior && tool === 3) {
      say(help[3])
      return
    }
    const dir = prior === tool ? (d + 1) % 4 : 0
    if (!e.fit(i, tool, dir)) {
      say(
        tool
          ? tr(
              'Свободных деталей нет. Сними одну или отмени ход.',
              'No spare parts. Remove one or undo a move.',
            )
          : help[0],
      )
      return
    }
    const guided = i === hint
    aim(-1)
    status()
    if (guided && !e.readyToFly() && e.nextChange() >> 4 === i) suggest()
    else if (!e.readyToFly() && a['yard.tool'][i] === 1)
      say(
        tr('Флюгер направлен ', 'Vane points ') +
          compass[a['yard.heading'][i]] +
          tr('. Нажми ещё раз, чтобы повернуть.', '. Tap it again to turn it.'),
      )
    save()
  }
  function undo(redo) {
    if (yard() && e.rewindTile(redo)) {
      aim(-1)
      status()
      save()
    }
  }
  function ground() {
    aim(-1)
    clear()
    kind = 1
    select(e.yardCell(3, 5))
    timer = 0
    wasProbe = false
    status()
    save()
  }
  function launch() {
    if (!e.launch()) return
    aim(-1)
    hideSheet()
    clear()
    timer = 0
    wasProbe = false
    status()
    flightHUD()
    save()
  }
  function flightHUD() {
    const probe = get('seedProbe')
    const progress = probe >= 0 ? probe / 128 : get('distance') / get('currentLength')
    track.firstElementChild.style.width = 100 * clamp(progress) + '%'
    for (const [idx, dot] of gates.entries()) {
      dot.className =
        get('pollen') & (1 << idx)
          ? 'caught'
          : progress * 128 > a['petal.step'][idx]
            ? 'skipped'
            : ''
    }
    $('caught').textContent =
      probe >= 0 ? tr('Разведка', 'Scouting') : ringGoal(get('collected'), e.needed(), tr)
    $('air-back').lastElementChild.textContent =
      (get('spoolSize') / 120).toFixed(1) + tr(' с', ' s')
    if (probe >= 0) return
    if (phase() === PORT || phase() === HOME) {
      say(tr('Пыльца доставлена.', 'Pollen delivered.'))
      return
    }
    if (phase() === MISS) {
      say(tr('Планер не долетел до стапеля.', 'The glider missed the landing.'))
      return
    }
    const next = e.nextGate()
    if (watching)
      say(
        tr(
          'Повторяю твои действия. Нажми «Меню», чтобы остановить.',
          'Playing your saved inputs. Use Menu to stop.',
        ),
      )
    else if (keys.has('KeyR') || held.has('back'))
      say(tr('Отпусти, чтобы снова управлять.', 'Release to fly from here.'))
    else if (next < 0)
      say(
        get('collected') >= e.needed()
          ? tr('Отпусти управление и заходи на посадку.', 'Let go of the controls to land.')
          : tr(
              'Не хватает пыльцы. Удерживай перемотку.',
              'Short on pollen. Hold rewind to try again.',
            ),
      )
    else {
      const left = a['petal.side'][next] < 0
      say(
        (left ? tr('Держи влево', 'Hold left') : tr('Держи вправо', 'Hold right')) +
          tr(
            ' до кольца ' + (next + 1) + '. Планер сам набирает высоту.',
            ' through ring ' + (next + 1) + '. The glider climbs on its own.',
          ),
      )
    }
  }
  function abandon() {
    hideSheet()
    active = false
    panel.hidden = true
    c.style.cursor = ''
    clear()
    e.init(get('worldSeed'), false)
    view.redraw(true)
    backToTitle()
  }
  function saveExit() {
    if (save()) return abandon()
    paper(() => [
      tr('Сохранение', 'Local save'),
      tr('Нет места', 'Save unavailable'),
      tr(
        'Браузер не смог сохранить маршрут. Скачай его перед выходом.',
        'This browser could not save the route. Download a copy before leaving.',
      ),
      [
        ['export', tr('Скачать маршрут', 'Download route'), exportFile],
        ['return', tr('Продолжить', 'Resume'), hideSheet],
        ['leave', tr('Выйти без сохранения', 'Leave without saving'), abandon],
      ],
    ])
  }
  function menu() {
    if (watching) return endReplay()
    if (disabled()) return
    save()
    showingMenu = true
    paper(() => [
      tr('Воздушная почта', 'Wind Roads'),
      stations[get('islandNo')],
      voyageSummary(get, tr) +
        '. ' +
        tr(
          'Сохранение включает маршруты ветра и каждое движение планера.',
          'The save includes each wind route and every steering input.',
        ) +
        (needSave
          ? tr(
              ' Скачай копию, локальное сохранение недоступно.',
              ' Download a copy. Local storage is unavailable.',
            )
          : ''),
      [
        ['return', tr('Продолжить', 'Resume'), hideSheet],
        ['export', tr('Скачать маршрут', 'Download route'), exportFile],
        ...(phase() === AIR
          ? [['edit', tr('Вернуться на площадку', 'Return to the board'), edit]]
          : []),
        ['leave', tr('Сохранить и выйти', 'Save and exit'), saveExit],
      ],
    ])
  }
  function edit() {
    e.returnToYard()
    hideSheet()
    ground()
  }
  function finish() {
    clear()
    flightHUD()
    save()
    const n = phase(),
      label = () => stations[get('islandNo')],
      count = get('collected')
    if (n === MISS) {
      const note = () =>
        get('crash') === 2
          ? tr('Нужно пройти колец: ', 'Rings required: ') +
            e.needed() +
            tr(
              '. Перемотай полёт и веди планер в центр цветка.',
              '. Rewind and aim for the centre of a flower.',
            )
          : tr(
              'Не отклоняйся от потока надолго. Отпусти управление после последнего кольца.',
              'Stay close to the moving air. Release the controls after the last ring.',
            )
      paper(() => [
        label(),
        tr('Мимо острова', 'Missed the landing'),
        note(),
        [
          [
            'rewind',
            tr('На 4 секунды назад', 'Rewind four seconds'),
            () => {
              for (let t = 0; t < 480 && e.pullBack(); t++) {}
              hideSheet()
              status()
              flightHUD()
              save()
            },
          ],
          ['retry', tr('Попробовать ещё раз', 'Try again'), launch],
          ['edit', tr('Изменить поток', 'Edit route'), edit],
          ['leave', tr('Сохранить и выйти', 'Save and exit'), saveExit],
        ],
      ])
    } else if (n === PORT) {
      paper(() => [
        label(),
        tr('Пыльца доставлена', 'Pollen delivered'),
        tr('Собрано ', 'Collected ') +
          count +
          tr(' из 3. На острове выросло ', ' of 3 rings. You grew ') +
          count * 4 +
          tr(' цветов.', ' flowers on the island.'),
        [
          [
            'next',
            get('islandNo') === 2
              ? tr('Вернуться домой', 'Return home')
              : tr('Следующий остров', 'Next island'),
            () => {
              const record = leg(vm)
              if (!e.unload()) return
              cargo.push(record)
              hideSheet()
              if (phase() === HOME) finish()
              else ground()
            },
          ],
          ['leave', tr('Сохранить и выйти', 'Save and exit'), saveExit],
        ],
      ])
    } else if (n === HOME) {
      paper(() => [
        tr('Воздушная почта', 'Wind Roads'),
        get('delivered') === 9
          ? tr('Девять из девяти', 'Nine out of nine')
          : tr('Три сада цветут', 'Three gardens in bloom'),
        voyageSummary(get, tr) +
          tr(
            '. Ты связал три острова воздушными дорогами. Скачай запись и открой её на другом устройстве.',
            '. You connected three islands by air. Download the route and open it on another device.',
          ),
        [
          ['watch', tr('Посмотреть полёты', 'Watch the flights'), watch],
          ['export', tr('Скачать маршрут', 'Download route'), exportFile],
          ['leave', tr('К выбору режима', 'Back to title'), saveExit],
        ],
      ])
    }
  }
  function beginReplayLeg() {
    const record = cargo[get('islandNo')]
    for (let i = 0; i < 49; i++) if (a['yard.tool'][i]) e.fit(i, 0, 0)
    record.cells.forEach((v, i) => {
      if (v) e.fit(i, v >> 2, v & 3)
    })
    watching.bytes = atob(record.flight)
    watching.index = 0
    if (!e.launch()) return endReplay()
    status()
    flightHUD()
  }
  function watch() {
    if (phase() !== HOME) return
    watching = { finished: writeVoyage(vm, cargo) }
    hideSheet()
    e.beginVoyage(get('worldSeed'))
    beginReplayLeg()
    view.redraw(true)
  }
  function endReplay() {
    if (!watching) return
    cargo = readVoyage(vm, watching.finished)
    watching = null
    view.redraw(true)
    status()
    finish()
  }
  function fresh(seed, json) {
    if (json) cargo = readVoyage(vm, json)
    else {
      e.beginVoyage(seed)
      cargo = []
    }
    active = true
    watching = null
    needSave = false
    change('voyage')
    view.redraw(true)
    panel.hidden = false
    hideSheet()
    if (phase() === GROUND) ground()
    else if (phase() === AIR) {
      status()
      flightHUD()
      menu()
    } else {
      status()
      finish()
    }
  }
  function start(seed, json) {
    try {
      fresh(seed, json)
    } catch (error) {
      if (active) abandon()
      app.say(
        tr(
          'Не удалось воспроизвести маршрут. Файл повреждён.',
          'The route could not be replayed. Check the save file.',
        ),
      )
    }
  }
  function open(seed) {
    const previous = readLocal()
    if (!previous) return start(seed)
    panel.hidden = false
    paper(() => [
      tr('Воздушная почта', 'Wind Roads'),
      tr('Маршрут сохранён', 'A route is on file'),
      tr(
        'Продолжи с последнего острова или начни заново. Новый маршрут заменит старый.',
        'Continue your last journey or start a new one. A new route replaces your saved flight.',
      ),
      [
        [
          'resume',
          tr('Открыть маршрут', 'Resume route'),
          () => {
            hideSheet()
            panel.hidden = true
            start(seed, previous)
          },
        ],
        ['new', tr('Начать заново', 'Start over'), () => start(seed)],
        [
          'cancel',
          tr('Назад', 'Back'),
          () => {
            hideSheet()
            panel.hidden = true
          },
        ],
      ],
    ])
  }
  function update(dt) {
    if (disabled()) return
    if (phase() === GROUND) {
      e.advanceWind(dt)
      if (wasProbe && yard()) {
        wasProbe = false
        status()
      } else if (!yard()) flightHUD()
      return
    }
    if (phase() !== AIR) return
    elapsed = Math.min(0.12, elapsed + dt)
    const rewind = held.has('back') || keys.has('KeyR')
    const left = held.has('left') || keys.has('ArrowLeft') || keys.has('KeyA')
    const right = held.has('right') || keys.has('ArrowRight') || keys.has('KeyD')
    const slow = held.has('brake') || keys.has('Space')
    while (elapsed >= 1 / 120 && phase() === AIR) {
      elapsed -= 1 / 120
      if (watching) {
        if (
          watching.index >= watching.bytes.length ||
          !e.flyInput(watching.bytes.charCodeAt(watching.index++))
        )
          return endReplay()
        if (phase() === PORT) {
          if (watching.index !== watching.bytes.length || get('islandNo') === 2) return endReplay()
          e.unload()
          beginReplayLeg()
        }
      } else if (rewind) {
        e.pullBack()
        e.pullBack()
      } else e.steer(clamp(+right - +left + axis, -1, 1), slow)
    }
    if (phase() !== AIR) return finish()
    timer += dt
    if (timer >= 1.5) {
      timer = 0
      save()
    }
    flightHUD()
  }
  function key(k, ev) {
    if (disabled()) {
      if (k === 'Escape' && showingMenu) hideSheet()
      return
    }
    if (k === 'Escape' || k === 'KeyP') {
      menu()
      return
    }
    if (watching || phase() !== GROUND) return
    if (!yard()) {
      if (k === 'Enter' || k === 'Space') {
        e.seedProbe.value = -1
        status()
      }
      return
    }
    if (ev?.target?.tagName === 'BUTTON' && k === 'Enter') return
    const code = Number(k.at(-1))
    if (/^Digit[0-3]$/.test(k)) return choose(code)
    if (k === 'KeyZ') return undo(false)
    if (k === 'KeyX') return undo(true)
    if (k === 'KeyH') return suggest()
    if (k === 'KeyF') return launch()
    if (k === 'KeyT') return $('seed-run').click()
    if (k === 'Enter' || k === 'Space') return alter(selected)
    if (k === 'Delete' || k === 'Backspace') {
      ev?.preventDefault()
      return alter(selected, true)
    }
    if (k.startsWith('Arrow')) {
      const index = selected < 0 ? 24 : selected
      const x = clamp((index % 7) + +(k === 'ArrowRight') - +(k === 'ArrowLeft'), 0, 6)
      const z = clamp(Math.floor(index / 7) + +(k === 'ArrowDown') - +(k === 'ArrowUp'), 0, 6)
      select(z * 7 + x)
      const tile = a['yard.fixture'][selected]
      const tool = a['yard.tool'][selected]
      const name = tile
        ? list[tile]
        : tool
          ? words[tool] + ' ' + compass[a['yard.heading'][selected]]
          : tr('Пусто', 'Empty')
      say(
        String.fromCharCode(65 + x) +
          (z + 1) +
          ' · ' +
          name +
          ' · ' +
          tr('Сила ветра ', 'Wind ') +
          a['yard.pressure'][selected],
      )
    }
  }
  function press(p) {
    if (disabled() || watching) return
    if (yard()) {
      alter(view.roads.tileAt(p), p.button === 2)
    } else if (phase() === AIR) {
      finger = p.id
      axis = clamp((p.x / app.w - 0.5) * 3, -1, 1)
    }
  }
  function move(p) {
    if (disabled() || watching) return
    if (yard()) {
      const n = view.roads.tileAt(p)
      if (hint < 0) select(n)
      c.style.cursor = n < 0 ? 'default' : a['yard.fixture'][n] ? 'help' : 'pointer'
    } else if (phase() === AIR && finger === p.id) axis = clamp((p.x / app.w - 0.5) * 3, -1, 1)
  }
  function release(p) {
    if (finger === p.id) {
      finger = null
      axis = 0
    }
  }
  for (const b of parts) b.onclick = () => choose(+b.dataset.part)
  $('undo-part').onclick = () => undo(false)
  $('redo-part').onclick = () => undo(true)
  $('next-part').onclick = suggest
  $('seed-run').onclick = () => {
    if (!e.releaseSeed()) return
    wasProbe = true
    aim(-1)
    status()
    flightHUD()
  }
  $('take-off').onclick = launch
  $('wind-menu').onclick = menu
  for (const name of ['left', 'right', 'back', 'brake']) {
    const b = $('air-' + name)
    b.onpointerdown = ev => {
      if (disabled() || watching) return
      ev.preventDefault()
      b.setPointerCapture(ev.pointerId)
      held.add(name)
      b.classList.add('held')
    }
    b.onpointerup =
      b.onpointercancel =
      b.onlostpointercapture =
        () => {
          held.delete(name)
          b.classList.remove('held')
        }
    b.onkeydown = ev => {
      if (ev.key === 'Enter' || ev.key === ' ') {
        held.add(name)
        b.classList.add('held')
      }
    }
    b.onkeyup = b.onblur = () => {
      held.delete(name)
      b.classList.remove('held')
    }
  }
  window.addEventListener('blur', () => {
    if (active) {
      clear()
      save()
    }
  })
  window.addEventListener('pagehide', save)
  c.addEventListener('pointerleave', () => {
    if (active) {
      c.style.cursor = ''
      if (hint < 0) select(-1)
    }
  })
  return {
    language() {
      for (const b of parts) b.querySelector('span').textContent = words[+b.dataset.part]
      for (const i of [2, 3, 4]) $('pressure-' + i).parentNode.firstChild.data = list[i] + ' '
      if (active) {
        status(true)
        if (!yard()) flightHUD()
        else if (yard() && hint >= 0 && currentHint) say(currentHint())
      }
      relabelSheet?.()
    },
    open,
    start,
    key,
    update,
    press,
    move,
    release,
    placeGuide,
    pause() {
      if (active) {
        clear()
        save()
        if (phase() === AIR && !watching) menu()
      }
    },
  }
}
