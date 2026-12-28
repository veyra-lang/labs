import { download } from '../paint.mjs'
import { encodeProject, readProject, limit, inspectFlow } from './project.mjs'
import { svg } from './sheet.mjs'

const $ = id => document.getElementById(id)
function panel(app, id, title, content) {
  const dialog = document.createElement('dialog')
  dialog.className = 'page-dialog'
  dialog.id = id
  dialog.setAttribute('aria-labelledby', id + '-heading')
  app.markup(
    dialog,
    tr =>
      '<header><h2 id="' +
      id +
      '-heading">' +
      tr(...title) +
      '</h2><button aria-label="' +
      tr('Закрыть', 'Close') +
      '">×</button></header>' +
      content(tr),
  )
  dialog.querySelector('header button').onclick = () => dialog.close()
  dialog.onkeydown = event => event.stopPropagation()
  document.body.append(dialog)
  return dialog
}
function preview(id, text) {
  $(id).src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(text)
}
export function projectPanel(app, { capture, restore }) {
  const { tr, vm } = app
  const box = panel(
    app,
    'project-dialog',
    ['Файл проекта', 'Diagram project'],
    tr => `
   <p>${tr('В одном файле будут фигуры, подписи, исходные жесты, стрелки и обученная модель. После загрузки можно продолжить рисовать.', 'One file keeps the shapes, labels, pen strokes, arrows and trained model. Reopen it to keep editing.')}</p>
   <div id="file-summary"></div>
   <p class="private-note">${tr('Жесты и подписи могут быть личными. Файл читается как обычный текст. Данные не отправляются и не сохраняются автоматически.', 'Labels and gestures may be personal. Anyone with the file can read it. Nothing is uploaded or saved automatically.')}</p>
   <p id="file-error" role="alert" hidden></p>
   <div class="page-actions" id="file-actions">
     <button id="open-sheet">${tr('Открыть файл', 'Open file')}</button>
     <button id="save-sheet" class="primary">${tr('Сохранить JSON', 'Save JSON')}</button>
     <input type="file" id="input-sheet" accept=".json,application/json" hidden>
   </div>
   <div id="file-confirm" hidden>
     <img id="file-preview" alt="${tr('Предпросмотр открываемой схемы', 'Preview of the new diagram')}">
     <p>${tr('Эта схема заменит текущую. Кнопка «Назад» вернёт предыдущую схему вместе с обучением.', 'This replaces the current sheet. Undo brings back its diagram and training state.')}</p>
     <div class="page-actions">
       <button id="cancel-sheet">${tr('Отмена', 'Cancel')}</button>
       <button id="accept-sheet" class="primary">${tr('Заменить схему', 'Replace diagram')}</button>
     </div>
   </div>`,
  )
  let incoming,
    version = 0
  function clear() {
    version++
    incoming = null
    $('file-preview').removeAttribute('src')
    $('file-error').hidden = true
    $('input-sheet').value = ''
  }
  function draw() {
    const data = incoming ?? capture()
    $('file-summary').textContent =
      tr('Блоки ', 'Blocks ') +
      data.items.length +
      tr(' · стрелки ', ' · arrows ') +
      data.links.length +
      tr(' · правки ', ' · corrections ') +
      data.model.corrections
    $('file-actions').hidden = !!incoming
    $('file-confirm').hidden = !incoming
  }
  function failed() {
    $('file-error').hidden = false
    $('file-error').textContent = tr(
      'Нужен JSON этой доски до 1 МиБ с корректными блоками, связями и моделью. Текущая схема не изменилась.',
      'Choose a board JSON up to 1 MiB with valid blocks, links and model. Your current sheet is unchanged.',
    )
  }
  app.localize(() => {
    if (!box.open) return
    draw()
    if (!$('file-error').hidden) failed()
  })
  $('save-sheet').onclick = () => {
    try {
      download(encodeProject(capture()), 'shape-project.json', 'application/json')
      box.close()
    } catch {
      failed()
    }
  }
  $('open-sheet').onclick = () => $('input-sheet').click()
  $('input-sheet').onchange = async event => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    clear()
    const ticket = version
    try {
      if (file.size > limit) throw RangeError()
      const bytes = new Uint8Array(await file.arrayBuffer())
      if (ticket !== version || !box.open) return
      incoming = readProject(vm, bytes)
      preview('file-preview', svg(incoming.items, incoming.links))
      draw()
      $('cancel-sheet').focus()
    } catch {
      if (ticket === version && box.open) {
        clear()
        draw()
        failed()
      }
    }
  }
  $('cancel-sheet').onclick = () => {
    clear()
    draw()
    $('open-sheet').focus()
  }
  $('accept-sheet').onclick = () => {
    if (!incoming) return
    restore(incoming)
    box.close()
    app.say(tr('Схема и модель открыты.', 'Diagram and model restored.'))
  }
  box.onclose = () => {
    if (!box.open) clear()
  }
  return () => {
    clear()
    draw()
    box.showModal()
  }
}

export function pathPanel(app, { current, appendExit, highlight }) {
  const { tr, vm } = app
  const box = panel(
    app,
    'path-dialog',
    ['Проверка путей', 'Check paths'],
    tr => `
 <p>${tr('Следуем по стрелкам от старта. Завершение — блок, из которого нет стрелки дальше.', 'Follow the arrows from the start. A block with no outgoing arrow is an end.')}</p>
 <div class="path-filters">
 <label>${tr('Старт', 'Start')}<select id="path-start"></select></label>
 <label>${tr('Назначение', 'Destination')}<select id="path-end"></select></label>
 </div>
 <div class="path-view">
   <div><img id="path-preview" alt="${tr('Схема с отмеченным путём', 'Diagram with highlighted route')}">
   <p class="path-key">${tr('Зелёный путь, пунктирный цикл, серые недоступные блоки.', 'Green path, dashed cycle and grey unreachable blocks.')}</p></div>
   <div class="path-readout" role="status">
    <strong id="path-caption"></strong>
    <ol id="ordered-steps"></ol>
    <dl id="path-summary"></dl>
   </div>
 </div>
 <details id="path-info">
   <summary>${tr('Проверка всех блоков', 'Inspect all blocks')}</summary>
   <ol id="flow-list"></ol>
 </details>
 <div id="fix-path">
   <p>${tr('Если у цикла нет выхода, выберите блок, из которого можно будет завершить процесс.', 'If a cycle has no exit, choose the block that should lead to a new end.')}</p>
   <div class="page-actions">
   <select id="exit-source" aria-label="${tr('Откуда добавить выход', 'Connect an end from')}"></select>
   <button id="add-exit">${tr('Добавить выход', 'Add an end')}</button>
   </div>
   <p id="exit-error" role="alert" hidden></p>
 </div>
 <div class="page-actions">
   <button id="save-route">${tr('Схема в SVG', 'Marked SVG')}</button>
   <button id="show-route" class="primary">${tr('Показать на доске', 'Show on sheet')}</button>
 </div>`,
  )
  let result = null,
    marked = ''
  const start = $('path-start'),
    end = $('path-end'),
    source = $('exit-source')
  function describe() {
    const { items, links } = current()
    const names = items.map((item, i) => String(i + 1) + (item.label ? ' · ' + item.label : ''))
    const origin = Number(start.value),
      goal = Number(end.value)
    result = inspectFlow(vm, links, origin, goal)
    const { nodes, reached, cycles, stranded, path, exits } = result
    marked = svg(items, links, result)
    preview('path-preview', marked)
    const title = $('path-caption')
    title.textContent = path.length
      ? tr('Переходов до цели · ', 'Shortest path · ') +
        (path.length - 1) +
        tr('', path.length === 2 ? ' step' : ' steps')
      : goal < 0
        ? tr('Нет пути к завершению', 'No path to an end')
        : tr('Нет пути к цели', 'Destination unreachable')
    title.className = path.length ? '' : 'warn'
    $('ordered-steps').replaceChildren()
    for (const node of path) {
      const li = document.createElement('li')
      li.textContent = items[node].label || tr('Блок ', 'Block ') + (node + 1)
      $('ordered-steps').append(li)
    }
    $('ordered-steps').hidden = !path.length
    $('path-summary').replaceChildren()
    for (const [text, n] of [
      [tr('Доступно со старта', 'Reachable'), reached + ' / ' + items.length],
      [tr('В циклах', 'Blocks in cycles'), cycles],
      [tr('Не ведут к выходу', 'No path to an end'), stranded],
      [tr('Выходов', 'Ends'), exits],
    ]) {
      const dt = document.createElement('dt'),
        dd = document.createElement('dd')
      dt.textContent = text
      dd.textContent = String(n)
      $('path-summary').append(dt, dd)
    }
    const list = $('flow-list')
    list.replaceChildren()
    source.replaceChildren()
    let ideal = -1
    for (const [i, row] of nodes.entries()) {
      const li = document.createElement('li'),
        node = document.createElement('bdi'),
        info = document.createElement('span')
      node.textContent = names[i]
      const marks = [
        row.hops < 0 ? tr('нет пути от старта', 'unreachable') : tr('шаг ', 'step ') + row.hops,
        row.cycle && tr('в цикле', 'in cycle'),
        !row.finishes && tr('нет выхода', 'no exit'),
        !row.outgoing && tr('выход', 'end'),
      ]
      info.textContent = marks.filter(Boolean).join(' · ')
      if (row.hops < 0 || !row.finishes) li.className = 'warn'
      li.append(node, info)
      list.append(li)
      if (!row.finishes) {
        source.add(new Option(names[i], String(i)))
        if (
          ideal < 0 ||
          (row.hops >= 0 && nodes[ideal].hops < 0) ||
          (row.hops >= 0 && items[ideal].k !== 2 && items[i].k === 2)
        )
          ideal = i
      }
    }
    $('fix-path').hidden = stranded === 0
    $('exit-error').hidden = true
    if (ideal >= 0) source.value = String(ideal)
  }
  function options(first, last) {
    const { items } = current()
    start.replaceChildren()
    end.replaceChildren(new Option(tr('До выхода', 'Nearest end'), '-1'))
    for (const [i, item] of items.entries()) {
      const label = String(i + 1) + (item.label ? ' · ' + item.label : '')
      for (const select of [start, end]) select.add(new Option(label, String(i)))
    }
    start.value = String(first)
    end.value = String(last)
    describe()
  }
  start.onchange = end.onchange = describe
  $('add-exit').onclick = () => {
    const at = Number(source.value)
    const index = appendExit(at)
    if (index < 0) {
      $('exit-error').textContent = tr(
        'Нет места. Освободите место для овала и стрелки.',
        'Make room for another ellipse and arrow first.',
      )
      $('exit-error').hidden = false
      return
    }
    options(Number(start.value), index)
    $('show-route').focus()
  }
  $('save-route').onclick = () => download(marked, 'marked-path.svg', 'image/svg+xml')
  $('show-route').onclick = () => {
    highlight(result)
    box.close()
  }
  box.onclose = () => {
    if (box.open) return
    $('path-preview').removeAttribute('src')
    result = null
    marked = ''
  }
  return () => {
    const { items, focus } = current()
    if (!items.length) return
    $('path-info').open = false
    options(Math.max(0, focus), -1)
    box.showModal()
  }
}
