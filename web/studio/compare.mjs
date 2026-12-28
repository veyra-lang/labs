import { pathsFor, paintPath, nearestTick } from './path-comparison.mjs'
import { comparisonState } from '../../packages/engine/compare.mjs'
const node = (tag, text, klass) => {
  const el = document.createElement(tag)
  if (text !== undefined) el.textContent = text
  if (klass) el.className = klass
  return el
}
const action = (text, handler, id) => {
  const button = node('button', text)
  button.type = 'button'
  button.onclick = handler
  if (id) button.id = id
  return button
}
const number = v =>
  Object.is(v, -0) ? '−0' : Number.isInteger(v) ? String(v) : String(+v.toPrecision(8))
const display = (track, v) => (track.type === 'boolean' ? String(!!v) : number(v))
const readable = (key, tr) =>
  ({
    score: tr('Score|Очки'),
    playerX: tr('Horizontal position|Положение по X'),
    playerY: tr('Height|Высота'),
    playerZ: tr('Depth|Глубина'),
    lights: tr('Lights|Огоньки'),
    jumps: tr('Jumps|Прыжки'),
    won: tr('Won|Победа'),
    falls: tr('Falls|Падения'),
    vy: tr('Vertical speed|Скорость по Y'),
    grounded: tr('On the ground|На земле'),
  })[key] ?? key

export function plot(canvas, track, index, first) {
  const pixelRatio = Math.min(3, window.devicePixelRatio || 1)
  const width = canvas.clientWidth,
    height = canvas.clientHeight
  const w = Math.round(width * pixelRatio),
    h = Math.round(height * pixelRatio)
  if (!w || !h) return
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w
    canvas.height = h
  }
  const ctx = canvas.getContext('2d')
  ctx.setTransform(w / width, 0, 0, h / height, 0, 0)
  ctx.clearRect(0, 0, width, height)
  const { before, after } = track
  const last = Math.max(1, before.length - 1)
  const px = i => 8 + ((width - 16) * i) / last
  const extent = Math.max(Math.abs(track.top), Math.abs(track.base), 1)
  const scale = track.top / extent - track.base / extent
  const py = v =>
    scale > 0
      ? height - 20 - ((v / extent - track.base / extent) / scale) * (height - 40)
      : height / 2
  ctx.lineWidth = 1
  for (let i = 0; i < 5; i++) {
    const y = 20 + ((height - 40) * i) / 4
    ctx.strokeStyle = '#363e45'
    ctx.beginPath()
    ctx.moveTo(8, y)
    ctx.lineTo(width - 8, y)
    ctx.stroke()
  }
  ctx.font = '11px ui-monospace,monospace'
  ctx.fillStyle = '#b9c5cb'
  ctx.fillText(number(track.top), 8, 13)
  if (track.top !== track.base) ctx.fillText(number(track.base), 8, height - 5)
  if (first != null) {
    ctx.strokeStyle = '#ebbc72'
    ctx.beginPath()
    ctx.moveTo(px(first), 7)
    ctx.lineTo(px(first), height - 7)
    ctx.stroke()
  }
  for (const [values, color, dash] of [
    [before, '#91dfd1', []],
    [after, '#ff9b72', [6, 3]],
  ]) {
    ctx.setLineDash(dash)
    ctx.strokeStyle = color
    ctx.lineWidth = 2
    ctx.beginPath()
    for (let i = 0; i < values.length; i++) {
      const x = px(i)
      // Preserve step discontinuities. No interpolation between ticks.
      if (i) ctx.lineTo(x, py(values[i - 1]))
      ctx.lineTo(x, py(values[i]))
    }
    ctx.stroke()
  }
  ctx.setLineDash([])
  ctx.strokeStyle = '#fff9'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(px(index), 0)
  ctx.lineTo(px(index), height)
  ctx.stroke()
  for (const [values, color, r] of [
    [before, '#91dfd1', 6],
    [after, '#ff9b72', 3],
  ]) {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(px(index), py(values[index]), r, 0, 2 * Math.PI)
    ctx.fill()
  }
}

function showReport(root, report, options) {
  const { tr, hz, commands, label, makeTest, save } = options
  const changed = report.first !== null
  const heading = node(
    'h3',
    changed
      ? tr('First change at tick |Первое отличие на шаге ') + report.first
      : tr('All observed values match|Все наблюдаемые значения совпадают'),
  )
  heading.id = 'firstChange'
  const note = node(
    'p',
    label +
      ' · ' +
      commands.length +
      tr(' ticks · | шагов · ') +
      report.tracks.length +
      tr(' fields · | полей · ') +
      report.count +
      tr(' states differ| отличающихся состояний'),
  )
  const sorted = [...report.tracks].sort((a, b) => (a.first ?? Infinity) - (b.first ?? Infinity))
  let track = sorted.find(r => r.count) ?? sorted.find(r => r.key === 'score') ?? sorted[0]
  let tick = report.first ?? report.ticks
  const toolbar = node('div', undefined, 'take-tools')
  const rows = node('select')
  rows.id = 'changeField'
  rows.setAttribute('aria-label', tr('Value to compare|Значение для сравнения'))
  for (const item of sorted) {
    const option = node('option', readable(item.key, tr) + (item.count ? ' · ' + item.count : ''))
    option.value = item.key
    rows.append(option)
    item.top = -Infinity
    item.base = Infinity
    for (const a of [item.before, item.after])
      for (const v of a) {
        item.top = Math.max(item.top, v)
        item.base = Math.min(item.base, v)
      }
  }
  rows.value = track.key
  const paths = pathsFor(report, options.before, tr)
  const routes = new Map()
  let route
  for (const [i, path] of paths.entries()) {
    const option = node('option', tr('Route · |Маршрут · ') + path.name)
    option.value = '@route-' + i
    rows.append(option)
    routes.set(option.value, path)
  }
  const chart = node('canvas')
  chart.id = 'comparePlot'
  chart.setAttribute('aria-hidden', 'true')
  const seek = node('input')
  seek.type = 'range'
  seek.id = 'compareSeek'
  seek.min = '0'
  seek.max = String(report.ticks)
  seek.setAttribute('aria-label', tr('Playback tick|Шаг записи'))
  const at = node('output')
  at.setAttribute('for', 'compareSeek')
  const readout = node('div', undefined, 'take-readout')
  const a = node('strong'),
    b = node('strong')
  const before = node('div', tr('Original|Исходная игра'))
  const after = node('div', tr('With edits|С правками'))
  before.append(a)
  after.append(b)
  readout.append(before, after)
  const first = action(tr('First change|К началу отличий'), () => jump(report.first), 'goFirst')
  first.disabled = !changed
  const previous = action(tr('Previous tick|Шаг назад'), () => jump(tick - 1), 'priorTick')
  const next = action(tr('Next tick|Шаг вперёд'), () => jump(tick + 1), 'nextTick')
  const status = node('p')
  status.setAttribute('role', 'status')
  const branch = action(
    tr('Save test for this tick|Сохранить тест шага'),
    () => {
      try {
        const baseline = comparisonState(report, 'before', tick)
        const body = makeTest(commands.slice(0, tick), baseline, track.key)
        save(body, 'compare-' + tick + '.vey', 'text/plain')
        status.textContent = tr(
          'The test runs the edited source with the original expectation.|Тест запускает изменённый код и проверяет исходный результат.',
        )
      } catch (error) {
        status.textContent = String(error)
      }
    },
    'takeTest',
  )
  branch.className = 'primary'
  const read = node('div', undefined, 'take-tools')
  const delta = node('p', undefined, 'take-delta')
  const rootList = node('div', undefined, 'take-list')
  const buttons = sorted
    .filter(t => t.count)
    .map(t => {
      const button = action(t.key + ' · ' + t.first, () => {
        select(t)
        jump(t.first)
      })
      button.setAttribute(
        'aria-label',
        t.key + tr(', first change at tick |, первое отличие на шаге ') + t.first,
      )
      rootList.append(button)
      return { button, t }
    })
  const repaint = () =>
    route ? paintPath(chart, route, tick, options.before) : plot(chart, track, tick, track.first)
  const observe = new ResizeObserver(repaint)
  function jump(i) {
    tick = Math.min(report.ticks, Math.max(0, i))
    seek.value = String(tick)
    at.value =
      tr('Tick |Шаг ') + tick + ' / ' + report.ticks + ' · ' + (tick / hz).toFixed(3) + tr(' s| с')
    previous.disabled = !tick
    next.disabled = tick === report.ticks
    a.textContent = display(track, track.before[tick])
    b.textContent = display(track, track.after[tick])
    const equal = Object.is(track.before[tick], track.after[tick])
    delta.textContent =
      track.key +
      ' · ' +
      (equal ? tr('Equal|Совпадают') : tr('Different|Отличаются')) +
      ' · ' +
      (track.count
        ? tr('First difference at |Первое отличие на шаге ') + track.first
        : tr('Matches throughout|Совпадение на всех шагах'))
    if (route) {
      const xy = side =>
        [route.x[side][tick], route.y[side][tick]].map(v => String(+v.toFixed(2))).join(', ')
      a.textContent = xy('before')
      b.textContent = xy('after')
      const at =
        route.first === null
          ? tr('The paths match.|Маршруты совпали.')
          : tr('First difference at tick |Первое отличие на шаге ') + route.first + '.'
      delta.textContent =
        at +
        ' ' +
        tr(
          'Select a point to see its tick. The faint line shows the rest of the run.|Нажми на точку, чтобы перейти к этому шагу. Бледный след показывает продолжение пути.',
        )
    }
    branch.disabled = !tick && report.first !== 0
    status.textContent = ''
    for (const { t, button } of buttons) button.setAttribute('aria-pressed', String(t === track))
    repaint()
  }
  function select(selection) {
    if (!selection) return
    track = selection
    route = null
    chart.classList.remove('route')
    rows.value = track.key
  }
  rows.onchange = () => {
    if (routes.has(rows.value)) {
      route = routes.get(rows.value)
      track = route.x.first === route.first ? route.x : route.y
      chart.classList.add('route')
      jump(route.first ?? tick)
      return
    }
    select(sorted.find(t => t.key === rows.value))
    jump(track.first ?? tick)
  }
  seek.oninput = () => jump(Number(seek.value))
  const move = e => {
    if (route) {
      jump(nearestTick(chart, route, e, options.before, tick))
      return
    }
    const rect = chart.getBoundingClientRect()
    jump(Math.round((report.ticks * (e.clientX - rect.x - 8)) / Math.max(1, rect.width - 16)))
  }
  chart.onpointerdown = e => {
    if (e.button === 0) {
      chart.setPointerCapture(e.pointerId)
      move(e)
    }
  }
  chart.onpointermove = e => {
    if (chart.hasPointerCapture(e.pointerId)) move(e)
  }
  toolbar.append(rows, at)
  read.append(previous, first, next)
  const tail = node('div', undefined, 'take-tools')
  const state = node(
    'small',
    tr(
      'The test runs your edits and expects the original result. A deliberate change may fail it.|Тест запускает изменённую игру с исходными ожиданиями. Осознанная правка может изменить результат.',
    ),
  )
  tail.append(branch, state)
  root.replaceChildren(heading, note, toolbar, readout, chart, seek, delta, read)
  if (buttons.length)
    root.append(
      node('h4', tr('Fields and the tick of their first change|Поля и первый шаг изменения')),
      rootList,
    )
  if (report.stopA !== report.stopB)
    root.append(
      node(
        'p',
        tr(
          'One run ended earlier. Its last values stay on the chart.|Одна игра закончилась раньше. На графике остались её последние значения.',
        ),
      ),
    )
  root.append(tail, status)
  jump(tick)
  observe.observe(chart)
  return () => observe.disconnect()
}

export function inspectTake(options) {
  const { tr, workerSource, commands, before, after } = options
  const popup = node('dialog', undefined, 'take-dialog')
  popup.id = 'takeDialog'
  popup.setAttribute('aria-labelledby', 'takeHeading')
  const name = node('h2', tr('Same input, two versions|Одни нажатия, две версии'))
  name.id = 'takeHeading'
  const top = node('div', undefined, 'heading')
  top.append(
    name,
    action(tr('Close|Закрыть'), () => popup.close(), 'closeTake'),
  )
  const body = node('div', undefined, 'take-inner')
  const note = node(
    'p',
    tr('Replaying both versions from the beginning…|Воспроизвожу обе версии с начала…'),
  )
  note.setAttribute('role', 'status')
  body.append(note)
  popup.append(top, body)
  document.body.append(popup)
  popup.showModal()
  let worker, source, cancel, unmount
  const release = () => {
    clearTimeout(cancel)
    worker?.terminate()
    if (source) URL.revokeObjectURL(source)
    source = null
  }
  const fail = reason => {
    note.textContent = reason
    note.setAttribute('role', 'alert')
    release()
  }
  popup.onclose = () => {
    release()
    unmount?.()
    popup.remove()
  }
  try {
    source = URL.createObjectURL(new Blob([workerSource], { type: 'text/javascript' }))
    worker = new Worker(source)
    cancel = setTimeout(
      () =>
        fail(
          tr(
            'The comparison took longer than ten seconds. Try a shorter run.|Сравнение заняло больше десяти секунд. Выбери более короткую запись.',
          ),
        ),
      10000,
    )
    worker.onerror = event =>
      fail(event.message || tr('Could not start the comparison.|Не удалось начать сравнение.'))
    worker.onmessage = ({ data }) => {
      release()
      if (!popup.open) return
      if (data.error) fail(data.error)
      else unmount = showReport(body, data.report, options)
    }
    worker.postMessage({ commands, before, after })
  } catch (error) {
    fail(String(error))
  }
}
