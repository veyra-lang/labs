import { pathsFor, paintPath, nearestTick } from './path-comparison.mjs'
import { comparisonState } from '../../packages/engine/compare.mjs'
const node = (tag, text, klass) => {
  const el = document.createElement(tag)
  if (text !== undefined) el.textContent = text
  if (klass) el.className = klass
  return el
}
const action = (text, handler, id) => {
  const button = node('button', text)
  button.type = 'button'
  button.onclick = handler
  if (id) button.id = id
  return button
}
const number = v =>
  Object.is(v, -0) ? '−0' : Number.isInteger(v) ? String(v) : String(+v.toPrecision(8))
const display = (track, v) => (track.type === 'boolean' ? String(!!v) : number(v))
const readable = (key, tr) =>
  ({
    score: 'Score',
    playerX: 'Horizontal position',
    playerY: 'Height',
    playerZ: 'Depth',
    lights: 'Lights',
    jumps: 'Jumps',
    won: 'Won',
    falls: 'Falls',
    vy: 'Vertical speed',
    grounded: 'On the ground',
  })[key] ?? key

export function plot(canvas, track, index, first) {
  const pixelRatio = Math.min(3, window.devicePixelRatio || 1)
  const width = canvas.clientWidth,
    height = canvas.clientHeight
  const w = Math.round(width * pixelRatio),
    h = Math.round(height * pixelRatio)
  if (!w || !h) return
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w
    canvas.height = h
  }
  const ctx = canvas.getContext('2d')
  ctx.setTransform(w / width, 0, 0, h / height, 0, 0)
  ctx.clearRect(0, 0, width, height)
  const { before, after } = track
  const last = Math.max(1, before.length - 1)
  const px = i => 8 + ((width - 16) * i) / last
  const extent = Math.max(Math.abs(track.top), Math.abs(track.base), 1)
  const scale = track.top / extent - track.base / extent
  const py = v =>
    scale > 0
      ? height - 20 - ((v / extent - track.base / extent) / scale) * (height - 40)
      : height / 2
  ctx.lineWidth = 1
  for (let i = 0; i < 5; i++) {
    const y = 20 + ((height - 40) * i) / 4
    ctx.strokeStyle = '#363e45'
    ctx.beginPath()
    ctx.moveTo(8, y)
    ctx.lineTo(width - 8, y)
    ctx.stroke()
  }
  ctx.font = '11px ui-monospace,monospace'
  ctx.fillStyle = '#b9c5cb'
  ctx.fillText(number(track.top), 8, 13)
  if (track.top !== track.base) ctx.fillText(number(track.base), 8, height - 5)
  if (first != null) {
    ctx.strokeStyle = '#ebbc72'
    ctx.beginPath()
    ctx.moveTo(px(first), 7)
    ctx.lineTo(px(first), height - 7)
    ctx.stroke()
  }
  for (const [values, color, dash] of [
    [before, '#91dfd1', []],
    [after, '#ff9b72', [6, 3]],
  ]) {
    ctx.setLineDash(dash)
    ctx.strokeStyle = color
    ctx.lineWidth = 2
    ctx.beginPath()
    for (let i = 0; i < values.length; i++) {
      const x = px(i)
      // Preserve step discontinuities. No interpolation between ticks.
      if (i) ctx.lineTo(x, py(values[i - 1]))
      ctx.lineTo(x, py(values[i]))
    }
    ctx.stroke()
  }
  ctx.setLineDash([])
  ctx.strokeStyle = '#fff9'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(px(index), 0)
  ctx.lineTo(px(index), height)
  ctx.stroke()
  for (const [values, color, r] of [
    [before, '#91dfd1', 6],
    [after, '#ff9b72', 3],
  ]) {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(px(index), py(values[index]), r, 0, 2 * Math.PI)
    ctx.fill()
  }
}

function showReport(root, report, options) {
  const { tr, hz, commands, label, makeTest, save } = options
  const changed = report.first !== null
  const heading = node(
    'h3',
    changed ? 'First change at tick ' + report.first : 'All observed values match',
  )
  heading.id = 'firstChange'
  const note = node(
    'p',
    label +
      ' · ' +
      commands.length +
      ' ticks · ' +
      report.tracks.length +
      ' fields · ' +
      report.count +
      ' states differ',
  )
  const sorted = [...report.tracks].sort((a, b) => (a.first ?? Infinity) - (b.first ?? Infinity))
  let track = sorted.find(r => r.count) ?? sorted.find(r => r.key === 'score') ?? sorted[0]
  let tick = report.first ?? report.ticks
  const toolbar = node('div', undefined, 'take-tools')
  const rows = node('select')
  rows.id = 'changeField'
  rows.setAttribute('aria-label', 'Value to compare')
  for (const item of sorted) {
    const option = node(
      'option',
      readable(item.key, tr) +
        (item.count
          ? ' · ' + item.count + (item.count === 1 ? ' tick differs' : ' ticks differ')
          : ''),
    )
    option.value = item.key
    rows.append(option)
    item.top = -Infinity
    item.base = Infinity
    for (const a of [item.before, item.after])
      for (const v of a) {
        item.top = Math.max(item.top, v)
        item.base = Math.min(item.base, v)
      }
  }
  rows.value = track.key
  const paths = pathsFor(report, options.before, tr)
  const routes = new Map()
  let route
  for (const [i, path] of paths.entries()) {
    const option = node('option', 'Route · ' + path.name)
    option.value = '@route-' + i
    rows.append(option)
    routes.set(option.value, path)
  }
  const chart = node('canvas')
  chart.id = 'comparePlot'
  chart.setAttribute('aria-hidden', 'true')
  const seek = node('input')
  seek.type = 'range'
  seek.id = 'compareSeek'
  seek.min = '0'
  seek.max = String(report.ticks)
  seek.setAttribute('aria-label', 'Playback tick')
  const at = node('output')
  at.setAttribute('for', 'compareSeek')
  const readout = node('div', undefined, 'take-readout')
  const a = node('strong'),
    b = node('strong')
  const before = node('div', 'Original')
  const after = node('div', 'With edits')
  before.append(a)
  after.append(b)
  readout.append(before, after)
  const first = action('First change', () => jump(report.first), 'goFirst')
  first.disabled = !changed
  const previous = action('Previous tick', () => jump(tick - 1), 'priorTick')
  const next = action('Next tick', () => jump(tick + 1), 'nextTick')
  const status = node('p')
  status.setAttribute('role', 'status')
  const branch = action(
    'Save test for this tick',
    () => {
      try {
        const baseline = comparisonState(report, 'before', tick)
        const body = makeTest(commands.slice(0, tick), baseline, track.key)
        save(body, 'compare-' + tick + '.vey', 'text/plain')
        status.textContent = 'The test runs the edited source with the original expectation.'
      } catch (error) {
        status.textContent = String(error)
      }
    },
    'takeTest',
  )
  branch.className = 'primary'
  const read = node('div', undefined, 'take-tools')
  const delta = node('p', undefined, 'take-delta')
  const rootList = node('div', undefined, 'take-list')
  const buttons = sorted
    .filter(t => t.count)
    .map(t => {
      const button = action(readable(t.key, tr) + ' · tick ' + t.first, () => {
        select(t)
        jump(t.first)
      })
      button.setAttribute('aria-label', t.key + ', first change at tick ' + t.first)
      rootList.append(button)
      return { button, t }
    })
  const repaint = () =>
    route ? paintPath(chart, route, tick, options.before) : plot(chart, track, tick, track.first)
  const observe = new ResizeObserver(repaint)
  function jump(i) {
    tick = Math.min(report.ticks, Math.max(0, i))
    seek.value = String(tick)
    at.value = 'Tick ' + tick + ' / ' + report.ticks + ' · ' + (tick / hz).toFixed(3) + ' s'
    previous.disabled = !tick
    next.disabled = tick === report.ticks
    a.textContent = display(track, track.before[tick])
    b.textContent = display(track, track.after[tick])
    const equal = Object.is(track.before[tick], track.after[tick])
    delta.textContent =
      track.key +
      ' · ' +
      (equal ? 'Equal' : 'Different') +
      ' · ' +
      (track.count ? 'First difference at tick ' + track.first : 'Matches throughout')
    if (route) {
      const xy = side =>
        [route.x[side][tick], route.y[side][tick]].map(v => String(+v.toFixed(2))).join(', ')
      a.textContent = xy('before')
      b.textContent = xy('after')
      const at =
        route.first === null ? 'The paths match.' : 'First difference at tick ' + route.first + '.'
      delta.textContent =
        at + ' ' + 'Select a point to see its tick. The faint line shows the rest of the run.'
    }
    branch.disabled = !tick && report.first !== 0
    status.textContent = ''
    for (const { t, button } of buttons) button.setAttribute('aria-pressed', String(t === track))
    repaint()
  }
  function select(selection) {
    if (!selection) return
    track = selection
    route = null
    chart.classList.remove('route')
    rows.value = track.key
  }
  rows.onchange = () => {
    if (routes.has(rows.value)) {
      route = routes.get(rows.value)
      track = route.x.first === route.first ? route.x : route.y
      chart.classList.add('route')
      jump(route.first ?? tick)
      return
    }
    select(sorted.find(t => t.key === rows.value))
    jump(track.first ?? tick)
  }
  seek.oninput = () => jump(Number(seek.value))
  const move = e => {
    if (route) {
      jump(nearestTick(chart, route, e, options.before, tick))
      return
    }
    const rect = chart.getBoundingClientRect()
    jump(Math.round((report.ticks * (e.clientX - rect.x - 8)) / Math.max(1, rect.width - 16)))
  }
  chart.onpointerdown = e => {
    if (e.button === 0) {
      chart.setPointerCapture(e.pointerId)
      move(e)
    }
  }
  chart.onpointermove = e => {
    if (chart.hasPointerCapture(e.pointerId)) move(e)
  }
  toolbar.append(rows, at)
  read.append(previous, first, next)
  const tail = node('div', undefined, 'take-tools')
  const state = node(
    'small',
    'The test runs your edits and expects the original result. A deliberate change may fail it.',
  )
  tail.append(branch, state)
  root.replaceChildren(heading, note, toolbar, readout, chart, seek, delta, read)
  if (buttons.length) root.append(node('h4', 'Fields and the tick of their first change'), rootList)
  if (report.stopA !== report.stopB)
    root.append(node('p', 'One run ended earlier. Its last values stay on the chart.'))
  root.append(tail, status)
  jump(tick)
  observe.observe(chart)
  return () => observe.disconnect()
}

export function inspectTake(options) {
  const { tr, workerSource, commands, before, after } = options
  const popup = node('dialog', undefined, 'take-dialog')
  popup.id = 'takeDialog'
  popup.setAttribute('aria-labelledby', 'takeHeading')
  const name = node('h2', 'Same input, two versions')
  name.id = 'takeHeading'
  const top = node('div', undefined, 'heading')
  top.append(
    name,
    action('Close', () => popup.close(), 'closeTake'),
  )
  const body = node('div', undefined, 'take-inner')
  const note = node('p', 'Replaying both versions from the beginning…')
  note.setAttribute('role', 'status')
  body.append(note)
  popup.append(top, body)
  document.body.append(popup)
  popup.showModal()
  let worker, source, cancel, unmount
  const release = () => {
    clearTimeout(cancel)
    worker?.terminate()
    if (source) URL.revokeObjectURL(source)
    source = null
  }
  const fail = reason => {
    note.textContent = reason
    note.setAttribute('role', 'alert')
    release()
  }
  popup.onclose = () => {
    release()
    unmount?.()
    popup.remove()
  }
  try {
    source = URL.createObjectURL(new Blob([workerSource], { type: 'text/javascript' }))
    worker = new Worker(source)
    cancel = setTimeout(
      () => fail('The comparison took longer than ten seconds. Try a shorter run.'),
      10000,
    )
    worker.onerror = event => fail(event.message || 'Could not start the comparison.')
    worker.onmessage = ({ data }) => {
      release()
      if (!popup.open) return
      if (data.error) fail(data.error)
      else unmount = showReport(body, data.report, options)
    }
    worker.postMessage({ commands, before, after })
  } catch (error) {
    fail(String(error))
  }
}
