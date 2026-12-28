import { number } from '../paint.mjs'

export function table(app, getData, save) {
  const { a, get, tr } = app
  const dialog = document.createElement('dialog')
  dialog.id = 'details'
  dialog.setAttribute('aria-labelledby', 'detail-name')
  app.markup(
    dialog,
    tr => `<div class="detail-title">
    <strong id="detail-name"></strong>
    <button id="close-rows">${tr('Закрыть', 'Close')}</button>
  </div>
  <div class="detail-scroll" tabindex="0"><table><thead></thead><tbody></tbody></table></div>
  <div class="detail-controls">
    <button id="prev" aria-label="${tr('Назад', 'Previous page')}">←</button>
    <label>${tr('Страница', 'Page')} <input id="page" type="number" step="1" min="1"></label>
    <span id="pages"></span>
    <button id="next" aria-label="${tr('Далее', 'Next page')}">→</button>
    <button id="save-rows" class="action">${tr('Выборка', 'Selection')} ↓ CSV</button>
  </div>
  <small>${tr('№ — номер исходной записи без заголовка. При экспорте перед текстом, похожим на формулу, добавляется апостроф.', 'Numbers refer to source records, excluding the header. CSV adds an apostrophe to formula-like text.')}</small>`,
  )
  document.body.append(dialog)
  const $ = sel => dialog.querySelector(sel)
  const perPage = 30
  const input = $('#page')
  let page = 1
  app.localize(() => {
    if (!dialog.open) return
    $('#detail-name').textContent = tr('Выборка · ', 'Selection · ') + number(get('selected'))
    if (!get('selected'))
      $('tbody td').textContent = tr(
        'Ни одной строки. Сними фильтр или обведи другую область.',
        'No rows. Clear a filter or draw a new outline.',
      )
  })
  function render(next) {
    const data = getData()
    const n = get('selected')
    const last = Math.max(1, Math.ceil(n / perPage))
    page = Math.min(last, Math.max(1, Math.floor(next) || 1))
    $('#detail-name').textContent = tr('Выборка · ', 'Selection · ') + number(n)
    $('#prev').disabled = page === 1
    $('#next').disabled = page === last
    input.value = page
    input.max = last
    $('#pages').textContent = '/ ' + number(last)
    const head = $('thead')
    const body = $('tbody')
    head.replaceChildren()
    body.replaceChildren()
    const row = head.insertRow()
    for (const label of ['№', ...(data?.header ?? ['value', 'minutes'])]) {
      const cell = document.createElement('th')
      cell.scope = 'col'
      cell.textContent = label
      row.append(cell)
    }
    for (let i = (page - 1) * perPage; i < Math.min(n, page * perPage); i++) {
      const index = a.selectedId[i]
      const tr = body.insertRow()
      tr.insertCell().textContent = index + 1
      for (const field of data ? data.rows[index] : [a.x[index], a.y[index]])
        tr.insertCell().textContent = field
    }
    if (!n) {
      const td = body.insertRow().insertCell()
      td.colSpan = row.cells.length
      td.textContent = tr(
        'Ни одной строки. Сними фильтр или обведи другую область.',
        'No rows. Clear a filter or draw a new outline.',
      )
    }
    $('.detail-scroll').scrollTop = 0
  }
  $('#prev').onclick = () => render(page - 1)
  $('#next').onclick = () => render(page + 1)
  input.onchange = () => render(+input.value)
  $('#save-rows').onclick = save
  $('#close-rows').onclick = () => dialog.close()
  dialog.onkeydown = ev => ev.stopPropagation()
  return () => {
    render(1)
    dialog.showModal()
  }
}
