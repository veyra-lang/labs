import { instantiate } from '../../src/index.mjs'
import { download } from '../paint.mjs'

const schema = 'veyra.echo.1'
const media = ['WebRTC', 'MessageChannel', 'Simulation']
export function capture(vm, transport, ordered = null) {
  const a = vm.arrays,
    n = vm.exports.sent.value,
    start = Math.max(0, n - 256)
  const base = n ? a['sample.at'][start & 255] : 0
  const samples = []
  for (let seq = start; seq < n; seq++) {
    const i = seq & 255,
      echoed = !!a['sample.echoed'][i]
    samples.push({
      seq,
      ms: a['sample.at'][i] - base,
      value: a['sample.sent'][i],
      pressed: !!a['sample.pressed'][i],
      elapsed: echoed ? a['sample.elapsed'][i] : null,
      order: echoed ? a['sample.order'][i] : null,
    })
  }
  return { schema, transport, ordered: transport === 'WebRTC' ? ordered : null, samples }
}
export function demonstration(module, reorder) {
  const vm = instantiate(module)
  vm.exports.demonstration(reorder)
  return capture(vm, 'Simulation')
}

// Emit the retained echoes in their observed order. Renumbering the
// bounded window does not change order comparisons between its entries.
export function transcript(module, data) {
  if (
    data?.schema !== schema ||
    !media.includes(data.transport) ||
    !Array.isArray(data.samples) ||
    data.samples.length < 1 ||
    data.samples.length > 256 ||
    (data.transport === 'WebRTC' ? typeof data.ordered !== 'boolean' : data.ordered !== null)
  )
    throw Error('Invalid echo recording')
  const rows = []
  const orders = new Set()
  const e = instantiate(module).exports
  for (const sample of data.samples) {
    const { seq, ms, value, pressed, elapsed, order } = sample
    const prev = rows.at(-1)
    if (
      !Number.isInteger(seq) ||
      seq < 0 ||
      seq >= 2147483647 ||
      !Number.isFinite(ms) ||
      ms < 0 ||
      ms > 86400000 ||
      !Number.isFinite(value) ||
      Math.fround(value) !== value ||
      Math.abs(value) > 1 ||
      typeof pressed !== 'boolean' ||
      (prev ? seq !== prev.seq + 1 || ms < prev.ms : ms !== 0) ||
      (elapsed === null
        ? order !== null
        : !Number.isFinite(elapsed) ||
          elapsed < 0 ||
          elapsed > 86400000 ||
          !Number.isInteger(order) ||
          order < 0 ||
          order >= 2147483647 ||
          orders.has(order))
    )
      throw Error('Invalid pulse sequence')
    e.commit(value, ms, true)
    e.input(pressed)
    if (elapsed !== null) orders.add(order)
    rows.push({ seq, ms, value, pressed, elapsed, order, index: rows.length, result: 'pending' })
  }
  const replies = rows.filter(v => v.elapsed !== null).sort((a, b) => a.order - b.order)
  let time = 0
  for (const [index, row] of replies.entries()) {
    if (row.ms + row.elapsed + 0.01 < time)
      throw Error('Echo timestamps conflict with their recorded order')
    time = row.ms + row.elapsed
    row.result = e.receive(row.index, row.value, row.elapsed) ? 'accepted' : 'stale'
    row.rank = index + 1
  }
  return { rows, replies, accepted: e.arrived.value, stale: e.late.value }
}

export function logPanel(app, live) {
  const { vm, tr } = app
  const dialog = document.createElement('dialog')
  dialog.id = 'echo-log'
  dialog.setAttribute('aria-labelledby', 'echo-heading')
  app.markup(
    dialog,
    tr => `<div class="log-row"><strong id="echo-heading">${tr('Журнал эха', 'Echo timeline')}</strong>
    <button id="echo-close">${tr('Закрыть', 'Close')}</button></div>
    <div class="log-row">
      <button id="echo-live">${tr('Текущая сессия', 'Current session')}</button>
      <button id="echo-order">${tr('По порядку', 'In order')}</button>
      <button id="echo-reorder">${tr('Перестановка', 'Reorder')}</button>
    </div>
    <div class="log-info">
      <strong id="medium"></strong>
      <small id="echo-legend">${tr(
        'Зелёный отрезок показывает время ожидания. Оранжевый ответ пришёл после более нового. Серые строки пока без ответа.',
        'Green spans show wait time. Orange echoes arrived after a newer reply. Grey rows have no reply yet.',
      )}</small>
    </div>
    <div class="log-row">
      <button id="echo-start">${tr('В начало', 'Rewind')}</button>
      <button id="echo-next">${tr('Шаг', 'Step')}</button>
      <label id="echo-seek">${tr('Ответ', 'Echo')} <input id="echo-cursor" type="range" min="0" step="1"></label>
      <output for="echo-cursor" id="echo-index"></output>
    </div>
    <div class="log-grid" role="region" aria-label="${tr('Время отправки и получения', 'Send and echo time')}" tabindex="0">
      <table><thead><tr>${tr(
        ['№', 'Отправка', 'Ответ', 'Время · мс', 'Статус'],
        ['ID', 'Sent', 'Echo', 'Time · ms', 'Status'],
      )
        .map(field => `<th>${field}</th>`)
        .join('')}</tr></thead><tbody></tbody></table>
    </div>
    <div id="echo-summary" role="status"></div>
    <div class="log-row">
      <input id="echo-file" type="file" accept=".json,application/json" hidden>
      <button id="echo-import">${tr('Открыть', 'Open')} JSON</button>
      <button id="echo-save" class="action">JSON ↓</button>
      <a id="echo-example" href="../../network/index.html?loss=1">${tr('Потерять команду', 'Lose a command')}</a>
    </div>`,
  )
  document.body.append(dialog)
  dialog.onkeydown = ev => ev.stopPropagation()
  const $ = s => dialog.querySelector(s)
  app.localize(() => {
    $('#echo-example').href = '../../network/index.html?loss=1' + tr('&lang=ru', '')
  })
  const input = $('#echo-cursor')
  let data,
    log,
    loaded = false,
    upload = 0
  const paint = () => {
    const index = +input.value
    $('#echo-index').textContent = index + ' / ' + log.replies.length
    $('#echo-next').disabled = index >= log.replies.length
    const body = $('tbody')
    const last = log.replies[index - 1]
    let accepted = 0,
      stale = 0
    const max = Math.max(1, ...log.rows.map(row => row.ms + (row.elapsed ?? 0)))
    const fragment = document.createDocumentFragment()
    for (const entry of log.rows) {
      const row = document.createElement('tr')
      const visible = entry.rank <= index
      const late = entry.result === 'stale'
      const until = visible
        ? entry.ms + entry.elapsed
        : Math.max(entry.ms, last ? last.ms + last.elapsed : 0)
      if (visible) {
        if (late) stale++
        else accepted++
      }
      row.className = !visible ? 'pending' : late ? 'stale' : 'accepted'
      if (entry === last) row.classList.add('current')
      for (const field of ['#' + entry.seq, entry.ms.toFixed(2), visible ? until.toFixed(2) : '—'])
        row.insertCell().textContent = field
      const timeline = document.createElement('div')
      timeline.className = 'echo-time'
      const bar = document.createElement('span')
      bar.style.left = (100 * entry.ms) / max + '%'
      bar.style.width = (100 * (until - entry.ms)) / max + '%'
      timeline.append(bar)
      row.insertCell().append(timeline)
      row.insertCell().textContent = !visible
        ? tr('Ждём', 'Pending')
        : late
          ? tr('Устарел', 'Stale')
          : tr('Принят', 'Accepted')
      fragment.append(row)
    }
    body.replaceChildren(fragment)
    $('#echo-summary').textContent =
      tr('Принято ', 'Accepted ') +
      accepted +
      '   ·   ' +
      tr('Устарело ', 'Stale ') +
      stale +
      (index === log.replies.length && index > 0 && !stale
        ? tr('   ·   Перестановок нет', '   ·   No reordering')
        : '')
  }
  function show(next, imported = false) {
    const fresh = transcript(vm.module, next)
    upload++
    data = next
    log = fresh
    loaded = imported
    medium()
    input.max = log.replies.length
    input.value = log.replies.length
    paint()
    $('.log-grid').scrollTop = 0
  }
  function medium() {
    const next = data
    const source =
      next.transport === 'Simulation'
        ? tr('Модель · без сети', 'Simulation · no network')
        : next.transport === 'MessageChannel'
          ? tr('MessageChannel · только вкладка', 'MessageChannel · local only')
          : next.ordered
            ? tr('WebRTC · по порядку', 'WebRTC · ordered')
            : tr('WebRTC · без повторов', 'WebRTC · unordered')
    $('#medium').textContent =
      (loaded ? tr('Из файла · ', 'From file · ') : '') +
      source +
      '   ·   ' +
      tr('Окно ', 'Window ') +
      log.rows.length
  }
  app.localize(() => {
    if (dialog.open && log) {
      medium()
      paint()
    }
  })
  function loadLive() {
    const snapshot = live()
    $('#echo-live').disabled = !snapshot.samples.length
    if (snapshot.samples.length) show(snapshot)
    else show(demonstration(vm.module, true))
  }
  $('#echo-live').onclick = loadLive
  $('#echo-reorder').onclick = () => show(demonstration(vm.module, true))
  $('#echo-order').onclick = () => show(demonstration(vm.module, false))
  $('#echo-start').onclick = () => {
    input.value = 0
    paint()
  }
  $('#echo-next').onclick = () => {
    input.value = +input.value + 1
    paint()
  }
  input.oninput = paint
  $('#echo-close').onclick = () => dialog.close()
  $('#echo-save').onclick = () =>
    download(JSON.stringify(data, null, 2) + '\n', 'pulse-trace.json', 'application/json')
  $('#echo-import').onclick = () => $('#echo-file').click()
  $('#echo-file').onchange = async () => {
    const file = $('#echo-file').files?.[0]
    $('#echo-file').value = ''
    if (!file) return
    const token = ++upload
    try {
      if (file.size > 128 * 1024) throw Error('Oversize echo recording')
      const data = JSON.parse(await file.text())
      if (token === upload) show(data, true)
    } catch {
      if (token === upload)
        $('#echo-summary').textContent = tr(
          'Не удалось открыть журнал. Выбери pulse-trace.json до 128 КиБ.',
          'Could not read the recording. Choose a pulse-trace.json file up to 128 KiB.',
        )
    }
  }
  return () => {
    loadLive()
    dialog.showModal()
  }
}
