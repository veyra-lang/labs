import { clamp, line, rect, txt, mono, saveCanvas, gradient, circle, download } from '../paint.mjs'
import { visual, stops } from './field.mjs'
import { configuration, compare, records, changeLabel } from './trial.mjs'

const W = 432,
  H = 216,
  allowance = 640
const ice = '#b0dee8',
  cream = '#ecf7f5',
  gold = '#ffd59b'
const initial = { speed: 0.097, nu: 0.028 }
export default async function wind(app) {
  document.body.classList.add('wind')
  const { g, a, e, tr, $ } = app
  app.$('area').setAttribute('role', 'main')
  app.localize(() => {
    app.$('area').setAttribute('aria-label', tr('Аэротруба', 'Wind tunnel'))
  })
  app.localize(() => {
    document
      .querySelector('.home')
      .setAttribute('aria-label', tr('Veyra · Галерея', 'Veyra · Gallery'))
  })
  app.localize(() => {
    $('lang').setAttribute('aria-label', tr('EN · Switch to English', 'RU · По-русски'))
  })
  const render = visual(app)
  const names = app.labels(
    ['Завихрённость', 'Скорость', 'Плотность'],
    ['Vorticity', 'Speed', 'Density'],
  )
  let kind = 0,
    mode = 0,
    view = 0,
    cells = false,
    warm,
    box,
    pointer,
    stroke,
    region,
    carry = 0,
    dirty = true
  let pair = null,
    trial = null,
    anchor = null,
    results = null,
    paused = false
  const zone = () => [e.zoneX.value, e.zoneY.value, e.zoneW.value, e.zoneH.value]
  const percent = value => Math.round((value * 100) / e.inlet.value) + '%'
  const plan = () => e.choice.value
  function part(tag, text, cls = '') {
    const node = document.createElement(tag)
    if (typeof text === 'function')
      app.localize(() => {
        node.textContent = text()
      })
    else node.textContent = text
    node.className = cls
    app.bar.append(node)
    return node
  }
  function options(id, values, change) {
    const group = part('div', '', 'segment')
    group.id = id
    const buttons = values.map((_, j) => {
      const b = app.button(
        id + j,
        () => values[j],
        () => {
          select(j)
          change(j)
        },
      )
      group.append(b)
      return b
    })
    function select(index) {
      buttons.forEach((b, j) => {
        b.classList.toggle('on', j === index)
        b.setAttribute('aria-pressed', String(j === index))
      })
    }
    select(0)
    return select
  }
  function invalidate() {
    if (trial) trial.abort()
    trial = null
    pair = null
    results = null
    dirty = true
  }
  function status() {
    meter.textContent = 'A ' + a.costs[0] + ' · B ' + a.costs[1] + ' / ' + allowance
    meter.style.setProperty('--used', (100 * a.costs[plan()]) / allowance + '%')
    copy.textContent = plan() ? 'B → A' : 'A → B'
    copy.title = tr('Скопировать в другой вариант', 'Copy into the other design')
    empty.disabled = a.costs[plan()] === 0
    run.textContent = trial
      ? tr('Остановить', 'Cancel')
      : pair
        ? tr('К рисунку', 'Back to drawing')
        : tr('Сравнить A и B', 'Compare A and B')
    csv.hidden = !pair
    if (!trial) progress.hidden = true
    result.hidden = !pair
    if (pair) {
      const corrected = pair.some(item => item.repairs > 0)
      result.textContent = corrected
        ? tr(
            'Есть сбросы ячеек. Уменьшите скорость.',
            'Cell resets occurred. Lower the inlet speed.',
          )
        : tr('B к A · средняя ', 'B vs A · mean ') +
          changeLabel(pair, 'mean') +
          tr(' · пик ', ' · peak ') +
          changeLabel(pair, 'peak')
    }
    if (paused || pair) draw()
  }
  function seedLive() {
    carry = 0
    pointer = null
    stroke = null
    region = null
    render.clear()
    if (
      kind === 0 &&
      warm &&
      Math.abs(e.inlet.value - initial.speed) < 1e-6 &&
      Math.abs(e.viscosity.value - initial.nu) < 1e-6
    ) {
      new Uint8Array(e.memory.buffer, 0, warm.length).set(warm)
      e.frame.value = 2470
      e.advance(3)
    } else e.advance(15)
    e.trace()
    dirty = true
  }
  function reset() {
    invalidate()
    e.shelter(kind)
    // B starts with a short, editable windbreak. Both plans remain legal
    // under the same allowance and the same protected-area constraints.
    e.use(1)
    for (let y = 84; y <= 128; y += 2) e.stroke(192, y, 4, true)
    e.use(0)
    e.init(kind)
    choose(0)
    seedLive()
    status()
  }
  function select(index) {
    invalidate()
    e.init(kind)
    seedLive()
    e.use(index)
    e.trace()
    choose(index)
    status()
  }
  async function measure() {
    if (trial || pair) {
      invalidate()
      status()
      return
    }
    const current = (trial = new AbortController())
    progress.hidden = false
    progress.dataset.percent = '0%'
    progress.textContent = tr('Сравнение · 0%', 'Comparing · 0%')
    status()
    const config = configuration(app.vm)
    try {
      const data = await compare(config, current.signal, n => {
        if (trial === current) {
          progress.dataset.percent = Math.round(n * 100) + '%'
          progress.textContent = tr('Сравнение · ', 'Comparing · ') + progress.dataset.percent
        }
      })
      if (trial !== current) return
      pair = data
      results = records(config, data)
    } catch {
      if (!current.signal.aborted)
        app.say(tr('Не удалось сравнить. Попробуйте ещё раз.', 'Comparison failed. Please retry.'))
    } finally {
      if (trial === current) {
        trial = null
        dirty = true
        status()
        draw()
      }
    }
  }
  part('h1', () => tr('Аэротруба', 'Wind tunnel'))
  part('p', () =>
    tr(
      'Защитите отмеченную зону. В B уже стоит преграда. У каждого варианта есть 640 ячеек.',
      'Shelter the marked area. B starts with a windbreak. Each design gets 640 cells.',
    ),
  )
  options(
    'body',
    app.labels(['Круг', 'Крыло', 'Три', 'Нет'], ['Disc', 'Wing', 'Trio', 'Clear']),
    index => {
      kind = index
      reset()
    },
  )
  options('tool', app.labels(['Кисть', 'Ластик', 'Зона'], ['Draw', 'Erase', 'Zone']), index => {
    mode = index
    invalidate()
    status()
    if (mode === 2)
      app.say(
        tr('Обведите прямоугольник на свободном участке', 'Drag a rectangle in a clear region'),
      )
  })
  const choose = options('plan', ['A', 'B'], select)
  const copy = app.button('copy-plan', 'A → B', () => {
    e.duplicate()
    select(1 - plan())
  })
  const empty = app.button(
    'clear-plan',
    () => tr('Очистить', 'Clear plan'),
    () => {
      invalidate()
      e.clearPlan()
      select(plan())
    },
  )
  $('plan').append(copy, empty)
  const meter = part('div', '', 'meter')
  function flow(speed, viscosity) {
    invalidate()
    e.fluid(speed, viscosity)
    status()
  }
  app.range(
    'speed',
    () => tr('На входе', 'Inlet speed'),
    0.035,
    0.119,
    initial.speed,
    0.001,
    value => flow(value, e.viscosity.value),
    v => v.toFixed(3),
  )
  app.range(
    'viscosity',
    () => tr('Вязкость', 'Viscosity'),
    0.014,
    0.09,
    initial.nu,
    0.002,
    value => flow(e.inlet.value, value),
    v => v.toFixed(3),
  )
  const field = app.select(
    'field',
    names.map((_, j) => [j, () => (j === 0 ? tr('Вихри', names[j]) : names[j])]),
    v => {
      view = Number(v)
      dirty = true
      draw()
    },
  )
  app.localize(() => {
    field.setAttribute('aria-label', tr('Физическая величина', 'Flow field'))
  })
  const exact = app.button(
    'cells',
    () => tr('Ячейки', 'Cells'),
    () => {
      cells = !cells
      exact.setAttribute('aria-pressed', String(cells))
      exact.classList.toggle('on', cells)
      dirty = true
      draw()
    },
  )
  exact.setAttribute('aria-pressed', 'false')
  const display = part('div', '', 'wind-display')
  display.append(field, exact)
  const run = app.button('compare', '', measure, 'action')
  const progress = part('output', '', 'comparison')
  const result = part('output', '', 'comparison')
  const save = app.button('save', 'PNG ↓', () => {
    dirty = true
    draw()
    saveCanvas(app.c, pair ? 'wind-comparison' : 'wind-tunnel')
  })
  const csv = app.button('wind-csv', 'CSV ↓', () => {
    if (results) download(results, 'wind-trials.csv', 'text/csv')
  })
  const help = app.button(
    'wind-help',
    () => tr('Условия', 'Method'),
    () => $('wind-guide').showModal(),
  )
  const files = part('div', '', 'wind-files')
  files.append(save, csv, help)
  const guide = document.createElement('dialog')
  guide.id = 'wind-guide'
  guide.setAttribute('aria-labelledby', 'wind-title')
  app.markup(
    guide,
    tr =>
      '<button id="wind-close" aria-label="' +
      tr('Закрыть', 'Close') +
      '">×</button><h2 id="wind-title">' +
      tr('Испытание двух преград', 'Compare two barriers') +
      '</h2>' +
      '<p>' +
      tr(
        'Выберите неподвижное белое препятствие. Смена формы очистит оба рисунка. Кнопкой «Зона» обведите область, которую надо защитить. Там и в трёх соседних ячейках ставить стены нельзя.',
        'Choose a fixed white body. Changing it clears both drawings. Select Zone and drag the area to shelter. Walls cannot enter the target or its three-cell margin.',
      ) +
      '</p>' +
      '<p>' +
      tr(
        'А и B получают по 640 ячеек. Ластик возвращает их в запас. Стрелка копирует рисунок в другой вариант и открывает его для правки.',
        'A and B each get 640 cells. Erasing returns them to the budget. The arrow copies a design into the other slot and opens it for editing.',
      ) +
      '</p>' +
      '<p>' +
      tr(
        'Сравнение начинает оба расчёта заново с одинаковым потоком и формой. Через 720 шагов измеряем скорость в каждой точке зоны 12 раз с интервалом 30 шагов. Выигрывает меньшая средняя скорость. Пики проверяйте отдельно. Процент на карте — отношение средней скорости в зоне к скорости на входе.',
        'The comparison restarts both runs with the same flow and fixed body. After 720 steps, we sample speed across every target cell twelve times, 30 steps apart. Lower mean speed wins. Review peak speed separately. Each map shows mean speed in the zone as a percentage of the inlet speed.',
      ) +
      '</p>' +
      '<p>' +
      tr(
        'Линии нарисованы в разрешении экрана. Переключатель «Ячейки» показывает исходную сетку 432 × 216. Вверху и внизу поток замыкается. Единицы условные.',
        'Paths use screen resolution. Cells shows the 432 × 216 simulation grid. Flow wraps vertically. Units are lattice cells per time step.',
      ) +
      '</p>',
  )
  app.extra.append(guide)
  $('wind-close').onclick = () => guide.close()
  if (typeof DecompressionStream !== 'undefined')
    try {
      const b = Uint8Array.from(atob(__WARM__), c => c.charCodeAt(0))
      warm = new Uint8Array(
        await new Response(
          new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip')),
        ).arrayBuffer(),
      )
      if (warm.length !== a['next.o'].byteOffset) warm = null
    } catch {
      warm = null
    }
  reset()

  function update(dt) {
    if (!dt || trial || pair || guide.open) return
    carry = Math.min(9, carry + dt * 387)
    const n = Math.floor(carry)
    if (!n) return
    carry -= n
    render.advance(n)
    dirty = true
  }
  function target(bounds, z) {
    const [x, y, w, h] = bounds
    g.save()
    g.lineWidth = 1.8 / app.scale
    g.strokeStyle = '#fff5a8'
    g.fillStyle = '#ffed7619'
    g.setLineDash([6 / app.scale, 4 / app.scale])
    g.fillRect(x * z, y * z, w * z, h * z)
    g.strokeRect(x * z, y * z, w * z, h * z)
    g.restore()
  }
  function compareScreen() {
    const { w, h, phone, scale } = app
    // A wide, short viewport cannot fit two full charts above one
    // another. Pair the fields and keep the shared time axis below.
    const sideBySide = !phone && scale < 0.72
    const unit = 1 / scale
    const width = sideBySide
      ? Math.min((w - 36 * unit) / 2, h * 0.82)
      : phone
        ? Math.min(w - 42, (h - 270) * 0.92)
        : Math.min(w * 0.64, h - 154)
    const margin = sideBySide ? (w - width * 2 - 12 * unit) / 2 : phone ? (w - width) / 2 : 40
    const top = sideBySide ? 29 * unit : phone ? 55 : (h - width - 58) / 2 + 18
    pair.forEach((item, i) => {
      const x = margin + (sideBySide ? i * (width + 12 * unit) : 0)
      const y = top + (sideBySide ? 0 : i * (width / 2 + 57))
      mono(
        g,
        (i ? 'B' : 'A') + '  ' + percent(item.mean) + '  ·  ' + item.mean.toFixed(4),
        x,
        y - (sideBySide ? 14 * unit : 23),
        sideBySide ? 11 * unit : phone ? 14 : 18,
        i ? gold : ice,
      )
      mono(
        g,
        tr('Пик ', 'Peak ') + item.peak.toFixed(4),
        x + width,
        sideBySide ? y + width / 2 + 13 * unit : y - 23,
        sideBySide ? 11 * unit : phone ? 12 : 15,
        cream,
        'right',
      )
      g.save()
      g.translate(x, y)
      render.paint(item.fields, width, view, cells, false)
      target(zone(), width / W)
      g.restore()
    })
    const left = sideBySide || phone ? margin : margin + width + 43,
      chartWidth = sideBySide ? w - left * 2 : phone ? width : w - left - 33
    const y = sideBySide ? top + width / 2 + 56 * unit : phone ? top + width + 116 : h * 0.38
    const chartHeight = sideBySide
      ? h - y - 28 * unit
      : phone
        ? Math.max(58, Math.min(135, h - y - 45))
        : Math.min(h * 0.29, 210)
    const max = Math.max(0.001, ...pair.flatMap(r => r.samples.map(p => p.mean))) * 1.1
    mono(
      g,
      tr('СРЕДНЯЯ СКОРОСТЬ', 'MEAN SPEED'),
      left,
      y - (sideBySide ? 15 * unit : 30),
      sideBySide ? 11 * unit : phone ? 14 : 17,
      cream,
    )
    for (let i = 0; i < 5; i++) {
      const py = y + (i * chartHeight) / 4
      line(
        g,
        [
          [left, py],
          [left + chartWidth, py],
        ],
        '#9bc5cf44',
        1,
      )
    }
    pair.forEach((item, i) => {
      const points = item.samples.map((p, j) => [
        left + (chartWidth * j) / 11,
        y + chartHeight * (1 - p.mean / max),
      ])
      const tint = i ? gold : ice
      line(g, points, tint, Math.max(2.2, 1.35 * unit))
      for (const [x, y] of points) circle(g, x, y, Math.max(2.7, 2 * unit), tint)
    })
    const axis = y + chartHeight + (sideBySide ? 14 * unit : 20)
    mono(g, '750', left, axis, Math.max(12, 10 * unit), ice)
    mono(g, '1080', left + chartWidth, axis, Math.max(12, 10 * unit), ice, 'right')
    if (!phone && !sideBySide) {
      txt(g, tr('Защищённая зона', 'Protected area'), left, y - 130, 24, cream)
      const [x0, y0, rw, rh] = zone()
      mono(g, rw + ' × ' + rh + '  ·  (' + x0 + ', ' + y0 + ')', left, y - 92, 16, ice)
      mono(
        g,
        tr('Стены  A ', 'Walls  A ') + a.costs[0] + '    B ' + a.costs[1],
        left,
        y + chartHeight + 75,
        16,
        cream,
      )
    }
  }
  function draw() {
    if (!dirty) return
    dirty = false
    const { w, h, phone, scale } = app
    rect(g, 0, 0, w, h, '#101e26')
    if (pair) {
      compareScreen()
      return
    }
    const margin = phone ? 17 : 44
    const width = phone
      ? Math.min(h - 116, (w - margin * 2) * 2)
      : Math.min(w - 2 * margin, (h - Math.max(148, 94 / scale)) * 2)
    const z = width / W
    const x0 = phone ? (w - width / 2) / 2 : (w - width) / 2
    const y0 = (h - (phone ? width : width / 2)) / 2
    box = { x: x0, y: y0, z, phone, width }
    g.save()
    g.translate(x0, y0)
    if (phone) {
      g.translate(0, width)
      g.rotate(-Math.PI * 0.5)
    }
    render.paint(a, width, view, cells, true)
    target(region || zone(), z)
    g.restore()
    for (const side of [-1, 1]) {
      const x = side === -1 ? x0 : w - x0
      for (let j = 0; j <= (phone ? W : H); j += 6)
        line(
          g,
          [
            [x, y0 + j * z],
            [x + side * (j % 36 === 0 ? 9 : 4), y0 + j * z],
          ],
          '#90adc5aa',
          1,
        )
    }
    const size = phone ? 14 : Math.max(14, 12 / scale)
    const edge = phone ? 22 : x0
    const labelGap = phone ? 28 : Math.max(28, 16 / scale)
    mono(
      g,
      (plan() ? 'B' : 'A') + '   ' + names[view].toUpperCase(),
      edge,
      y0 - labelGap,
      size,
      cream,
    )
    mono(g, 'D2Q9   432 × 216', w - edge, y0 - labelGap, size, '#9cc0cb', 'right')
    const yy = h - y0 + (phone ? 25 : Math.max(25, 16 / scale)),
      gw = phone ? 134 : Math.max(242, 90 / scale)
    const lineGap = phone ? 17 : Math.max(17, 15 / scale)
    rect(g, edge, yy - 5, gw, 7, gradient(g, edge, 0, edge + gw, 0, ...stops))
    const limits = [
      ['−.02', '0', '+.02'],
      ['0', '.085', '.17'],
      ['.95', '1', '1.05'],
    ][view]
    for (let i = 0; i < 3; i++)
      mono(
        g,
        limits[i],
        edge + gw * i * 0.5,
        yy + lineGap,
        phone ? 12 : Math.max(12, 11 / scale),
        ice,
        ['left', 'center', 'right'][i],
      )
    const average = e.measure()
    mono(
      g,
      tr('ЗОНА ', 'ZONE ') + average.toFixed(4) + '  ·  ' + percent(average),
      w - edge,
      yy - 3,
      size,
      gold,
      'right',
    )
    const note = e.repairs.value
      ? tr('Сбросов ячеек ', 'Cell resets ') + e.repairs.value
      : tr('ШАГ ', 'STEP ') + e.frame.value
    mono(
      g,
      note,
      w - edge,
      yy + lineGap,
      phone ? 12 : Math.max(12, 11 / scale),
      e.repairs.value ? gold : ice,
      'right',
    )
    if (pointer && mode !== 2) {
      const [i, j] = point(pointer)
      if (i >= 0 && i < W && j >= 0 && j < H) {
        circle(g, pointer.x, pointer.y, z * 5, null, mode === 0 ? 'white' : '#ff922f', 1.45 / scale)
        if (!phone && app.px > 660) {
          const k = j * W + i
          mono(
            g,
            'u ' + a['flow.x'][k].toFixed(3) + '  v ' + a['flow.y'][k].toFixed(3),
            w / 2,
            y0 - 28,
            Math.max(12, 11 / scale),
            ice,
            'center',
          )
        }
      }
    }
  }
  function point(p) {
    const u = (p.x - box.x) / box.z,
      v = (p.y - box.y) / box.z
    return [Math.floor(box.phone ? W - v : u), Math.floor(box.phone ? u : v)]
  }
  function bounds(start, end) {
    const dx = Math.abs(end[0] - start[0]),
      dy = Math.abs(end[1] - start[1])
    const tap = dx < 5 && dy < 5
    const w = tap ? e.zoneW.value : clamp(dx, 12, 96),
      h = tap ? e.zoneH.value : clamp(dy, 12, 72)
    const x = tap ? Math.round(end[0] - w / 2) : Math.min(start[0], end[0])
    const y = tap ? Math.round(end[1] - h / 2) : Math.min(start[1], end[1])
    return [clamp(x, 9, W - w - 9), clamp(y, 5, H - h - 5), w, h]
  }
  function strokeTo(p) {
    if (!stroke) return
    const [x, y] = point(p)
    if (mode === 2) {
      region = bounds(stroke.origin, [x, y])
    } else {
      const [px, py] = stroke.last
      const length = Math.max(1, Math.ceil(Math.hypot(x - px, y - py) / 3))
      for (let i = 1; i <= length; i++)
        e.stroke(
          Math.round(px + ((x - px) * i) / length),
          Math.round(py + ((y - py) * i) / length),
          5,
          stroke.add,
        )
      stroke.last = [x, y]
      status()
    }
    dirty = true
  }
  window.addEventListener('pagehide', () => trial?.abort())
  return {
    language() {
      if (trial)
        progress.textContent = tr('Сравнение · ', 'Comparing · ') + progress.dataset.percent
      dirty = true
      status()
    },
    draw,
    update,
    reset,
    resize() {
      dirty = true
    },
    pause(value) {
      paused = value
      if (value) stroke = null
    },
    press(p) {
      if (!box || trial || pair) return
      const pos = point(p)
      if (pos[0] < 0 || pos[0] >= W || pos[1] < 0 || pos[1] >= H) return
      pointer = p
      stroke = { origin: pos, last: pos, add: p.button !== 2 && mode === 0 }
      strokeTo(p)
    },
    move(p) {
      if (!pair && !trial) {
        pointer = p
        strokeTo(p)
        dirty = true
      }
    },
    release(p) {
      if (!stroke) return
      strokeTo(p)
      if (region && !e.protect(...region))
        app.say(
          tr(
            'Оставьте зазор до препятствий и обеих преград',
            'Leave clearance from both designs and the fixed body',
          ),
        )
      if (mode !== 2 && a.costs[plan()] === allowance && stroke.add)
        app.say(
          tr('Лимит исчерпан. Ластик вернёт ячейки.', 'Budget used. Erase cells to reuse them.'),
        )
      region = null
      stroke = null
      dirty = true
    },
    state: () => ({
      box,
      zone: zone(),
      costs: [...a.costs],
      pair: pair?.map(({ mean, peak, repairs }) => ({ mean, peak, repairs })),
      busy: !!trial,
    }),
  }
}
