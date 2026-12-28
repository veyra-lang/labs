import { inspector } from './editor.mjs'
import { rect, txt, mono, title, clamp, download, within } from '../paint.mjs'
const words = [
  ['the', 0, 107, 96, 124],
  ['red', 1, 255, 65, 58],
  ['fox', 2, 221, 156, 97],
  ['saw', 3, 187, 172, 221],
  ['a', 0, 98, 98, 130],
  ['blue', 1, 62, 136, 255],
  ['bird', 2, 88, 209, 204],
  ['fly', 3, 191, 169, 231],
  ['gold', 1, 255, 190, 20],
  ['green', 1, 14, 203, 127],
  ['owl', 2, 203, 161, 135],
  ['sang', 3, 205, 156, 218],
  ['past', 0, 109, 102, 128],
]
const white = '#fbf6fc',
  dim = '#b9accc',
  rose = '#ffb6dd',
  dark = '#191422'
const rgb = channels => 'rgb(' + Array.from(channels, Math.round).join(',') + ')'

export default function make(app) {
  document.body.classList.add('attn')
  const { e, a, get, tr, g } = app
  let chosen = 6,
    mask = true,
    temp = 1,
    tokens = [],
    dirty = true,
    hover = -1,
    mx,
    my,
    cell,
    links = []
  let previous = null,
    isPair = false
  const label = i => (isPair ? String.fromCharCode(65 + i) : words[tokens[i]][0])
  const coloring = i => rgb(a.effective.subarray(3 * i, 3 * i + 3))
  const select = app.select('position', [], v => pick(+v))
  const word = app.select(
    'token',
    words.map(([k], i) => [i, k]),
    v => {
      previous = {
        weights: a.weights.slice(),
        output: a.output.slice(),
        id: chosen,
        word: tokens[chosen],
      }
      tokens[chosen] = +v
      e.token(chosen, ...words[+v].slice(1))
      run()
    },
  )
  const masked = app.select(
    'mask',
    [
      [1, () => tr('Только прошлое', 'Causal')],
      [0, () => tr('Всё предложение', 'Full context')],
    ],
    v => {
      previous = null
      mask = !!+v
      run()
    },
  )
  app.localize(() => {
    select.setAttribute('aria-label', tr('Позиция запроса', 'Query position'))
  })
  app.localize(() => {
    word.setAttribute('aria-label', tr('Слово в выбранной позиции', 'Selected word'))
  })
  app.localize(() => {
    masked.setAttribute('aria-label', tr('Доступные слова', 'Visible words'))
  })
  const temperature = app.range(
    'temperature',
    () => tr('Температура', 'Temperature'),
    0.2,
    3,
    1,
    0.05,
    v => {
      previous = null
      temp = v
      run()
    },
    v => v.toFixed(2),
  )
  const open = inspector(app, {
    label,
    chosen: () => chosen,
    choose: pick,
    isPair: () => isPair,
    pair,
    reset,
    recalculate() {
      previous = null
      run()
    },
    setContext(t, m) {
      temp = t
      mask = m
      masked.value = m ? '1' : '0'
      temperature.update(t)
    },
  })
  app.button('features', () => tr('Изменить Q K V', 'Edit Q K V'), open, 'action')
  app.button('save', 'CSV ↓', () => {
    const csv = ['token,' + tokens.map((v, i) => label(i)).join(',')]
    tokens.forEach((v, i) => csv.push(label(i) + ',' + a.weights.slice(8 * i, 8 * i + 8).join(',')))
    download(csv.join('\r\n') + '\r\n', 'attention-weights.csv', 'text/csv')
  })
  app.hint(() => tr('В редакторе Q K V попробуй 2 и 6.', 'Open Q K V to try 2 and 6.'))
  function pick(i) {
    chosen = clamp(i, 0, 7)
    hover = -1
    select.value = String(chosen)
    word.value = String(tokens[chosen])
    dirty = true
  }
  function run() {
    select.replaceChildren()
    word.hidden = isPair
    tokens.forEach((v, i) => {
      select.add(new Option(String(i + 1) + ' · ' + label(i), i))
    })
    e.run(temp, mask)
    pick(chosen)
  }
  function pair() {
    isPair = true
    e.pair()
    previous = null
    hover = -1
    chosen = 1
    temp = 1
    temperature.update(temp)
    mask = false
    masked.value = '0'
    run()
  }
  function reset() {
    isPair = false
    tokens = Array.from({ length: 8 }, (_, i) => i)
    tokens.forEach((v, i) => e.token(i, ...words[v].slice(1)))
    previous = null
    chosen = 6
    temp = 1
    temperature.update(1)
    mask = true
    masked.value = '1'
    hover = -1
    run()
  }
  function draw() {
    if (!dirty) return
    dirty = false
    const { w, h, phone } = app
    rect(g, 0, 0, w, h, dark)
    const margin = phone ? 14 : (w - Math.min(w - 108, 1160)) / 2
    const width = w - 2 * margin
    if (!phone) {
      title(g, tr('Карта внимания', 'Attention Atlas'), margin, 51, 35, white)
      mono(g, 'softmax(Q · Kᵀ / (2T)) · V', w - margin, 51, 16, rose, 'right')
    }
    txt(
      g,
      phone
        ? isPair
          ? tr('Сравни исключение и обнуление в Q K V.', 'Compare Mask and Zero in Q K V.')
          : tr('Выбери строку и замени слово внизу.', 'Pick a row, then replace the word below.')
        : tr(
            isPair
              ? 'Опыт с 2 и 6. Меняй вес и значение в редакторе Q K V.'
              : 'Одна учебная голова внимания. Признаки заданы вручную.',
            isPair
              ? 'Try 2 and 6. Compare Mask key with Zero value in Q K V.'
              : 'One teaching head with hand-written features.',
          ),
      margin,
      phone ? 21 : 91,
      phone ? 16 : 15,
      dim,
    )

    const space = width / 8,
      row = phone ? 88 : 206
    links = []
    const cx = i => margin + (i + 0.5) * space
    const q = chosen * 8
    for (let i = 0; i < 8; i++) {
      const weight = a.weights[q + i]
      if (!weight || i === chosen) continue
      const k = Math.abs(i - chosen)
      const peak = row - (phone ? 33 + k * 5 : 62 + k * 9)
      g.beginPath()
      g.moveTo(cx(chosen), row)
      g.bezierCurveTo(cx(chosen), peak, cx(i), peak, cx(i), row)
      g.strokeStyle = coloring(i)
      g.globalAlpha = Math.min(1, 0.32 + 3 * weight)
      g.lineWidth = 0.85 + weight * (phone ? 7 : 15)
      g.stroke()
      g.globalAlpha = 1
    }
    for (const [i, t] of tokens.entries()) {
      const x = cx(i),
        height = phone ? 34 : 44
      const bw = space - (phone ? 3 : 12)
      links.push([x - bw * 0.5, row - height / 2, bw, height])
      rect(g, ...links[i], i === chosen ? rose : '#352841', 5)
      txt(
        g,
        label(i),
        x,
        row,
        phone ? 14 : 19,
        i === chosen ? dark : a.mode[i] === 1 ? dim : white,
        'center',
      )
      mono(
        g,
        e.visible(chosen, i) ? (100 * a.weights[q + i]).toFixed(1) + '%' : '—',
        x,
        row + height * 0.92,
        phone ? 12 : 13,
        dim,
        'center',
      )
    }
    my = row + (phone ? 70 : 112)
    cell = phone
      ? Math.min(44, (h - my - (previous ? (h >= 675 ? 226 : 167) : 139)) / 8)
      : Math.min((h - 342) / 8, (width * 0.55 - 96) / 8, 62)
    mx = phone ? (w - cell * 8) / 2 + 24 : margin + 73
    for (let i = 0; i < 8; i++) {
      const y = my + cell * i
      txt(g, label(i), mx - 12, y + cell / 2, 15, i === chosen ? rose : dim, 'right')
      txt(
        g,
        phone ? String(i + 1) : label(i),
        mx + (i + 0.5) * cell,
        my - 15,
        phone ? 14 : 12,
        dim,
        'center',
      )
      for (let j = 0; j < 8; j++) {
        const x = mx + cell * j,
          weight = a.weights[i * 8 + j]
        const col = !e.visible(i, j)
          ? '#241e2e'
          : `rgb(${Math.round(52 + 203 * Math.sqrt(weight))},${Math.round(35 + 127 * Math.sqrt(weight))},${Math.round(104 + 90 * Math.sqrt(weight))})`
        rect(g, x, y, cell - 2, cell - 2, col, 2)
        if (weight >= 0.01)
          mono(
            g,
            Math.round(100 * weight),
            x + cell * 0.5,
            y + cell * 0.5,
            phone ? Math.min(15, (cell - 4) / 1.8) : cell < 33 ? 10 : 13,
            weight > 0.42 ? dark : white,
            'center',
          )
        if (hover === i * 8 + j) rect(g, x, y, cell - 2, cell - 2, null, 2, white, 1.3)
      }
    }
    rect(g, mx - 4, my + cell * chosen - 4, cell * 8 + 6, cell + 6, null, 4, rose, 1.7)
    const ox = phone ? margin : margin + width * 0.56,
      oy = phone ? my + 8 * cell + 25 : my + 6
    const span = w - margin - ox,
      val = a.output.subarray(3 * chosen, 3 * chosen + 3)
    const id =
      hover < 0
        ? q + a.weights.slice(q, q + 8).indexOf(Math.max(...a.weights.slice(q, q + 8)))
        : hover
    mono(
      g,
      label(id >> 3) +
        ' ← ' +
        label(id % 8) +
        '   ' +
        (e.visible(id >> 3, id % 8)
          ? (100 * a.weights[id]).toFixed(3) + '%'
          : tr('Скрыт', 'Masked')),
      ox,
      oy,
      phone ? 17 : 19,
      rose,
    )
    const yy = oy + (phone ? 24 : 62)
    txt(
      g,
      (isPair ? tr('Сумма с весами', 'Weighted sum') : tr('Смешанный цвет', 'Weighted colour')) +
        ' · ' +
        label(chosen),
      ox,
      yy,
      phone ? 16 : 19,
      white,
    )
    let off = ox
    for (let j = 0; j < 8; j++) {
      const size = span * a.weights[q + j]
      if (size > 0) rect(g, off, yy + (phone ? 16 : 22), size, phone ? 16 : 40, coloring(j))
      off += size
    }
    rect(g, ox, yy + (phone ? 39 : 76), span, phone ? 20 : 42, rgb(val), 3)
    mono(
      g,
      (isPair ? 'V   ' : 'RGB   ') + Array.from(val, x => x.toFixed(1)).join('  '),
      ox,
      yy + (phone ? 75 : 146),
      15,
      dim,
    )
    if (previous) {
      const ids = Array.from({ length: 8 }, (_, j) => j)
        .sort((l, r) => a.weights[q + r] - a.weights[q + l])
        .slice(0, 3)
      const y = yy + (phone ? 100 : 187)
      const change = words[previous.word][0] + ' → ' + label(previous.id)
      const before = Array.from(previous.output.subarray(3 * chosen, 3 * chosen + 3), x =>
        x.toFixed(1),
      ).join('  ')
      if (!phone || y + 12 < h) {
        mono(g, change + '   ' + tr('Было ', 'Was ') + before, ox, y, 14, rose)
        if (!phone || y + 68 < h)
          for (const [i, j] of ids.entries()) {
            const start = (100 * previous.weights[q + j]).toFixed(1),
              end = (100 * a.weights[q + j]).toFixed(1)
            mono(
              g,
              (j === previous.id ? change : label(j)).padEnd(13) +
                '  ' +
                start +
                '% → ' +
                end +
                '%',
              ox,
              y + 23 + i * (phone ? 17 : 21),
              14,
              dim,
            )
          }
      }
    } else if (!phone) {
      const expl = isPair
        ? tr(
            [
              'Открой Q K V и выбери ключ A.',
              'Исключение меняет веса остальных ключей.',
              'Обнуление V оставляет веса прежними.',
            ],
            [
              'Open Q K V and choose key A.',
              'A masked key gives up its share.',
              'Zeroing V keeps every weight in place.',
            ],
          )
        : tr(
            [
              'Выбери строку и замени слово.',
              'Высокая температура выравнивает веса.',
              'Цвет — сумма вкладов всех видимых слов.',
            ],
            [
              'Choose a row and replace its token.',
              'Raise the temperature to flatten the weights.',
              'The bottom strip is their weighted RGB sum.',
            ],
          )
      for (let i = 0; i < 3; i++) txt(g, expl[i], ox, yy + 200 + i * 25, 15, dim)
    }
  }
  function square(p) {
    const i = Math.floor((p.y - my) / cell),
      j = Math.floor((p.x - mx) / cell)
    return i < 0 || j < 0 || i > 7 || j > 7 ? -1 : i * 8 + j
  }
  reset()
  return {
    language() {
      dirty = true
    },
    draw,
    reset,
    get comparison() {
      return previous?.id ?? null
    },
    get links() {
      return links
    },
    resize() {
      dirty = true
    },
    press(p) {
      const id = links.findIndex(r => within(p, ...r)),
        b = square(p)
      if (id >= 0) pick(id)
      else if (b >= 0) pick(b >> 3)
    },
    move(p) {
      const v = square(p)
      if (v !== hover) {
        hover = v
        dirty = true
      }
    },
    key(k) {
      if (k.startsWith('Arrow')) pick(chosen + (/Up|Left/.test(k) ? -1 : 1))
    },
  }
}
