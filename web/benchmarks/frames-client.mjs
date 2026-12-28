import { combine, parseProfile, middle } from './profile.mjs'

const $ = id => document.getElementById(id)
import { indexPictures, previewFrames } from './pictures.mjs'
const pictures = previewFrames($('pictured'), $('no-film'))
const games = __GAMES__
const film = $('film'),
  slider = $('seek'),
  chooser = $('choose-run')
const tags = { logicMs: 'Rules per tick', frameDataMs: 'Frame data', drawMs: 'Drawing' }
let selected,
  report,
  index = 0,
  mode = 'drawMs',
  peak = 0,
  frameId = 0
let series = []
const decimal = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 4 })
const time = ms =>
  !ms
    ? '0 ms'
    : ms < 0.001
      ? decimal.format(ms * 1000000) + ' ns'
      : ms < 1
        ? decimal.format(ms * 1000) + ' µs'
        : decimal.format(ms) + ' ms'
function label(tag, s) {
  const n = document.createElement(tag)
  n.textContent = s
  return n
}
const hasMovie = () => Boolean(selected?.id)
const hasPictures = () => Boolean(selected?.images?.size)
function stop() {
  cancelAnimationFrame(frameId)
  frameId = 0
  film.pause()
  $('roll').textContent = 'Play'
}
function track() {
  const n = Math.min(report.samples.length - 1, Math.floor(film.currentTime * 30 + 0.00001))
  if (index !== n) pick(n, false)
  if (!film.ended && !film.paused) frameId = requestAnimationFrame(track)
  else stop()
}
function place() {
  if (!hasMovie() || !film.readyState) return
  const to = (index + 0.44) / 30
  if (Math.abs(film.currentTime - to) > 0.001) film.currentTime = to
}
film.onloadedmetadata = place
film.onended = () => {
  stop()
  pick(report.samples.length - 1)
}
film.onerror = () => {
  if (!hasMovie() || !film.hasAttribute('src')) return
  $('no-film').textContent =
    'This browser could not decode the recording. Try a different browser or read the timing table below.'
  $('no-film').hidden = false
  $('roll').disabled = true
  stop()
}
$('roll').onclick = async () => {
  if (!hasMovie()) return
  if (frameId) return stop()
  if (index === report.samples.length - 1) pick(0)
  film.playbackRate = 0.5
  try {
    await film.play()
    $('roll').textContent = 'Pause'
    frameId = requestAnimationFrame(track)
  } catch {
    film.onerror()
  }
}
$('prev').onclick = () => pick(index - 1)
$('video-seek').oninput = e => pick(Number(e.currentTarget.value))
$('review-tick').onclick = () => {
  stop()
  $('video-seek').focus({ preventScroll: true })
  $('native-replay').scrollIntoView({ block: 'center' })
}
$('next').onclick = () => pick(index + 1)
$('slowest').onclick = () => pick(peak)
slider.oninput = () => pick(Number(slider.value))
const graph = $('cost-graph')
function pointer(e) {
  const rect = graph.getBoundingClientRect()
  pick(Math.floor(((e.clientX - rect.x) * report.samples.length) / rect.width))
}
graph.onpointerdown = e => {
  if (e.button !== 0 || !e.isPrimary) return
  graph.setPointerCapture(e.pointerId)
  pointer(e)
}
graph.onpointermove = e => {
  if (graph.hasPointerCapture(e.pointerId)) pointer(e)
}
function paintComparison(tick) {
  const pair = selected.paired
  $('paint-cost').hidden = !pair
  if (!pair) return
  const { direct, cached, peak, frames } = pair
  const box = $('paint-rows')
  const max = Math.max(direct[index], cached[index], 1e-8)
  const rows = []
  for (const [name, value] of [
    ['Draw every shape', direct[index]],
    ['Reuse artwork', cached[index]],
  ]) {
    const row = label('div', name)
    const mark = document.createElement('i')
    mark.style.width = (value * 100) / max + '%'
    row.append(label('b', time(value)), mark)
    rows.push(row)
  }
  box.replaceChildren(...rows)
  const difference = direct[index] - cached[index]
  const bytes = report.storage.drawingCache.toLocaleString('en-US')
  $('cache-summary').textContent =
    'At tick ' +
    tick +
    ', ' +
    (difference === 0
      ? 'both builds took the same time.'
      : 'reusing artwork took ' +
        time(Math.abs(difference)) +
        (difference > 0 ? ' less.' : ' more.')) +
    ' The cache held up to ' +
    bytes +
    ' bytes.'
  $('cache-detail').textContent =
    'Across the run, the median drawing time was ' +
    time(middle(direct)) +
    ' without the cache and ' +
    time(middle(cached)) +
    ' with it. In ' +
    frames +
    ' frame comparisons at several display scales the largest colour difference was ' +
    peak +
    ' out of 255.'
}
function pick(n, move = true) {
  if (move) stop()
  index = Math.max(0, Math.min(report.samples.length - 1, n))
  const row = report.samples[index]
  slider.value = String(index)
  $('video-seek').value = String(index)
  $('video-seek').setAttribute(
    'aria-valuetext',
    'Tick ' + row.tick + ', ' + time(row.drawMs) + ' for drawing',
  )
  $('prev').disabled = index === 0
  $('next').disabled = index === report.samples.length - 1
  const t = (row.tick / report.hz).toFixed(3)
  $('frame-no').textContent = 'Tick ' + row.tick + ' · ' + t + ' s'
  slider.setAttribute(
    'aria-valuetext',
    'Tick ' + row.tick + ', ' + tags[mode] + ', ' + time(series[index]),
  )
  $('window-title').textContent = 'Sample ' + (index + 1) + ' of ' + report.samples.length
  $('span-explained').textContent =
    (row.steps === 1 ? 'One simulation tick' : row.steps + ' simulation ticks') +
    ' and one render at ' +
    report.width +
    ' × ' +
    report.height +
    '.'
  const dl = $('frame-parts')
  dl.replaceChildren()
  for (const [name, v] of [
    ['Advance rules', row.logicMs],
    ['Read frame data', row.frameDataMs],
    ['Draw the frame', row.drawMs],
  ]) {
    dl.append(label('dt', name), label('dd', time(v)))
  }
  $('frame-total').textContent = row.nodes
    ? row.nodes + ' scene nodes · ' + row.events + ' recent events'
    : row.shapes + ' visible shapes · ' + row.events + ' active effects'
  const stats = $('visible-stats')
  stats.replaceChildren()
  const labels = selected?.observations?.[index] ?? [
    ['Ticks', row.tick],
    ['Tick rate', report.hz + ' Hz'],
    ['Frame', index + 1],
  ]
  for (const [key, value] of labels) {
    const column = label('span', key + ' ')
    column.append(label('b', String(value)))
    stats.append(column)
  }
  for (const el of graph.querySelectorAll('.chosen')) el.classList.remove('chosen')
  graph.querySelector('[data-index="' + index + '"]')?.classList.add('chosen')
  const value = series[index]
  $('caption').textContent =
    tags[mode] +
    ' at tick ' +
    row.tick +
    ' · ' +
    time(value) +
    (mode === 'logicMs' ? ' per step, averaged over this interval.' : '.')
  if (hasMovie()) {
    $('open-game').href = '../studio/start.html#' + selected.id + '/en/tick/' + row.tick
    $('open-game').textContent =
      row.tick === report.state.tick ? 'Inspect finish' : 'Play from here'
  }
  if (hasPictures()) pictures.show(report, selected.images, index)
  paintComparison(row.tick)
  if (move) place()
}
function chart() {
  const data = report.samples
  series = data.map(s => (mode === 'logicMs' ? s.logicMs / s.steps : s[mode]))
  const max = Math.max(...series),
    central = middle(series),
    ranked = [...series].sort((a, b) => a - b)
  const p95 = ranked[Math.ceil(series.length * 0.95) - 1]
  peak = series.indexOf(max)
  $('distribution-summary').textContent =
    'Median ' + time(central) + ' · 95th percentile ' + time(p95) + ' · Peak ' + time(max)
  const span = Math.max(200, graph.getBoundingClientRect().width)
  graph.setAttribute('viewBox', '0 0 ' + span + ' 151')
  const marks = []
  function mark(tag, attrs) {
    const n = document.createElementNS('http://www.w3.org/2000/svg', tag)
    for (const [key, val] of Object.entries(attrs)) n.setAttribute(key, val)
    marks.push(n)
  }
  for (const y of [6, 41, 76, 111, 146]) {
    mark('line', { x1: 0, x2: span, y1: y, y2: y, stroke: '#dad9ce' })
  }
  const w = span / data.length
  series.forEach((v, i) => {
    const h = max === 0 ? 1 : Math.max(1, 140 * (v / max))
    const gap = Math.min(1.7, w * 0.22)
    mark('rect', {
      x: w * i + gap / 2,
      y: 146 - h,
      width: w - gap,
      height: h,
      fill: '#2b6f60',
      'data-index': i,
    })
  })
  const baseline = max > 0 ? 146 - 140 * (central / max) : 146
  mark('line', {
    x1: 0,
    x2: span,
    y1: baseline,
    y2: baseline,
    stroke: '#27302c',
    'stroke-dasharray': '4 4',
  })
  graph.replaceChildren(...marks)
  for (const item of document.querySelectorAll('[data-channel]'))
    item.setAttribute('aria-pressed', String(item.dataset.channel === mode))
  pick(index, false)
}
function update() {
  const round = Number(chooser.value)
  report = round < 0 ? combine(selected.runs) : selected.runs[round]
  $('memory-note').hidden = !report.storage
  if (report.storage) {
    const data = $('frame-storage')
    data.replaceChildren()
    const { simulation, board, drawingCache } = report.storage
    for (const [name, n] of [
      ['Veyra state', simulation],
      ['Frame storage', board],
      ['Quartz drawing cache', drawingCache],
    ]) {
      if (!n && report.renderer === 'Metal') continue
      data.append(label('dt', name), label('dd', n.toLocaleString('en-US') + ' B'))
    }
  }
  const n = report.samples.length
  slider.max = String(n - 1)
  $('video-seek').max = slider.max
  $('video-seek').hidden = !hasMovie() && !hasPictures()
  $('review-tick').hidden = !hasMovie() && !hasPictures()
  $('target-stats').textContent =
    report.target + ' · ' + report.renderer + ' · ' + report.hz + ' Hz'
  $('scope').textContent =
    round < 0
      ? 'Median of five passes at the same tick. The graph below shows variation across the run.'
      : hasMovie()
        ? 'One recorded pass. The game state matches every other pass.'
        : 'Local timing data. No file was uploaded.'
  $('end-time').textContent = (report.state.tick / report.hz).toFixed(2) + ' s'
  $('grid').replaceChildren(
    ...report.samples.map(r => {
      const tr = document.createElement('tr')
      for (const v of [r.tick, r.steps, time(r.logicMs), time(r.frameDataMs), time(r.drawMs)])
        tr.append(label('td', v))
      return tr
    }),
  )
  $('save-profile').textContent = round < 0 ? 'Save median timings' : 'Download this run'
  prepareFiles()
  $('window-title').textContent = ''
  chart()
  pick(index)
}
function choose(item) {
  stop()
  pictures.close()
  selected = item
  index = item.id === 'orchard' ? 41 : Math.floor(item.runs[0].samples.length / 2)
  chooser.replaceChildren()
  if (item.runs.length > 1) chooser.add(new Option('Median of five passes', '-1'))
  for (let i = 0; i < item.runs.length; i++) chooser.add(new Option('Pass ' + (i + 1), String(i)))
  chooser.selectedIndex = 0
  $('file-error').hidden = true
  $('run-choice').hidden = !hasMovie()
  $('no-film').hidden = hasMovie()
  $('roll').hidden = !hasMovie()
  $('roll').disabled = false
  $('open-game').hidden = !hasMovie()
  film.hidden = !hasMovie()
  if (hasMovie()) {
    film.src = '../assets/frames/' + item.id + '.mp4'
    film.setAttribute('aria-label', item.title + ' · selected native game frame')
    film.load()
  } else {
    film.removeAttribute('src')
    film.load()
    const message = $('no-film')
    message.replaceChildren(
      label('h3', 'Your recording'),
      label(
        'p',
        'Drag across the graph below to inspect any measured tick. This file contains timings only.',
      ),
    )
  }
  for (const button of document.querySelectorAll('[data-game]'))
    button.setAttribute('aria-pressed', String(button.dataset.game === item.id))
  update()
}
for (const button of document.querySelectorAll('[data-game]'))
  button.onclick = () => {
    history.replaceState(null, '', '#' + button.dataset.game)
    choose(games.find(g => g.id === button.dataset.game))
  }
for (const tab of document.querySelectorAll('[data-channel]'))
  tab.onclick = () => {
    mode = tab.dataset.channel
    chart()
  }
chooser.onchange = update
const file = $('local-profile')
$('open-profile').onclick = () => file.click()
file.onchange = async () => {
  const selection = Array.from(file.files)
  const json = selection.filter(f => f.name.toLowerCase().endsWith('.json'))
  const local = json[0]
  file.value = ''
  if (!selection.length) return
  stop()
  try {
    if (json.length !== 1 || selection.length > 181)
      throw Error('Choose one JSON file with up to 180 PNGs.')
    if (local.size > 1024 * 1024) throw Error('Use a profile under 1 MiB.')
    const report = parseProfile(JSON.parse(await local.text()))
    const images = indexPictures(
      report,
      selection.filter(f => f !== local),
    )
    choose({ runs: [report], images })
    history.replaceState(null, '', location.pathname + location.search)
  } catch (e) {
    $('file-error').textContent =
      e instanceof SyntaxError ? 'The selected file is not valid JSON.' : e.message
    $('file-error').hidden = false
  }
}
function prepareFiles() {
  const id = selected.id || 'game'
  const suffix = Number(chooser.value) < 0 ? '-median' : '-pass-' + (Number(chooser.value) + 1)
  const header = 'tick,steps,logic_ms,frame_data_ms,draw_ms,shapes,nodes,events\n'
  const rows = report.samples.map(r =>
    [r.tick, r.steps, r.logicMs, r.frameDataMs, r.drawMs, r.shapes, r.nodes, r.events].join(','),
  )
  for (const [key, ext, kind, content] of [
    ['save-profile', '.json', 'application/json', JSON.stringify(report, null, 2) + '\n'],
    ['save-curve', '.csv', 'text/csv', header + rows.join('\n') + '\n'],
  ]) {
    const link = $(key)
    if (link.href.startsWith('blob:')) URL.revokeObjectURL(link.href)
    link.href = URL.createObjectURL(new Blob([content], { type: kind }))
    link.download = id + suffix + ext
  }
}
const start = () => choose(games.find(g => g.id === location.hash.slice(1)) || games[0])
window.addEventListener('hashchange', start)
window.addEventListener('pagehide', stop)
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stop()
})
start()
new ResizeObserver(chart).observe(graph)
