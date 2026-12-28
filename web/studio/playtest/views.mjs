import { pathsFor, paintPath, nearestTick } from '../path-comparison.mjs'
import { plot } from '../compare.mjs'

const $ = id => document.getElementById(id)
const text = (id, value) => {
  const node = $(id)
  if (node.textContent !== value) node.textContent = value
}
export function displayed(value) {
  if (typeof value === 'boolean') return value ? '1' : '0'
  if (Number.isInteger(value)) return String(value)
  return String(+value.toPrecision(5))
}

export function preview({ project, tr, renderer, request, error }) {
  let report,
    field,
    change,
    paths = [],
    cursor = 0,
    current = null,
    busy = false,
    next = null,
    seq = 0
  let frame = 0,
    startedAt,
    from
  const scene = [
    renderer($('ptOriginal'), tr('Original|Исходная')),
    renderer($('ptVariant'), tr('Variant|Вариант')),
  ]
  const chart = $('ptPlot'),
    mode = $('ptView'),
    slider = $('ptSeek')
  const hz = project.hz ?? 120
  function labels() {
    const row = report.tracks.find(track => track.key === field.id)
    text('ptValueA', displayed(row.before[cursor]))
    text('ptValueB', displayed(row.after[cursor]))
    text(
      'ptTime',
      tr('Tick |Шаг ') +
        cursor +
        ' / ' +
        report.ticks +
        ' · ' +
        (cursor / hz).toFixed(2) +
        tr(' s| с'),
    )
    if (mode.value === 'field') plot(chart, row, cursor, report.first)
    else paintPath(chart, paths[+mode.value], cursor, project)
  }
  function draw() {
    if (!current) return
    scene[0].draw(current.before)
    scene[1].draw(current.after)
    labels()
  }
  function seek(tick) {
    if (!report) return
    tick = Math.min(report.ticks, Math.max(0, Math.round(tick)))
    if (busy) {
      next = tick
      return
    }
    const generation = seq
    busy = true
    request('views', { tick, change }, data => {
      if (generation !== seq) return
      busy = false
      current = data
      $('ptFilms').inert = false
      cursor = data.tick
      slider.value = String(cursor)
      draw()
      const wanted = next
      next = null
      if (wanted !== null && wanted !== cursor) seek(wanted)
    })
  }
  function pause() {
    cancelAnimationFrame(frame)
    frame = 0
    text('ptWatch', tr('Play|Смотреть'))
    $('ptWatch').setAttribute('aria-pressed', 'false')
  }
  function suspend() {
    pause()
    seq++
    busy = false
    next = null
  }
  function stop() {
    suspend()
    current = null
    report = null
  }
  function advance(time) {
    if (!frame || !report || document.hidden) {
      pause()
      return
    }
    const desired = Math.min(report.ticks, from + Math.round(((time - startedAt) * hz) / 1000))
    if (desired - cursor >= Math.max(1, hz / 25) || desired === report.ticks) seek(desired)
    if (desired === report.ticks) {
      pause()
      return
    }
    frame = requestAnimationFrame(advance)
  }
  function play() {
    if (frame) {
      pause()
      return
    }
    if (!report) return
    startedAt = performance.now()
    from = cursor >= report.ticks ? 0 : cursor
    if (from === 0) seek(0)
    text('ptWatch', tr('Pause|Пауза'))
    $('ptWatch').setAttribute('aria-pressed', 'true')
    frame = requestAnimationFrame(advance)
  }
  $('ptWatch').onclick = play
  $('ptFirst').onclick = () => {
    pause()
    seek(report?.first ?? 0)
  }
  $('ptBegin').onclick = () => {
    pause()
    seek(Math.max(0, (report?.input ?? 0) - Math.round(0.28 * hz)))
  }
  slider.oninput = () => {
    pause()
    seek(+slider.value)
  }
  mode.onchange = () => {
    if (current) labels()
  }
  chart.onclick = event => {
    if (!report || !current) return
    pause()
    const box = chart.getBoundingClientRect()
    const tick =
      mode.value === 'field'
        ? ((event.clientX - box.x - 8) / (box.width - 16)) * report.ticks
        : nearestTick(chart, paths[+mode.value], event, project, cursor)
    seek(tick)
  }
  function compare(input, channel, names) {
    stop()
    text('ptTime', '')
    $('ptFilms').inert = true
    change = input
    field = channel
    const generation = seq
    request('compare', { change, fields: names }, data => {
      if (generation !== seq) return
      report = data
      for (const row of report.tracks) {
        row.base = Infinity
        row.top = -Infinity
        for (const lane of [row.before, row.after])
          for (const x of lane) {
            row.base = Math.min(row.base, x)
            row.top = Math.max(row.top, x)
          }
      }
      paths = pathsFor(report, project, tr)
      mode.replaceChildren()
      for (const [i, path] of paths.entries())
        mode.add(
          new Option(
            project.objects
              ? paths.length === 1
                ? tr('Path|Траектория')
                : tr('Path · |Путь · ') + path.name
              : path.name,
            String(i),
          ),
        )
      mode.add(new Option(tr(field.label), 'field'))
      mode.hidden = !paths.length
      mode.value = paths.length ? '0' : 'field'
      slider.max = String(report.ticks)
      text(
        'ptFirst',
        report.first === null
          ? tr('No difference|Без отличий')
          : tr('First change · |Разница · ') + report.first,
      )
      $('ptFirst').disabled = report.first === null
      $('ptBegin').disabled = report.input === null
      let at = report.tracks.find(t => t.key === field.id)?.first ?? report.first ?? report.ticks
      if (paths.length) {
        // Open on a frame where the spatial difference is visible. The
        // controls also expose the exact first change and input boundary.
        const { x, y } = paths[0]
        let delta = 0
        for (let i = 0; i < x.before.length; i++) {
          const d = Math.hypot(x.before[i] - x.after[i], y.before[i] - y.after[i])
          if (d > delta) {
            delta = d
            at = i
          }
        }
      }
      seek(at)
    })
  }
  const resize = new ResizeObserver(() => {
    try {
      draw()
    } catch (reason) {
      error(reason)
    }
  })
  resize.observe(chart)
  resize.observe($('ptOriginal'))
  const dispose = () => {
    stop()
    resize.disconnect()
    for (const renderer of scene) renderer.dispose()
  }
  return { compare, stop, suspend, dispose }
}
