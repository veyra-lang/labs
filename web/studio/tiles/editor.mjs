import {
  TileMap,
  width as w,
  depth as d,
  marks,
  colors,
  materials,
} from '../../../packages/engine/tiles/index.mjs'
import { chartExample } from '../../../packages/engine/tiles/presets.mjs'
import { Stage } from '../../../packages/engine/runtime.mjs'
import { StageView } from '../../../packages/engine/view.mjs'
import { expandInputs } from '../../../packages/engine/scene.mjs'
import { stageWorker } from '../stage-compare.mjs'
import { save } from '../export.mjs'
import { glyph, paint } from './paint.mjs'

const key = 'veyra-studio-chart-v1'
const ruin = [
  'Clear object|Без объекта',
  'Start|Старт',
  'Gate|Ворота',
  'Light|Огонь',
  'Spikes|Шипы',
  'Tree|Дерево',
  'Checkpoint|Флаг',
]
const ground = ['Grass|Трава', 'Sand|Песок', 'Clay|Глина', 'Slate|Сланец']
const explain = {
  start: 'Place a start on a dry tile.|Поставь старт на суше.',
  gate: 'Place a gate on a dry tile.|Поставь ворота на суше.',
  lights:
    'The pilot tests up to 12 lights. Play the level yourself to try more.|Автопроверка охватывает до 12 огней. Карту с большим числом огней можно пройти вручную.',
  route:
    'No route found. Join the shores or keep each step one level high. The pilot can jump one water tile.|Маршрут не найден. Соедини берега или снизь перепад до одной ступени. Робот перепрыгивает одну клетку воды.',
  limit:
    'The trial reached its tick limit. Try a shorter route.|Достигнут лимит шагов. Попробуй более короткий маршрут.',
  fall: 'The pilot fell. Try adding ground at the red square.|Робот упал. Добавь землю в красной клетке.',
  stuck:
    'The pilot stopped at the red square. Try a wider landing.|Робот застрял у красной клетки. Расширь площадку.',
}
function make(tag, text, className) {
  const el = document.createElement(tag)
  if (text) el.textContent = text
  if (className) el.className = className
  return el
}
export function drawChart(api) {
  const { tr } = api
  if (document.getElementById('tile-window')) return
  api.pause()
  const modal = make('dialog')
  modal.id = 'tile-window'
  modal.setAttribute('aria-labelledby', 'tile-title')
  // Only fixed bilingual labels enter this markup. Chart names use value.
  modal.innerHTML = `
  <div class="tile-shell">
    <div class="tile-header">
      <h2 id="tile-title">${tr('Draw a level|Нарисовать мир')}</h2>
      <select id="tile-template" aria-label="${tr('Starting map|Начальная карта')}">
       <option value="estuary">${tr('Salt road|Соляной путь')}</option>
       <option value="climb">${tr('Pine stair|Сосновая лестница')}</option>
       <option value="night">${tr('The narrow sea|Узкое море')}</option>
       <option value="blank">${tr('Two shores|Два берега')}</option>
       <option value="edit" disabled>${tr('Custom map|Своя карта')}</option>
      </select>
      <div class="tile-pair">
       <button id="tile-undo">${tr('Undo|Отменить')}</button>
       <button id="tile-redo">${tr('Redo|Вернуть')}</button>
      </div>
      <button id="tile-check">${tr('See 3D|Вид 3D')}</button>
      <button id="tile-close">${tr('Close|Закрыть')}</button>
    </div>
    <div class="tile-panels">
      <section class="tile-first" aria-label="${tr('Map|Карта')}">
        <div class="tile-brush" role="group" id="tile-ground" aria-label="${tr('Terrain brushes|Кисти рельефа')}"></div>
        <div class="tile-tools">
          <label>${tr('Height|Высота')} <input id="tile-h" type="range" min="1" max="8" value="1"><output id="tile-height" for="tile-h">1</output></label>
          <label>${tr('Brush|Кисть')} <select id="tile-size"><option value="0">1 × 1</option><option value="1">3 × 3</option><option value="2">5 × 5</option></select></label>
        </div>
        <div id="tile-box"><canvas id="tile-grid" width="960" height="640" tabindex="0" aria-label="${tr('Paint on the map. Move with arrow keys, apply a brush with Space.|Нарисуй карту. Стрелками выбирай клетку, пробелом рисуй.')}" aria-describedby="tile-more"></canvas></div>
        <div class="tile-axis"><span id="tile-point"></span><span id="tile-location"></span><div class="tile-zoom"><select id="tile-zoom" aria-label="${tr('Map zoom|Масштаб карты')}"><option value="1">1×</option><option value="2">2×</option><option value="3">3×</option></select><button id="tile-pan" disabled aria-pressed="false">${tr('Pan|Сдвиг')}</button></div></div>
        <div class="tile-brush" id="tile-pieces" role="group" aria-label="${tr('Place an object|Поставить объект')}"></div>
        <p id="tile-more">${tr('Drag to paint. Numbers show raised land. Choose a piece and tap on dry ground, or use the arrow keys and Space.|Веди кистью по карте. Цифры указывают высоту. Выбери объект и коснись суши. С клавиатуры работают стрелки и пробел.')}</p>
      </section>
      <section class="tile-second" aria-label="${tr('Level preview|Просмотр уровня')}">
       <div id="tile-preview"></div>
       <div id="tile-readout">
          <h3 id="tile-pass"></h3>
          <p id="tile-result" role="status"></p>
          <div class="tile-pair">
            <button id="tile-play" class="primary">${tr('Watch the run|Смотреть забег')}</button>
            <button id="tile-open">${tr('Edit in 3D|Открыть в 3D')}</button>
          </div>
       </div>
       <div class="tile-fields">
        <label>${tr('Level name|Название')}<input id="tile-name" maxlength="48"></label>
        <label>${tr('Light|Свет')}<select id="tile-light">
          <option value="morning">${tr('Morning|Утро')}</option>
          <option value="dusk">${tr('Dusk|Сумерки')}</option>
          <option value="midnight">${tr('Midnight|Полночь')}</option>
        </select></label>
       </div>
       <div id="tile-metrics"></div>
       <details><summary>${tr('How does the pilot work?|Как работает проверка?')}</summary>
          <p>${tr('Veyra merges columns with the same material and height. The pilot walks to the closest unvisited light, then looks for the gate. It can change height by one step or jump a single water tile.|Veyra объединяет столбцы одной высоты и материала. Робот ищет ближайший несобранный огонь, затем ворота. Он может преодолеть одну ступень или клетку воды.')}</p>
          <p>${tr('The line is a proposed route. A win requires a complete game using movement and jump buttons. If the pilot gets stuck, a different path may still work.|Линия показывает план. Победа засчитывается только после полного прохождения с помощью кнопок движения и прыжка. Если робот застрял, игрок всё ещё может найти другой путь.')}</p>
          <p id="tile-memory"></p>
       </details>
      </section>
    </div>
    <div class="tile-footer"><div class="tile-pair">
      <button id="tile-import">${tr('Open map|Открыть карту')}</button>
      <input type="file" id="tile-file" accept=".json,application/json" hidden>
      <button id="tile-export">${tr('Save map|Сохранить карту')}</button>
      <button id="tile-source">${tr('Veyra source|Код Veyra')}</button>
      <button id="tile-tape">${tr('Recording|Запись')}</button>
    </div><span id="tile-saved" role="status"></span></div>
  </div>`
  document.body.append(modal)
  const $ = name => modal.querySelector('#tile-' + name)
  const text = (name, s) => {
    $(name).textContent = s
  }
  const actions = new Map()
  const presets = $('template')
  let last
  try {
    last = localStorage.getItem(key)
  } catch {}
  let map
  try {
    if (last) map = new TileMap(last)
  } catch {}
  if (!map) map = chartExample()
  else presets.value = 'edit'
  let tool = 'grass',
    cursor = null,
    radius = 0,
    height = 1,
    pointer = null,
    first = null,
    touched = false,
    report,
    revision = 0
  let worker,
    timeout,
    job,
    dead = false,
    stage,
    preview,
    orbit,
    resetView = true
  let zoom = 1,
    panning = false,
    hand = null
  const undo = [],
    redo = [],
    board = $('grid')
  const redraw = () =>
    paint(board, map.data(), {
      cursor,
      radius: marks.includes(tool) ? 0 : radius,
      route: report?.route,
      selected: report?.stoppedAt ?? null,
      mode: tool,
    })
  function choose(mode) {
    pan(false)
    tool = mode
    for (const [id, b] of actions) b.setAttribute('aria-pressed', String(id === mode))
    const setting = materials.includes(tool)
    $('h').disabled = !setting
    $('size').disabled = marks.includes(tool)
    redraw()
    text('point', actions.get(mode).textContent + (setting ? ' · ' + height : ''))
  }
  function toolButton(id, name, art) {
    const button = make('button', tr(name))
    button.dataset.tool = id
    button.onclick = () => choose(id)
    button.prepend(art)
    actions.set(id, button)
    return button
  }
  for (const [i, name] of [...materials, 'erase'].entries()) {
    const color = make('i')
    color.style.background = colors[i] ?? '#2399a8'
    $('ground').append(toolButton(name, ground[i] ?? 'Water|Вода', color))
  }
  for (const i of [1, 2, 3, 4, 5, 6, 0]) {
    const icon = make('canvas')
    icon.width = icon.height = 72
    icon.setAttribute('aria-hidden', 'true')
    glyph(icon.getContext('2d'), marks[i], 36, 36, 1.8)
    $('pieces').append(toolButton(marks[i], ruin[i], icon))
  }
  function pan(value) {
    panning = value && zoom > 1
    $('pan').setAttribute('aria-pressed', String(panning))
    board.classList.toggle('hand', panning)
    if (panning) locate(null)
  }
  $('pan').onclick = () => {
    pan(!panning)
    redraw()
  }
  $('check').onclick = () => $('readout').scrollIntoView({ block: 'start' })
  $('zoom').onchange = e => {
    const box = $('box')
    const u = (box.scrollLeft + box.clientWidth / 2) / board.clientWidth,
      v = (box.scrollTop + box.clientHeight / 2) / board.clientHeight
    zoom = Number(e.target.value)
    board.style.width = zoom * 100 + '%'
    box.scrollLeft = board.clientWidth * u - box.clientWidth / 2
    box.scrollTop = board.clientHeight * v - box.clientHeight / 2
    $('pan').disabled = zoom === 1
    pan(false)
    redraw()
  }
  function note(message, bad = false) {
    $('saved').classList.toggle('tile-error', bad)
    text('saved', message)
  }
  function persist() {
    try {
      const prev = localStorage.getItem(key)
      if (prev !== last) throw Error('Newer draft')
      const data = JSON.stringify(map.data())
      localStorage.setItem(key, data)
      last = data
      note(tr('Last drawing saved on this device|Последняя карта сохранена здесь'))
    } catch {
      note(
        tr('Use Save map to keep this drawing.|Сохрани карту в файл, чтобы не потерять её.'),
        true,
      )
    }
  }
  function tools() {
    $('undo').disabled = !undo.length
    $('redo').disabled = !redo.length
    $('name').value = map.name
    $('light').value = map.theme
  }
  function checkpoint(state) {
    undo.push(state)
    if (undo.length > 90) undo.shift()
    redo.length = 0
    presets.value = 'edit'
    tools()
    persist()
  }
  function history(from, to) {
    if (!from.length || pointer !== null) return
    to.push(map.data())
    map = new TileMap(from.pop())
    presets.value = 'edit'
    tools()
    persist()
    resetView = true
    refresh()
  }
  function replace(next, preset = 'edit') {
    if (pointer !== null) return
    const old = map.data()
    map = next
    checkpoint(old)
    presets.value = preset
    resetView = true
    refresh()
  }
  function invalidate() {
    revision++
    clearTimeout(timeout)
    clearTimeout(job)
    report = null
    $('tape').disabled = $('open').disabled = $('play').disabled = true
    text('pass', tr('Testing the route…|Проверяем путь…'))
    $('pass').className = ''
    text(
      'result',
      tr(
        'The pilot uses only the movement and jump buttons.|Робот использует только движение и прыжок.',
      ),
    )
    $('preview').classList.add('updating')
  }
  function showModel() {
    if (stage) preview.render({ editing: false, follow: false, time: 0 })
  }
  function amount(n, en, one, few, many) {
    if (tr('en|ru') === 'en') return n + ' ' + en + (n === 1 ? '' : 's')
    return (
      n +
      ' ' +
      (n % 100 >= 11 && n % 100 <= 14
        ? many
        : n % 10 === 1
          ? one
          : n % 10 >= 2 && n % 10 <= 4
            ? few
            : many)
    )
  }
  function show(report) {
    const { summary, status, replay } = report
    const success = status === 'won'
    $('check').textContent = tr(success ? 'Run · 3D|Забег 3D' : 'See 3D|Вид 3D')
    const valid = summary.start >= 0 && summary.exit >= 0
    $('play').disabled = !success
    $('tape').disabled = !replay
    $('open').disabled = !valid
    text(
      'metrics',
      [
        amount(summary.blocks, 'voxel', 'воксель', 'вокселя', 'вокселей'),
        amount(summary.land, 'land tile', 'клетка', 'клетки', 'клеток'),
        amount(summary.slabs.length, 'platform', 'платформа', 'платформы', 'платформ'),
      ].join(' · '),
    )
    text(
      'memory',
      summary.bytes / 1024 +
        tr(
          ' KiB of Wasm memory for the map and its route. The game and drawing use separate memory.| КиБ памяти Wasm на карту и маршрут. Игра и отрисовка требуют отдельной памяти.',
        ),
    )
    $('pass').className = success ? 'ok' : 'warn'
    text(
      'pass',
      tr(success ? 'Reached the gate|Ворота пройдены' : 'Try another route|Проверь маршрут'),
    )
    const s = replay?.state
    text(
      'result',
      success
        ? [
            (s.tick / 120).toLocaleString(tr('en-US|ru-RU'), { maximumFractionDigits: 2 }) +
              tr(' s| с'),
            ...(s.required ? [tr('Lights |Огни ') + s.lights + '/' + s.required] : []),
            amount(s.jumps, 'jump', 'прыжок', 'прыжка', 'прыжков'),
            tr('0 falls|без падений'),
          ].join(' · ')
        : tr(explain[status]),
    )
    stage?.dispose()
    stage = null
    if (valid) {
      try {
        const level = replay?.scene ?? map.stage()
        stage = new Stage(level)
        if (!preview)
          preview = new StageView($('preview'), {
            quality: 1.75,
            label: tr('3D preview. Drag to turn.|Просмотр в 3D. Потяни, чтобы повернуть.'),
            onLost: showModel,
          })
        preview.setup(stage)
        if (resetView) {
          preview.home()
          preview.zoom = 0.39
          resetView = false
        }
        showModel()
      } catch (e) {
        note(api.errorText(e), true)
      }
    }
    $('preview').classList.remove('updating')
    $('preview').hidden = !valid
    redraw()
  }
  function fail(e) {
    clearTimeout(timeout)
    worker?.terminate()
    worker = null
    if (dead) return
    text('pass', tr('Check interrupted|Проверка прервана'))
    $('pass').className = 'warn'
    text('result', String(e))
    $('preview').hidden = true
    const s = map.summary()
    $('open').disabled = s.start < 0 || s.exit < 0
  }
  function refresh() {
    invalidate()
    clearTimeout(job)
    redraw()
    const id = ++revision
    job = setTimeout(() => {
      if (dead || id !== revision) return
      try {
        if (!worker) {
          const src = URL.createObjectURL(new Blob([stageWorker()], { type: 'text/javascript' }))
          try {
            worker = new Worker(src)
          } finally {
            URL.revokeObjectURL(src)
          }
          worker.onmessage = ({ data }) => {
            if (dead || data.id !== revision) return
            clearTimeout(timeout)
            if (!data.chart) {
              fail(data.error)
              return
            }
            report = data.chart
            show(report)
          }
          worker.onerror = () =>
            fail(
              tr(
                'Could not start the pilot. Try reopening the map.|Не удалось запустить проверку. Переоткрой карту.',
              ),
            )
        }
        worker.postMessage({ id, tileChart: map.data() })
        timeout = setTimeout(() => {
          if (revision === id)
            fail(
              tr(
                'Time limit reached. Try a simpler path.|Проверка не уложилась в лимит. Упрости путь.',
              ),
            )
        }, 6000)
      } catch (e) {
        fail(api.errorText(e))
      }
    }, 100)
  }

  function locate(i) {
    cursor = i
    if (i === null) text('location', '24 × 16')
    else {
      const data = map.data(),
        m = data.marks[i],
        h = data.columns[i] & 15
      text(
        'location',
        (i % w) +
          1 +
          ', ' +
          (Math.floor(i / w) + 1) +
          ' · ' +
          (m ? tr(ruin[m]) : h ? tr(ground[data.columns[i] >> 4]) + ' ' + h : tr('Water|Вода')),
      )
    }
  }
  function cell(x, z) {
    if (x < 0 || x >= w || z < 0 || z >= d) return
    let changed = false
    try {
      if (marks.includes(tool)) {
        changed = map.place(x, z, tool)
        if (!changed && !map.data().columns[x + z * w])
          note(tr('Put objects on land.|Ставь объекты на суше.'), true)
      } else {
        for (let row = Math.max(0, z - radius); row <= Math.min(d - 1, z + radius); row++)
          for (let col = Math.max(0, x - radius); col <= Math.min(w - 1, x + radius); col++) {
            changed =
              map.paint(
                col,
                row,
                tool === 'erase' ? 0 : height,
                tool === 'erase' ? 'grass' : tool,
              ) || changed
          }
      }
      if (changed) {
        if (!touched) invalidate()
        touched = true
      }
    } catch {
      note(tr('A map can hold 64 pieces.|На карте помещается 64 объекта.'), true)
    }
  }
  function at(e) {
    const b = board.getBoundingClientRect()
    const x = Math.floor(((e.clientX - b.left) / b.width) * w)
    const z = Math.floor(((e.clientY - b.top) / b.height) * d)
    return x >= 0 && x < w && z >= 0 && z < d ? z * w + x : null
  }
  function sweep(i) {
    if (i === null || cursor === i) return
    const from = cursor ?? i
    const x = from % w,
      z = Math.floor(from / w),
      dx = (i % w) - x,
      dz = Math.floor(i / w) - z
    const n = Math.max(Math.abs(dx), Math.abs(dz), 1)
    if (!marks.includes(tool))
      for (let j = 1; j <= n; j++) cell(Math.round(x + (dx * j) / n), Math.round(z + (dz * j) / n))
    locate(i)
    redraw()
  }
  function commit() {
    if (touched) checkpoint(first)
    first = null
    const needed = touched
    touched = false
    if (needed) refresh()
    else redraw()
  }
  board.onpointerdown = e => {
    if (pointer !== null || e.button !== 0 || !e.isPrimary) return
    const i = at(e)
    if (i === null) return
    pointer = e.pointerId
    board.setPointerCapture(pointer)
    if (panning) {
      hand = { x: e.clientX, y: e.clientY, u: $('box').scrollLeft, v: $('box').scrollTop }
      return
    }
    first = map.data()
    board.focus({ preventScroll: true })
    cell(i % w, Math.floor(i / w))
    locate(i)
    redraw()
  }
  board.onpointermove = e => {
    if (hand && pointer === e.pointerId) {
      $('box').scrollLeft = hand.u + hand.x - e.clientX
      $('box').scrollTop = hand.v + hand.y - e.clientY
      return
    }
    if (panning) return
    if (pointer === e.pointerId) sweep(at(e))
    else if (pointer === null) {
      locate(at(e))
      redraw()
    }
  }
  board.onpointerleave = () => {
    if (pointer === null) {
      locate(null)
      redraw()
    }
  }
  board.onpointerup =
    board.onpointercancel =
    board.onlostpointercapture =
      e => {
        if (pointer !== e.pointerId) return
        if (hand) {
          pointer = hand = null
          return
        }
        if (e.type === 'pointerup') sweep(at(e))
        pointer = null
        if (e.pointerType === 'touch') locate(null)
        commit()
      }
  board.onkeydown = e => {
    if (pointer !== null) return
    const i = cursor ?? 7 * w + 11
    let x = i % w,
      z = Math.floor(i / w)
    if (e.key === 'ArrowRight') x = Math.min(w - 1, x + 1)
    else if (e.key === 'ArrowLeft') x = Math.max(0, x - 1)
    else if (e.key === 'ArrowDown') z = Math.min(d - 1, z + 1)
    else if (e.key === 'ArrowUp') z = Math.max(0, z - 1)
    else if (e.key === ' ' || e.key === 'Enter') {
      first = map.data()
      cell(x, z)
      commit()
    } else return
    e.preventDefault()
    pan(false)
    locate(z * w + x)
    if (zoom > 1) {
      $('box').scrollLeft = ((x + 0.5) / w) * board.clientWidth - $('box').clientWidth / 2
      $('box').scrollTop = ((z + 0.5) / d) * board.clientHeight - $('box').clientHeight / 2
    }
    redraw()
  }
  board.onfocus = () => {
    if (cursor === null) {
      locate(7 * w + 11)
      redraw()
    }
  }
  $('location').setAttribute('aria-live', 'polite')
  modal.addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT' || (!e.ctrlKey && !e.metaKey)) return
    if (e.code === 'KeyZ') {
      e.preventDefault()
      $(e.shiftKey ? 'redo' : 'undo').click()
    }
    if (e.code === 'KeyS') {
      e.preventDefault()
      $('export').click()
    }
  })
  $('preview').onpointerdown = e => {
    if (!preview || !e.isPrimary || e.button !== 0) return
    orbit = e
    $('preview').setPointerCapture(e.pointerId)
  }
  $('preview').onpointermove = e => {
    if (e.pointerId !== orbit?.pointerId) return
    preview.orbit(e.clientX - orbit.clientX, e.clientY - orbit.clientY)
    orbit = e
    showModel()
  }
  $('preview').onlostpointercapture = () => {
    orbit = null
  }
  $('undo').onclick = () => history(undo, redo)
  $('redo').onclick = () => history(redo, undo)
  $('name').onchange = () => {
    const old = map.data()
    try {
      map.setName($('name').value.trim())
      if (old.name === map.name) return
      checkpoint(old)
      refresh()
    } catch {
      tools()
      note(tr('Choose a name up to 48 characters.|Дай карте имя до 48 знаков.'), true)
    }
  }
  $('light').onchange = () => {
    const old = map.data()
    map.setTheme($('light').value)
    checkpoint(old)
    refresh()
  }
  presets.onchange = () => replace(chartExample(presets.value), presets.value)
  $('h').oninput = e => {
    height = Number(e.target.value)
    text('height', height)
    choose(tool)
  }
  $('size').onchange = e => {
    radius = Number(e.target.value)
    redraw()
  }
  $('import').onclick = () => $('file').click()
  $('file').onchange = async e => {
    const f = e.target.files[0]
    e.target.value = ''
    if (!f) return
    try {
      if (f.size > 32768) throw Error()
      const next = new TileMap(await f.text())
      if (!dead) replace(next)
    } catch {
      note(
        tr('Choose a tile map saved with Save map.|Выбери JSON из кнопки «Сохранить карту».'),
        true,
      )
    }
  }
  $('export').onclick = () =>
    save(JSON.stringify(map.data(), null, 2) + '\n', 'chart.tiles.json', 'application/json')
  $('source').onclick = () => save(map.program(), 'chart.vey', 'text/plain')
  $('tape').onclick = () => {
    if (report?.replay)
      save(JSON.stringify(report.replay, null, 2) + '\n', 'route.json', 'application/json')
  }
  async function apply(watch) {
    try {
      if (watch && report?.status !== 'won') return
      const scene = map.stage()
      const opened = watch
        ? await api.openReplay(scene, expandInputs(report.replay.commands), report.replay.state)
        : await api.open(scene)
      if (!opened) return
      persist()
      modal.close()
    } catch (e) {
      note(api.errorText(e), true)
    }
  }
  $('play').onclick = () => apply(true)
  $('open').onclick = () => apply(false)
  $('close').onclick = () => modal.close()
  const resize = new ResizeObserver(() => {
    redraw()
    showModel()
  })
  modal.onclose = () => {
    dead = true
    resize.disconnect()
    clearTimeout(timeout)
    clearTimeout(job)
    worker?.terminate()
    preview?.dispose()
    stage?.dispose()
    modal.remove()
  }
  tools()
  locate(null)
  choose(tool)
  modal.showModal()
  resize.observe(board)
  resize.observe($('preview'))
  refresh()
}
