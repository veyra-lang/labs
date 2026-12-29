import { $, set, number, setup } from '../shared.mjs'
import { traces } from '../../../packages/relay/lib/measure.mjs'
import { createSignalService } from '../../../packages/relay/lib/service.mjs'
import { runFormat } from './connection.mjs'

const settings = ['transport', 'batch', 'width', 'window', 'volume']
const reference = __RELAY_REF__
const preview = createSignalService()
let current,
  report,
  controller,
  error = '',
  phase = 'ready',
  format = '',
  percent = 0,
  reverse = false
let waveData = [],
  cursor = null

function readConfig() {
  const count = Number($('batch').value)
  for (const opt of $('width').options) opt.disabled = Number(opt.value) * count > 32768
  if (Number($('width').value) * count > 32768) $('width').value = String(32768 / count)
  const width = Number($('width').value)
  const calls = Math.min(Number($('volume').value), Math.floor(134217728 / (count * width)))
  return {
    transport: $('transport').value,
    count,
    width,
    calls,
    window: Number($('window').value),
    warmup: Math.min(192, calls >> 2),
  }
}
function label(key) {
  return {
    binary: 'Binary',
    json: 'JSON',
    worker: 'Three workers on this device',
    rtc: 'Three local WebRTC links',
    socket: 'WebSocket to this site’s server',
    ready: 'Ready',
    connecting: 'Connecting',
    running: 'Checking',
    verified: 'Verified',
    stopped: 'Stopped',
    failed: 'Incomplete',
  }[key]
}
function serviceName(n) {
  return ['Sum', 'Amplitude', 'Rising edges'][n]
}
function traceMarkup(samples, i, value) {
  const n = samples.length
  const xy = (v, j) => ((600 * j) / (n - 1)).toFixed(2) + ' ' + (62 - (58 * v) / 255).toFixed(2)
  const path = 'M' + Array.from(samples, xy).join('L')
  const id = 'fill' + i
  return `<div class="wave lane${i}">
    <div class="wave-title"><strong>0${i + 1}</strong><span id="service${i}"></span></div>
    <div class="trace">
      <svg viewBox="0 0 600 66" preserveAspectRatio="none" aria-hidden="true">
        <defs><linearGradient id="${id}" x1="0" x2="0" y1="0" y2="1"><stop stop-color="currentColor" stop-opacity=".36"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs>
        <path d="${path} L600 66 L0 66Z" fill="url(#${id})"/>
        <path d="${path}" fill="none" stroke="currentColor" stroke-width="${n > 256 ? 0.8 : 1.9}" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
      </svg>
      <span class="cursor" id="cursor${i}" hidden></span>
      <input type="range" min="0" max="${n - 1}" value="0" id="sample${i}">
    </div>
    <div class="reading"><span id="result${i}">${number(value)}</span><small id="read${i}"></small></div>
  </div>`
}
function makeWaves() {
  cursor = null
  waveData = []
  const { count, width } = current
  $('waves').innerHTML = [1, 2, 3]
    .map(service => {
      const { data } = traces(service, count, width)[0]
      const answer = preview({ service, count, width, data })
      const first = data.subarray(0, width)
      const value = new DataView(answer.buffer, answer.byteOffset, answer.length).getInt32(0, true)
      waveData.push({ first, value })
      return traceMarkup(first, service - 1, value)
    })
    .join('')
  for (let i = 0; i < 3; i++) {
    const input = $('sample' + i)
    input.oninput = () => inspect(Number(input.value))
    input.onpointermove = event => {
      if (event.pointerType === 'touch' && !event.buttons) return
      const { x, width } = input.getBoundingClientRect()
      inspect(
        Math.max(
          0,
          Math.min(
            current.width - 1,
            Math.round(((event.clientX - x) / width) * (current.width - 1)),
          ),
        ),
      )
    }
    input.onfocus = () => inspect(Number(input.value))
    input.onpointerleave = input.onblur = () => inspect(null)
  }
}
function inspect(index) {
  cursor = index
  const active = index !== null
  set(
    'trace-note',
    active ? 'Sample ' + number(index + 1) + ' / ' + number(current.width) : 'Inspect a trace',
  )
  for (let i = 0; i < 3; i++) {
    const marker = $('cursor' + i),
      input = $('sample' + i)
    marker.hidden = !active
    const { value, first } = waveData[i]
    if (active) {
      input.value = String(index)
      marker.style.left = (100 * index) / (current.width - 1) + '%'
    }
    set('result' + i, number(active ? first[index] : value))
    set('read' + i, active ? 'Sample' : 'Result')
    input.setAttribute(
      'aria-valuetext',
      'Sample ' + (Number(input.value) + 1) + ' · ' + first[Number(input.value)],
    )
  }
}
function row(item, max) {
  const format = item.format
  const metric = (title, val, style = '') =>
    `<div class="cell" ${style}><span class="mobile-label">${title}</span><b>${val}</b></div>`
  return `<article class="result-row ${format}">
    <h3>${label(format)}</h3>
    ${metric('Records/s', number(item.recordsPerSecond), 'style="--share:' + (100 * item.recordsPerSecond) / max + '%"')}
    ${metric('Calls/s', number(item.callsPerSecond))}
    ${metric('95% within', number(item.p95 / 1000, 3) + ' ms')}
    ${metric('99% within', number(item.p99 / 1000, 3) + ' ms')}
    ${metric('Bytes per call', number(item.meanBytes))}
  </article>`
}
function renderResults() {
  const { count, width, window } = current
  const baseline =
    !report && window === 8 && phase === 'ready'
      ? reference.filter(r => r.count === count && r.width === width)
      : []
  const data = report?.rows ?? baseline
  const measured = !!report?.rows.length
  $('save').hidden = !measured || phase !== 'verified'
  $('measurements').hidden = !data.length
  $('empty').hidden = !!data.length
  set('result-title', baseline.length ? 'Local reference' : 'Your results')
  set(
    'result-note',
    baseline.length ? '5 runs · Node.js · loopback' : measured ? label(current.transport) : '',
  )
  const max = Math.max(1, ...data.map(r => r.recordsPerSecond))
  $('metrics').innerHTML = data.map(item => row(item, max)).join('')
  set(
    'empty',
    controller
      ? 'Running the same workload in two formats…'
      : 'Start a test to see your measured results.',
  )
  let summary = ''
  if (measured) {
    const checked = data.reduce((sum, r) => sum + r.verified, 0)
    summary = number(checked) + ' records checked'
    if (data.length === 2) summary += ' · ' + (number(data[0].calls) + ' calls per format')
  } else if (baseline.length) {
    summary = 'Run the test to replace these numbers with a measurement on your device.'
  }
  set('summary', summary)
  $('summary').hidden = !summary
}
function showState() {
  document.body.dataset.phase = phase
  let text = label(phase)
  if (controller) text = label(format) + ' · ' + (phase === 'running' ? percent + '%' : text)
  set('phase', text)
  set('run-label', controller ? 'Stop' : phase === 'verified' ? 'Run again' : 'Start test')
  $('settings').disabled = !!controller
  $('run').classList.toggle('running', !!controller)
  const notice =
    error === 'rtc'
      ? 'WebRTC could not connect locally. Try the in-tab connection.'
      : error === 'socket'
        ? 'WebSocket is unavailable. Check the server and its address.'
        : error
          ? 'A call failed or a reply was invalid. The test stopped.'
          : ''
  $('error').hidden = !notice
  set('error', notice)
}
function refreshResults() {
  if (!__RELAY_SERVER__) {
    const option = $('transport').querySelector('[value=socket]')
    option.disabled = true
    option.textContent = 'WebSocket · requires server'
  }
  set('trace-size', number(current.width) + ' samples per record')
  set('volume-hint', number(current.calls * 3) + ' calls per format')
  set('privacy', label(current.transport) + ' · ' + 'Generated data only')
  for (let i = 0; i < 3; i++) {
    set('service' + i, serviceName(i))
    $('sample' + i).setAttribute('aria-label', serviceName(i) + ' · sample')
  }
  inspect(cursor)
  showState()
  renderResults()
}
function configure() {
  if (controller) return
  current = readConfig()
  error = ''
  phase = 'ready'
  report = null
  makeWaves()
  refreshResults()
}
for (const id of settings) $(id).onchange = configure

$('run').onclick = async () => {
  if (controller) {
    controller.abort()
    return
  }
  controller = new AbortController()
  const { signal } = controller
  error = ''
  const order = reverse ? ['json', 'binary'] : ['binary', 'json']
  reverse = !reverse
  report = {
    schema: 'veyra.relay.browser.1',
    config: current,
    latency: 'microseconds per batch',
    order,
    rows: [],
  }
  try {
    for (const key of order) {
      format = key
      phase = 'connecting'
      percent = 0
      showState()
      renderResults()
      const trial = await runFormat(current, key, signal, progress => {
        phase = 'running'
        percent = Math.floor((progress.done * 100) / progress.total)
        showState()
      })
      signal.throwIfAborted()
      report.rows.push({
        format,
        ...trial,
        meanBytes: Math.round((trial.bytesIn + trial.bytesOut) / trial.calls),
      })
      report.rows.sort((a, b) => a.format.localeCompare(b.format))
      renderResults()
    }
    phase = 'verified'
  } catch {
    phase = signal.aborted ? 'stopped' : 'failed'
    if (!signal.aborted) error = phase === 'failed' && percent === 0 ? current.transport : 'invalid'
  } finally {
    controller = null
    refreshResults()
  }
}
$('save').onclick = () => {
  if (!report || phase !== 'verified') return
  const href = URL.createObjectURL(
    new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }),
  )
  const a = document.createElement('a')
  a.href = href
  a.download = 'veyra-rpc.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(href), 1000)
}
window.addEventListener('pagehide', () => controller?.abort())
current = readConfig()
makeWaves()
setup(refreshResults)
