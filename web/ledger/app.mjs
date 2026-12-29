import { runtime } from './model.mjs'
import { walkthrough } from './walkthrough.mjs'
import {
  labels,
  choices,
  columns,
  csv,
  dimensions,
  maxBytes,
  normalize,
  parse,
  resultCsv,
  sample,
  totals,
  unit,
  valueMax,
  words,
  writeOrders,
  checkPlan,
} from './orders.mjs'

const $ = name => document.getElementById(name)
const money = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 })
const integer = new Intl.NumberFormat('en-US')
function el(tag, content = '', className = '') {
  const node = document.createElement(tag)
  node.className = className
  node.textContent = content
  return node
}
function download(name, data) {
  const link = el('a')
  link.download = name
  link.href = URL.createObjectURL(new Blob([data], { type: 'text/csv;charset=utf-8' }))
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}
const table = runtime(__LEDGER_PROGRAM__)
let rows = sample(),
  fileName = 'Sample data',
  dirty = false,
  offset = 0
const pageSize = 8
let worker = null,
  key = 'small',
  run = 0,
  modelAnswer = null,
  plan = null,
  results = []
let lastQuestion = '',
  busy = true
const defaults = [1, 0, 0, 0, 0, 0]
const input = $('question')
const slots = ['Measure', 'Group by', 'City', 'Channel', 'Status', 'Order']
const showTrace = walkthrough(__LEDGER_LISTING__, choices, slots, () => $('ask').requestSubmit())
let pendingQuestion = ''
const fields = choices.map((list, i) => {
  const label = el('label', slots[i])
  const select = el('select')
  for (const [n, name] of list.entries()) {
    const option = el('option', name)
    option.value = n
    if (i === 0 && n === 0) option.disabled = true
    select.append(option)
  }
  select.disabled = true
  select.addEventListener('change', () => {
    plan = [...(plan || defaults)]
    plan[i] = Number(select.value)
    if (i === 0 && plan[0] === 0) plan[0] = 1
    if (!plan[1]) plan[5] = 0
    calculate()
  })
  label.append(select)
  $('fields').append(label)
  return select
})
const display = (s, type = '') => {
  $('status').textContent = s
  $('status').className = type
}
function markBusy(flag) {
  busy = flag
  $('model').disabled = flag
  $('send').disabled = flag
  $('rerun').disabled = flag || !worker
  $('send').textContent = flag ? 'Reading…' : 'Ask ↵'
  $('dashboard').setAttribute('aria-busy', String(flag))
  for (const control of fields) control.disabled = flag || !plan
  $('reset-plan').disabled = flag
  $('export-answer').disabled = flag || !results.length
  for (const btn of document.querySelectorAll('[data-ask]')) btn.disabled = flag
}
function message() {
  if (!modelAnswer) return
  if (input.value.trim() !== lastQuestion) {
    display('Showing the previous answer. Choose Ask to run the edited question.', 'warning')
    return
  }
  if (!checkPlan(modelAnswer.plan)) {
    display(
      'The model chose conflicting fields. Review the selection before calculating.',
      'warning',
    )
    return
  }
  if (modelAnswer.unknown.length) {
    const unknown = modelAnswer.unknown
    display(
      'Unrecognised words — ' +
        unknown.slice(0, 6).join(', ') +
        (unknown.length > 6 ? '…' : '') +
        '. Check the interpretation.',
      'warning',
    )
    return
  }
  if (modelAnswer.plan[0] !== 0 && modelAnswer.likelihood.some(p => p < 0.65)) {
    display(
      'The model was uncertain about at least one choice. Check the fields before using the result.',
      'warning',
    )
    return
  }
  display('')
}
function inspect(reply) {
  const root = $('inspect')
  root.replaceChildren()
  root.append(
    el(
      'p',
      reply.used +
        ' input tokens including the question boundary. The bars show the final hidden state’s root mean square at each layer.',
    ),
  )
  const stream = el('div', '', 'activity')
  const peak = Math.max(1e-8, ...reply.activations)
  for (const [i, n] of reply.activations.entries()) {
    const bar = el('div')
    bar.style.height = (100 * n) / peak + '%'
    bar.title = 'Layer ' + (i + 1) + ' · ' + n.toFixed(3)
    stream.append(bar)
  }
  root.append(
    stream,
    el(
      'p',
      'Model choices before edits. Scores are probabilities within each menu, not measured accuracy.',
    ),
  )
  const details = el('dl')
  for (const [i, id] of reply.plan.entries()) {
    if (!reply.plan[0] && i > 0) break
    const text = choices[i][id] + ' · ' + (reply.likelihood[i] * 100).toFixed(1) + '%'
    details.append(el('dt', slots[i]), el('dd', text))
  }
  root.append(details)
}
function renderChart() {
  const chart = $('chart')
  chart.replaceChildren()
  const metric = plan[0],
    group = plan[1]
  const max = Math.max(0, ...results.map(r => r.value ?? 0))
  const names = ['', 'city', 'channel', 'status']
  $('outcome').textContent = choices[0][metric] + (group ? ' by ' + names[group] : '')
  const selected = plan.slice(2, 5).flatMap((n, i) => (n ? [choices[i + 2][n]] : []))
  const total = Array.from(table.arrays.counts).reduce((a, b) => a + b, 0)
  $('unit').textContent = [
    integer.format(total) + (total === 1 ? ' order' : ' orders'),
    unit(metric),
    ...selected,
  ].join(' · ')
  if (!results.length || results[0].value === null) {
    chart.append(
      el(
        'p',
        'No orders match the selected filters. Try another city, channel or status.',
        'empty',
      ),
    )
  } else if (!group) {
    const hero = el('div', '', 'amount')
    hero.append(el('strong', money.format(results[0].value)), el('span', unit(metric)))
    chart.append(hero)
  } else {
    const list = el('ol', '', 'bands')
    for (const entry of results) {
      const row = el('li'),
        bar = el('div', '', 'bar-value')
      const width = max > 0 ? (entry.value / max) * 100 : 0
      const value = el('div')
      value.style.setProperty('--extent', width + '%')
      bar.append(value)
      const title = el('div', '', 'pair')
      title.append(el('span', entry.name), el('strong', money.format(entry.value)))
      row.append(title, bar)
      list.append(row)
    }
    chart.append(list)
  }
  const note =
    plan[4] === 0
      ? 'All statuses included, even cancelled and refunded orders.'
      : choices[4][plan[4]][0].toUpperCase() + choices[4][plan[4]].slice(1) + ' orders only.'
  $('footnote').textContent = note + (plan[5] > 2 ? ' Ties use alphabetical order.' : '')
}
function calculate() {
  $('summary').textContent = fileName + ' · ' + integer.format(rows.length) + ' rows'
  const allowed = plan && checkPlan(plan) && plan[0] !== 0
  fields.forEach((select, i) => {
    select.value = String(plan?.[i] ?? 0)
    select.disabled = busy || !plan || (!allowed && i > 0) || (i === 5 && !plan[1])
  })
  $('reset-plan').hidden = !modelAnswer || !plan || plan.every((n, i) => n === modelAnswer.plan[i])
  if (!allowed) {
    results = []
    $('chart').replaceChildren()
    $('unit').textContent = ''
    $('footnote').textContent = ''
    if (plan) {
      $('outcome').textContent = plan[0] ? 'Check the grouping' : 'Outside this table'
      $('chart').append(
        el(
          'p',
          plan[0]
            ? 'A ranking needs a group. Choose a city, status or channel, or remove the ranking.'
            : 'Each row has a city, sales channel, status, amount, delivery time and item count. Customer names and dates are missing. Try a question about one of these six columns.',
          'empty',
        ),
      )
      if (!plan[0]) {
        const related = el('button', 'Try revenue by city →', 'try-related')
        related.type = 'button'
        related.onclick = () => document.querySelector('[data-ask]').click()
        $('chart').append(related)
      }
      if (plan[0]) {
        fields[1].disabled = busy
        fields[5].disabled = busy
      }
    }
    $('export-answer').disabled = true
    if (modelAnswer) showTrace(modelAnswer, key, lastQuestion, rows.length, results)
    return
  }
  results = totals(table, rows.length, plan)
  if (modelAnswer) showTrace(modelAnswer, key, lastQuestion, rows.length, results)
  renderChart()
  $('export-answer').disabled = busy || !results.length
}
function accept(reply) {
  modelAnswer = reply
  lastQuestion = pendingQuestion
  plan = [...reply.plan]
  $('timing').textContent =
    (key === 'small' ? '7.2M' : '441M') + ' · ' + reply.ms.toFixed(1) + ' ms'
  markBusy(false)
  inspect(reply)
  calculate()
  message()
}
function submit() {
  if (busy) return
  if (!worker) {
    display('Choose a model to start again.', 'warning')
    return
  }
  const text = input.value.trim()
  if (!text) {
    input.focus()
    display('Enter a question about orders.', 'warning')
    return
  }
  pendingQuestion = text
  for (const button of document.querySelectorAll('[data-ask]')) {
    if (button.dataset.ask === text) button.setAttribute('aria-current', 'true')
    else button.removeAttribute('aria-current')
  }
  markBusy(true)
  display('Reading the question…')
  worker.postMessage({ id: ++run, key, question: text })
}
function choose(next, file) {
  const previous = worker
  const url = URL.createObjectURL(new Blob([__LEDGER_WORKER__], { type: 'text/javascript' }))
  // A file: page in WebKit can still be fetching the worker when the
  // constructor returns. Its first reply confirms that the blob was read.
  let fresh,
    released = false
  function release() {
    if (released) return
    released = true
    URL.revokeObjectURL(url)
  }
  markBusy(true)
  const ticket = ++run
  display('Loading the local model…')
  function failed(error) {
    release()
    fresh?.terminate()
    if (ticket !== run) return
    markBusy(false)
    $('model').disabled = false
    if (previous) {
      worker = previous
      calculate()
    } else {
      $('send').disabled = true
      $('outcome').textContent = 'The model could not load'
      $('chart').replaceChildren(el('p', 'Choose the included model to retry.', 'empty'))
    }
    display(error, 'warning')
  }
  try {
    fresh = new Worker(url)
  } catch {
    return failed('This browser could not start the model worker.')
  }
  fresh.onerror = () => {
    release()
    if (ticket === run)
      failed('The model worker stopped. Close other tabs or try the included model.')
    else if (worker === fresh) {
      worker.terminate()
      worker = null
      markBusy(false)
      $('send').disabled = true
      display('The model worker stopped. Choose a model to start again.', 'warning')
    }
  }
  fresh.onmessage = ({ data }) => {
    release()
    if (data.id !== run) return
    if (data.error) {
      if (data.id === ticket) return failed(data.error)
      markBusy(false)
      if (plan) calculate()
      display(data.error + ' The last successful answer is unchanged.', 'warning')
      return
    }
    if (data.loaded) {
      previous?.terminate()
      worker = fresh
      key = next
      $('model-name').textContent = key === 'small' ? 'Local model · 7.2M' : 'Qwen3 LLM · 441M'
      $('model').dataset.which = key
      markBusy(false)
      if (!input.value.trim()) input.value = input.defaultValue
      submit()
    } else accept(data.result)
  }
  try {
    fresh.postMessage({ id: ticket, key: next, packed: file || $('packed').content.textContent })
  } catch {
    failed('The model could not load. Try the included model again.')
  }
}
function showPage() {
  const target = $('rows')
  target.replaceChildren()
  const end = Math.min(rows.length, offset + pageSize)
  for (let ix = offset; ix < end; ix++) {
    const tr = el('tr')
    const row = rows[ix]
    const th = el('th', String(ix + 1).padStart(2, '0'))
    th.scope = 'row'
    tr.append(th)
    for (const [col, content] of words(row).entries()) {
      const td = el('td')
      const control = el(col < 3 ? 'select' : 'input')
      control.setAttribute('aria-label', 'Order ' + (ix + 1) + ' ' + labels[col].toLowerCase())
      if (col < 3) {
        for (const str of dimensions[col]) control.append(el('option', str))
      } else {
        control.inputMode = 'numeric'
        control.maxLength = 10
        control.pattern = '[0-9]+'
        control.title = 'Whole number from 0 to ' + valueMax
      }
      control.value = content
      control.addEventListener('change', () => {
        try {
          const n = normalize(control.value, col)
          $('file-status').textContent = ''
          if (row[col] !== n) {
            row[col] = n
            dirty = true
            table.arrays[columns[col]][ix] = n
            calculate()
            updateLabel()
          }
        } catch (error) {
          $('file-status').textContent = error.message + ' Kept the previous value.'
        }
        control.value = words(row)[col]
      })
      td.append(control)
      tr.append(td)
    }
    target.append(tr)
  }
  $('prev').disabled = offset === 0
  $('next').disabled = end === rows.length
  $('range').textContent = offset + 1 + '–' + end + ' of ' + integer.format(rows.length)
  updateLabel()
}
function updateLabel() {
  $('file-name').textContent =
    fileName +
    ' · ' +
    integer.format(rows.length) +
    (rows.length === 1 ? ' row' : ' rows') +
    (dirty ? ' · edited' : '')
  $('sample').hidden = fileName === 'Sample data' && !dirty
}
function replaceRows(data, name) {
  writeOrders(table, data)
  rows = data
  fileName = name
  offset = 0
  dirty = false
  $('file-status').textContent = ''
  showPage()
  calculate()
}
$('next').onclick = () => {
  offset += pageSize
  showPage()
}
$('prev').onclick = () => {
  offset = Math.max(0, offset - pageSize)
  showPage()
}
$('save-csv').onclick = () => download('orders.csv', csv(rows))
$('get-sample').onclick = () => download('sample.csv', csv(sample()))
$('export-answer').onclick = () => download('answer.csv', resultCsv(plan, results))
$('sample').onclick = () => replaceRows(sample(), 'Sample data')
$('import').onclick = () => $('file').click()
$('file').onchange = async e => {
  const file = e.target.files[0]
  e.target.value = ''
  if (!file) return
  try {
    if (file.size > maxBytes) throw Error('Choose a CSV under 4 MiB.')
    const raw = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())
    const data = parse(raw)
    replaceRows(data, file.name)
  } catch (error) {
    $('file-status').textContent = error.message + ' Your current table is unchanged.'
  }
}
$('ask').onsubmit = e => {
  e.preventDefault()
  submit()
}
for (const button of document.querySelectorAll('[data-ask]')) {
  button.onclick = () => {
    input.value = button.dataset.ask
    submit()
  }
}
input.oninput = () => {
  if (!busy) message()
}
$('reset-plan').onclick = () => {
  plan = [...modelAnswer.plan]
  calculate()
}
function info(key, title) {
  for (const el of $('info').querySelectorAll('section')) el.hidden = el.id !== key
  $('info-title').textContent = title
  $('info').showModal()
}
$('model').onclick = () => info('models', 'Choose a model')
$('about').onclick = () => info('guide', 'How Ledger works')
$('guide-code').onclick = () => $('info').close()
$('schema').onclick = () => info('format', 'Your order table')
$('small').onclick = () => {
  $('info').close()
  choose('small')
}
$('large').onclick = () => $('weights').click()
$('weights').onchange = e => {
  const file = e.target.files[0]
  e.target.value = ''
  if (!file) return
  $('info').close()
  if (file.size !== __LEDGER_LARGE_SIZE__) {
    display('Choose the 442.7 MB Ledger adaptation. The active model is unchanged.', 'warning')
    return
  }
  choose('large', file)
}
replaceRows(rows, fileName)
choose('small')
