import { rect, txt, mono, clamp, number, circle, download, line, within } from '../paint.mjs'
import { table } from './table.mjs'
import { readCSV, numeric, csvSelection } from './csv.mjs'
const dark = '#17352d',
  soft = '#5f7167',
  accent = '#087b54'
const fmt = n =>
  !Number.isFinite(n)
    ? '—'
    : Math.abs(n) > 1e6 || (Math.abs(n) < 0.01 && n !== 0)
      ? n.toPrecision(3)
      : String(+n.toFixed(2))
export default function make(app) {
  const { a, e, g, get, tr } = app
  let data = null,
    upload = 0,
    plot,
    outline = [],
    range = [
      [0, 63],
      [0, 63],
    ],
    charts = [],
    drag,
    dirty = true,
    last = 0,
    painted = 0
  const exampleLabels = app.labels(
    ['Сумма покупки', 'Минуты в пути'],
    ['Order value', 'Travel minutes'],
  )
  let labels = exampleLabels
  function filters(axes = [0, 1], polygon = null) {
    const t = performance.now()
    if (polygon !== null) {
      outline = polygon
      for (const [j, point] of polygon.entries()) [a.vx[j], a.vy[j]] = point
      e.lasso(polygon.length)
      erase.disabled = !polygon.length
    }
    for (const i of axes) (i === 0 ? e.filterX : e.filterY)(...range[i])
    e.aggregate()
    last = performance.now() - t
    dirty = true
    describeSelection()
  }
  function describeSelection() {
    app.c.setAttribute(
      'aria-label',
      tr('Выбрано ', 'Selected ') +
        get('selected') +
        ' / ' +
        get('rows') +
        '. ' +
        tr('Обведи точки или выдели столбцы.', 'Outline points or brush the bars.'),
    )
  }
  function reset() {
    range = [
      [0, 63],
      [0, 63],
    ]
    drag = null
    filters([0, 1], [])
  }
  function sample() {
    upload++
    data = null
    labels = exampleLabels
    e.sample()
    reset()
    xsel.hidden = ysel.hidden = true
  }
  function columns() {
    if (!data) return
    const ix = +xsel.value,
      iy = +ysel.value
    labels = [data.header[ix], data.header[iy]]
    for (const [i, row] of data.rows.entries()) {
      a.x[i] = numeric(row[ix])
      a.y[i] = numeric(row[iy])
    }
    e.prepare(data.rows.length)
    reset()
  }
  app.upload(
    'open',
    () => tr('Открыть CSV', 'Open CSV'),
    '.csv,.tsv,text/csv',
    async f => {
      const ticket = ++upload
      if (f.size > 32 * 1024 * 1024)
        return app.say(tr('Выбери CSV до 32 МиБ.', 'Choose a CSV up to 32 MiB.'), 5500)
      let text
      try {
        text = await f.text()
      } catch {
        if (ticket === upload)
          app.say(
            tr(
              'Не удалось прочитать файл. Выбери его заново.',
              'Could not read the file. Choose it again.',
            ),
            5500,
          )
        return
      }
      if (ticket !== upload) return
      try {
        data = readCSV(text, 1048576, tr)
      } catch (err) {
        return app.say(err.message, 5500)
      }
      const choices = data.header
        .map((label, j) => ({
          label,
          j,
          n: data.rows.slice(0, 60).filter(row => Number.isFinite(numeric(row[j]))).length,
        }))
        .sort((a, b) => b.n - a.n)
        .slice(0, 2)
        .sort((a, b) => a.j - b.j)
      for (const sel of [xsel, ysel]) {
        sel.hidden = false
        sel.replaceChildren()
        for (const [j, label] of data.header.entries())
          sel.add(new Option((sel === xsel ? 'X · ' : 'Y · ') + label.slice(0, 26), j))
        sel.value = choices[+(sel === ysel)].j
      }
      columns()
    },
  )
  const xsel = app.select('x-column', [], columns),
    ysel = app.select('y-column', [], columns)
  app.localize(() => {
    xsel.setAttribute('aria-label', tr('Столбец X', 'X column'))
  })
  app.localize(() => {
    ysel.setAttribute('aria-label', tr('Столбец Y', 'Y column'))
  })
  app.button('data', () => tr('Пример', 'Sample data'), sample)
  app.button('clear', () => tr('Все строки', 'Clear filters'), reset)
  const erase = app.button(
    'erase',
    () => tr('Снять контур', 'Clear outline'),
    () => filters([], []),
  )
  const save = () => download(csvSelection(data, a, get('selected')), 'filtered.csv')
  app.button(
    'inspect',
    () => tr('Просмотр строк', 'View rows'),
    table(app, () => data, save),
  )
  app.button('export', () => tr('Выборка ↓ CSV', 'Selection ↓ CSV'), save, 'action')
  sample()
  function draw() {
    const { w, h, phone } = app
    if (!dirty && painted === w * 1000 + h) return
    painted = w * 1000 + h
    dirty = false
    const m = phone ? 17 : 47,
      top = phone ? 121 : 149
    rect(g, 0, 0, w, h, '#edf1e8')
    mono(
      g,
      data ? tr('ЛОКАЛЬНЫЙ CSV', 'LOCAL CSV') : tr('СИНТЕТИЧЕСКИЕ ЗАКАЗЫ', 'SYNTHETIC ORDERS'),
      m,
      29,
      phone ? 14 : 13,
      soft,
    )
    const n = get('selected'),
      rows = get('rows')
    txt(g, number(n), m, phone ? 62 : 78, phone ? 33 : 51, dark)
    txt(
      g,
      '/ ' + number(rows),
      m + g.measureText(number(n)).width + 13,
      phone ? 66 : 88,
      phone ? 15 : 24,
      soft,
    )
    const invalid = rows - get('valid')
    const caption = tr('Строк с пропусками ', 'Invalid pairs ') + number(invalid)
    mono(g, caption, m, phone ? 88 : 126, phone ? 14 : 12, soft)
    const k = phone ? m : w * 0.5
    const y = phone ? 109 : 69
    for (let i = 0; i < 2; i++) {
      const label = tr('Среднее ', 'Mean ') + (i ? 'Y' : 'X')
      const x = phone ? k + i * w * 0.47 : k + i * w * 0.164
      if (phone) mono(g, label + '  ' + fmt(get(i ? 'sumY' : 'sumX') / n), x, y, 15, dark)
      else {
        mono(g, label, x, y - 14, 13, soft)
        txt(g, fmt(get(i ? 'sumY' : 'sumX') / n), x, y + 18, 26, dark)
      }
    }
    mono(
      g,
      (phone ? tr('Отбор ', 'Filter ') : '') + last.toFixed(2) + tr(' мс', ' ms'),
      w - m,
      29,
      14,
      accent,
      'right',
    )
    if (!phone)
      mono(g, tr('Фильтр и агрегация', 'Filter + aggregate'), w - m, 52, 12, soft, 'right')
    const cw = phone ? w - 2 * m : (w - 2 * m) * 0.565,
      dy = phone ? clamp((h - top - 170) / 3, 84, 140) : (h - top - 56) * 0.5
    charts = []
    for (let i = 0; i < 2; i++) {
      const cy = top + i * dy,
        all = a[i ? 'totalY' : 'totalX'],
        selected = a[i ? 'seenY' : 'seenX']
      const height = dy - (phone ? 58 : 90),
        baseline = cy + dy - (phone ? 23 : 33),
        high = Math.max(1, ...all),
        bw = cw / 64
      const [start, end] = range[i]
      const lo = get(i ? 'lowY' : 'lowX'),
        hi = get(i ? 'highY' : 'highX')
      charts.push({ x: m, y: cy + 24, w: cw, h: dy - 27, i })
      const rangeText = !n
        ? tr('Пусто', 'Empty')
        : lo === hi
          ? '= ' + fmt(lo)
          : fmt(lo + ((hi - lo) * start) / 64) + ' … ' + fmt(lo + ((hi - lo) * (end + 1)) / 64)
      charts.at(-1).rangeText = rangeText
      mono(g, rangeText, m + cw, cy + 16, phone ? 14 : 13, accent, 'right')
      const available = cw - g.measureText(rangeText).width - 13
      const heading = (i ? 'Y / ' : 'X / ') + labels[i]
      const short = Array.from(heading.slice(0, 100))
      const size = phone ? 16 : 19
      g.font = '800 ' + size + 'px Manrope, sans-serif'
      while (short.length > 4 && g.measureText(short.join('') + '…').width > available) short.pop()
      const label = short.join('')
      txt(g, label === heading ? label : label + '…', m, cy + 16, size, dark)
      rect(
        g,
        m + start * bw,
        baseline - height - 6,
        (end - start + 1) * bw,
        height + 6,
        '#cfebd1',
        2,
      )
      for (let j = 0; j < 64; j++) {
        const x = m + j * bw
        rect(
          g,
          x,
          baseline - (height * all[j]) / high,
          bw * 0.86,
          (height * all[j]) / high,
          '#b4c9ba',
          1.3,
        )
        rect(
          g,
          x,
          baseline - (height * selected[j]) / high,
          bw * 0.86,
          (height * selected[j]) / high,
          i ? '#087b70' : '#196243',
          1.4,
        )
      }
      line(
        g,
        [
          [m, baseline],
          [m + cw, baseline],
        ],
        soft,
      )
      for (const left of [start, end + 1])
        rect(g, m + left * bw - 1.6, baseline - height - 7, 3.2, height + 9, '#40966b', 1.6)
      mono(g, fmt(lo), m, baseline + 15, phone ? 14 : 12, soft)
      mono(g, fmt(hi), m + cw, baseline + 15, phone ? 14 : 12, soft, 'right')
    }
    const size = phone
      ? Math.min(h - top - dy * 2 - 58, cw - 54)
      : Math.min(w - cw - 3 * m - 24, h - top - 91)
    const x0 = phone ? w * 0.5 - size / 2 : w - m - size - 13,
      y0 = phone ? top + dy * 2 + 9 : top + 45
    if (size > 50) {
      if (!phone)
        txt(g, tr('Обведи точки · X и Y', 'Outline points · X and Y'), x0, y0 - 29, 19, dark)
      plot = { x: x0, y: y0, size }
      rect(g, x0 - 6, y0 - 6, size + 12, size + 12, dark, 7)
      const max = Math.log1p(Math.max(...a.density)) || 1
      const cell = size / 64
      for (let j = 0; j < a.density.length; j++) {
        const v = Math.log1p(a.density[j]) / max
        if (!v && !a.densityAll[j]) continue
        const hue = 165 - v * 90
        rect(
          g,
          x0 + (j % 64) * cell,
          y0 + (63 - Math.floor(j / 64)) * cell,
          cell + 0.17,
          cell + 0.17,
          v ? `hsl(${hue} 73% ${17 + 56 * v}%)` : '#284138',
        )
      }
      for (let j = 0; j <= 8; j++)
        line(
          g,
          [
            [x0, y0 + (j * size) / 8],
            [x0 + size, y0 + (j * size) / 8],
          ],
          '#d5ffe416',
        )
      // Small files show each original point. Other records stay visible in grey.
      if (rows <= 3000) {
        const scale = (value, lo, hi) => (lo === hi ? 0.5 : (value - lo) / (hi - lo))
        const lx = get('lowX'),
          ly = get('lowY'),
          hx = get('highX'),
          hy = get('highY')
        for (let pass = 0; pass < 2; pass++)
          for (let i = 0; i < rows; i++) {
            const bit = 1 << (i & 31)
            if (!(a.present[i >>> 5] & bit) || +!!(a.keep[i >>> 5] & bit) !== pass) continue
            circle(
              g,
              x0 + size * scale(a.x[i], lx, hx),
              y0 + size * (1 - scale(a.y[i], ly, hy)),
              rows < 100 ? 4 : 2.2,
              pass ? '#f8ff95' : '#73958b',
              dark,
              0.8,
            )
          }
      }
      const polygon = drag?.path ?? outline
      if (polygon.length) {
        g.beginPath()
        for (const [x, y] of polygon) g.lineTo(x0 + x * size, y0 + (1 - y) * size)
        g.closePath()
        g.fillStyle = '#ffcb5530'
        g.fill('evenodd')
        g.strokeStyle = '#ffcf64'
        g.lineWidth = 2.4
        g.stroke()
      }
      mono(g, '↑ Y', x0 - 12, y0 + 10, 12, soft, 'right')
      mono(g, 'X →', x0 + size + 12, y0 + size - 8, 12, soft)
    } else plot = null
    txt(
      g,
      phone
        ? tr(
            'Выдели столбцы или обведи точки на карте.',
            'Brush the bars or draw around points on the map.',
          )
        : tr(
            'Выдели столбцы и обведи точки. В выборку попадут строки, прошедшие оба фильтра.',
            'Brush the bars, then outline points. View rows to see which records pass both filters.',
          ),
      w * 0.5,
      h - 23,
      15,
      soft,
      'center',
    )
  }
  const bin = (p, c) => clamp(Math.floor((64 * (p.x - c.x)) / c.w), 0, 63)
  function move(p, final = false) {
    if (!drag || p.id !== drag.id) return
    if (drag.path) {
      const xy = [
        clamp((p.x - plot.x) / plot.size, 0, 1),
        clamp(1 - (p.y - plot.y) / plot.size, 0, 1),
      ]
      const prev = drag.path.at(-1)
      if (!prev || Math.hypot(xy[0] - prev[0], xy[1] - prev[1]) * plot.size > (final ? 0 : 1.75)) {
        if (drag.path.length === a.vx.length) drag.path = drag.path.filter((v, j) => !(j % 2))
        drag.path.push(xy)
        dirty = true
      }
      return
    }
    const { c, start } = drag,
      j = bin(p, c)
    const r = [Math.min(j, start), Math.max(j, start)]
    if (r[0] !== range[c.i][0] || r[1] !== range[c.i][1]) {
      range[c.i] = r
      filters([c.i])
    }
  }
  app.c.ondblclick = reset
  app.c.style.cursor = 'crosshair'
  return {
    language() {
      dirty = true
      describeSelection()
    },
    reset,
    get charts() {
      return charts
    },
    get plot() {
      return plot
    },
    draw,
    move,
    resize() {
      drag = null
      dirty = true
    },
    press(p) {
      if (drag) return
      if (plot && within(p, plot.x - 6, plot.y - 6, plot.size + 12, plot.size + 12)) {
        drag = { id: p.id, path: [] }
        move(p)
        return
      }
      const c = charts.find(c => p.y >= c.y && p.y < c.y + c.h && p.x >= c.x && p.x <= c.x + c.w)
      if (c) {
        drag = { c, id: p.id, start: bin(p, c) }
        move(p)
      }
    },
    release(p) {
      if (!drag || p.id !== drag.id) return
      move(p, true)
      if (drag.path) filters([], drag.path.length >= 3 ? drag.path : [])
      drag = null
    },
  }
}
