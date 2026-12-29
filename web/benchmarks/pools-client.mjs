import { linkState } from '../site/location.mjs'
const link = linkState()
const { steps, units, context } = __STUDY__
const $ = id => document.getElementById(id)
const seek = $('seek'),
  lane = $('lane'),
  measure = $('measure'),
  unit = $('unit')
const names = {
  capacityBytes: 'Reserved space',
  rssBytes: 'Resident process',
  linearBytes: 'Wasm linear memory',
  liveBytes: 'Live data',
}
const labels = {
  runtime: 'Runtime only',
  empty: 'Pool created',
  reject_partial: 'Burst over the limit',
  reject_negative: 'Negative size rejected',
  burst_64: 'Add 64 particles',
  burst_961: 'Add 961 particles',
  compact_middle: 'Remove expired particles',
  back_to_1024: 'Return to 1,024 particles',
  reuse_8192: 'Reuse for 8,192 particles',
  reuse_expired: 'Particles expire',
  peak_expired: 'Largest burst expires',
  reuse_after_clear: 'Use the cleared pool',
  after_gc: 'After collection',
  regrown_frame: 'Move after reuse',
  last_reset: 'Last reset',
  drop: 'Pool removed',
}
function eventName(sample, index) {
  const important = steps.find(x => x.index === index)
  if (important) return important.label
  const label = sample.name
  if (labels[label]) return labels[label]
  return label[0].toUpperCase() + label.slice(1).replaceAll('_', ' ')
}
const count = n => n.toLocaleString('en-US')
function value(n) {
  if (!Number.isFinite(n)) return '—'
  if (unit.value === 'bytes') return count(n) + ' B'
  // Match the source tables, including exact ties such as 6.625 MiB.
  const real = (n * 100) / 1048576
  const low = Math.floor(real)
  const rounded = real - low === 0.5 ? low + (low % 2) : Math.round(real)
  return (rounded / 100).toFixed(2) + ' MiB'
}
const active = () => units.find(row => row.id === lane.value)
function draw(row, key, i) {
  const series = row.policies.map(p => p.samples.map(frame => frame[key]))
  const max = Math.max(1, ...series.flat())
  const coords = index => (index * 760) / (series[0].length - 1)
  const y = n => 220 - (196 * n) / max
  let chart = ''
  for (const height of [24, 73, 122, 171, 220])
    chart += '<path d="M0 ' + height + 'H760" class="grid-line"/>'
  for (const [which, values] of series.entries()) {
    let d = 'M0 ' + y(values[0])
    for (let n = 1; n < values.length; n++) {
      const target = coords(n)
      d += 'H' + target + 'V' + y(values[n])
    }
    const cls = which ? 'growing' : 'fixed'
    chart += '<path class="' + cls + '" d="' + d + '"/>'
  }
  const x = coords(i)
  chart += '<path class="marker" d="M' + x + ' 7V237"/>'
  series.forEach((v, k) => {
    chart +=
      '<circle class="' +
      (k ? 'growing' : 'fixed') +
      '" cx="' +
      x +
      '" cy="' +
      y(v[i]) +
      '" r="' +
      (k ? 5 : 8) +
      '"/>'
  })
  $('step-plot').innerHTML = chart
  $('step-plot').setAttribute(
    'aria-label',
    row.name +
      '. ' +
      names[key] +
      '. Scale zero to ' +
      value(max) +
      '. Fixed ' +
      value(series[0][i]) +
      ', growing ' +
      value(series[1][i]) +
      '.',
  )
  $('peak-value').textContent = value(max)
}
function change() {
  const row = active()
  const wasm = row.domain === 'wasm'
  measure.querySelector('option[value=linearBytes]').disabled = !wasm
  if (!wasm && measure.value === 'linearBytes') measure.value = 'capacityBytes'
  const key = measure.value,
    i = Number(seek.value)
  const [a, b] = row.policies.map(mode => mode.samples[i])
  const stage = eventName(a, i)
  $('event-name').textContent = stage
  $('event-number').textContent = i + 1
  seek.setAttribute('aria-valuetext', stage + ', ' + count(a.live) + ' particles')
  for (const btn of document.querySelectorAll('[data-index]')) {
    btn.setAttribute('aria-pressed', String(Number(btn.dataset.index) === i))
  }
  $('live-count').textContent = count(a.live) + ' particles'
  $('fixed').textContent = value(a[key])
  $('grow').textContent = value(b[key])
  const difference = b[key] - a[key]
  let delta = !difference
    ? 'The two policies match here.'
    : (difference < 0 ? 'Growing' : 'Fixed') +
      ' uses ' +
      value(Math.abs(difference)) +
      ' less at this step.'
  if (difference !== 0 && unit.value === 'mib' && value(Math.abs(difference)) === '0.00 MiB')
    delta =
      (difference < 0 ? 'Growing' : 'Fixed') +
      ' uses ' +
      count(Math.abs(difference)) +
      ' B less at this step.'
  if (!a.accepted) delta += ' No particles were added.'
  $('difference').textContent = delta
  $('reading').textContent = {
    capacityBytes:
      'Each live particle needs 32 bytes. Both pools can keep room for later use. The operating system can delay supplying actual pages until the program touches them.',
    liveBytes:
      'Live bytes count the particles still in play. A gap here would mean the two versions did different work.',
    rssBytes:
      'The resident total includes code and runtime data. The fixed range here was ' +
      value(a.rssBytesRange[0]) +
      ' to ' +
      value(a.rssBytesRange[1]) +
      '. Growing ranged from ' +
      value(b.rssBytesRange[0]) +
      ' to ' +
      value(b.rssBytesRange[1]) +
      '. Compare the peaks across all three runs below.',
    linearBytes:
      'Linear memory counts 64 KiB pages associated with the whole Wasm instance. It can include a stack and allocator. The host process is separate.',
  }[key]
  draw(row, key, i)
  $('current-heading').textContent = names[key] + ' · ' + stage
  for (const other of units) {
    const tr = document.querySelector('[data-row="' + other.id + '"]')
    tr.querySelector('button').setAttribute('aria-pressed', String(row === other))
    const [f, g] = other.policies
    const list = [f.samples[i][key], g.samples[i][key], f.trials[0].median, g.trials[0].median]
    for (const [index, field] of [...tr.querySelectorAll('td')].entries())
      field.textContent = value(list[index])
  }
  const holder = $('peak-compare')
  holder.replaceChildren()
  for (const k of [1, 2, 0]) {
    const tr = document.createElement('tr')
    const cell = document.createElement('th')
    cell.scope = 'row'
    cell.textContent = k ? 'Control ' + k : 'Main'
    tr.append(cell)
    for (const mode of row.policies) {
      const metric = document.createElement('td')
      metric.textContent = value(mode.trials[k].median)
      tr.append(metric)
    }
    holder.append(tr)
  }
  $('series-title').textContent = row.name
  $('storage-note').textContent = row.storage
  bookmark()
}
function bookmark() {
  if (location.protocol === 'file:') return
  const url = new URL(location.href)
  const [first, second] = selectors
  for (const [param, control] of Object.entries({ lane, measure, unit, step: seek, first, second }))
    url.searchParams.set(param, control.value)
  url.searchParams.set(
    'topic',
    document.querySelector('[data-section][aria-pressed=true]').dataset.section,
  )
  link(url)
}
const params = new URLSearchParams(location.search)
for (const element of [lane, measure, unit]) {
  if ([...element.options].some(o => o.value === params.get(element.id)))
    element.value = params.get(element.id)
  element.addEventListener('change', change)
}
if (params.has('step') && /^[0-9]+$/.test(params.get('step'))) seek.value = params.get('step')
seek.oninput = change
for (const button of document.querySelectorAll('button[data-index]'))
  button.onclick = () => {
    seek.value = button.dataset.index
    change()
  }
for (const button of document.querySelectorAll('button[data-lane]'))
  button.onclick = () => {
    lane.value = button.dataset.lane
    change()
    lane.focus({ preventScroll: true })
    $('pool-run').scrollIntoView()
  }
const selectors = [$('side-0'), $('side-1')]
function highlight(which) {
  const other = 1 - which
  if (selectors[0].value === selectors[1].value)
    selectors[other].value = selectors[which].value === 'veyra' ? 'rust' : 'veyra'
  selectors.forEach((element, i) => {
    $('context-' + i).textContent = context[element.value]
  })
  for (const item of document.querySelectorAll('[data-owner]')) {
    const pos = selectors.findIndex(s => s.value === item.dataset.owner)
    item.hidden = pos < 0
    if (pos < 0) continue
    item.style.order = String(pos + 1)
    item.style.gridColumn = String(pos + 1)
  }
}
selectors.forEach((control, i) => {
  const value = params.get(i ? 'second' : 'first')
  if (value && Object.hasOwn(context, value)) control.value = value
  control.onchange = () => {
    highlight(i)
    bookmark()
  }
})
function selectTopic(b) {
  for (const button of document.querySelectorAll('[data-section]'))
    button.setAttribute('aria-pressed', String(button === b))
  for (const sheet of document.querySelectorAll('[data-sheet]'))
    sheet.hidden = sheet.dataset.sheet !== b.dataset.section
}
for (const button of document.querySelectorAll('[data-section]')) {
  if (button.dataset.section === params.get('topic')) selectTopic(button)
  button.onclick = () => {
    selectTopic(button)
    bookmark()
  }
}
highlight(0)
change()
