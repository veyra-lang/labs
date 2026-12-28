import { instantiate, prepareFlow } from '../../src/index.mjs'

const examples = __TEN__
const guide = document.querySelector('.ten')
const ru = guide.lang === 'ru'
const t = (a, b) => (ru ? b : a)
const num = (n, k = 4) => n.toLocaleString(ru ? 'ru-RU' : 'en-US', { maximumFractionDigits: k })
const style = {
  paper: '#faf8ee',
  green: '#116450',
  orange: '#cf471e',
  ink: '#1a2420',
  grid: '#d8dacd',
}
const selector = document.getElementById('ten-select')
const language = document.getElementById('ten-lang')
let job,
  generation = 0
function vmFor(binary) {
  return instantiate(Uint8Array.from(atob(binary), c => c.charCodeAt(0)))
}
function verify(vm) {
  const failed = []
  for (const item of vm.manifest.tests) {
    try {
      instantiate(vm.module).call(item.name)
    } catch (error) {
      failed.push({ item, error })
    }
  }
  return failed
}
function element(host, tag, label, cls = '') {
  const node = document.createElement(tag)
  node.className = cls
  if (label != null) node.textContent = label
  host.append(node)
  return node
}
function chart(host, h = 216) {
  const canvas = element(host, 'canvas')
  canvas.width = 1440
  canvas.height = h * 2
  const p = canvas.getContext('2d')
  p.scale(2, 2)
  p.fillStyle = style.paper
  p.fillRect(0, 0, 720, h)
  return p
}
function plot(p, series, x, y, w, h, lo, hi, colour) {
  const value = n => y + (h * (hi - n)) / (hi - lo)
  p.lineWidth = 1
  p.strokeStyle = style.grid
  for (const n of [lo, 0, hi]) {
    p.beginPath()
    p.moveTo(x, value(n))
    p.lineTo(x + w, value(n))
    p.stroke()
  }
  p.strokeStyle = colour
  p.lineJoin = 'round'
  p.lineWidth = 2.9
  p.beginPath()
  series.forEach((v, i) => p.lineTo(x + (i * w) / (series.length - 1), value(v)))
  p.stroke()
}
function grid(host, count, cls, content) {
  const box = element(host, 'div', null, 'ten-grid ' + cls)
  for (let i = 0; i < count; i++) content(box, i)
}
function heatmap(host, series, cols, rows, peak) {
  const p = chart(host, 268)
  for (let row = 0; row < rows; row++)
    for (let col = 0; col < cols; col++) {
      const value = series[row * cols + col]
      const alpha = Math.min(1, Math.sqrt(Math.abs(value) * 2))
      p.fillStyle = value > 0 ? 'rgba(0,113,88,' + alpha + ')' : 'rgba(211,67,23,' + alpha + ')'
      p.fillRect(
        14 + col * (692 / cols),
        10 + (row * 187) / rows,
        Math.ceil(692 / cols),
        Math.ceil(187 / rows),
      )
    }
  plot(p, peak, 14, 210, 692, 46, 0, 0.7, style.ink)
}
function elevation(host, a) {
  const p = chart(host, 295)
  p.fillStyle = '#192e36'
  p.fillRect(0, 0, 720, 295)
  const polygon = (points, ink) => {
    p.fillStyle = ink
    p.beginPath()
    for (const [x, y] of points) p.lineTo(x, y)
    p.closePath()
    p.fill()
  }
  for (let z = 0; z < 32; z++) {
    for (let x = 0; x < 32; x++) {
      const h = a[x + 32 * z],
        px = 360 + (x - z) * 8,
        py = 75 + (x + z) * 3.12 - h * 7
      const stone = h === 8
      const below = 8 - h
      polygon(
        [
          [px - 8, py],
          [px, py + 3.3],
          [px, py + 4 + h * 7],
          [px - 8, py + h * 7],
        ],
        stone ? '#8a654d' : '#505c5f',
      )
      polygon(
        [
          [px + 8, py],
          [px, py + 3.3],
          [px, py + 4 + h * 7],
          [px + 8, py + h * 7],
        ],
        stone ? '#573f31' : '#323d43',
      )
      polygon(
        [
          [px - 8.3, py],
          [px, py - 3.42],
          [px + 8.3, py],
          [px, py + 3.42],
        ],
        stone
          ? 'hsl(84 38% ' + (54 + ((x * 13 + z * 79) % 5)) + '%)'
          : 'hsl(27 55% ' + (82 - 7 * below) + '%)',
      )
    }
  }
}
function section(host, vm) {
  const p = chart(host, 302)
  p.fillStyle = '#123238'
  p.fillRect(0, 0, 720, 302)
  const cells = vm.arrays.Reef_cells
  for (let y = 0; y < 32; y++)
    for (let x = 0; x < 48; x++) {
      let id = cells[x + 48 * (16 + y * 32)]
      if (!id) continue
      p.fillStyle = id === 2 ? '#bbd574' : y % 4 === 0 ? '#d69450' : '#f6c587'
      p.fillRect(140 + x * 9.3, 297 - (y + 1) * 9.3, 9.5, 9.5)
    }
  p.fillStyle = '#fbf6db'
  p.beginPath()
  p.arc(140 + 23.5 * 9.3, 297 - 10.5 * 9.3, 5, 0, 2 * Math.PI)
  p.fill()
}
function timings(art, results, vm, base) {
  const status = element(art, 'p', '', 'ten-selected')
  const board = element(art, 'div', null, 'jump-table')
  const change = (b, x, y) => {
    const press = base - 4 + x,
      release = base + 1 + y
    const safe = vm.call('clears', press, release)
    board.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed', 'false')
    b.setAttribute('aria-pressed', 'true')
    status.textContent =
      t('Press ', 'Нажатие ') +
      press +
      t(' · release ', ' · отпускание ') +
      release +
      ' · ' +
      (safe ? t('landed', 'долетел') : t('missed', 'упал'))
  }
  element(board, 'span', '')
  for (let i = 0; i < 9; i++) element(board, 'span', base - 4 + i)
  for (let y = 0; y < 9; y++) {
    element(board, 'span', base + 1 + y)
    for (let x = 0; x < 9; x++) {
      const safe = results[9 * y + x]
      const b = element(board, 'button', safe ? '✓' : '×', safe ? 'won' : 'lost')
      b.type = 'button'
      b.setAttribute(
        'aria-label',
        t('Press ', 'Нажатие ') +
          (base - 4 + x) +
          t(', release ', ', отпускание ') +
          (base + 1 + y) +
          (safe ? t(', landed', ', долетел') : t(', missed', ', упал')),
      )
      b.setAttribute('aria-pressed', 'false')
      b.onclick = () => change(b, x, y)
      if (y === 4 && x === 4) change(b, x, y)
    }
  }
}
function values(host, selected, series) {
  const line = element(host, 'div', null, 'ten-box-list')
  for (let i = 0; i < series.length; i++) {
    const [label, value] = series[i]
    const box = element(line, 'div', null, i === selected ? 'on' : '')
    element(box, 'small', label)
    element(box, 'b', value)
  }
}
function cursor(host, canvas, count, describe, vertical = false) {
  const label = element(host, 'label', null, 'ten-probe')
  const readout = element(label, 'span')
  const slider = element(label, 'input')
  slider.type = 'range'
  slider.min = '1'
  slider.max = String(count)
  slider.value = String(Math.ceil(count * 0.38))
  const line = element(host, 'div', null, 'ten-marker')
  line.hidden = true
  function move() {
    const n = Number(slider.value) - 1
    readout.textContent = t('Step ', 'Шаг ') + (n + 1) + ' · ' + describe(n)
    const v = n / (count - 1)
    if (vertical) {
      line.style.marginTop = (10 + 187 * v) / 7.2 + '%'
      line.classList.add('vertical')
    } else line.style.left = (14 + 692 * v) / 7.2 + '%'
    line.hidden = false
  }
  slider.oninput = move
  canvas.onpointermove = canvas.onclick = ev => {
    const b = canvas.getBoundingClientRect()
    const f = vertical
      ? (((ev.clientY - b.top) / b.height) * 268 - 10) / 187
      : (((ev.clientX - b.left) / b.width) * 720 - 14) / 692
    slider.value = String(1 + Math.round((count - 1) * f))
    move()
  }
  canvas.style.cursor = 'crosshair'
  move()
}
function render(host, key, vm, value, index, params) {
  const a = vm.arrays,
    e = vm.exports
  switch (key) {
    case 'flight': {
      const p = chart(host)
      const n = s => Array.from(s).filter(y => Math.abs(y) < 1).length
      const m = Math.max(...Array.from(a['trial.replay'], Math.abs), 2)
      plot(p, a['trial.replay'], 14, 16, 692, 180, -m, m, style.orange)
      plot(p, a['trial.pilot'], 14, 16, 692, 180, -m, m, style.green)
      cursor(
        host,
        p.canvas,
        96,
        i =>
          t('Controller ', 'Пилот ') +
          num(a['trial.pilot'][i], 2) +
          t(' · Replay ', ' · Повтор ') +
          num(a['trial.replay'][i], 2),
      )
      return (
        t('Green · controller ', 'Зелёный · контроллер ') +
        value +
        '/96. ' +
        t('Orange · replay ', 'Оранжевый · повтор ') +
        n(a['trial.replay']) +
        '/96.'
      )
    }
    case 'damping':
      heatmap(host, a.history, 48, 40, a.peak)
      cursor(
        host,
        host.querySelector('canvas'),
        40,
        i => t('Peak ', 'Отклонение ') + num(a.peak[i], 4),
        true,
      )
      return (
        t('Final peak ', 'Отклонение в конце ') +
        num(value) +
        t(
          '. Green is positive, orange negative.',
          '. Зелёный цвет означает подъём, оранжевый — спад.',
        )
      )
    case 'quarry':
      elevation(host, a.surface)
      return (
        t('Removed ', 'Удалено ') +
        value +
        t(' blocks. Rebuilt ', ' блоков. Обновлено ') +
        e.rebuilt.value +
        t(' of 32 chunks. New faces ', ' из 32 участков. Граней ') +
        e.quads.value +
        '.'
      )
    case 'arch': {
      section(host, vm)
      const clear = !e.Reef_ray(23, 10, 0, 0, 0, 1, 32)
      const roof = e.Reef_ray(23, 10, 16, 0, 1, 0, 32)
      if (!clear || !roof) throw Error('Ray checks failed')
      return (
        num(value) +
        t(
          ' triangles. Section at z = 16. The dot lies in the clear passage.',
          ' треугольников. Срез на z = 16. Точка находится в свободном проходе.',
        )
      )
    }
    case 'wire':
      grid(host, 20, 'packets', (row, i) => {
        const absent = i === 19 && index === 0
        element(
          row,
          'span',
          absent ? '––' : a.Move_bytes[i].toString(16).padStart(2, '0'),
          absent ? 'omitted' : '',
        )
      })
      return (
        (e.accepted.value
          ? t('20 bytes accepted', 'Все 20 байтов приняты')
          : t('19 of 20 bytes, update rejected', 'Пришло 19 байтов из 20. Обновление отклонено')) +
        t('. Move ', '. Ход ') +
        value +
        ' · x = ' +
        num(e.Move_x.value) +
        ', y = ' +
        num(e.Move_y.value) +
        '.'
      )
    case 'samples': {
      const points = [-35, 0, 1, 254, 255, 256]
      values(
        host,
        index ? 5 : 0,
        points.map(p => [p, e.clampByte(p)]),
      )
      return (
        t('768 trials passed. main returned ', 'Все 768 испытаний пройдены. main вернула ') +
        value +
        '.'
      )
    }
    case 'jump':
      timings(host, a.results, vm, params[0] ?? 16)
      return (
        t('Successful jumps ', 'Успешные прыжки ') +
        value +
        t(
          ' out of 81. Columns change the press. Rows change the release.',
          ' из 81. По горизонтали меняется нажатие, по вертикали — отпускание.',
        )
      )
    case 'replay':
      grid(host, 12, 'ticks', (row, i) => {
        const step = element(row, 'div', null, a.trace[i] > (a.trace[i - 1] ?? 0) ? 'down' : '')
        element(step, 'small', i + 1)
        element(step, 'b', a.trace[i])
      })
      return (
        (value
          ? t('Missed gate at tick ', 'Пропуск на такте ') + value
          : t('Both gates passed', 'Пройдены оба рубежа')) +
        t('. Steps taken ', '. Сделано шагов ') +
        a.trace[11] +
        '.'
      )
  }
}
async function run(article, index) {
  job?.abort()
  const cancel = (job = new AbortController())
  const runId = ++generation
  const key = article.dataset.key
  const spec = examples[key]
  const art = article.querySelector('.ten-art')
  const result = article.querySelector('.ten-results')
  const controls = article.querySelectorAll('button[data-option]')
  controls.forEach((b, i) => b.setAttribute('aria-pressed', String(i === index)))
  result.textContent = t('Running…', 'Запускаю…')
  result.dataset.state = 'running'
  art.replaceChildren()
  try {
    const vm = vmFor(spec.binary)
    if (verify(vm).length) throw Error('A built-in test failed')
    const params = spec.variants[index] ?? []
    const value = vm.call('main', ...params)
    let caption
    if (key === 'tickets') {
      const claim = vmFor(index ? spec.preserved : spec.changed)
      const failures = verify(claim)
      const total = claim.call('main')
      if (failures.length !== (index ? 2 : 0)) throw Error('Unexpected review result.')
      values(art, index ? 1 : 0, [
        [t('Proposed', 'Предложено'), total],
        [t('Required', 'Требуется'), value],
      ])
      caption = index
        ? t(
            'Rejected. Two original tests catch the change.',
            'Правка отклонена. Оба исходных теста ловят ошибку.',
          )
        : t(
            'The new test passes with the wrong answer.',
            'Новый тест проходит с ошибочным ответом.',
          )
    } else if (key === 'lamps') {
      const backend = ['wasm', 'workers', 'webgpu'][index]
      const sample = vmFor(spec.binary)
      sample.call('reset')
      const start = performance.now()
      const op = await prepareFlow(sample, 'frame', { backend, workers: 3, signal: cancel.signal })
      try {
        const setup = performance.now() - start
        const work = await op.run()
        if (runId !== generation) return
        const ref = vm.arrays['lamp.brightness']
        const actual = sample.arrays['lamp.brightness']
        let error = 0
        for (let i = 0; i < actual.length; i++)
          error = Math.max(error, Math.abs(actual[i] - ref[i]))
        if (!(error <= 1e-5)) throw Error('Maximum difference ' + error)
        const p = chart(art, 185)
        p.fillStyle = '#182627'
        p.fillRect(0, 0, 720, 185)
        for (let i = 0; i < 100; i++) {
          const power = actual[Math.floor((i * (actual.length - 1)) / 99)] * 5.2
          p.fillStyle = `rgba(255,201,110,${0.1 + 0.9 * power})`
          p.fillRect(12 + i * 7, 171 - 154 * power, 5, 154 * power)
        }
        caption =
          num(actual.length) +
          t(' values checked. Last ', ' значений сверено. Последнее ') +
          num(actual.at(-1), 5) +
          t('. Setup ', '. Подготовка ') +
          num(setup, 2) +
          t(' ms. Run ', ' мс. Проход ') +
          num(work.milliseconds, 2) +
          t(' ms including transfers.', ' мс вместе с передачей данных.')
      } finally {
        op.dispose()
      }
    } else caption = render(art, key, vm, value, index, params)
    if (runId !== generation) return
    result.textContent = caption
    result.dataset.state = 'ready'
  } catch (error) {
    if (runId !== generation || cancel.signal.aborted) return
    result.textContent =
      key === 'lamps' &&
      index === 2 &&
      /adapter|WebGPU not available|unavailable/i.test(error.message)
        ? t(
            'WebGPU is unavailable here. Choose one thread or three workers to compare results.',
            'Браузер не дал доступ к WebGPU. Сравнить результаты можно в одном и трёх потоках.',
          )
        : t('This run could not finish. ', 'Не удалось выполнить этот запуск. ') + error.message
    result.dataset.state = 'error'
  }
}
const articles = [...document.querySelectorAll('[data-key].ten-program')]
function choose() {
  const target = articles.find(el => el.dataset.key === location.hash.slice(1)) || articles[0]
  for (const el of articles) el.hidden = el !== target
  for (const link of document.querySelectorAll('[data-link]')) {
    if (link.dataset.link === target.dataset.key) link.setAttribute('aria-current', 'page')
    else link.removeAttribute('aria-current')
  }
  selector.value = target.dataset.key
  language.hash = target.dataset.key
  if (location.hash) {
    const top = guide.querySelector(innerWidth <= 840 ? '.ten-picker' : '.ten-layout')
    top.scrollIntoView({ block: 'start' })
  }
  run(target, 0)
}
selector.onchange = () => {
  location.hash = selector.value
}
guide.addEventListener('click', event => {
  const source = event.target.closest('button[data-entire]')
  if (source) {
    const row = source.closest('.ten-program').querySelector('.ten-file')
    row.focus({ preventScroll: true })
    row.scrollIntoView({ block: 'start' })
    return
  }
  const b = event.target.closest('button[data-option]')
  if (b) run(b.closest('.ten-program'), +b.dataset.option)
})
window.addEventListener('hashchange', choose)
choose()
