import { download } from '../paint.mjs'
const tidy = x => String(+x.toFixed(5))
export function inspector(app, model) {
  const { a, e, get, tr } = app
  const dialog = document.createElement('dialog')
  dialog.id = 'head'
  dialog.setAttribute('aria-labelledby', 'head-title')
  const actions = [
    ['Оставить', 'Исключить', 'Обнулить V'],
    ['Keep', 'Mask key', 'Zero value'],
  ]
  app.markup(
    dialog,
    tr => `<div class="head-top">
    <strong id="head-title">${tr('Как работает внимание', 'Inside one attention head')}</strong>
    <button id="head-close">${tr('Готово', 'Done')}</button>
  </div>
  <div class="head-scroll">
    <div class="head-guide">${tr(
      'Запрос Q ищет похожие ключи K. Чем выше оценка, тем больше доля значения V в результате. Вес исключённого ключа равен нулю.',
      'A query Q looks for matching keys K. A higher score gives that value V a larger share of the result. A masked key gets no share.',
    )}</div>
    <div class="head-controls">
      <button id="pair">${tr('Опыт с 2 и 6', 'Try 2 and 6')}</button>
      <button id="words">${tr('Вернуть фразу', 'Restore words')}</button>
      <label>${tr('Температура', 'Temperature')} <input id="head-temperature" type="number" step=".05" min=".2" max="3"></label>
      <label><input id="head-causal" type="checkbox"> ${tr('Скрыть будущие слова', 'Hide future words')}</label>
    </div>
    <p id="pair-hint">${tr(
      'У 2 и 6 одинаковые оценки. Для первого слова сравни обычный вес, исключение и обнуление V. Следи за суммой ниже.',
      '2 and 6 start with equal scores. Keep, mask, then zero the first value. Follow the sum below.',
    )}</p>
    <div class="feature-row"><label>Q · ${tr('Запрос', 'Query')} <select id="q-index"></select></label><div id="q-fields"></div></div>
    <div class="feature-row"><label>K · ${tr('Ключ', 'Key')} <select id="k-index"></select></label><div id="k-fields"></div></div>
    <div class="feature-row"><b>V · ${tr('Значение ключа', 'Value at key')}</b><div id="v-fields"></div></div>
    <div class="head-controls source-mode">${tr(...actions)
      .map((x, j) => `<button id="source-${j}">${x}</button>`)
      .join('')}</div>
    <div class="head-result" aria-live="polite">
      <strong id="sum"></strong>
      <span id="equation"></span>
      <span id="note"></span>
    </div>
    <details open><summary>${tr('Вклад каждого ключа', 'Each key’s contribution')}</summary>
      <div class="head-grid"><table>
        <thead><tr>${tr(
          ['Ключ', 'Оценка', 'Вес', 'V₁', 'Вклад'],
          ['Key', 'Score', 'Weight', 'V₁', 'Share'],
        )
          .map(x => `<th>${x}</th>`)
          .join('')}</tr></thead>
        <tbody></tbody>
      </table></div>
      <small>${tr(
        'Оценка = Q · K / (2 × температура). В таблице показан первый канал. Прочерк означает исключение.',
        'Score = Q · K / (2 × temperature). The table shows channel 1. A dash means masked.',
      )}</small>
    </details>
  </div>
  <div class="head-top"><span>${tr('Все матрицы и результат', 'All matrices and output')}</span><button id="head-export">JSON ↓</button></div>`,
  )
  document.body.append(dialog)
  const $ = s => dialog.querySelector(s)
  dialog.onkeydown = ev => ev.stopPropagation()
  let key = 0
  const fields = []
  const specs = [
    ['q', 'query', 4],
    ['k', 'key', 4],
    ['v', 'value', 3],
  ]
  const format = i => i + 1 + ' · ' + model.label(i)
  for (const [letter, buffer, count] of specs) {
    for (let d = 0; d < count; d++) {
      const input = document.createElement('input')
      const channel = fields.length
      input.type = 'number'
      input.id = letter + d
      input.setAttribute('aria-label', letter.toUpperCase() + ' ' + (d + 1))
      input.min = count === 4 ? -8 : 0
      input.max = count === 4 ? 8 : 255
      input.step = 'any'
      const index = () => (letter === 'q' ? model.chosen() : key)
      const refresh = () => {
        input.value = tidy(a[buffer][index() * count + d])
      }
      input.oninput = () => {
        if (input.value !== '' && input.validity.valid) {
          e.edit(index(), channel, +input.value)
          update()
        }
      }
      input.onblur = refresh
      fields.push({ input, refresh })
      $('#' + letter + '-fields').append(input)
    }
  }
  function update() {
    model.recalculate()
    show()
  }
  function show() {
    const row = model.chosen()
    $('#pair-hint').hidden = !model.isPair()
    for (const [sel, i] of [
      ['#q-index', row],
      ['#k-index', key],
    ]) {
      const select = $(sel)
      if (!select.options.length || select.options[0].text !== format(0))
        select.replaceChildren(...Array.from({ length: 8 }, (_, j) => new Option(format(j), j)))
      select.value = i
    }
    const t = $('#head-temperature')
    if (t !== document.activeElement) t.value = tidy(get('temp'))
    $('#head-causal').checked = !!get('masked')
    for (const { input, refresh } of fields) if (input !== document.activeElement) refresh()
    for (let i = 0; i < actions[0].length; i++) {
      const button = $('#source-' + i)
      const active = a.mode[key] === i
      button.setAttribute('aria-pressed', String(active))
      button.classList.toggle('active', active)
    }
    const tbody = $('tbody')
    tbody.replaceChildren()
    const terms = []
    for (let j = 0; j < 8; j++) {
      const tr = tbody.insertRow()
      const visible = e.visible(row, j)
      const i = row * 8 + j
      const v = a.effective[j * 3]
      const w = a.weights[i]
      if (visible) terms.push(tidy(w) + ' × ' + tidy(v))
      for (const field of [
        format(j),
        tidy(a.scores[i]),
        visible ? tidy(w) : '—',
        tidy(v),
        tidy(v * w),
      ])
        tr.insertCell().textContent = field
      if (j === key) tr.className = 'chosen-key'
      if (!visible) tr.classList.add('excluded')
    }
    const output = Array.from(a.output.subarray(row * 3, row * 3 + 3), tidy)
    $('#sum').textContent = tr('Результат', 'Output') + ' · [ ' + output.join('   ') + ' ]'
    $('#equation').textContent = terms.length
      ? terms.join(' + ') + ' ≈ ' + output[0]
      : tr(
          'Все ключи скрыты. В этом примере результат равен нулю.',
          'Every key is masked. This example returns zero for an empty row.',
        )
    $('#note').textContent =
      get('masked') && key > row
        ? tr(
            'Ключ находится в будущем. Сними ограничение времени.',
            'This key is in the future. Turn off the time restriction to include it.',
          )
        : tr(
            [
              'Ключ и значение участвуют в сумме.',
              'Доля переходит к остальным ключам.',
              'Вес остаётся. Вклад становится нулём.',
            ],
            [
              'The key and value participate.',
              'Other keys inherit this share.',
              'The weight stays. Its contribution becomes zero.',
            ],
          )[a.mode[key]]
  }
  app.localize(() => {
    if (dialog.open) show()
  })
  function open() {
    key = model.isPair() ? 0 : model.chosen()
    $('#q-index').replaceChildren()
    $('#k-index').replaceChildren()
    show()
    dialog.showModal()
  }
  $('#head-close').onclick = () => dialog.close()
  $('#q-index').onchange = ev => {
    model.choose(+ev.target.value)
    show()
  }
  $('#k-index').onchange = ev => {
    key = +ev.target.value
    show()
  }
  $('#head-temperature').oninput = ev => {
    if (ev.target.validity.valid && ev.target.value !== '') {
      model.setContext(+ev.target.value, !!get('masked'))
      update()
    }
  }
  $('#head-temperature').onblur = ev => {
    ev.target.value = tidy(get('temp'))
  }
  $('#head-causal').onchange = ev => {
    model.setContext(get('temp'), ev.target.checked)
    update()
  }
  for (let mode = 0; mode < actions[0].length; mode++)
    $('#source-' + mode).onclick = () => {
      e.source(key, mode)
      update()
    }
  $('#pair').onclick = () => {
    model.pair()
    key = 0
    show()
  }
  $('#words').onclick = () => {
    model.reset()
    key = model.chosen()
    show()
  }
  $('#head-export').onclick = () => {
    const matrices = Object.fromEntries(
      ['query', 'key', 'value', 'mode', 'scores', 'effective', 'weights', 'output'].map(k => [
        k,
        Array.from(a[k]),
      ]),
    )
    const data = {
      version: 1,
      tokens: Array.from({ length: 8 }, (_, i) => model.label(i)),
      queryIndex: model.chosen(),
      sourceIndex: key,
      causal: !!get('masked'),
      temperature: get('temp'),
      layout: 'row-major',
      width: {
        query: 4,
        key: 4,
        value: 3,
        mode: 1,
        scores: 8,
        effective: 3,
        weights: 8,
        output: 3,
      },
      modes: ['keep', 'mask', 'zero'],
      ...matrices,
    }
    download(JSON.stringify(data, null, 2) + '\n', 'attention-head.json', 'application/json')
  }
  return open
}
