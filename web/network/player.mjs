import { flight, replay, TRACE_LIMIT } from './link.mjs'
const $ = id => document.getElementById(id)
const canvas = $('flight'),
  ctx = canvas.getContext('2d', { alpha: false })
const map = document.createElement('canvas'),
  g = map.getContext('2d')
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const data = new WebAssembly.Module(Uint8Array.from(atob(__BINARY__), c => c.charCodeAt(0)))
const bright = '#dcff63',
  orange = '#ff965c',
  paper = '#f6faf3'
const timeColumns = Array.from(document.querySelectorAll('.net th'), n => n.textContent).slice(1, 4)
const clamp = x => Math.max(0, Math.min(1, x))
const fixed = 1 / 60
let model,
  readout,
  paused = reduced.matches,
  w,
  h,
  dpr,
  point = null,
  path = [],
  mistakes = [],
  last = 0,
  elapsed = 0
let traceNotice = null,
  steering = false,
  shot = 0,
  history = null,
  selected = null,
  rendered = -1,
  upload = 0
function status(text) {
  if ($('note').textContent !== text) $('note').textContent = text
}
function recorded(text) {
  traceNotice = text
  $('trace-state').setAttribute('aria-live', 'polite')
  $('trace-state').textContent = text
}
function stroke(context, color, width) {
  context.lineWidth = width
  context.strokeStyle = color
  context.stroke()
}
function ribbon(x, y, sx, sy, rot, n) {
  g.save()
  g.translate(x * w, y * h)
  g.rotate(rot)
  g.scale(sx, sy)
  const base = Math.min(h, w * 0.66)
  for (let k = 0; k < 26; k++) {
    const r = (0.445 - k * 0.017) * base
    g.beginPath()
    for (let i = 0; i < 241; i++) {
      const a = (i / 240) * 2 * Math.PI
      const length =
        r *
        (1 +
          0.12 * Math.sin(a * 4 + n) +
          0.065 * Math.cos(a * 7 + n * 0.2) +
          0.035 * Math.sin(a * 13 + k * 0.033))
      const x = Math.cos(a) * length,
        y = Math.sin(a) * length
      if (i) g.lineTo(x, y)
      else g.moveTo(x, y)
    }
    g.closePath()
    if (k === 0 || k === 4 || k === 12) {
      g.fillStyle = ['#113332', '#13403a', '#184b41'][k === 0 ? 0 : k === 4 ? 1 : 2]
      g.fill()
    }
    stroke(g, k % 5 === 0 ? '#377063' : '#21544c', k % 5 === 0 ? 1 : 0.64)
  }
  g.restore()
}
function backdrop() {
  w = canvas.clientWidth
  h = canvas.clientHeight
  dpr = Math.min(2.5, Math.max(1, devicePixelRatio))
  map.width = canvas.width = Math.ceil(w * dpr)
  map.height = canvas.height = Math.ceil(h * dpr)
  for (const c of [g, ctx]) c.setTransform(dpr, 0, 0, dpr, 0, 0)
  g.fillStyle = '#0d2525'
  g.fillRect(0, 0, w, h)
  ribbon(0.06, 1.04, 1.83, 0.77, -0.32, 2)
  ribbon(0.68, -0.29, 1.62, 1, 0.1, 3)
  ribbon(1.09, 0.92, 1.22, 0.72, -0.61, 8)
  ribbon(0.04, 0.04, 0.62, 0.32, -0.4, 1)
  g.fillStyle = '#8cc6b044'
  for (let i = 0; i < w; i += 24) for (let j = 12; j < h; j += 24) g.fillRect(i, j, 1.3, 1.3)
  g.fillStyle = '#a5c4ba'
  g.font = '500 10px Plex, monospace'
  for (let j = 36; j < h - 9; j += 72) g.fillText((900 - j).toString().padStart(3, '0'), 8, j + 3)
  for (let i = 28; i < w; i += 12) g.fillRect(i, 0, 1, (i - 28) % 72 ? 4 : 9)
  g.textAlign = 'right'
  g.fillText('N', w - 23, 26)
  g.beginPath()
  g.moveTo(w - 26, 32)
  g.lineTo(w - 31, 52)
  g.lineTo(w - 26, 47)
  g.lineTo(w - 21, 52)
  g.closePath()
  g.fill()
  paint()
}
function kite(p, color, s = 1) {
  const [x, y, vx, vy] = p
  ctx.save()
  ctx.translate(x * w, y * h)
  ctx.rotate(Math.atan2(vy * h, vx * w))
  ctx.scale(s, s)
  ctx.beginPath()
  ctx.moveTo(20, 0)
  ctx.lineTo(-13, -12)
  ctx.lineTo(-8, 0)
  ctx.lineTo(-13, 12)
  ctx.closePath()
  ctx.fillStyle = color
  ctx.fill()
  stroke(ctx, '#0d2525', 1)
  ctx.beginPath()
  ctx.moveTo(19, 0)
  ctx.lineTo(-11, 10)
  ctx.lineTo(-8, 0)
  ctx.fillStyle = '#0c3f395c'
  ctx.fill()
  ctx.restore()
}
function paint() {
  if (!w || !readout) return
  ctx.drawImage(map, 0, 0, w, h)
  const { client: c, server: s, confirmed: p, gap, tick } = readout
  const factor = Math.min(1.25, Math.max(0.7, w / 890))
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  for (const [j, color] of [
    [2, orange],
    [1, paper],
    [0, bright],
  ]) {
    ctx.beginPath()
    let started = false
    for (const segment of path) {
      if (!segment[j]) continue
      const [x, y] = segment[j]
      if (!started) {
        ctx.moveTo(x * w, y * h)
        started = true
      } else ctx.lineTo(x * w, y * h)
    }
    ctx.setLineDash(j === 1 ? [2, 6] : j === 2 ? [5, 7] : [])
    stroke(ctx, color, j === 0 ? 2.3 : 1.55)
  }
  ctx.setLineDash([])
  if (p) {
    ctx.save()
    ctx.translate(w * p[0], h * p[1])
    ctx.rotate(Math.PI / 4)
    ctx.fillStyle = orange
    ctx.fillRect(-5, -5, 10, 10)
    ctx.restore()
  }
  if (point) {
    ctx.beginPath()
    ctx.arc(point[0] * w, point[1] * h, 9, 0, Math.PI * 2)
    stroke(ctx, paper, 1.5)
    ctx.beginPath()
    ctx.moveTo(c[0] * w, c[1] * h)
    ctx.lineTo(point[0] * w, point[1] * h)
    ctx.setLineDash([6, 7])
    stroke(ctx, '#ffffff8a', 1)
    ctx.setLineDash([])
  }
  if (gap > 1e-5) {
    ctx.beginPath()
    ctx.moveTo(c[0] * w, c[1] * h)
    ctx.lineTo(s[0] * w, s[1] * h)
    stroke(ctx, '#fc9449bb', 2)
    kite(s, paper, factor)
  } else {
    ctx.beginPath()
    ctx.arc(s[0] * w, s[1] * h, 25 * factor, 0, Math.PI * 2)
    stroke(ctx, paper, 1)
  }
  kite(c, bright, factor)
  if (shot > 0) {
    ctx.beginPath()
    ctx.arc(c[0] * w, c[1] * h, (1 - shot) * 57 + 14, 0, Math.PI * 2)
    ctx.globalAlpha = shot
    stroke(ctx, bright, 2)
    ctx.globalAlpha = 1
  }
  const left = 34,
    right = Math.min(286, w * 0.45)
  ctx.beginPath()
  for (const [i, y] of mistakes.entries()) {
    const x = left + ((i + 120 - mistakes.length) * right) / 119
    const v = h - 20 - Math.min(1, y * 3) * 40
    if (i === 0) ctx.moveTo(x, v)
    else ctx.lineTo(x, v)
  }
  stroke(ctx, orange, 1.65)
  ctx.font = '500 11px Plex, monospace'
  ctx.fillStyle = '#c9dbd2'
  ctx.textAlign = 'left'
  ctx.fillText('Δ   /   2 s', left, h - 7)
  ctx.textAlign = 'right'
  ctx.fillText('TICK ' + String(tick).padStart(5, '0'), w - 19, h - 14)
  $('pending').textContent = readout.pending + ' / ' + readout.limit
  $('error').textContent = ((gap * 100) / Math.SQRT2).toFixed(2).replace('.', '.') + '%'
  $('replay').textContent = readout.replays + ' inputs'
  $('stale').textContent = String(readout.stale)
  timeline()
}
function sync() {
  readout = model.read()
  $('hold').setAttribute('aria-pressed', String(readout.held))
  $('hold').textContent = readout.held ? 'Release replies' : 'Hold replies'
  $('pause').textContent = paused ? 'Play' : 'Pause'
  $('jitter').checked = readout.jitter
  $('auto').checked = readout.automatic
  $('delay').value = readout.delay
  $('latency').textContent = Math.round((readout.delay * 1000) / 60) + ' ms'
  $('delay').setAttribute('aria-valuetext', $('latency').textContent)
}
function branch() {
  if (history || traceNotice) {
    traceNotice = null
    $('trace-state').setAttribute('aria-live', 'off')
    history = null
    rendered = -1
  }
  upload++
}
function timeline() {
  const { tick, missing, retryAt, expected, buffered, resent, dropped, traceSize } = readout
  $('retry').disabled = $('resend-trace').disabled = missing === null
  $('drop').disabled = missing !== null || readout.pending === readout.limit
  if (rendered === tick) return
  if (!paused && rendered >= 0 && tick - rendered < 6) return
  rendered = tick
  $('next-input').textContent = 'Server expects #' + expected
  $('held-inputs').textContent = buffered + ' held at server'
  $('retries').textContent = dropped + ' lost · ' + resent + ' resent'
  const max = history?.state.tick ?? tick
  $('tick').textContent = 'Tick ' + tick + (history ? ' / ' + max : '')
  $('cursor').max = max
  $('cursor').value = tick
  $('cursor').setAttribute('aria-valuetext', $('tick').textContent)
  if (!history && !traceNotice)
    $('trace-state').textContent =
      traceSize === TRACE_LIMIT
        ? 'Recording full. Save the first 3,600 actions or start a new run.'
        : missing !== null
          ? 'Missing #' +
            missing +
            (readout.automatic ? ' · retry at tick ' + retryAt : ' · automatic retry is off')
          : 'Recording locally · ' + traceSize + ' / ' + TRACE_LIMIT + ' actions'
  const entries = model.timeline()
  const lost = entries.findLast(v => v.lost)
  const pin = entries.find(v => v.seq === selected) ?? lost
  const rows = entries.slice(-16)
  if (pin && !rows.includes(pin)) rows.splice(0, 1, pin)
  const body = $('events')
  const oldest = rows[0]?.sent ?? 0
  const percent = t => (100 * (t - oldest)) / Math.max(tick - oldest, 1) + '%'
  const fragment = document.createDocumentFragment()
  const focus = body.contains(document.activeElement) ? document.activeElement?.dataset.seq : null
  for (const entry of rows) {
    const row = document.createElement('tr')
    const pick = document.createElement('button')
    pick.type = 'button'
    pick.dataset.seq = entry.seq
    pick.textContent = '#' + entry.seq
    pick.setAttribute('aria-pressed', String(pin === entry))
    pick.setAttribute('aria-label', 'Inspect input ' + entry.seq)
    pick.onclick = () => {
      selected = entry.seq
      paused = true
      refresh()
    }
    row.insertCell().append(pick)
    if (pin === entry) row.classList.add('selected')
    for (const [i, v] of [entry.sent, entry.applied, entry.reply].entries()) {
      const cell = row.insertCell()
      cell.dataset.title = timeColumns[i]
      cell.textContent = v ?? '—'
    }
    const track = document.createElement('div')
    track.className = 'timing'
    const add = (start, end, cls) => {
      const segment = document.createElement('span')
      segment.className = cls
      segment.style.left = percent(start)
      segment.style.width = (100 * Math.max(0, end - start)) / Math.max(tick - oldest, 1) + '%'
      track.append(segment)
    }
    if (entry.lost) add(entry.sent, entry.retry ?? tick, 'loss')
    if (!entry.lost || entry.retry !== null)
      add(entry.retry ?? entry.sent, entry.applied ?? tick, 'command')
    if (entry.applied !== null)
      add(entry.applied, entry.reply ?? tick, entry.status === 'stale' ? 'loss' : 'reply')
    row.insertCell().append(track)
    const result = row.insertCell()
    const label =
      entry.status ??
      (entry.lost && entry.retry === null
        ? 'lost'
        : entry.applied === null
          ? 'buffered'
          : 'in flight')
    result.textContent = (entry.retry !== null ? 'resent · ' : '') + label
    if (label === 'lost' || label === 'stale') result.className = 'stale'
    fragment.append(row)
  }
  if (!rows.length) {
    const row = document.createElement('tr')
    row.className = 'trace-empty'
    const cell = row.insertCell()
    cell.colSpan = 6
    cell.textContent = 'No commands yet. Choose Step or +15 ticks.'
    fragment.append(row)
  }
  body.replaceChildren(fragment)
  if (focus != null)
    body.querySelector('[data-seq="' + focus + '"]')?.focus({ preventScroll: true })
  const info = pin ?? rows.at(-1)
  $('wire-bytes').textContent = info
    ? '#' +
      info.seq +
      ' · ' +
      info.packet.match(/../g).join(' ') +
      (info.retry === null ? '' : ' · same bytes resent at tick ' + info.retry)
    : ''
}
function advance() {
  const before = readout
  readout = model.advance(point)
  const { gap, pending, limit, client, server, confirmed } = readout
  path.push([client, server, confirmed])
  mistakes.push(gap)
  if (path.length > 230) path.shift()
  if (mistakes.length > 120) mistakes.shift()
  if (readout.corrections > before.corrections) {
    shot = 1
    status(
      'Caught up. Replayed ' + readout.replays + ' unconfirmed inputs. The two positions agree.',
    )
  }
  if (gap > 1e-6 && before.gap < 1e-6)
    status(
      readout.missing !== null
        ? 'The server is waiting for input ' + readout.missing + '. New commands are buffered.'
        : 'The server felt a gust. The client is still following its old path.',
    )
  if (readout.resent > before.resent)
    status(
      'Retransmitted the original 18 bytes. The server drained its buffered commands in order.',
    )
  if (pending === limit)
    status(
      readout.missing !== null
        ? 'Input queue full. Resend the missing command.'
        : 'Input queue full. Release replies to accept the latest state and continue.',
    )
  shot *= 0.935
}
function reset(warm = true) {
  branch()
  rendered = -1
  selected = null
  model = flight(data)
  readout = model.read()
  point = null
  shot = 0
  elapsed = 0
  path = []
  mistakes = []
  if (warm) for (let i = 0; i < 148; i++) advance()
  sync()
  paint()
  status('In sync. Press Send a gust to separate the two paths.')
}
function onFrame(t) {
  if (last && !paused) {
    elapsed += Math.max(0, Math.min((t - last) / 1000, 0.1))
    while (elapsed >= fixed) {
      advance()
      elapsed -= fixed
    }
    paint()
  }
  last = t
  requestAnimationFrame(onFrame)
}
function immediate() {
  return !readout.held && !readout.jitter && readout.delay === 0 && readout.missing === null
}
function refresh() {
  rendered = -1
  sync()
  paint()
}
$('gust').onclick = () => {
  if (readout.pending === readout.limit) {
    status('Make room in the input queue before adding a gust.')
    return
  }
  branch()
  model.gust()
  advance()
  refresh()
  if (immediate())
    status('Immediate reply. The correction arrived in the same tick, so no position gap opened.')
  else if (paused) status('Gust sent. Press Step or Play to follow the correction.')
}
$('jitter').onchange = () => {
  branch()
  model.jitter($('jitter').checked)
  refresh()
  if (immediate()) status('Zero delay and no reordering. New replies arrive in the same tick.')
}
$('delay').oninput = () => {
  branch()
  model.delay(+$('delay').value)
  refresh()
  if (immediate()) status('Zero delay and no reordering. New replies arrive in the same tick.')
}
$('hold').onclick = () => {
  branch()
  const held = !readout.held
  model.hold(held)
  refresh()
  status(
    held
      ? 'Replies held. Inputs keep filling the queue.'
      : readout.missing !== null
        ? 'Replies released. Resend the missing input to unblock the server.'
        : 'Latest reply applied. The input queue is ready.',
  )
}
$('drop').onclick = () => {
  branch()
  if (!model.drop()) return
  advance()
  refresh()
  status('Input #' + readout.missing + ' was lost. Later commands must wait for these bytes.')
}
$('retry').onclick = $('resend-trace').onclick = () => {
  branch()
  const id = readout.missing
  if (!model.retry()) return
  refresh()
  status('Resent input #' + id + ' byte for byte. The server applied buffered commands in order.')
}
$('auto').onchange = () => {
  branch()
  model.auto($('auto').checked)
  refresh()
}
$('pause').onclick = () => {
  if (paused) branch()
  paused = !paused
  refresh()
}
function step(n) {
  branch()
  paused = true
  for (let i = 0; i < n; i++) advance()
  refresh()
}
$('once').onclick = () => step(1)
$('skip').onclick = () => step(15)
$('reset').onclick = () => reset()
$('new-trace').onclick = () => {
  paused = true
  reset(false)
}
function example() {
  paused = true
  reset(false)
  model.delay(6)
  model.auto(false)
  for (let i = 0; i < 4; i++) advance()
  model.drop()
  for (let i = 0; i < 5; i++) advance()
  refresh()
  status(
    'Input #4 is missing. Four later commands are buffered. Press Resend now to deliver the original bytes.',
  )
}
$('example-loss').onclick = example
function restore(trace, tick = Infinity) {
  const next = replay(data, trace, tick)
  model = next.model
  path = next.path
  mistakes = path.slice(-120).map(([c, s]) => Math.hypot(c[0] - s[0], c[1] - s[1]))
  shot = 0
  point = null
  elapsed = 0
  history = trace
  selected = null
  paused = true
  refresh()
  const progress = ' · ' + readout.tick + ' / ' + trace.state.tick
  recorded(
    (tick === Infinity ? 'Verified replay' : 'Rewound') + progress + ' ticks. Step to branch.',
  )
  status(
    tick === Infinity
      ? 'Replay checked. The final vectors, counters and packet history match.'
      : 'Viewing recorded inputs. Step or play to branch from here.',
  )
}
$('cursor').oninput = () => {
  upload++
  const tick = +$('cursor').value
  const trace = history ?? model.trace()
  restore(trace, Math.min(tick, trace.state.tick))
}
$('check-trace').onclick = () => {
  upload++
  restore(history ?? model.trace())
}
$('save-trace').onclick = () => {
  const trace = history ?? model.trace()
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(trace) + '\n'], { type: 'application/json' }),
  )
  const link = document.createElement('a')
  link.href = url
  link.download = 'kite-run.json'
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}
$('import-trace').onclick = () => $('trace-file').click()
$('trace-file').onchange = async () => {
  const file = $('trace-file').files?.[0]
  $('trace-file').value = ''
  if (!file) return
  const token = ++upload
  try {
    if (file.size > 512 * 1024) throw Error('Use a recording under 512 KiB')
    const trace = JSON.parse(await file.text())
    if (upload === token) restore(trace)
  } catch {
    if (upload === token) {
      paused = true
      refresh()
      recorded(
        'Could not open this run. Choose a valid kite-run.json up to 512 KiB. Your current run is intact.',
      )
    }
  }
}
function position(e) {
  const r = canvas.getBoundingClientRect()
  point = [clamp((e.clientX - r.left) / r.width), clamp((e.clientY - r.top) / r.height)]
  paint()
}
canvas.onpointerdown = e => {
  steering = true
  canvas.setPointerCapture(e.pointerId)
  position(e)
}
canvas.onpointermove = e => {
  if (steering) position(e)
}
canvas.onpointerup =
  canvas.onpointercancel =
  canvas.onlostpointercapture =
    () => {
      steering = false
      point = null
      paint()
    }
canvas.onkeydown = e => {
  if (e.key === 'Escape') {
    point = null
    paint()
    return
  }
  const move = {
    ArrowLeft: [-0.08, 0],
    ArrowRight: [0.08, 0],
    ArrowUp: [0, -0.08],
    ArrowDown: [0, 0.08],
  }[e.key]
  if (!move) return
  e.preventDefault()
  const origin = point || readout.client
  point = move.map((d, i) => clamp(origin[i] + d))
  if (paused) {
    branch()
    advance()
  }
  paint()
}
reduced.onchange = () => {
  if (reduced.matches) {
    paused = true
    sync()
  }
}
if (new URLSearchParams(location.search).has('loss')) example()
else reset()
new ResizeObserver(backdrop).observe(canvas)
document.fonts.ready.then(backdrop)
requestAnimationFrame(onFrame)
